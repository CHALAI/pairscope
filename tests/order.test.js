'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const arena = require('../src/arena.js');
const { analyzeOrder, workerSource } = require('../src/order.js');
const { load } = require('../scripts/order.js');

function fixture() {
  const rows = [];
  function add(prompt, left, right, winner = 'left', count = 1) {
    for (let i = 0; i < count; i++) rows.push({ id: 'v' + rows.length, prompt, left, right, winner });
  }
  return { rows, add };
}
const point = rows => analyzeOrder(rows, { resamples: 0 });
function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual-expected) < tolerance,
    'expected ' + expected + ', got ' + actual);
}
function flip(row) {
  const winner = ({ left: 'right', right: 'left' })[row.winner] || row.winner;
  return { ...row, left: row.right, right: row.left, winner };
}

test('a ridge cannot identify position when the design encodes position in model identity', () => {
  const { rows, add } = fixture();
  // The undirected cycle alone is insufficient. A=2, B=C=1, D=0 fits every side.
  for (const [left,right] of ['AB','AC','BD','CD']) add(left + right, left, right);
  add('other', 'X', 'Y');
  add('other', 'Y', 'X');
  const out = analyzeOrder(rows);
  const [bad, good] = out.components;
  assert.equal(bad.identifiable, false);
  assert.equal(bad.overlap, 0);
  for (const key of ['sideLogOdds','leftAtParity','maxShift','leftAtParityInterval']) assert.equal(bad[key], null);
  assert.equal(bad.validDraws, 0);
  assert.equal(out.pairs.filter(p => p.component === bad.id).length, 6);
  for (const pair of out.pairs.filter(p => p.component === bad.id)) {
    assert.ok(pair.standard > 0);
    assert.equal(pair.balanced, null);
    assert.equal(pair.shift, null);
  }
  assert.equal(good.identifiable, true);
  assert.equal(good.overlap, 1);
  assert.ok(good.leftAtParity > .5);
  assert.equal(good.leftAtParityInterval, null);
  assert.ok(out.warnings.some(w => /confounded/.test(w)));
  assert.ok(!out.pairs.some(p => p.a === 'A' && p.b === 'X'));
  // One additional direction contradicts the levels without reversing any pair.
  add('extra', 'A', 'D');
  const triangle = point(rows);
  assert.equal(triangle.components[0].reversedPairs, 0);
  assert.equal(triangle.components[0].identifiable, true);
  assert.ok(triangle.warnings.some(w => /cycles/.test(w)));
  assert.ok(triangle.pairs.find(p => p.a === 'B' && p.b === 'C').balanced > 0);
});

test('all left votes in a balanced design agree with an independent scalar fit', () => {
  const { rows, add } = fixture();
  add('first', 'A', 'B', 'left', 250);
  add('second', 'B', 'A', 'left', 250);
  let lo = 0, hi = 500;
  for (let i = 0; i < 80; i++) {
    const beta = (lo + hi) / 2;
    if (500 / (1 + Math.exp(beta)) > beta) lo = beta;
    else hi = beta;
  }
  const out = point(rows);
  close(out.components[0].sideLogOdds, lo);
  close(out.components[0].leftAtParity, 1 / (1 + Math.exp(-lo)));
  close(out.pairs[0].balanced, .5);
  assert.equal(out.matched.cells, 0);
  assert.equal(out.matched.leftShare, null);
  assert.equal(out.components[0].reversedPairs, 1);
  assert.ok(out.warnings.some(w => /penalty/.test(w)));
});

