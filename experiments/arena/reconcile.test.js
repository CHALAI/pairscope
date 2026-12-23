'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { settings } = require('./study.js');
const { draw } = require('./figure.js');
const source = require('./selection.json');
const results = require('./results.json');
const { analyses, validation } = results;

function close(x,y) {
  assert.ok(Math.abs(x-y) < 1e-10, x + ' differs from ' + y);
}
const total = values => values.reduce((s,x) => s+x,0);

test('the four fitted graphs share the full exposure-selected model set', () => {
  const { overall, single, multi, decisive } = analyses;
  assert.deepEqual(settings, results.settings);
  assert.ok(Math.min(...Object.values(source.appearances)) > source.nextCount);
  assert.equal(overall.summary.used, source.retained);
  assert.equal(overall.summary.prompts, source.clusters);
  assert.equal(single.summary.used, source.groups.Single);
  assert.equal(multi.summary.used, source.groups.Multi);
  assert.equal(single.summary.used + multi.summary.used, source.retained);
  assert.equal(decisive.summary.used, source.retained - overall.summary.ties);
  for (const out of Object.values(analyses)) {
    assert.deepEqual(out.models.map(m => m.model).sort(), Object.keys(source.appearances).sort());
    assert.equal(out.components.length,1);
    assert.equal(out.components[0].validDraws + out.components[0].disconnectedDraws, settings.resamples);
    close(total(out.models.map(m => m.score)),0);
    assert.equal(total(out.models.map(m => m.used)), 2*out.summary.used);
    for (const p of out.pairs) {
      const score = name => out.models.find(m => m.model === name).score;
      close(p.probability, 1 / (1 + 10**((score(p.b) - score(p.a))/400)));
    }
  }
});

test('reconstruct all held errors independently from direct tally counts', () => {
  const { folds, metrics } = validation;
  assert.equal(folds.length,source.matchups);
  assert.equal(Math.min(...folds.map(f => f.held)),source.smallestObservedPair);
  assert.equal(total(folds.map(f => f.held)),source.retained);
  for (const [strategy, summary] of Object.entries(metrics)) {
    let squared = 0, abs = 0, shareSquared = 0;
    for (const f of folds) {
      const p = analyses.overall.pairs.find(p => p.a === f.a && p.b === f.b);
      assert.equal(f.held, p.played);
      assert.equal(f.held + f.purged + f.train, source.retained);
      const estimate = f.predictions[strategy];
      const loss = p.aWins * (1-estimate)**2 + p.bWins * estimate**2 + p.ties * (0.5-estimate)**2;
      close(f.observed, (p.aWins + p.ties/2) / f.held);
      close(loss / f.held, f.mse[strategy]);
      squared += loss;
      abs += Math.abs(estimate - f.observed);
      shareSquared += (estimate - f.observed)**2;
    }
    close(summary.voteMSE, squared/source.retained);
    close(summary.pairMSE, shareSquared/folds.length);
    close(summary.pairMAE, abs/folds.length);
  }
});

test('the published graphic renders the released aggregate results', () => {
  assert.equal(draw(results), readFileSync(__dirname + '/ranking.svg', 'utf8'));
});

test('the reader shows each vote orientation, tie denominator and held-out prediction', () => {
  const { comparison,build } = require('./explore.js');
  for (const [group,analysis] of Object.entries(analyses)) {
    for (const { a,b,used } of analysis.pairs) {
      const first = comparison(results,group,a,b);
      const reversed = comparison(results,group,b,a);
      close(first.estimate + reversed.estimate,1);
      close(first.interval[0] + reversed.interval[1],1);
      assert.equal(first.wins,reversed.losses);
      assert.equal(first.wins+first.losses+first.ties-first.dropped, used);
      if (used) close(first.observed+reversed.observed,1);
      if (group === 'overall') {
        close(first.validation.fitted + reversed.validation.fitted,1);
        close(first.validation.pooled + reversed.validation.pooled,1);
        assert.equal(first.count + first.validation.train + first.validation.purged, source.retained);
      } else assert.equal(first.validation,undefined);
    }
  }
  const html = build(results);
  const data = html.match(/id="aggregate" type="application\/json">(.*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(data),results);
  assert.doesNotMatch(html,/<script[^>]*\bsrc=/i);
});
