import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {normalizeOpenAIKey, OpenAIClient, VISION_MODEL, EMBEDDING_MODEL, indexEffort, searchEffort, strictSchema} from './openai.ts';

test('strict mode covers nested arrays and objects',()=>{
  const result=strictSchema({type:'array',items:{type:'object',properties:{title:{type:'string'}}}});
  assert.equal(result.items?.additionalProperties,false);
  assert.deepEqual(result.items?.required,['title']);
});

test('Responses uses resized JPEG, no storage and strict schema',async t=>{
  const data=(await sharp({create:{width:1600,height:800,channels:3,background:'blue'}}).png().toBuffer()).toString('base64');
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body=JSON.parse(String(init.body));
    assert.equal(body.model,'gpt-6.3-astra');
    assert.equal(body.reasoning.effort,'xhigh');
    assert.equal(indexEffort,'xhigh');
    assert.equal(searchEffort,'xhigh');
    assert.equal(body.text.format.strict,true);
    assert.equal(body.store,false);
    const img=await sharp(Buffer.from(body.input[0].content[0].image_url.split(',')[1],'base64')).metadata();
    assert.equal(img.width,768);
    assert.equal(img.height,384);
    assert.equal(img.exif,undefined);
    return Response.json({status:'completed',output:[{type:'reasoning'},{content:[{type:'output_text',text:'{}'}]}]});
  });
  const result=await new OpenAIClient('mock').respond({model:VISION_MODEL,contents:[{role:'user',parts:[{inlineData:{data,mimeType:'image/png'}}]}],config:{responseSchema:{type:'object',properties:{}}}});
  assert.equal(result.text,'{}');
});

test('embeddings receive only text at the selected dimension',async t=>{
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    assert.equal(url,'https://api.openai.com/v1/embeddings');
    assert.deepEqual(JSON.parse(String(init.body)),{model:'text-embedding-3-large',input:'blå bil',dimensions:768});
    return Response.json({data:[{embedding:[1,2]}]});
  });
  const res=await new OpenAIClient('mock').embed({model:EMBEDDING_MODEL,contents:'blå bil',config:{outputDimensionality:768}});
  assert.deepEqual(res.embeddings[0].values,[1,2]);
});

test('never echo provider error body',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('private',{status:401}));
  await assert.rejects(new OpenAIClient('mock').respond({model:VISION_MODEL,contents:'test',config:{}}),{message:'OpenAI HTTP 401'});
});

test('clean common pasted OpenAI configurations without changing raw values',()=>{
  assert.equal(normalizeOpenAIKey('  OPENAI_API_KEY="fixture"  '),'fixture');
  assert.equal(normalizeOpenAIKey('Authorization: Bearer fixture'),'fixture');
  assert.equal(normalizeOpenAIKey('fixture'),'fixture');
  assert.equal(normalizeOpenAIKey('a\nb'),'');
});

test('a depleted provider quota is not retried and does not expose upstream messages',async t=>{
  const {classifyOpenAIError,withExponentialBackoff}=await import('./src/services/apiCore.ts');
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{
    calls++;
    return Response.json({error:{code:'insufficient_quota',message:'private upstream details'}},{status:429});
  });
  const ai=new OpenAIClient('mock');
  await assert.rejects(withExponentialBackoff(()=>ai.embed({model:EMBEDDING_MODEL,contents:'test',config:{outputDimensionality:768}}),2,1),
    (err:Error)=>{
      const result=classifyOpenAIError(err);
      assert.equal(result.code,'OPENAI_QUOTA');
      assert.equal(result.retryable,false);
      assert.doesNotMatch(err.message+result.message,/private upstream/);
      return true;
    });
  assert.equal(calls,1);
});
