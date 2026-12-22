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
