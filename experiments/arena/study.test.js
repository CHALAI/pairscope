'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { run, settings, split, rawOdds, matchup } = require('./study.js');

function row(id, left, right, winner, prompt = id, group = 'Single') {
  return { id: 'hidden-' + id, prompt: 'cluster-' + prompt, left, right, winner, group };
}

function close(value, target) {
  assert.ok(Math.abs(value - target) < 1e-11, value + ' differs from ' + target);
}

const games = [
  row(1, 'a', 'b', 'left'), row(2, 'b', 'a', 'right'), row(3, 'b', 'a', 'tie'),
  row(4, 'a', 'c', 'left', 2), row(5, 'c', 'b', 'left'), row(6, 'a', 'c', 'tie'),
];
const config = { ...settings, models: 3, resamples: 0 };

test('withhold both orders and exclude every other vote with a held prompt', () => {
  const { train, held, purged } = split(games, 'a', 'b');
  assert.equal(purged, 1);
  assert.deepEqual(held, games.slice(0,3));
  assert.deepEqual(train, games.slice(4));
  assert.equal(rawOdds(train,'a'),1);
  close(rawOdds(train,'b'), 1/3);
  assert.throws(() => split(games,'a','d'),/missing/);
});

test('changing every held or purged outcome cannot alter any fold prediction', () => {
  const first = matchup(games,'a','b',config);
  const changed = games.map((r,i) => i < 4 ? { ...r, winner: 'right' } : r);
  const second = matchup(changed,'a','b',config);
  assert.deepEqual(first.predictions, second.predictions);
  assert.notEqual(first.observed, second.observed);
  close(first.observed, 5/6);
  close(first.predictions.pooled, .75);
  close(first.mse.pooled, 1/16);
  assert.ok(first.predictions.fitted > .5);
  const reversed = matchup(games,'b','a',config);
  close(first.observed + reversed.observed, 1);
  for (const key of Object.keys(first.predictions)) {
    close(first.predictions[key] + reversed.predictions[key],1);
    close(first.mse[key], reversed.mse[key]);
  }
});

test('different fold sizes distinguish vote and matchup errors, and output omits IDs', () => {
  const slate = [row(10,'x','y','tie'),row(11,'x','y','left'),
    row(12,'x','z','left'),row(13,'y','z','right')];
  const doubled = [...slate, ...slate.map((r,i) => row(20+i,r.left,r.right,r.winner,20+i,'Multi'))];
  const out = run(doubled,config);
  const { overall, single, multi, decisive } = out.analyses;
  assert.equal(overall.summary.used, 8);
  assert.equal(single.summary.used + multi.summary.used, overall.summary.used);
  assert.equal(decisive.summary.used, 6);
  close(out.validation.metrics.flat.voteMSE, 3/16);
  close(out.validation.metrics.flat.pairMAE, 1.25/3);
  close(out.validation.metrics.flat.pairMSE, .5625/3);
  assert.doesNotMatch(JSON.stringify(out),/hidden-|cluster-/);
});

test('reject an invalid cohort, a missing model or a disconnected refit', () => {
  assert.throws(() => run([row(1,'a','b','tie',1,'invalid')],config), /Single/);
  assert.throws(() => run(games,settings), /common model/);
  assert.throws(() => matchup(games.slice(0,5),'a','b',config), /common model/);
});
