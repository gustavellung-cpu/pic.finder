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
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.startsWith('https://api.openai.com/v1/models/')) return Response.json({});
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = JSON.parse(opts.body);
    calls.push(body);
    const isSearch = typeof body.input === 'string';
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
  const search = query => request('photos/match', {query, descriptions: [doc]});
  const failed = await search('unavailable');
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), {code: 'AI_INCOMPLETE'});
  for (let i = 0; i < FREE_SEARCH_LIMIT; i++) {
    const result = await search('vintermatch');
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), [{image_id: 'photo-1', relevance_score: 97, match_reason_sv: 'hockeymatch på is'}]);
  }
  assert.equal((await search('vintermatch')).status, 402);
  assert.equal(calls.length, 2 + FREE_SEARCH_LIMIT);
});
