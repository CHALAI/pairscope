const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const arena = require('../src/arena.js');
const example = require('../src/arena-demo.js');
const { build } = require('../scripts/build.js');

test('the browser example and downloadable research fixture match byte for byte', () => {
  const text = readFileSync(join(__dirname, '../examples/ranking.jsonl'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(example(), text);
  const rows = arena.parse(text);
  const fit = arena.analyze(rows);
  assert.equal(fit.models.length, 6);
  assert.equal(fit.summary.prompts, 180);
  assert.equal(fit.summary.rows, 540);
  assert.equal(fit.models[0].model, 'Aster');
  const matchup = fit.pairs.find(p => p.a === 'Aster' && p.b === 'Orchid');
  assert.deepEqual([matchup.aWins, matchup.bWins, matchup.ties, matchup.bothBad], [15,12,0,1]);
  assert.ok(matchup.interval[0] < .5 && matchup.interval[1] > .5);
  for (const [group, leader] of [['Code','Orchid'],['Writing','Aster'],['Reasoning','Vela']]) {
    const subset = arena.analyze(rows.filter(r => r.group === group), {resamples:0});
    assert.equal(subset.summary.prompts, 60);
    assert.equal(subset.models[0].model, leader);
  }
});

test('portable workspace loads a self-contained worker, unique controls and matching DOM references', () => {
  const page = build();
  assert.ok(page.includes('worker-src blob:'));
  assert.ok(page.includes("connect-src 'none'"));
  const ids = [...page.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  const script = readFileSync(join(__dirname, '../src/arena-view.js'), 'utf8');
  for (const [, id] of script.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.includes(id), id);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|localStorage|sessionStorage/);
});
