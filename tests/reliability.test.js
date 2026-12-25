'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const R = require('../src/reliability.js');
const { analyzeOrder } = require('../src/order.js');
const { load } = require('../scripts/reliability.js');

const pair = { id: 'p', prompt: 'Private question?', prompt_version: 'q1', model_a: 'A', model_b: 'B',
  answer_a: 'Private response 1', answer_b: 'Private response 22', answer_a_version: 'a1', answer_b_version: 'b1' };
const judge = { judge: 'Sam', judge_version: '2026', rubric_version: 'grade-1' };
const run = (rows, budget = 0) => R.analyze(rows, { budget, resamples: 0 });
const quartet = (id = 'p', pick = 'left') => R.template([{ ...pair, id }], judge)
  .map((r, i) => ({ ...r, id: id + '-' + i, winner: pick }))
  .sort((x, y) => x.left.localeCompare(y.left));
const use = (r, winner) => ({ ...r, winner });

test('the two complete four-vote factorial examples give identical position reports but different excess', () => {
  // Mirror orders.py. Its Cartesian product enumerates x,y,a,b and then
  // reveals x,y,x,y or x,y,a,b in alternating display order.
  const legacy = [];
  for (const kind of ['repeatable', 'variable']) {
    const rows = R.demo(kind), oldRows = [];
    let i = 0;
    for (const x of 'AB') for (const y of 'AB') for (const a of 'AB') for (const b of 'AB') {
      const wins = kind === 'repeatable' ? [x, y, x, y] : [x, y, a, b];
      for (const [j, winner] of wins.entries()) {
        const left = 'ABAB'[j], right = 'BABA'[j];
        oldRows.push({ id: i + '-' + j, prompt: 'q' + i, left, right, winner: left === winner ? 'left' : 'right' });
      }
      i++;
    }
    assert.deepEqual(rows.map(({ id, prompt, left, right, winner }) => ({ id, prompt, left, right, winner })), oldRows);
    assert.throws(() => run(oldRows), /judge/);
    legacy.push(analyzeOrder(oldRows, { resamples: 0 }));
    const s = R.analyze(rows).summary;
    assert.deepEqual([s.matchedPrompts, s.matchedCells, s.leftShare], [16, 16, .5]);
    assert.deepEqual([s.same, s.swapped, s.extra], kind === 'repeatable' ? [0, .5, .5] : [.5, .5, 0]);
    assert.deepEqual(s.extraInterval, kind === 'repeatable' ? [.25, .75] : [-.21875, .21875]);
    assert.deepEqual(R.analyze([...rows].reverse()), R.analyze(rows));
  }
  assert.deepEqual(...legacy);
});

test('no inferred matches across prompt content, model responses, rubric, or judge changes', () => {
  const rows = quartet();
  assert.equal(run(rows).summary.matchedCells, 1);
  for (const key of ['prompt', 'prompt_text', 'prompt_version', 'answer_left', 'answer_right',
    'answer_left_version', 'answer_right_version', 'judge', 'judge_version', 'rubric_version', 'left', 'right']) {
    const changed = rows.map((r, i) => i < 2 ? r : { ...r, [key]: r[key] + '2' });
    const out = run(changed);
    assert.equal(out.cases.length, 2, key);
    assert.equal(out.summary.matchedCells, 0);
    assert.equal(out.summary.extra, null);
    assert.equal(out.summary.betweenJudges, null);
  }
  const changed = rows.map((r, i) => i ? r : { ...r, answer_left: r.answer_left + ' ' });
  assert.equal(run(changed).summary.sparseCells, 2);
  const other = rows.map(r => ({ ...r, id: 'z' + r.id, judge: 'Riley', winner: 'right' }));
  const out = run(rows.concat(other));
  assert.deepEqual([out.summary.sharedPrompts, out.summary.sharedPairs, out.summary.betweenJudges], [1, 1, 1]);
  assert.equal(out.summary.leftShare, .5);
  assert.equal(out.summary.extra, 1);
  const version = other.map(r => ({ ...r, judge: 'Sam', judge_version: 'v2' }));
  assert.equal(run(rows.concat(version)).summary.betweenJudges, null);
  const revision = other.map(r => ({ ...r, rubric_version: 'v2' }));
  assert.equal(run(rows.concat(revision)).summary.betweenJudges, null);
});

