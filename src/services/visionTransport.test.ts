import test from 'node:test';
import assert from 'node:assert/strict';
import {visionFetch} from './visionTransport';

test('the vision SDK gets only local resources and cannot submit remote usage events',async()=>{
  const original=globalThis.fetch;
  let received=0;
  try{
    globalThis.fetch=async input=>{
      received++;
      assert.equal(String(input),'blob:local-model');
      return new Response('asset');
    };
    assert.equal(await (await visionFetch('blob:local-model')).text(),'asset');
    await assert.rejects(visionFetch('https://metrics.invalid/events',{method:'POST'}),TypeError);
    await assert.rejects(visionFetch(new URL('https://telemetry.invalid/')),TypeError);
    await assert.rejects(visionFetch(new Request('https://example.invalid/')),TypeError);
    await assert.rejects(visionFetch('blob:local-model',{method:'POST'}),TypeError);
    assert.equal(received,1);
  }finally{globalThis.fetch=original}
});
