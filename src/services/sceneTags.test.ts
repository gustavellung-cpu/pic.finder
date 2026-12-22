import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneTags} from './sceneTags';

test('high-confidence scene clues and matching objects add searchable detail',()=>{
  assert.deepEqual(sceneTags([{categoryName:'alp',score:.64,index:970},{categoryName:'valley',score:.19,index:979}],[]),['berg','fjäll','dalgång']);
  assert.ok(sceneTags([{categoryName:'golden retriever',score:.91,index:207}],['hund']).includes('golden retriever'));
  assert.ok(sceneTags([{categoryName:'notebook',score:.35,index:681}],['dator']).includes('skärm'));
  assert.deepEqual(sceneTags([{categoryName:'notebook',score:.35,index:681}],[]),[]);
  assert.deepEqual(sceneTags([{categoryName:'orange',score:.1,index:950}],[]),[]);
  assert.deepEqual(sceneTags([],['person']),[]);
});

test('sports equipment needs matching context and does not imply a ball',()=>{
  const clue=(categoryName:string,score=.78)=>[{categoryName,score,index:0}];
  assert.deepEqual(sceneTags(clue('football helmet'),['person']),['hjälm']);
  assert.deepEqual(sceneTags(clue('rugby ball'),['person','frisbee']),[]);
  assert.ok(sceneTags(clue('racket'),['person','boll']).includes('tennisracket'));
  assert.deepEqual(sceneTags(clue('racket'),['person']),[]);
  assert.ok(sceneTags(clue('ski',.35),['person'],['skis']).includes('skidor'));
  assert.deepEqual(sceneTags(clue('ski',.35),['person'],['skis','snowboard']),[]);
});
