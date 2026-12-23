'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluate, reserve } = require('../src/holdout.js');
const { run } = require('../scripts/validate.js');
const { join } = require('node:path');

const vote = (id, winner='left', left='A', right='B', prompt=id) => ({id,winner,left,right,prompt});
const train = [vote('t1'),vote('t2','tie'),vote('t3','right','B','A')];
const trial = [vote('private-holdout-ballot-1'),vote('v2','left','B','A'),vote('v3','both_bad')];
const example = join(__dirname, '../examples/ranking.jsonl');

test('score held-out ballots on a consistent side with smoothed baselines', () => {
  const r = evaluate(train,trial);
  const pair = r.pairs[0];
  assert.equal(pair.expected.direct, .7);
  assert.equal(pair.actual, .5);
  assert.equal(r.mse.flat, 1/6);
  assert.ok(Math.abs(r.mse.direct - (.09 + .49 + .04)/3) < 1e-12);
  assert.ok(Math.abs(pair.expected.pooled - 49/58) < 1e-12);
  const flipped = trial.map(r => ({...r,left:r.right,right:r.left,winner:r.winner==='left'?'right':r.winner}));
  assert.deepEqual(evaluate(train,flipped),r);
  assert.ok(!JSON.stringify(r).includes('private-holdout-ballot-1'));
});

test('repeat clusters, unseen opponents and disconnected components are accounted for once', () => {
  const r = evaluate([...train,vote('t4','left','C','D')], [
    ...trial, vote('x1','right','C','A'), vote('x2','left','E','A'),
    vote('x3','tie','B','E','t1')
  ], {ties:'decisive'});
  assert.deepEqual(r.holdout.excluded,{repeatedPrompt:1,tiePolicy:1,unseenModel:1,disconnected:1});
  assert.equal(r.holdout.scored,2);
  assert.equal(r.training.used,3);
  assert.equal(r.pairs[0].expected.direct,.75);
  assert.throws(()=>evaluate(train,[vote('t1')]),/repeat/);
  assert.throws(()=>evaluate(train,[vote('x','left','U','B')]),/No eligible/);
  assert.throws(()=>evaluate(train,trial,{resamples:1.5}),/resamples/);
});

test('connected indirect predictions remain testable without a direct training edge', () => {
  const r = evaluate([...train,vote('t4','left','B','C')],[vote('x','left','A','C')]);
  assert.equal(r.pairs[0].train,0);
  assert.ok(r.pairs[0].expected.ranking>.5);
  assert.equal(r.pairs[0].expected.direct,.5);
  assert.equal(r.rankingMinus.direct.interval,null);
});

test('cluster draws preserve repeated votes and use ballot denominators', () => {
  const rows = [vote('x'),vote('y','right'),vote('z','left','A','B','x')];
  const r = evaluate(train,rows,{resamples:200});
  assert.equal(r.holdout.prompts,2);
  const p = r.pairs[0].expected.ranking;
  const diff = r.rankingMinus.flat;
  assert.ok(Math.abs(diff.delta - ((2*(1-p)**2 + p*p)/3 - .25)) < 1e-12);
  assert.ok(Math.abs(diff.interval[0] - ((1-p)**2 - .25)) < 1e-12);
  assert.ok(Math.abs(diff.interval[1] - (p*p - .25)) < 1e-12);
  assert.equal(evaluate(train,rows,{resamples:0}).rankingMinus.flat.interval,null);
});

test('reserve reproducibly from all prompts regardless of outcome or row order', () => {
  const rows = Array.from({length:50},(_,i)=>vote(String(i),'left','A','B',String(i%25)));
  const a = reserve(rows,.2);
  const b = reserve(rows.reverse().map(r=>({...r,winner:'tie'})),.2);
  assert.equal(a.test.length,10);
  assert.deepEqual(new Set(a.test.map(r=>r.id)),new Set(b.test.map(r=>r.id)));
  assert.ok(!a.train.some(x=>a.test.some(y=>x.prompt===y.prompt)));
  assert.throws(()=>reserve(train,0),/fraction/);
  assert.throws(()=>reserve([train[0]],.25),/two distinct/);
  const r = run([example,'--fraction','.2','--resamples','50']);
  assert.equal(r.holdout.prompts,36);
  assert.equal(r.settings.reservedFraction,.2);
  assert.equal(r.holdout.excluded.repeatedPrompt,0);
  assert.throws(()=>run([example,example,'--fraction','.2']),/one input/);
  assert.throws(()=>run([example,'--fraction','-1']),/decimal/);
  assert.throws(()=>run([example,'--seed','3','--seed','3']),/repeated/);
});

test('portable validation report escapes model names and omits prompt and ballot IDs', () => {
  const {render} = require('../src/holdout-view.js');
  const edit = rows => rows.map(v=>({...v,left:v.left==='A'?'<img>A&':v.left,right:v.right==='A'?'<img>A&':v.right}));
  const out = render(evaluate(edit(train),edit(trial),{resamples:0}));
  assert.match(out,/&lt;img&gt;A&amp;/);
  assert.match(out,/Interval unavailable/);
  assert.doesNotMatch(out,/<img|<script|private-holdout/);
  const {execFileSync} = require('node:child_process');
  const page = execFileSync(process.execPath, [join(__dirname,'../scripts/validate.js'), example,'--fraction','0.2','--html'],{encoding:'utf8'});
  assert.equal(page,render(run([example,'--fraction','0.2'])));
});
