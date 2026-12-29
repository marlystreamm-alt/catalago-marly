import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateComplete} from "../src/lib/stock/duplicate.ts";
const original={id:'old',businessId:null,stockKind:'complete',platform:'Prime Video',username:'fixture@example.test'};
test('blocks only the same complete account in the same platform and business',()=>{
  assert.equal(duplicateComplete([original],{...original,id:'',username:' FIXTURE@example.test ',platform:'Prime Video '}),original);
  assert.equal(duplicateComplete([original],{...original,id:'',platform:'Crunchyroll'}),undefined);
  assert.equal(duplicateComplete([original],{...original,id:'',businessId:'another'}),undefined);
  assert.equal(duplicateComplete([original],original),undefined);
});
test('profiles sharing a login can be added again after deletion and do not reserve complete accounts',()=>{
  const profile={...original,id:'profile',stockKind:'profile'};
  assert.equal(duplicateComplete([original],profile),undefined);
  assert.equal(duplicateComplete([profile],{...original,id:''}),undefined);
  assert.equal(duplicateComplete([],{...original,id:''}),undefined);
});
