'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const scope = require('../src/session.js');
const panel = require('../src/panel.js');
const { convert } = require('../src/conversations.js');
const { analyzeOrder } = require('../src/order.js');
const { create, run } = require('../scripts/counterbalance.js');

const rows = n => Array.from({length:n}, (_,i) => ({
  id: 'private-id-' + i, model_a:'Oak', model_b:'Elm', prompt:'question ' + i,
  answer_a:'first ' + i, answer_b:'other ' + i,
}));
const encode = data => data.map(row => JSON.stringify(row)).join('\n') + '\n';
const names = ['reviewer-1.json', 'reviewer-2.json', 'manifest.private.json'];
function workspace(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'counterbalance-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  return { input:join(dir, 'private-input.jsonl'), out:join(dir, 'private round') };
}
const execute = (...args) => spawnSync(process.execPath,
  [join(__dirname, '../scripts/counterbalance.js'), ...args], {encoding:'utf8'});

test('restored sessions preserve opposite orientations for one, odd, even and maximum sets', () => {
  for (const [n,seed] of [[1,1],[2,2147483646],[9,11],[24,79],[2000,73129]]) {
    const input = rows(n), {sessions, manifest} = create(input, seed);
    const [a,b] = sessions.map(s => scope.parse(JSON.stringify(s), 99));
    assert.deepEqual([a,b], sessions);
    assert.notEqual(a.seed, b.seed);
    assert.equal(manifest.seed, seed);
    assert.deepEqual(a.pairs, b.pairs);
    assert.equal(new Set(a.pairs.map(p => p.id)).size, n);
    for (const s of [a,b]) {
      assert.equal(s.format, 'pairscope/v1');
      assert.equal(s.index, 0);
      assert.equal(s.revealed, false);
      assert.ok(s.reviews.every(r => r.choice === null && r.note === '' && !r.afterReveal));
    }
    let left = 0;
    for (let i = 0; i < n; i++) {
      const shown = scope.sides(a,i), other = scope.sides(b,i);
      assert.equal(shown.left, other.right);
      assert.equal(shown.right, other.left);
      left += shown.left === 'a' ? 1 : 0;
      const {sourceId, generatedId} = manifest.mapping[i];
      assert.equal(sourceId, input[i].id);
      assert.equal(a.pairs[i].id, generatedId);
      assert.deepEqual({...a.pairs[i], id:sourceId}, input[i]);
    }
    assert.ok(Math.abs(left - (n-left)) <= 1);
    assert.deepEqual(manifest.reviewers.map(r => r.modelALeft), [left,n-left]);
    assert.deepEqual(manifest.reviewers.map(r => r.seed), [a.seed,b.seed]);
    assert.doesNotMatch(JSON.stringify(sessions), /private-id/);
    assert.doesNotMatch(JSON.stringify(manifest), /question|first |other |Oak|Elm/);
  }
});

test('fresh sessions independently round-trip through Panel, conversion and Position check', t => {
  const {out} = workspace(t);
  const result = execute(join(__dirname, '../examples/sample.jsonl'), out, '--seed', '73129');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /private round|Juniper|Kestrel/);
  const files = names.map(name => fs.readFileSync(join(out, name), 'utf8'));
  const [a,b] = files.slice(0,2).map(text => scope.parse(text));
  assert.equal(JSON.parse(files[2]).mapping.length, 8);
  assert.equal(panel.analyze([a,b]).summary.open, 16);
  assert.throws(() => convert(files.slice(0,2)), /No blind/);
  for (const [r,s] of [a,b].entries()) {
    const choices = [scope.sides(s,0).left === 'a' ? 'left' : 'right', 'left', 'right', 'tie',
      r ? 'left' : 'tie', r ? 'left' : 'skip', r ? 'right' : null, r ? 'right' : 'left'];
    choices.forEach((choice,i) => {
      s.index = i;
      if (i === 7 && !r) s.revealed = true;
      scope.vote(s, choice);
    });
    s.reviews[0].note = 'private feedback';
  }
  const returned = [a,b].map(s => JSON.stringify(s));
  const p = panel.analyze(returned);
  assert.deepEqual(p.rows.slice(0,5).map(r => r.outcome), ['unanimous','split','split','unanimous','split']);
  assert.deepEqual([p.summary.shared,p.summary.agreements,p.summary.votes,p.summary.afterReveal], [5,2,13,1]);
  const ballots = convert(returned);
  assert.deepEqual(ballots.summary, {sessions:2, assigned:16, kept:13, skipped:1, open:1, afterReveal:1, prompts:8});
  const report = analyzeOrder(ballots.rows, {resamples:50});
  assert.equal(report.matched.cells, 5);
  assert.equal(report.matched.leftShare, .55);
  assert.deepEqual(report.matched.single, {cells:5, sameModel:1, bothLeft:1, bothRight:1, bothSplit:1, oneSplit:1});
  assert.doesNotMatch(JSON.stringify([ballots,report]), /private feedback/);
});

