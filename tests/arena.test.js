'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const arena = require('../src/arena.js');
const { load } = require('../scripts/rank.js');

function vote(i, left = 'A', right = 'B', winner = 'left') {
  return { id: 'sensitive-id-' + i, prompt: 'sensitive-question-' + i, left, right,
    winner, group: 'sensitive-group' };
}
const encode = rows => rows.map(r => JSON.stringify(r)).join('\n');

test('parse flat UTF-8 records, reject ambiguous labels and duplicate keys', () => {
  const valid = [vote(1,'__proto__','constructor'),vote(2,'季节: "👋"','M\\x')];
  assert.deepEqual(arena.parse('\ufeff' + encode(valid) + '\r\n\r\n'), valid);
  assert.throws(() => arena.parse(encode([vote(1),vote(1)])), /repeats/);
  assert.throws(() => arena.parse('{"id":"a","\\u0069d":"b"}'), /Duplicate/);
  assert.throws(() => arena.parse(encode([vote(1)]) + '\n\n{"secret":}'), /line 3/);
  assert.throws(() => arena.parse(' '), /comparison/);
  const bad = [null, [], { secret: 'raw answer' }, { prompt: 5 }, { prompt: 'C\tD' },
    { id: ' ' }, { left: 'A ' }, { left: 'B' }, { right: '' }, { group: null }, { winner: 'skip' },
    { group: 'g'.repeat(129) }, { right: '\uD800' }];
  for (const fields of bad) {
    const rows = [fields && !Array.isArray(fields) ? { ...vote(1), ...fields } : fields];
    assert.throws(() => arena.parse(encode(rows)), /Comparison 1/);
    assert.throws(() => arena.analyze(rows), /Comparison 1/);
  }
  assert.throws(() => arena.analyze(Array.from({ length: 50 }, (_, i) => vote(i, 'm' + i))), /50 models/);
  assert.throws(() => arena.analyze(new Array(200001)), /200,000/);
  for (const opt of [{ seed: 0 }, { seed: 2147483647 }, { seed: '900' }, { resamples: -1 },
    { resamples: 10001 }, { resamples: 0.25 }, { ties: 'ignore' }, { typo: 'xx' }])
    assert.throws(() => arena.analyze(valid, opt));
});

test('all ties and all excluded outcomes keep their provenance without inventing ranks', () => {
  const rows = [vote(1, 'A', 'B', 'tie'), vote(2, 'B', 'C', 'both_bad')];
  const half = arena.analyze(rows, { resamples: 0 });
  assert.equal(half.summary.leftShare, null);
  for (const m of half.models) assert.deepEqual([m.rank, m.score, m.interval], [1,0,null]);
  assert.ok(half.pairs.every(p => p.probability === .5));
  const dropped = arena.analyze(rows, { ties: 'drop_bad' });
  assert.deepEqual(dropped.components.map(c => c.models), [['A','B'],['C']]);
  assert.equal(dropped.pairs.length, 1);
  assert.equal(dropped.excludedPairs[0].bothBad, 1);
  assert.equal(dropped.models[2].rank, null);
  const none = arena.analyze(rows, { ties: 'decisive' });
  assert.deepEqual(none.pairs, []);
  assert.equal(none.excludedPairs.length, 2);
  assert.equal(none.summary.prompts, 0);
  assert.equal(none.summary.used, 0);
  assert.equal(none.summary.rows, 2);
  assert.ok(none.models.every(m => m.rank === null && m.interval === null && m.score === null));
  assert.ok(none.warnings.some(v => v.includes('unranked')));
});

test('indirect pairs, disconnected graphs, ties and competition ranks', () => {
  const rows = [vote(1,'C','B'), vote(2,'A','B'), vote(3,'D','E','tie'), vote(4,'D','E','tie')];
  const out = arena.analyze(rows, { resamples: 500 });
  assert.deepEqual(out.models.map(m => [m.model,m.rank]), [['A',1],['C',1],['B',3],['D',1],['E',1]]);
  assert.deepEqual(out.pairs.map(p => p.a+p.b), ['AB','AC','BC','DE']);
  assert.equal(out.pairs[1].used, 0);
  assert.ok(Math.abs(out.pairs[1].probability - .5) < 1e-12);
  assert.equal(out.models[0].interval, null);
  assert.equal(out.pairs[0].interval, null);
  assert.ok(out.components[0].disconnectedDraws > 200);
  assert.equal(out.components[0].validDraws + out.components[0].disconnectedDraws, 500);
  assert.deepEqual(out.pairs[3].interval, [.5,.5]);
  const single = arena.analyze([rows[0]]);
  assert.equal(single.models[0].rankInterval, null);
  assert.equal(single.components[0].validDraws, 0);
  assert.ok(single.warnings.some(w => w.includes('penalty')));
  assert.ok(single.warnings.some(w => w.includes('Position')));
});