test('strong position effects and unequal assignment can reverse a ranking', () => {
  const { rows, add } = fixture();
  add('p', 'A', 'B', 'left', 870);
  add('p', 'A', 'B', 'right', 330);
  add('q', 'B', 'A', 'left', 80);
  add('q', 'B', 'A', 'right', 20);
  const out = point(rows), [pair] = out.pairs;
  close(out.components[0].overlap, 4*1200*100/(1300**2));
  assert.ok(pair.standard > .68);
  assert.ok(pair.balanced < .47 && pair.balanced > .45);
  assert.equal(pair.shift, pair.balanced - pair.standard);
  assert.equal(out.components[0].maxShift, Math.abs(pair.shift));
  assert.deepEqual(out.models.map(m => [m.model, m.standardRank, m.balancedRank]),
    [['A',1,2],['B',2,1]]);
  const tiny = point(rows.slice(0, 1201));
  assert.ok(tiny.components[0].overlap < .01);
  assert.ok(tiny.warnings.some(w => /little variation/.test(w)));
});

test('matched cells balance orientations and keep aggregate votes separate from single judgments', () => {
  const { rows, add } = fixture();
  add('p', 'A', 'B', 'left', 30);
  add('p', 'B', 'A', 'right');
  add('p', 'A', 'C', 'right');
  add('p', 'C', 'A', 'left');
  add('q', 'A', 'B', 'left');
  add('q', 'B', 'A', 'left');
  add('r', 'A', 'B', 'right');
  add('r', 'B', 'A', 'right');
  add('s', 'A', 'B', 'tie');
  add('s', 'B', 'A', 'both_bad');
  add('t', 'C', 'A', 'tie');
  add('t', 'A', 'C', 'left');
  add('u', 'C', 'A', 'left');
  add('v', 'B', 'C', 'right');
  const out = analyzeOrder(rows), m = out.matched;
  assert.deepEqual([m.observedCells, m.cells, m.used, m.prompts], [8,6,41,5]);
  assert.deepEqual(m.single, { cells: 5, sameModel: 1, bothLeft: 1, bothRight: 1, bothSplit: 1, oneSplit: 1 });
  close(m.leftShare, (.5 + .5 + 1 + 0 + .5 + .75)/6);
  assert.equal(m.validDraws, 500);
  const drop = analyzeOrder(rows, { ties:'drop_bad', resamples:0 });
  assert.equal(drop.matched.cells, 5);
  assert.equal(drop.summary.used, rows.length - 1);
  const wins = analyzeOrder(rows, { ties:'decisive', resamples:0 });
  assert.equal(wins.matched.cells, 4);
  assert.equal(wins.summary.used, rows.length - 3);
  const a = wins.models.find(m => m.model === 'A');
  assert.equal(a.used, a.left + a.right);
  assert.equal(wins.pairs.find(p => p.a === 'A' && p.b === 'B').used, 35);
  assert.equal(wins.matched.leftShare, .5);
  const none = analyzeOrder(rows.filter(r => ['tie','both_bad'].includes(r.winner)), { ties:'decisive' });
  assert.equal(none.summary.used, 0);
  assert.equal(none.pairs.length, 0);
  assert.ok(none.models.every(m => m.balancedScore === null && m.standardScore === null));
  assert.equal(none.matched.cells, 0);
});

test('direct repeats keep a shared prompt together across disconnected components', () => {
  const { rows, add } = fixture();
  for (const [left,right] of ['AB','BA','XY','YX']) add('p', left, right);
  for (const [left,right] of ['AB','BA']) add('q', left, right, 'right');
  const out = analyzeOrder(rows);
  assert.equal(out.components.length, 2);
  assert.equal(out.matched.cells, 3);
  assert.equal(out.matched.prompts, 2);
  close(out.matched.leftShare, 2/3);
  assert.deepEqual(out.matched.leftShareInterval, [0,1]);
  assert.equal(out.components[1].leftAtParityInterval, null);
  const split = analyzeOrder(rows.map(row => ({...row, winner:'tie'})));
  assert.ok(split.components.every(c => c.decisive === 0 && c.leftAtParity === .5));
  assert.ok(split.warnings.some(w => /all votes split/.test(w)));
  assert.equal(split.summary.leftShare, null);
});