test('one vote per orientation or one-sided repeats are sparse, with no fabricated reliability', () => {
  const rows = quartet(), examples = [rows.slice(0, 2), rows.slice(1, 3), rows.slice(0, 3)];
  for (const votes of examples) {
    const { summary: s, cases } = R.analyze(votes);
    assert.equal(cases[0].status, 'sparse');
    assert.equal(s.matchedPrompts, 0);
    for (const key of ['same', 'swapped', 'leftShare', 'longerShare', 'extra', 'betweenJudges']) {
      assert.equal(s[key], null);
      assert.equal(s[key + 'Interval'], null);
    }
  }
  const allLeft = R.analyze(rows);
  assert.equal(allLeft.summary.leftShare, 1);
  assert.equal(allLeft.summary.extra, 1);
  assert.equal(allLeft.summary.extraInterval, null);
  assert.equal(allLeft.cases[0].status, 'order');
  const ties = run(rows.map((r, i) => use(r, i < 2 ? 'both_bad' : 'tie')));
  assert.deepEqual([ties.summary.ties, ties.summary.bothBad, ties.summary.same, ties.summary.swapped,
    ties.summary.leftShare, ties.summary.longerShare], [4, 2, 0, 1, .5, .5]);
  assert.ok(ties.warnings.some(message => message.includes('decisive')));
  const mixed = run(rows.map((r, i) => use(r, ['left', 'right', 'left', 'right'][i])));
  assert.equal(mixed.cases[0].status, 'unstable');
  assert.equal(mixed.summary.extra, -.5);
  const equal = rows.map(r => ({ ...r, answer_left: 'a', answer_right: 'b' }))
    .map(r => r.left === 'A' ? r : { ...r, answer_left: 'b', answer_right: 'a' });
  assert.equal(run(equal).summary.longerShare, null);
});

test('resampling follows whole prompt IDs with all their judges and versions', () => {
  const rows = R.demo('variable');
  const copies = rows.filter(r => r.prompt === 'q2').map(r => ({ ...r, judge: 'Other', id: r.id + '-other' }));
  const versions = rows.filter(r => r.prompt === 'q7').map(r => ({ ...r, prompt_version: 'rev', id: r.id + '-other' }));
  const opts = { seed: 22, resamples: 501, budget: 0 }, original = R.analyze(rows, opts).summary;
  const expanded = R.analyze([...rows, ...copies, ...versions], opts).summary;
  assert.equal(expanded.matchedPrompts, 16);
  assert.equal(expanded.matchedCells, 18);
  assert.equal(expanded.sharedPrompts, 1);
  assert.equal(expanded.betweenJudgesInterval, null);
  for (const key of ['same', 'swapped', 'extra', 'leftShare', 'longerShare']) {
    assert.equal(expanded[key], original[key]);
    assert.deepEqual(expanded[key + 'Interval'], original[key + 'Interval']);
  }
  assert.equal(run(rows).summary.extraInterval, null);
});

test('task generation balances each pass and preserves every version after reversing answers', () => {
  const pairs = Array.from({ length: 13 }, (_, i) => ({ ...pair, id: 'raw-' + i }));
  const tasks = R.template(pairs, judge), n = pairs.length;
  assert.deepEqual(R.template(pairs, { ...judge, seed: 73129 }), tasks);
  assert.equal(tasks.length, 4 * n);
  for (let j = 0; j < 4; j++) {
    const pass = tasks.slice(j * n, (j + 1) * n);
    assert.equal(new Set(pass.map(x => x.prompt)).size, n);
    assert.equal(Math.abs(pass.filter(x => x.left === 'A').length * 2 - n), 1);
  }
  assert.deepEqual(R.parse(R.jsonl(tasks)), tasks);
  assert.ok(tasks.every(r => r.winner === null && r.answer_left_version === (r.left === 'A' ? 'a1' : 'b1')));
  const next = R.template(pairs, { ...judge, seed: 12 });
  assert.notDeepEqual(tasks.map(r => r.prompt), next.map(r => r.prompt));
  const more = R.template(pairs, { ...judge, judge: 'Alex' });
  assert.equal(run(tasks.concat(more)).summary.cells, 2 * n);
  const answered = tasks.map(r => use(r, r.left === 'B' ? 'left' : 'right'));
  const result = run(answered, 999);
  assert.equal(result.summary.matchedCells, n);
  assert.equal(result.summary.longerShare, 1);
  assert.equal(result.summary.leftShare, .5);
  assert.equal(result.plan.spent, 0);
  assert.ok(result.cases.every(c => c.ab === 2 && c.ba === 2 && c.status === 'stable'));
});

