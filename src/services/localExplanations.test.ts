import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {localExplanations} from './localExplanations';
import type {IndexedAsset,DetectedObject} from './picfinderEngine';

function asset(localIdentifier:string,...objects:DetectedObject[]): IndexedAsset {
  return {localIdentifier,title:'Privat filnamn',status:'indexed',imageUrl:'',creationDate:'2024-06-03T12:00Z',modificationDate:'',
    analysis:{objects,description:'',mediaType:'photo',tags:[],relations:[],scene:[]}};
}

test('Local match labels give the grounded count and object and keep the cutoff separate',()=>{
  const bus=asset('A',{name:'person',count:2},{name:'person',count:2,attributes:['delvis']},{name:'buss',attributes:['blå']});
  const dog=asset('B',{name:'hund'});
  const both=[bus,dog];
  assert.deepEqual([...localExplanations('gänget vid den blå bussen',both)],
    [['A','4 personer, 2 syns delvis · Blå buss']]);
  assert.equal(localExplanations('två delvis synliga personer',both).get('A'),'4 personer, 2 syns delvis');
  assert.equal(localExplanations('tre personer',both).size,0);
  assert.deepEqual([...localExplanations('vovven eller bussen',both)],[['A','Buss'],['B','Hund']]);
  assert.equal(localExplanations('juni 2024',[bus]).get('A')?.includes('2024'),true);
  assert.equal(localExplanations('ett gäng',[{...bus,analysis:{...bus.analysis!,uncertainPeople:true}}]).get('A'),
    'Minst 4 personer, 2 syns delvis');
  assert.equal(localExplanations('fem personer',[{...bus,describedPeople:{total:5,partial:1}}]).get('A'),
    '5 personer, 1 syns delvis');
});

test('Local gallery labels never quote private fields or misreport a corrected count',()=>{
  const photo={...asset('C',{name:'person',count:1}),ocrText:'Blåbär 584027',searchNotes:'fyra personer\nPrivat smeknamn'};
  for(const q of ['584027','"Blåbär 584027"','smeknamn','privat','fyra personer']){
    const label=localExplanations(q,[photo]).get('C');
    assert.ok(label,q);
    assert.doesNotMatch(label,/584027|blåbär|smeknamn|privat|filnamn|1 person/iu);
  }
  assert.equal(localExplanations('',[photo]).size,0);
  assert.equal(localExplanations('hund',[]).size,0);
});