test('only retained comparisons count toward the fit, all count toward observed side and vote totals', () => {
  const rows = [vote(1),vote(2,'B','A','right'),vote(3,'B','A','tie'),vote(4,'A','B','both_bad')];
  for (const [ties,count] of [['half',4],['drop_bad',3],['decisive',2]]) {
    const report = arena.analyze(rows, { ties, resamples: 0 });
    const a = report.models[0];
    assert.equal(a.model, 'A');
    assert.deepEqual([a.left,a.right,a.wins,a.losses,a.ties,a.bothBad],[2,2,2,0,1,1]);
    assert.equal(report.summary.leftShare, .5);
    assert.equal(report.summary.used, count);
    assert.equal(report.pairs[0].used, count);
    assert.equal(a.played, 4);
    assert.equal(a.prompts, count);
    assert.equal(a.used, count);
    assert.equal(report.components[0].prompts, count);
    assert.deepEqual([report.pairs[0].aWins,report.pairs[0].bWins], [2,0]);
    assert.ok(!JSON.stringify(report).includes('sensitive'));
  }
});

test('reproducibility across row order, different seeds and the worker entry point', () => {
  const rows = Array.from({ length: 170 }, (_,i) =>
    vote(i, 'A', i%2 ? 'B':'C', ['left','right','right'][i%3]));
  const options = { resamples: 241, seed: 209 };
  const out = arena.analyze(rows, options);
  assert.deepEqual(arena.analyze([...rows].reverse(), options), out);
  const second = arena.analyze(rows, { ...options, seed: 210 });
  assert.equal(second.models[0].score, out.models[0].score);
  assert.notDeepEqual(second.models.map(m => m.interval), out.models.map(m => m.interval));
  const messages = [], self = { postMessage: value => messages.push(value) };
  // Run only this checkout's fixed worker source. Input data is passed separately.
  Function('self', arena.workerSource())(self);
  self.onmessage({ data: { text: encode(rows) } });
  self.onmessage({ data: { rows: messages[0].rows, options } });
  self.onmessage({ data: { text: 'not valid JSON' } });
  assert.deepEqual(messages[0].rows, rows);
  assert.deepEqual(messages[1].result, out);
  assert.match(messages[2].error, /line 1/);
});

test('rank CLI validates the entire file before selection or output', t => {
  const folder = mkdtempSync(join(tmpdir(), 'pair-ranking-'));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  const path = join(folder, 'example.jsonl');
  const rows = [vote(1),vote(2),{ ...vote(3), group: 'other' }];
  delete rows[2].group;
  writeFileSync(path, encode(rows));
  const ungrouped = load([path,'--ungrouped']);
  assert.deepEqual(ungrouped.source, { type: 'jsonl', group: null });
  assert.equal(ungrouped.summary.rows, 1);
  assert.deepEqual(load([path]).source, { type: 'jsonl' });
  const input = [path, '--group', 'sensitive-group', '--resamples', '54', '--seed','101','--ties','decisive'];
  const expected = arena.analyze(rows.slice(0,2), { resamples: 54, seed: 101, ties: 'decisive' });
  expected.source = { type: 'jsonl', group: 'sensitive-group' };
  assert.deepEqual(load(input), expected);
  assert.throws(() => load([...input, '--ungrouped']), /either/);
  const run = () => spawnSync(process.execPath, [join(__dirname, '../scripts/rank.js'), ...input], { encoding:'utf8' });
  const ok = run();
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), expected);
  for (const args of [[],[folder],[path, path],[path,'--seed','5','--seed','6'],[path,'--ties'],
    [path,'--group','no'],[path,'--seed','1e4'],[path,'--other','value']])
    assert.throws(() => load(args));
  writeFileSync(path, encode([...rows, { ...vote(99), group: 'unused', model_text: 'secret' }]));
  const failed = run();
  assert.notEqual(failed.status, 0);
  assert.equal(failed.stdout, '');
  assert.match(failed.stderr, /unsupported/);
  assert.ok(!failed.stderr.includes('secret'));
  writeFileSync(path, Buffer.from([0xff]));
  assert.throws(() => load(input));
});