test('a budget buys whole missing sets then balanced repeats, reusing pending IDs', () => {
  const a = quartet('p'), b = quartet('q'), c = quartet('r');
  const rows = [...a.slice(0, 3), use(a[3], null), ...b.slice(0, 2), use(b[2], 'refusal'), use(b[3], 'skip'), ...c];
  const result = run(rows, 1);
  assert.deepEqual([result.summary.refusals, result.summary.skips, result.summary.pending], [1, 1, 1]);
  assert.deepEqual(result.plan.tasks, [use(a[3], null)]);
  const revised = R.replan(rows, result, 4);
  assert.deepEqual(revised, run(rows, 4));
  assert.equal(result.plan.spent, 1);
  assert.deepEqual([revised.plan.spent, revised.plan.remaining, revised.plan.reused, revised.plan.added], [3, 1, 1, 2]);
  const expanded = run(rows, 6);
  assert.equal(expanded.plan.spent, 5);
  assert.equal(expanded.plan.remaining, 1);
  const repeats = expanded.plan.tasks.filter(r => r.prompt === 'r');
  assert.deepEqual(repeats.map(r => r.left).sort(), ['A', 'B']);
  const done = expanded.plan.tasks.map(r => use(r, 'right'));
  const merged = R.merge(rows, done, { budget: 6 });
  assert.equal(merged.length, rows.length + 4);
  assert.equal(run(merged).summary.matchedCells, 3);
  assert.equal(run(merged).summary.pending, 0);
  assert.throws(() => R.merge(merged, done), /not pending/);
  assert.throws(() => R.merge(rows, [{ ...done[0], answer_left: 'altered' }], { budget: 6 }), /changed/);
  assert.throws(() => R.merge(rows, expanded.plan.tasks, { budget: 6 }), /no verdict/);
  const clash = { ...quartet('other')[0], id: expanded.plan.tasks.find(r => r.prompt === 'q').id };
  assert.ok(run([...rows, clash], 9).plan.tasks.every(r => r.id !== clash.id));
});

test('portable report excludes private content and the worker reproduces the CLI engine', () => {
  const rows = quartet(), result = R.analyze(rows), safe = R.report(result);
  assert.doesNotMatch(JSON.stringify(safe), /Private|prompt_text|answer_left|"tasks"/);
  const [detail] = R.review(rows, result);
  assert.equal(detail.answer_a, pair.answer_a);
  assert.equal(detail.prompt_text, pair.prompt);
  assert.equal(detail.votes.length, 4);
  let reply;
  const worker = { postMessage: data => { reply = data; } };
  new Function('self', R.workerSource())(worker);
  worker.onmessage({ data: { text: R.jsonl(rows) } });
  assert.deepEqual(reply.rows, rows);
  worker.onmessage({ data: { rows } });
  assert.deepEqual(reply.result, result);
  const completed = result.plan.tasks.map(r => use(r, 'tie'));
  worker.onmessage({ data: { rows, completed, options: { budget: 8 } } });
  assert.deepEqual(reply.rows, rows.concat(completed));
  worker.onmessage({ data: { text: 'invalid' } });
  assert.match(reply.error, /Invalid JSON/);
});

test('a plan leaves room for the returned rows within both import limits', () => {
  const [ab] = quartet();
  const full = Array.from({ length: R.MAX_ROWS }, (_, i) => ({ ...ab, id: String(i) }));
  const result = run(full, 2);
  assert.equal(result.plan.spent, 0);
  assert.equal(result.plan.capacityLimited, true);
  assert.ok(result.warnings.some(w => w.includes('file limits')));
  const big = '桐'.repeat(100000);
  const large = Array.from({ length: 111 }, (_, i) => ({ ...ab, id: String(i), answer_left: big }));
  assert.ok(Buffer.byteLength(R.jsonl(large)) < R.MAX_BYTES);
  const report = run(large, 2);
  assert.equal(report.plan.spent, 0);
  assert.equal(report.plan.capacityLimited, true);
  assert.equal(R.replan(large, report, 0).plan.capacityLimited, false);
});

