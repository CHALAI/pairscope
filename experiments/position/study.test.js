'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {credit,ballots,paired,influence} = require('./study.js');
const result = require('./results.json');

function row(key, turn, first, second) {
  return {key,unit:key[0],turn,a:key[1],b:'base',first,second};
}

test('the second game is presented in reverse, while the winner identifies a model',()=>{
  const bothFirst=row('1c',1,'model_1','model_2');
  const bothSecond=row('1c',2,'model_2','model_1');
  const stable=row('2c',1,'model_1','model_1');
  assert.deepEqual([bothFirst,bothSecond,stable].map(credit),[1,0,.5]);
  assert.deepEqual(ballots([bothFirst,bothSecond,stable]).map(v=>v.winner),
    ['left','left','right','right','left','right']);
  assert.equal(credit(row('1c',1,'tie','model_2')),.75);
});

test('the paired comparison keeps whole question blocks and discards incomplete pairs',()=>{
  const rows=[row('1a',1,'model_1','model_2'),row('1a',2,'model_1','model_1'),
    row('1b',1,'tie','tie'),row('1b',2,'model_2','model_1'),
    row('2b',1,'model_2','model_1'),row('2b',2,'model_1','model_2'),
    row('3a',1,'tie','tie')];
  const actual=paired(rows);
  assert.deepEqual(actual,{cells:3,questions:2,delta:0,interval:[-1,.5]});
  assert.deepEqual(paired(rows.reverse()),actual);
  assert.deepEqual(influence(rows,'unit'),{groups:2,min:-1,max:.5});
});

test('accounting of all stored games, matched cells and uncertainty',()=>{
  const [a,b]=result.turns.map(t=>t.matched);
  assert.equal(a.cells+b.cells+result.errors,result.rows);
  assert.equal(result.difference.cells+result.errors,2400);
  assert.equal(result.withoutAmbiguous.cells+result.ambiguous,result.difference.cells);
  for (const r of [a,b]) {
    const s=r.single;
    assert.equal(s.cells,r.cells);
    assert.equal(s.sameModel+s.bothSplit+s.oneSplit+s.bothLeft+s.bothRight,r.cells);
    assert.equal(r.used,r.cells*2);
    assert.equal(r.validDraws,result.fit.resamples);
    assert.equal(r.prompts,80);
    const tiedQuarterCredits=r.leftShare*r.cells*4-4*s.bothLeft-2*(s.sameModel+s.bothSplit);
    const leftWithTie=(tiedQuarterCredits-s.oneSplit)/2;
    assert.ok(Math.abs(leftWithTie-Math.round(leftWithTie))<1e-9);
    assert.ok(leftWithTie>=0 && leftWithTie<=s.oneSplit);
    assert.ok(r.leftShareInterval[0]<r.leftShare&&r.leftShare<r.leftShareInterval[1]);
  }
});
