import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import express from 'express';
import sharp from 'sharp';
import {FREE_SEARCH_LIMIT} from '../../src/services/subscription.ts';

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
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = JSON.parse(opts.body);
    calls.push(body);
    const isSearch = typeof body.input === 'string';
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
  const search = query => request('photos/match', {query, descriptions: [doc]});
  const failed = await search('unavailable');
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), {code: 'AI_INCOMPLETE'});
  for (let i = 0; i < FREE_SEARCH_LIMIT; i++) {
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
  assert.equal(calls.length, 4 + FREE_SEARCH_LIMIT);
});