test('parsing and options fail closed on ambiguous, missing or invalid fields', () => {
  const rows = quartet(), first = rows[0];
  assert.deepEqual(R.parse('\ufeff' + JSON.stringify(rows, null, 2)), rows);
  assert.deepEqual(R.parsePairs(JSON.stringify(pair)), [pair]);
  assert.throws(() => R.parse('{"judge":"A","jud\\u0067e":"B"}'), /Duplicate/);
  assert.throws(() => R.parse('[{"judge":"A","judge":"B"}]'), /Duplicate/);
  assert.throws(() => R.parse('{"a":{}}'), /unsupported/);
  assert.throws(() => R.parse('[{}'), /Invalid/);
  assert.throws(() => R.parse(R.jsonl([first, first])), /repeats/);
  assert.throws(() => R.parsePairs(JSON.stringify({ ...pair, winner: 'left' })), /unsupported/);
  for (const key of ['judge', 'judge_version', 'answer_left', 'answer_right_version', 'winner']) {
    const invalid = { ...first };
    delete invalid[key];
    assert.throws(() => run([invalid]), new RegExp(key));
  }
  for (const attr of [{ left: first.right }, { winner: 'A' }, { judge: ' Sam' }, { prompt: '' }, { note: 1 }]) {
    assert.throws(() => run([{ ...first, ...attr }]));
  }
  for (const opts of [{ seed: 0 }, { seed: 2147483647 }, { budget: -1 }, { resamples: 10001 }, { unknown: 0 }]) {
    assert.throws(() => R.analyze(rows, opts));
  }
  assert.throws(() => R.template([pair]), /judge/);
  assert.throws(() => R.template([pair, pair], judge), /repeats/);
  assert.throws(() => run(Array(R.MAX_ROWS + 1).fill(first)), /50,000/);
});

test('CLI round trip from raw pairs to completed tasks to issued follow-ups and private evidence', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pairscope-judge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; };
  const cli = (...args) => spawnSync(process.execPath, [join(__dirname, '../scripts/reliability.js'), ...args], { encoding: 'utf8' });
  const source = file('private-pairs', R.jsonl([pair]));
  const tasks = load([source, '--template', '--judge', 'Sam', '--judge-version', 'v1', '--rubric-version', 'grade-1']);
  const pending = file('private-pending', tasks);
  const filled = file('private-answers', R.jsonl(R.parse(tasks).map(r => use(r, 'left'))));
  const votes = file('private-votes', load([pending, '--returns', filled]));
  const summary = cli(votes, '--budget', '2');
  assert.equal(summary.status, 0, summary.stderr);
  assert.doesNotMatch(summary.stdout, /Private|private-votes/);
  assert.equal(JSON.parse(summary.stdout).summary.extra, 1);
  const next = R.parse(load([votes, '--budget', '2', '--plan']));
  assert.equal(next.length, 2);
  assert.equal(load([votes, '--budget', '1', '--plan']), '');
  const replies = file('private-replies', R.jsonl(next.map(r => use(r, 'right'))));
  const updated = file('private-updated', load([votes, '--budget', '2', '--returns', replies]));
  assert.equal(JSON.parse(load([updated, '--cases'])).votes.length, 6);
  assert.deepEqual(R.parse(load(['--demo', 'repeatable', '--rows'])), R.demo('repeatable'));
  assert.equal(load(['--demo', 'variable', '--resamples', '0']).summary.extra, 0);
  const invalid = file('private-bad', Buffer.from([0xff]));
  for (const args of [[invalid], [votes, '--bad'], [votes, '--plan', '--cases'], [votes, '--budget', '0.5'],
    [votes, '--rows'], [votes, '--returns', replies, '--template'], [votes, '--demo', 'variable'],
    [votes, '--judge', 'x'], [votes, '--seed', '0'], [join(dir, 'private-missing')]]) {
    const result = cli(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /private-|Private/);
  }
});