test('prompt bootstrap refits both models on each of the same sampled clusters', () => {
  const { rows, add } = fixture();
  add('p', 'A', 'B', 'left', 13);
  add('p', 'B', 'A', 'left', 2);
  add('q', 'A', 'B', 'right', 1);
  add('q', 'B', 'A', 'right', 7);
  // The only possible datasets are pp, pq and qq. Each has mass at least 1/4.
  const alternatives = ['pp','pq','qq'].map(key => point([...key].flatMap((k,i) =>
    rows.filter(r => r.prompt === k).map(r => ({...r, id:i+r.id})))));
  const out = analyzeOrder(rows, {resamples:500});
  for (const [key, get] of [['sideLogOdds', r => r.components[0]], ['leftAtParity', r => r.components[0]],
    ['leftShare', r => r.matched], ...['shift','standard','balanced'].map(key => [key, r => r.pairs[0]])]) {
    const expected = alternatives.map(r => get(r)[key]);
    const bounds = get(out)[key + 'Interval'];
    close(bounds[0], Math.min(...expected));
    close(bounds[1], Math.max(...expected));
  }
  assert.deepEqual(out.matched.leftShareInterval, [0,1]);
  assert.equal(out.components[0].validDraws, 500);
  assert.equal(out.components[0].disconnectedDraws, 0);
  assert.equal(out.components[0].confoundedDraws, 0);
});

test('disconnects and confounded draws have distinct counts and suppress sparse intervals', () => {
  const { rows, add } = fixture();
  add('p', 'A', 'B');
  add('p', 'B', 'C');
  add('q', 'B', 'A', 'right');
  const out = analyzeOrder(rows, {resamples:500}), c = out.components[0];
  assert.ok(c.disconnectedDraws > 80 && c.confoundedDraws > 80);
  assert.equal(c.validDraws + c.disconnectedDraws + c.confoundedDraws, 500);
  assert.equal(c.leftAtParityInterval, null);
  assert.ok(out.pairs.every(p => p.shiftInterval === null && p.balancedInterval === null));
  assert.ok(out.warnings.some(w => /90%/.test(w)));
  const one = analyzeOrder(rows.map(row => ({...row, prompt:'p'})));
  assert.equal(one.matched.leftShareInterval, null);
  assert.equal(one.components[0].validDraws, 0);
});

test('intervals use only the shared usable draws even when a few fits fail the design check', () => {
  const { rows, add } = fixture();
  for (let i = 0; i < 12; i++) {
    if (i < 4) add('p' + i, 'A', 'B');
    else add('p' + i, 'B', 'A');
  }
  const out = analyzeOrder(rows, {resamples:500}), c = out.components[0];
  assert.ok(c.confoundedDraws > 0 && c.confoundedDraws < 50);
  assert.equal(c.validDraws, 500 - c.confoundedDraws);
  assert.ok(out.warnings.some(w => /condition on connectivity/.test(w)));
  for (const key of ['standardInterval','balancedInterval','shiftInterval']) {
    const [low, high] = out.pairs[0][key];
    assert.ok(Number.isFinite(low) && low <= high);
  }
});