test('seeds reproduce assignments, original IDs are reserved and metadata stays out', () => {
  const input = rows(50);
  delete input[0].id;
  input[1].note = 'sensitive';
  input[1].choice = 'left';
  const first = create(input);
  assert.deepEqual(create(input,73129), first);
  assert.equal(first.manifest.mapping[0].sourceId, '1');
  assert.doesNotMatch(JSON.stringify(first), /sensitive/);
  const extra = Array.from({length:12}, (_,i) => create(rows(1), i+1).manifest.reviewers[0].modelALeft);
  assert.equal(new Set(extra).size, 2);
  const next = create(input,73130);
  assert.equal(new Set([...first.sessions,...next.sessions].map(s => s.seed)).size, 4);
  const positions = result => result.sessions[0].pairs.map((_,i) => scope.sides(result.sessions[0],i).left);
  assert.notDeepEqual(positions(first), positions(next));
  const reserved = first.manifest.mapping[0].generatedId;
  input[1].id = reserved;
  assert.ok(create(input).manifest.mapping.every(entry => entry.generatedId !== reserved));
});

test('CLI warns on repeated prompt text, leaves pre-existing paths untouched and accepts UTF-8', t => {
  const {input,out} = workspace(t), records = rows(2);
  records[0].prompt = records[1].prompt = '🌱';
  fs.writeFileSync(input, '\ufeff' + encode(records));
  const generated = execute(input, out);
  assert.equal(generated.status, 0, generated.stderr);
  assert.match(generated.stderr, /Repeated prompts/);
  const read = () => names.map(name => fs.readFileSync(join(out,name),'utf8'));
  const before = read();
  assert.equal(JSON.parse(before[2]).distinctPrompts, 1);
  assert.equal(panel.analyze(before.slice(0,2)).repeated, 2);
  assert.throws(() => run([input,out,'--seed','22']), /new directory/);
  assert.deepEqual(read(), before);
  assert.throws(() => run([input,input]), /new directory/);
  assert.throws(() => run([input,join(out, 'missing', 'round')]), /new directory/);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(out).mode & 0o077, 0);
    for (const name of names) assert.equal(fs.statSync(join(out,name)).mode & 0o077, 0);
  }
});

test('malformed input, sessions and invalid CLI options leave no output', t => {
  const {input,out} = workspace(t);
  const session = scope.start(rows(1), 42);
  session.revealed = true;
  scope.vote(session, 'left');
  for (const data of [JSON.stringify(session), JSON.stringify(session,null,2), JSON.stringify(rows(1)),
    encode([session,...rows(1)]), encode([{...rows(1)[0], reviews:session.reviews}]),
    encode([rows(1)[0],rows(1)[0]]), encode([{...rows(1)[0],model_b:'line\nbreak'}]),
    encode(rows(2001)), '', '{\n', Buffer.from([0xff]), Buffer.alloc(scope.MAX_FILE+1)]) {
    fs.writeFileSync(input,data);
    assert.throws(() => run([input,out]));
    assert.throws(() => fs.statSync(out), {code:'ENOENT'});
  }
  fs.writeFileSync(input,encode(rows(2)));
  for (const args of [['--seed','0'],['--seed','2147483647'],['--seed','3e4'],['--seed','2.5'],
    ['--seed'], ['--seed','4','--seed','8'], ['--other','4']]) assert.throws(() => run([input,out,...args]));
  const bad = execute(input + '.missing',out);
  assert.notEqual(bad.status, 0);
  assert.equal(bad.stdout, '');
  assert.doesNotMatch(bad.stderr, /private-input/);
  assert.throws(() => fs.statSync(out), {code:'ENOENT'});
});

test('a failed second write cleans up only the incomplete round', t => {
  const {input,out} = workspace(t), contents = encode(rows(4));
  fs.writeFileSync(input, contents);
  const original = fs.writeFileSync;
  let writes = 0;
  try {
    fs.writeFileSync = (fd, text) => {
      if (++writes === 2) {
        original(fd, text.slice(0,10));
        throw new Error('Simulated write failure');
      }
      return original(fd, text);
    };
    assert.throws(() => run([input,out]), /incomplete files/);
  } finally {
    fs.writeFileSync = original;
  }
  assert.equal(writes, 2);
  assert.equal(fs.readFileSync(input, 'utf8'), contents);
  assert.throws(() => fs.statSync(out), {code:'ENOENT'});
  assert.equal(run([input,out]).pairs, 4);
});

test('the normalized 8 MiB limit applies before and after generating IDs', () => {
  const input = rows(100).map((row,i) => ({...row, id:String(i)}));
  const base = JSON.stringify(scope.start(input, 2).pairs).length;
  const padding = 'x'.repeat(Math.floor((8*1024*1024 - base)/100));
  input.forEach(row => { row.answer_a += padding; });
  assert.doesNotThrow(() => scope.start(input, 2));
  assert.throws(() => create(input), /8 MiB/);
  input[0].answer_b += 'y'.repeat(2000);
  assert.throws(() => create(input), /8 MiB/);
});

test('the practice round can be reconciled while the default blind demo is open', () => {
  const defaults = new Set(require('../src/demo.js').map(row => row.prompt));
  const data = fs.readFileSync(join(__dirname, '../examples/review-round.jsonl'), 'utf8')
    .trim().split('\n').map(line => JSON.parse(line));
  const {sessions, manifest} = create(data, 73129);
  assert.deepEqual(manifest.reviewers.map(r => r.modelALeft), [4, 4]);
  const report = panel.analyze(sessions.map(s => JSON.stringify(s)));
  assert.equal(report.rows.length, 8);
  for (const row of report.rows) assert.equal(defaults.has(row.prompt), false);
});
