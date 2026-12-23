const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/session.js');
const demo = require('../src/demo.js');

const samples = file => fs.readFileSync(path.resolve(__dirname, '../examples', file), 'utf8');
const fresh = () => core.start(demo, 42);
const encode = JSON.stringify;

test('the downloadable sample reproduces the demo', () => {
  assert.deepEqual(core.parse(samples('sample.jsonl'), 42), fresh());
  assert.deepEqual(core.parse(samples('tiny.json'), 42).pairs, fresh().pairs.slice(0, 2));
});

test('accept single records and JSONL with blank lines, CRLF and a BOM', () => {
  const single = { ...demo[0], id: undefined, extra: 'ignored' };
  assert.equal(core.parse(encode(single), 1).pairs[0].id, '1');
  const records = core.parse('\ufeff' + encode(single) + '\r\n\r\n' + encode(demo[1]), 1);
  assert.equal(records.pairs.length, 2);
  assert.equal('extra' in records.pairs[0], false);
});

test('errors identify malformed lines and reject inconsistent datasets', () => {
  assert.throws(() => core.parse('  ', 0), /nonempty/);
  assert.throws(() => core.parse(encode(demo[0]) + '\n\n{', 0), /line 3/);
  assert.throws(() => core.parse('[{}', 0), /JSON array/);
  assert.throws(() => core.start([], 0), /2,000/);
  assert.throws(() => core.start(Array(2001).fill(demo[0]), 0), /2,000/);
  assert.throws(() => core.start([demo[0], null], 0), /Row 2/);
  assert.throws(() => core.start([demo[0], demo[0]], 0), /repeats/);
  assert.throws(() => core.start([{ ...demo[0], model_b: demo[0].model_a }], 0), /distinct/);
  for (const key of ['id', 'model_a', 'model_b', 'prompt', 'answer_a', 'answer_b']) {
    for (const value of [4, null, '  ']) {
      assert.throws(() => core.start([{ ...demo[0], [key]: value }], 0), new RegExp(key));
    }
  }
  const swapped = { ...demo[1], model_a: demo[1].model_b, model_b: demo[1].model_a };
  assert.throws(() => core.start([demo[0], swapped], 0), /order/);
  assert.throws(() => core.start([{ ...demo[0], answer_a: 'a'.repeat(100001) }], 0), /exceeds/);
});

test('input limits use UTF-8 bytes, including for compact JSON', () => {
  assert.throws(() => core.parse('x'.repeat(core.MAX_FILE + 1), 0), /16 MiB/);
  const rows = Array.from({ length: 35 }, (_, i) => ({
    ...demo[0], id: String(i), prompt: '葉'.repeat(95000),
  }));
  assert.throws(() => core.start(rows, 1), /8 MiB/);
});

test('presentation depends on seed and id, independent of row order', () => {
  const orientation = session => session.pairs.map((_, i) => core.sides(session, i).left);
  const order = orientation(fresh());
  assert.deepEqual(order, ['b', 'b', 'a', 'b', 'a', 'b', 'b', 'a']);
  assert.deepEqual(orientation(core.start([...demo].reverse(), 42)).reverse(), order);
  assert.notDeepEqual(orientation(core.start(demo, 43)), order);
  assert.throws(() => core.start(demo, -1), /seed/);
});

test('the next open search wraps, handles edits and ends even with skips', () => {
  const session = core.start(demo.slice(0, 3), 5);
  session.index = 2;
  core.vote(session, 'tie');
  assert.equal(core.nextOpen(session), 0);
  session.index = 0;
  core.vote(session, 'skip');
  assert.equal(core.nextOpen(session), 1);
  session.index = 1;
  core.vote(session, 'left');
  assert.equal(core.nextOpen(session), -1);
  core.vote(session, null);
  assert.equal(core.nextOpen(session), 1);
  assert.throws(() => core.vote(session, 'unknown'), /choice/);
});

test('shares keep ties, skips and unanswered rows distinct', () => {
  const session = fresh();
  ['left', 'right', 'right', 'tie', 'skip'].forEach((choice, i) => {
    session.index = i;
    core.vote(session, choice);
  });
  assert.deepEqual(core.summarize(session), {
    left: 1, right: 2, tie: 1, skip: 1, open: 3, a: 1, b: 2, afterReveal: 0,
    decided: 3, judged: 4, reviewed: 5,
  });
  assert.throws(() => core.report(session), /Reveal/);
  session.revealed = true;
  const report = core.report(session);
  assert.equal(report.length, demo.length);
  assert.equal(report[0].left_model, 'Kestrel');
  assert.equal(report[0].winner, 'Kestrel');
  assert.equal(report[1].winner, 'Juniper');
  assert.equal(report[2].winner, 'Kestrel');
  assert.ok(report.slice(3).every(review => review.winner === null));
  assert.deepEqual(report.slice(3, 6).map(review => review.choice), ['tie', 'skip', null]);
  assert.ok(report.every(row => !('prompt' in row || 'answer_a' in row)));
});

test('round-trip retains notes, model visibility, orientation and edited votes', () => {
  const session = fresh();
  core.vote(session, 'tie');
  session.index = 1;
  session.revealed = true;
  session.reviews[1].note = 'First line\n<img src=x> “文字”';
  core.vote(session, 'right');
  const restored = core.parse(encode(session), 321);
  assert.deepEqual(restored, session);
  assert.equal(core.summarize(restored).afterReveal, 1);
  assert.equal(core.report(restored)[1].after_reveal, true);
  assert.equal(core.report(restored)[0].after_reveal, false);
  assert.equal(core.report(restored)[1].note, session.reviews[1].note);
});

test('corrupt or tampered session records cannot bypass validation', () => {
  for (const mutation of [
    s => { s.index = -1; }, s => { s.index = 1.5; },
    s => { s.reviews.pop(); }, s => { s.seed = 2 ** 32; },
    s => { s.pairs[2].answer_b = {}; }, s => { s.reviews[2].note = 3; },
    s => { s.reviews[2].choice = 'bogus'; }, s => { s.reviews[1].afterReveal = true; },
    s => { s.revealed = 'yes'; }, s => { s.title = null; },
  ]) {
    const session = fresh();
    mutation(session);
    assert.throws(() => core.parse(encode(session), 2));
  }
});
