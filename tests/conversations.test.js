const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');
const session = require('../src/session.js');
const demo = require('../src/panel-demo.js');
const arena = require('../src/arena.js');
const converter = require('../src/conversations.js');

function convert(...sessions) {
  return converter.convert(sessions.map(value => JSON.stringify(value)));
}

function example(seed, a, b, prompts) {
  const pairs = prompts.map((prompt, i) => ({
    id: 'private-id-' + i, prompt,
    model_a: a, model_b: b, answer_a: 'private-answer-a', answer_b: 'private-answer-b',
  }));
  const data = session.start(pairs, seed, 'private-title');
  data.reviews.forEach((r, i) => {
    r.choice = ['left', 'right', 'tie'][i % 3];
    r.note = 'private-note';
  });
  return data;
}

test('blind judgments survive reveal, and each unscored row has one exclusion reason', () => {
  const files = demo();
  const { rows, summary } = convert(...files);
  assert.deepEqual(summary, { sessions: 3, assigned: 23, kept: 20, skipped: 1, open: 1,
    afterReveal: 1, prompts: 8 });
  assert.equal(rows.filter(r => r.winner === 'tie').length, 5);
  assert.equal(rows.filter(r => r[r.winner] === 'Linden').length, 9);
  assert.equal(rows.filter(r => r[r.winner] === 'Heron').length, 6);
  assert.deepEqual(convert(...files.reverse()), { rows, summary });
  const a = example(1, 'A', 'B', ['a', 'b', 'c', 'd']);
  const b = example(2, 'A', 'B', ['d']);
  a.revealed = true;
  a.reviews[0].choice = null;
  a.reviews[1].choice = 'skip';
  a.reviews.forEach(review => review.afterReveal = true);
  assert.deepEqual(convert(a, b).summary, { sessions: 2, assigned: 5, kept: 1, skipped: 0,
    open: 1, afterReveal: 3, prompts: 1 });
});

test('clusters identical text across model pairs and IDs, retaining exact screen sides', () => {
  const a = example(439438, 'A', 'B', ['private-one', 'private-two', 'private-three']);
  const b = example(974323, 'C', 'B', ['private-three', 'private-two ', 'private-one']);
  const out = convert(a, b);
  const { rows, summary } = out;
  assert.equal(summary.prompts, 4);
  assert.equal(summary.kept, 6);
  assert.equal(new Set(rows.map(r => r.id)).size, 6);
  assert.doesNotMatch(JSON.stringify(out), /private|439438|974323/);
  const labels = new Map();
  for (const data of [a, b]) {
    data.revealed = true;
    const all = session.report(data);
    for (let i = 0; i < all.length; i++) {
      const match = rows.filter(r => r.left === all[i].left_model &&
        r.right === all[i].right_model && r.winner === all[i].choice);
      assert.equal(match.length, 1);
      const text = data.pairs[i].prompt;
      if (!labels.has(text)) labels.set(text, match[0].prompt);
      assert.equal(match[0].prompt, labels.get(text));
    }
  }
  assert.equal(new Set(labels.values()).size, 4);
  const result = arena.analyze(rows, { resamples: 0 });
  assert.equal(result.summary.models, 3);
  assert.equal(result.summary.prompts, 4);
  assert.equal(result.summary.components, 1);
});

test('rejects unsafe or ambiguous input before any export', () => {
  const [a, b] = demo();
  assert.throws(() => convert(a), /2–100/);
  assert.throws(() => converter.convert(Array(101).fill('{}')), /2–100/);
  assert.throws(() => convert(a, { ...a, title: 'new' }), /seed/);
  assert.throws(() => convert(a, a.pairs), /session/);
  assert.throws(() => converter.convert([JSON.stringify(a), 'invalid']), /session/);
  const bad = structuredClone(b);
  delete bad.pairs[0].id;
  assert.throws(() => convert(a, bad), /ID/);
  assert.throws(() => convert(a, { ...b, reviews: [] }), /review/);
  for (const data of [a, b]) data.reviews.forEach(r => r.choice = null);
  assert.throws(() => convert(a, b), /blind/i);
});

test('CLI emits exactly the same ranking JSONL and keeps diagnostics separate', t => {
  const dir = mkdtempSync(join(tmpdir(), 'pairscope-convert-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [join(__dirname, '../scripts/conversations.js'),
    ...args], { encoding: 'utf8' });
  const files = [1, 2, 3].map(i => join(__dirname, '../examples/panel/reviewer-' + i + '.json'));
  const good = run(...files);
  assert.equal(good.status, 0, good.stderr);
  const { rows, summary } = convert(...demo());
  assert.deepEqual(JSON.parse(good.stderr), summary);
  assert.deepEqual(arena.parse(good.stdout), rows);
  assert.equal(good.stdout.trim().split('\n').length, summary.kept);
  const invalid = join(dir, 'private-source');
  writeFileSync(invalid, Buffer.from([0xc3, 0x28]));
  for (const last of [files[0], invalid, dir, invalid + '-missing']) {
    const bad = run(...files, last);
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.doesNotMatch(bad.stderr, /private-source|lobby/);
  }
});
