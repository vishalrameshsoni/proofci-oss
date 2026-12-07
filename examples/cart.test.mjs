import test from 'node:test';
import assert from 'node:assert/strict';
const total = items => items.reduce((sum,item)=>sum+item,0);
test('empty cart totals zero',()=>assert.equal(total([]),0));
test('two items sum correctly',()=>assert.equal(total([5,7]),12));