test('multi-model fit satisfies unaggregated score equations and respects screen reversal', () => {
  const { rows, add } = fixture();
  for (let p = 0; p < 32; p++) {
    for (let i = 0; i < 8; i++) {
      const left = 'm' + i, right = 'm' + (i + 1 + p%7)%8;
      const winner = ['left','left','right','both_bad','tie','left','right'][(p+i*3)%7];
      add('secret-prompt-' + p, left, right, winner, 1 + i%3);
    }
  }
  for (const ties of ['half','drop_bad','decisive']) {
    const opts = {resamples:80, ties, seed:381};
    const out = analyzeOrder(rows, opts), reverse = analyzeOrder(rows.map(flip), opts);
    assert.deepEqual(analyzeOrder(rows.slice().reverse(), opts), out);
    const reference = arena.analyze(rows, {...opts, resamples:0});
    assert.deepEqual(out.summary, reference.summary);
    assert.deepEqual(out.pairs.map(p => p.standard), reference.pairs.map(p => p.probability));
    assert.deepEqual(out.models.map(m => m.standardScore), reference.models.map(m => m.score));
    const theta = new Map(out.models.map(m => [m.model, m.balancedScore*Math.LN10/400]));
    const gradient = new Map([...theta].map(([name, strength]) => [name, -strength]));
    const beta = out.components[0].sideLogOdds;
    let sideGradient = -beta;
    for (const { left, right, winner } of rows) {
      if (winner === 'both_bad' && ties !== 'half') continue;
      if (winner === 'tie' && ties === 'decisive') continue;
      const y = winner === 'left' ? 1 : winner === 'right' ? 0 : .5;
      const residual = y - 1/(1 + Math.exp(theta.get(right)-theta.get(left)-beta));
      gradient.set(left, gradient.get(left) + residual);
      gradient.set(right, gradient.get(right) - residual);
      sideGradient += residual;
    }
    for (const value of [...gradient.values(), sideGradient]) close(value, 0, 1e-7);
    close(reverse.components[0].sideLogOdds, -beta);
    close(reverse.matched.leftShare, 1-out.matched.leftShare);
    out.pairs.forEach((pair,i) => {
      const odds = Math.exp(theta.get(pair.a) - theta.get(pair.b));
      close(pair.balanced, .5*(odds/(odds+Math.exp(beta)) + odds/(odds+Math.exp(-beta))));
      close(reverse.pairs[i].balanced, pair.balanced);
      close(reverse.pairs[i].shiftInterval[0], pair.shiftInterval[0]);
      close(reverse.pairs[i].shiftInterval[1], pair.shiftInterval[1]);
    });
    assert.ok(!JSON.stringify(out).includes('secret-prompt'));
  }
});

test('offline worker returns the same report and rejects input errors', () => {
  const { rows, add } = fixture();
  add('p', 'A', 'B');
  add('q', 'B', 'A');
  const messages = [], self = {postMessage: data => messages.push(data)};
  Function('self', workerSource())(self);
  self.onmessage({data:{rows,options:{resamples:5}}});
  assert.deepEqual(messages[0].result, analyzeOrder(rows, {resamples:5}));
  self.onmessage({data:{rows:rows.concat(rows)}});
  assert.match(messages[1].error, /repeats/);
  for (const options of [null, {resamples:1.1},{resamples:10001},{ties:'split'},{seed:0},{broken:true}]) {
    assert.throws(() => analyzeOrder(rows, options));
  }
});

test('CLI validates all rows before group selection and never includes input paths or IDs in reports', t => {
  const dir = mkdtempSync(join(tmpdir(), 'order-'));
  t.after(() => rmSync(dir, {force:true, recursive:true}));
  const path = join(dir, 'private.jsonl'), target = join(__dirname, '../scripts/order.js');
  const { rows, add } = fixture();
  add('private-prompt', 'A','B');
  add('private-prompt', 'B','A');
  rows[0].group = 'only';
  const save = () => writeFileSync(path, rows.map(r => JSON.stringify(r)).join('\n'));
  save();
  const args = [path, '--group','only','--resamples','2','--seed','88','--ties','half'];
  assert.deepEqual(load(args).source, {type:'jsonl',group:'only'});
  assert.deepEqual(load([path, '--ungrouped']).source, {type:'jsonl',group:null});
  for (const invalid of [['--html','--html'], ['--ties','--html','half'],['--bad'], ['--seed','1.5']])
    assert.throws(() => load([path, ...invalid]));
  const run = () => spawnSync(process.execPath, [target, ...args], {encoding:'utf8'});
  const ok = run();
  assert.equal(ok.status, 0);
  assert.deepEqual(JSON.parse(ok.stdout), load(args));
  assert.ok(!ok.stdout.includes('private'));
  rows[1].text = 'private';
  save();
  const invalid = run();
  assert.notEqual(invalid.status, 0);
  assert.equal(invalid.stdout, '');
  assert.match(invalid.stderr, /unsupported/);
  assert.ok(!invalid.stderr.includes('private'));
});
