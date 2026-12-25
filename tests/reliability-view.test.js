'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const R = require('../src/reliability.js');
const view = require('../src/reliability-view.js');
const { build } = require('../scripts/build.js');
const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');

test('browser examples exactly match the downloadable rows and preserve answer identity', () => {
  for (const name of ['repeatable', 'variable']) {
    const rows = R.demo(name);
    assert.equal(R.jsonl(rows), read('examples/reliability/' + name + '.jsonl'));
    const report = R.analyze(rows);
    const summary = report.summary;
    assert.equal(view.percent(summary.swapped), '50%');
    assert.equal(view.points(summary.extra), name === 'repeatable' ? '+50' : '0');
    assert.equal(view.percent(summary.same), name === 'repeatable' ? '0%' : '50%');
    for (const item of R.review(rows, report)) {
      const picks = item.votes.map(r => view.pick(r, item.a));
      for (const [i, vote] of item.votes.entries()) assert.equal(picks[i], vote[vote.winner]);
    }
    const text = view.explanation(summary, name);
    assert.match(text, name === 'repeatable' ? /8 of 16/ : /just as often/);
  }
  const raw = R.parsePairs(read('examples/reliability/pairs.jsonl'));
  assert.equal(raw.length, 16);
  assert.deepEqual(raw.map(p => p.prompt), R.demo('repeatable').filter((_, i) => i % 4 === 0).map(r => r.prompt_text));
});

test('comparing both judges gives valid shared prompts and filterable private evidence', () => {
  const rows = view.both(R);
  const report = R.analyze(rows);
  assert.equal(report.summary.sharedPrompts, 16);
  assert.equal(report.summary.judges, 2);
  assert.equal(report.summary.extra, .25);
  const items = R.review(rows, report);
  const matches = (filter, search = '') => items.filter(c => view.matches(c, filter, search));
  assert.equal(matches('planned').length, 4);
  assert.equal(matches('all', 'water').length, 2);
  assert.equal(matches('order', 'repeatable').length, 8);
  assert.equal(matches('unstable', 'repeatable').length, 0);
  assert.equal(matches('unstable', 'variable').length, 12);
  assert.equal(matches('sparse').length, 0);
  assert.equal(matches('all', '<script>').length, 0);
});

test('unmeasurable rates and unavailable intervals never read as zero', () => {
  assert.equal(view.interval(null), '95% interval unavailable');
  assert.equal(view.interval([-.015, .024], view.points), '95% interval · −1.5 to +2.4 pp');
  assert.equal(view.percent(null), '—');
  assert.equal(view.points(null), '—');
  const rows = R.demo('variable');
  const summary = n => R.analyze(rows.slice(0, n)).summary;
  assert.match(view.explanation(summary(3)), /two usable votes/);
  assert.match(view.explanation(summary(4)), /more independent prompts/);
  assert.match(view.explanation(summary(64)), /includes zero/);
  for (const [outcome, label] of [[null, 'Pending'], ['refusal', 'Refusal'], ['skip', 'Skip'], ['tie', 'Tie'], ['both_bad', 'Both bad']]) {
    assert.equal(view.pick({ winner: outcome }, 'A'), label);
  }
});

test('the vote import warns about overlapping blind answers, even in reverse order without prompt text', () => {
  const active = { revealed: false, pairs: [{ prompt: 'Question', answer_a: 'Red', answer_b: 'Blue' }] };
  const rows = [{ answer_left: 'Blue', answer_right: 'Red' }];
  assert.throws(() => view.guard(rows, active), /Reveal/);
  assert.throws(() => view.guard([{ prompt_text: 'Question' }], active), /Reveal/);
  assert.doesNotThrow(() => view.guard(rows, { ...active, revealed: true }));
  assert.doesNotThrow(() => view.guard([{ answer_left: 'Blue', answer_right: 'Green' }], active));
});

