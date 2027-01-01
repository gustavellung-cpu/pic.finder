import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import sharp from 'sharp';
import {FREE_SEARCH_LIMIT} from '../../src/services/subscription.ts';

test('native WebView and server allow the same exact photo routes',async()=>{
  const {photoRoutes}=await import('../../src/services/photoAI.server.ts');
  const source=readFileSync(new URL('../app/src/main/java/com/picfinder/android/MainActivity.java',import.meta.url),'utf8');
  const paths=[...source.matchAll(/\(PHOTOS \+ "([a-z]+)"\)\.equals\(u\.toString\(\)\)/g)]
    .map(m=>'/photos/'+m[1]).sort();
  assert.deepEqual(paths,[...photoRoutes].sort());
  assert.ok(paths.includes('/photos/rank'));
});

test('real Express middleware, WebView preflight, access code, provider contract and shared quota', async t => {
  // Isolated test process. Do not read the developer's dotenv or send requests
  // outside loopback, even if the host happens to have production credentials.
  const tmp = mkdtempSync(join(tmpdir(), 'picfinder-test-'));
  process.chdir(tmp);
  const code = randomUUID();
  process.env = {NODE_ENV: 'production', APP_URL: 'https://example.test', AI_ACCESS_CODE: code,
    OWNER_ADMIN_PASSCODE: randomUUID(), SESSION_SIGNING_SECRET: randomUUID(),
    OPENAI_API_KEY: 'mock', PICFINDER_DATA_DIR: tmp};
  const listen = express.application.listen;
  let server;
  t.mock.method(express.application, 'listen', function() {
    server = listen.call(this, 0, '127.0.0.1');
    return server;
  });
  t.after(() => server?.close());
  const localFetch = globalThis.fetch;
  const calls = [];
  let polls = 0;
  const deep = {image_id: 'photo-2', deep_scene_description_sv: 'Tre personer i en ishall.',
    deep_scene_description_en: 'Three people in an ice rink.',
    foreground_and_background_details: 'En blå keps syns bakom målet.',
    people_and_appearance: 'Tre personer, varav en bara delvis synlig i bakgrunden.',
    all_visible_text_ocr: 'SKRIDSKOR 399 kr', place_weather_and_time: 'I en ishall.',
    colors_and_visual_style: 'Blått och vitt.', exhaustive_search_terms: Array.from({length: 35}, (_, i) => 'term ' + i)};
  const broad = {
    image_id:'photo-3', literal_description_sv:'Fyra personer står på isen.', literal_description_en:'Four people on the ice.',
    everyday_user_phrasings_sv:['När vi var på isen','Den där hockeybilden','Skridskor på kvällen','Folk på is',
      'Vid målet','Bilden på oss i ishallen','När vi åkte skridskor','Lamporna i hallen','Klubbor på isen','Gruppbild på rinken'],
    situation_and_story:'Fyra skridskoåkare bredvid ett mål.', mood_atmosphere_and_vibe:'Kallt ljus inomhus.',
    people_appearance_and_actions:'4 personer totalt, varav 2 delvis synliga. Två skymda av ett mål.',
    objects_colors_and_micro_details:'Is, skridskor, en röd hockeyklubba och ett mål.',
    visible_text_ocr:'HALL 2', conceptual_associations_and_synonyms:Array.from({length:44},(_,i)=>'koncept '+i),
  };
  const intent = {summary_sv:'Flera personer på is',concepts:[{clue:'is', alternatives:['rink','skridskor']}],
    excluded_terms:['selfie'],text_search:false};
  const match = {image_id:broad.image_id, relevance_score:96, match_reason_sv:'Fyra personer står på en isrink.'};
  const complete = (result,id) => Response.json({id,status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(result)}]}]});
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.startsWith('https://api.openai.com/v1/models/')) return Response.json({});
    if (url === 'https://api.openai.com/v1/responses/resp_fixture') {
      assert.equal(opts.method, 'GET');
      assert.equal(opts.body, undefined);
      polls++;
      if (polls === 1) return Response.json({id: 'resp_fixture', status: 'in_progress'});
      if (polls === 3) return Response.json({id: 'resp_fixture', status: 'incomplete'});
      if (polls === 4) return Response.json({id: 'resp_fixture', status: 'completed', output: [
        {content:[{type:'output_text',text:JSON.stringify({...deep, image_id:'wrong'})}]},
      ]});
      return Response.json({id: 'resp_fixture', status: 'completed', output: [
        {type: 'reasoning_deadline'}, {type: 'clock_call_output'}, {type: 'message', content: [
          {type: 'output_text', text: JSON.stringify(deep)},
        ]},
      ]});
    }
    if (url === 'https://api.openai.com/v1/responses/resp_intent') {
      assert.equal(opts.method, 'GET');
      return complete(intent,'resp_intent');
    }
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = JSON.parse(opts.body);
    calls.push(body);
    const isSearch = typeof body.input === 'string';
    if (body.text.format.schema.properties.everyday_user_phrasings_sv) return complete(broad);
    if (body.text.format.schema.properties.summary_sv) return Response.json({status:'queued', id:'resp_intent'});
    if (isSearch && JSON.parse(body.input).intent) return complete({matches:[match]});
    if (!isSearch && body.background) return Response.json({status: 'queued', id: 'resp_fixture'});
    const doc = {image_id: 'photo-1', full_description_sv: 'Ishockeyspelare på isrink',
      full_description_en: 'Hockey players on an ice rink', people_and_subjects: 'Två spelare',
      objects_and_details: 'Puck', setting_and_time: 'Ishall', visible_text_ocr: '29',
      category_and_mood: 'Sport', search_keywords: 'match is puck rink ishall spelare hockey club team ice player arena sport hjälm helmet'.split(' ')};
    const result = isSearch ? {matches: [{image_id: 'photo-1', relevance_score: 97, match_reason_sv: 'hockeymatch på is'}]} : doc;
    if (isSearch && JSON.parse(body.input).query === 'unavailable') return Response.json({error: 'private'}, {status: 503});
    return Response.json({status: 'completed', output: [{content: [{type: 'output_text', text: JSON.stringify(result)}]}]});
  });
  await import('../../server.ts');
  if (!server.listening) await once(server, 'listening');
  const origin = 'https://appassets.androidplatform.net';
  const base = 'http://127.0.0.1:' + server.address().port + '/v1/';
  const request = (path, body = {}, headers = {}) => localFetch(base + path, {method: 'POST',
    headers: {origin, Authorization: 'Bearer ' + code, 'Content-Type': 'application/json', ...headers},
    body: JSON.stringify(body)});
  const preflight = await localFetch(base + 'photos/describe', {method: 'OPTIONS',
    headers: {origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Authorization, Content-Type'}});
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  assert.equal((await request('photos/session', {}, {origin: 'https://unknown.example'})).status, 403);
  assert.equal((await request('photos/session', {}, {Authorization: 'Bearer incorrect'})).status, 401);
  assert.equal((await request('analyze')).status, 403);
  assert.equal((await request('photos/match', {query: 'wrong'})).status, 400);
  assert.equal((await request('photos/describe', {image_id: 'a', jpeg: 'https://example.com/image.jpg'})).status, 400);
  assert.equal((await request('photos/describe', {image_id: 'a', jpeg: '/9j/AAAA'})).status, 400);
  assert.deepEqual(await (await request('photos/session')).json(), {model: 'gpt-6.3-astra', effort: 'xhigh'});
  assert.equal(calls.length, 0);
  const jpeg = (await sharp({create: {width: 20, height: 20, channels: 3, background: '#13244c'}}).jpeg().toBuffer()).toString('base64');
  const res = await request('photos/describe', {image_id: 'photo-1', jpeg});
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  const doc = await res.json();
  assert.equal(doc.image_id, 'photo-1');
  const spec = {v: 2, mode: 'persistent'};
  const session = await request('photos/session', spec);
  assert.deepEqual(await session.json(), {...spec, model: 'gpt-6.3-astra'});
  assert.equal((await request('photos/session', {...spec, mode: 'unknown'})).status, 400);
  assert.equal((await request('photos/describe', {...spec, effort: 'xhigh', image_id: 'photo-2', jpeg})).status, 400);
  const large = (await sharp({create: {width: 3080, height: 1900, channels: 3, background: '#13244c'}})
    .withMetadata().jpeg().toBuffer()).toString('base64');
  const bg = await request('photos/describe', {...spec, image_id: 'photo-2', jpeg: large});
  assert.equal(bg.status, 202);
  const receipt = await bg.json();
  const first = calls.at(-1);
  assert.deepEqual(first.reasoning, {experimental: {persistent: {deadline: '24h'}}});
  assert.deepEqual(first.tools, [{type: 'clock'}]);
  assert.equal(first.model, 'gpt-6.3-astra');
  assert.equal(first.store, false);
  const image = first.input[0].content[1];
  assert.equal(image.detail, 'original');
  const meta = await sharp(Buffer.from(image.image_url.split(',')[1], 'base64')).metadata();
  assert.equal(meta.width, 2048);
  assert.equal(meta.exif, undefined);
  assert.equal(first.text.format.strict, true);
  const schema = first.text.format.schema;
  assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(deep).sort());
  assert.deepEqual(schema.required.sort(), Object.keys(deep).sort());
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.exhaustive_search_terms.minItems, 30);
  assert.equal(schema.properties.exhaustive_search_terms.maxItems, 50);
  assert.equal((await request('photos/result', receipt, {Authorization: 'Bearer invalid'})).status, 401);
  assert.equal((await request('photos/result', {ticket: 'a' + receipt.ticket})).status, 410);
  assert.equal((await request('photos/result', {id: 'resp_fixture'})).status, 400);
  assert.equal(polls, 0);
  const pending = await request('photos/result', receipt);
  assert.equal(pending.status, 202);
  assert.deepEqual(await pending.json(), receipt);
  assert.deepEqual(await (await request('photos/result', receipt)).json(), deep);
  assert.equal(polls, 2);
  assert.equal((await request('photos/result', receipt)).status, 422);
  assert.equal((await request('photos/result', receipt)).status, 422);
  const high = await request('photos/describe', {...spec, mode: 'xhigh', image_id: 'photo-2', jpeg});
  assert.equal(high.status, 202);
  assert.deepEqual(calls.at(-1).reasoning, {effort: 'xhigh'});
  assert.equal(calls.at(-1).tools, undefined);
  assert.equal((await request('photos/match', {...spec, query: 'ishall', descriptions: [
    {...deep, exhaustive_search_terms: deep.exhaustive_search_terms.slice(0, 29)},
  ]})).status, 400);
  const v3 = {v:3, mode:'persistent'};
  assert.deepEqual(await (await request('photos/session', v3)).json(), {...v3, model:'gpt-6.3-astra', rank_effort:'xhigh'});
  const described = await request('photos/describe', {...v3, image_id:broad.image_id, jpeg:large});
  assert.equal(described.status, 200);
  assert.deepEqual(await described.json(), broad);
  const describeCall = calls.at(-1), shape = describeCall.text.format.schema;
  assert.equal(describeCall.model, 'gpt-6.3-astra');
  assert.equal(describeCall.background, true);
  assert.equal(describeCall.store, false);
  assert.deepEqual(describeCall.reasoning, first.reasoning);
  assert.equal(describeCall.input[0].content[1].detail, 'original');
  assert.equal(describeCall.text.format.strict, true);
  assert.deepEqual(shape.required.sort(), Object.keys(broad).sort());
  assert.equal(shape.additionalProperties, false);
  assert.deepEqual(shape.properties.image_id.enum, [broad.image_id]);
  for(const [key,min,max] of [['everyday_user_phrasings_sv',10,15],['conceptual_associations_and_synonyms',40,60]]){
    assert.equal(shape.properties[key].minItems,min);
    assert.equal(shape.properties[key].maxItems,max);
  }
  assert.equal((await request('photos/rank',{})).status,400);
  assert.equal((await request('photos/rank',{...spec,query:'test',descriptions:[deep]})).status,400);
  assert.equal((await request('photos/match',{...v3,query:'test',descriptions:[broad]})).status,400);
  const search = query => request('photos/match', {query, descriptions: [doc]});
  const failed = await search('unavailable');
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), {code: 'AI_INCOMPLETE'});
  const query = 'ett gäng på isen, inte selfie';
  const interpretation = await request('photos/match',{...v3,query});
  assert.equal(interpretation.status,202);
  const searchTicket = await interpretation.json();
  assert.ok(!JSON.stringify(searchTicket).includes(query));
  const intentRequest = calls.at(-1);
  assert.deepEqual(JSON.parse(intentRequest.input), {query}, 'no library before intent interpretation');
  assert.deepEqual(intentRequest.reasoning,first.reasoning);
  assert.deepEqual(intentRequest.tools,first.tools);
  assert.equal(intentRequest.text.format.schema.properties.concepts.items.additionalProperties,false);
  const plan = await (await request('photos/result',searchTicket)).json();
  assert.deepEqual(plan.intent,intent);
  assert.deepEqual(await (await request('photos/result',searchTicket)).json(),plan);
  const final = {...v3,query,descriptions:[doc,deep,broad],...plan};
  const rank = (changes={},headers={}) => request('photos/rank',{...final,...changes},headers);
  const before = calls.length;
  assert.equal((await rank({},{Authorization:'Bearer invalid'})).status,401);
  assert.equal((await rank({query:'annan fråga'})).status,410);
  assert.equal((await rank({mode:'xhigh'})).status,410);
  assert.equal((await rank({intent:{...intent,excluded_terms:[]}})).status,410);
  assert.equal((await rank({descriptions:[{...broad,visible_text_ocr:24}]})).status,400);
  assert.equal((await rank({descriptions:[{...broad,localNote:'private'}]})).status,400);
  assert.equal((await rank({descriptions:Array.from({length:57},(_,i)=>({...broad,image_id:'b-'+i}))})).status,400);
  assert.equal(calls.length,before);
  const ranked = await rank();
  assert.equal(ranked.status,200);
  assert.deepEqual(await ranked.json(),[match]);
  const rankCall = calls.at(-1);
  assert.deepEqual(rankCall.reasoning,{effort:'xhigh'});
  assert.equal(rankCall.model,'gpt-6.3-astra');
  assert.equal(rankCall.tools,undefined);
  assert.deepEqual(JSON.parse(rankCall.input),{query,intent,descriptions:[doc,deep,broad]});
  assert.equal((await rank()).status,410);
  assert.equal((await request('photos/result',searchTicket)).status,410);
  assert.equal(calls.length,before+1);
  for (let i = 0; i < FREE_SEARCH_LIMIT - 1; i++) {
    const result = i === 0 ? await request('photos/match', {...spec, query: 'vintermatch', descriptions: [doc, deep]})
      : await search('vintermatch');
    assert.equal(result.status, 200);
    if (i === 0) {
      const body = calls.at(-1);
      assert.equal(body.background, true);
      assert.deepEqual(body.reasoning, first.reasoning);
      assert.deepEqual(body.tools, first.tools);
      assert.deepEqual(JSON.parse(body.input), {query: 'vintermatch', descriptions: [doc, deep]});
      assert.ok(!body.input.includes('base64'));
    }
    assert.deepEqual(await result.json(), [{image_id: 'photo-1', relevance_score: 97, match_reason_sv: 'hockeymatch på is'}]);
  }
  assert.equal((await search('vintermatch')).status, 402);
  assert.equal((await request('photos/match',{...v3,query})).status,402);
  assert.equal(calls.length, 6 + FREE_SEARCH_LIMIT);
});