test('portable judge workspace includes navigation, references existing controls and keeps text out of markup', () => {
  const page = build();
  const script = read('src/reliability-view.js');
  assert.match(page, /location.hash === '#reliability'/);
  assert.match(page, /id="judgeTab"/);
  const ids = new Set([...page.matchAll(/\bid="([\w-]+)"/g)].map(m => m[1]));
  for (const [, id] of script.matchAll(/\$\('([^']+)'\)/g)) assert.ok(ids.has(id), id);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|sessionStorage|localStorage|fetch\(|XMLHttpRequest/);
});

test('examples shown in each file picker can be copied and imported unchanged', () => {
  const page = read('index.html');
  for (const [id, parse] of [['judgeImport', R.parse], ['judgeBuilder', R.parsePairs]]) {
    const dialog = page.split('<dialog id="' + id + '"')[1].split('</dialog>')[0];
    const sample = dialog.match(/<pre>([\s\S]*?)<\/pre>/)[1];
    assert.equal(parse(sample).length, 1);
  }
  assert.equal(new Set(Object.values(view.symbol)).size, 7, 'the both-bad symbol must differ from a B win');
});

test('a filtered plan must fit when the remaining judges return to the merged file', () => {
  const all = view.both(R);
  const rows = all.slice(0, 64);
  const { plan } = R.analyze(rows);
  const check = limits => view.fitsOriginal({ ...R, ...limits }, all, rows, plan);
  assert.equal(check(), true);
  assert.equal(check({ MAX_ROWS: 135 }), false);
  assert.equal(check({ MAX_BYTES: Buffer.byteLength(R.jsonl(all)) }), false);
  assert.equal(view.fitsOriginal(R, [...all, plan.tasks[0]], rows, plan), false);
  assert.equal(view.fitsOriginal(R, all, rows, { spent: 0, added: 0 }), true);
});

test('the support desk fixtures match the observed and complete tabs and scripted follow-ups', () => {
  for (const demo of ['selective', 'complete', 'recovery']) {
    const rows = demo === 'recovery' ? R.recovery() : R.demo(demo);
    assert.equal(R.jsonl(rows), read('examples/reliability/' + demo + '.jsonl'));
  }
  const votes = R.demo('selective');
  const observed = R.analyze(votes);
  const full = R.analyze(R.demo('complete'));
  const text = view.coverageText(observed.summary, observed.coverage, 'selective');
  assert.equal(text.title, '8 of 16 prompts left out');
  assert.match(text.reason, /24 usable votes/);
  assert.equal(view.gapRange(observed.coverage.extraRange), '−25 to +50 pp');
  assert.equal(view.gapRange(observed.coverage.completionRange), '0 to +50 pp');
  assert.equal(view.gapRange(full.coverage.completionRange), '+50 pp');
  assert.equal(view.coverageText(full.summary, full.coverage, 'complete').title, 'Every prompt is covered');
  assert.match(read('index.html'), /id="judgeSelective"/);
  assert.match(build(), /location.hash === '#coverage'/);
});

test('all supported preview budgets use exactly the issued rows and preserve original refusals', () => {
  const rows = R.demo('selective');
  for (const priority of ['coverage', 'cases']) {
    for (const budget of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10000]) {
      const { plan } = R.analyze(rows, { budget, priority });
      const ids = new Set(plan.tasks.map(t => t.id));
      const answers = R.recovery().filter(t => ids.has(t.id));
      assert.equal(answers.length, plan.spent);
      const result = R.analyze(R.merge(rows, answers, { budget, priority }));
      assert.equal(result.summary.refusals, 8);
      assert.equal(result.coverage.coveredPrompts, 8 + plan.newPrompts);
      assert.equal(result.coverage.missingPrompts, 8 - plan.spent);
      if (budget === 4) {
        assert.equal(view.points(result.summary.extra), '+33.3');
        assert.equal(view.gapRange(result.coverage.completionRange), '+25 to +50 pp');
      }
    }
  }
});

test('coverage filters distinguish absent prompts from incomplete cases on represented prompts', () => {
  const rows = R.demo('selective');
  const other = R.demo('complete').slice(-4).map(r => ({ ...r, id: 'other-' + r.id, judge: 'Other' }));
  const report = R.analyze([...rows, ...other]);
  const matching = filter => report.cases.filter(c => view.matches(c, filter, ''));
  assert.equal(matching('missing').length, 7);
  assert.equal(matching('sparse').length, 8);
  assert.equal(matching('partial').length, 2);
  assert.equal(matching('refusal').length, 8);
  assert.ok(matching('partial').every(c => c.prompt === 'ticket-116'));
  const empty = R.analyze([rows.at(-1)]);
  assert.equal(empty.summary.extra, null);
  assert.match(view.coverageText(empty.summary, empty.coverage).note, /No estimate/);
  assert.equal(view.gapRange(empty.coverage.completionRange), '−50 to +100 pp');
});

test('coverage notes distinguish uncertainty about the sign from a missing estimate', () => {
  const selective = R.analyze(R.demo('selective'));
  const text = range => view.coverageText(selective.summary,
    { ...selective.coverage, completionRange: range });
  assert.match(text([-.2, .4]).note, /Either direction/);
  assert.match(text([0, .4]).note, /gap of zero/);
  assert.match(text([.1, .2]).note, /more changes after a swap/);
  assert.match(text([-.2, -.1]).note, /more changes in the same order/);
  assert.match(text([0, .5]).reason, /refusal appears on 8 of 8 missing prompts/);
});
