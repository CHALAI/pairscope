'use strict';

// Check the published tables without the source ballots or production code.
const test = require('node:test');
const assert = require('node:assert/strict');
const selection = require('./selection.json');
const reports = {
  half: require('./half.json'),
  drop_bad: require('./drop_bad.json'),
  decisive: require('./decisive.json'),
};
const names = Object.keys(selection.train_appearances).sort();
const keys = names.flatMap((a,i) => names.slice(i+1).map(b => [a,b]));
const sum = xs => xs.reduce((a,b) => a+b, 0);
const methods = ['flat','pooled','direct','ranking'];

function close(x, target, tolerance = 1e-10) {
  assert.ok(Number.isFinite(x) && Math.abs(x-target) < tolerance, x + ' differs from ' + target);
}

test('selection, exclusion and prompt totals reconcile across the three policies', () => {
  const { counts } = selection;
  assert.equal(names.length, 8);
  assert.equal(counts.train_source + counts.test_source, 106134);
  assert.equal(counts.train_selected, counts.train_written);
  assert.equal(counts.test_selected, counts.test_written);
  assert.equal(reports.half.training.prompts + reports.half.holdout.prompts, selection.clusters);
  const t = reports.half.training;
  const omitted = { half: 0, drop_bad: t.bothBad, decisive: t.bothBad + t.ties };
  assert.equal(t.leftWins + t.rightWins + t.ties + t.bothBad, t.rows);
  for (const [policy, { settings, training, holdout, pairs }] of Object.entries(reports)) {
    assert.equal(settings.ties, policy);
    assert.equal(training.rows, counts.train_written);
    assert.equal(training.used, training.rows - omitted[policy]);
    assert.equal(holdout.rows, counts.test_written);
    assert.equal(holdout.scored + sum(Object.values(holdout.excluded)), holdout.rows);
    assert.equal(holdout.excluded.repeatedPrompt, 51);
    assert.equal(holdout.excluded.unseenModel + holdout.excluded.disconnected, 0);
    assert.equal(holdout.excluded.tiePolicy, reports.half.holdout.scored - holdout.scored);
    assert.equal(holdout.matchups, keys.length);
    assert.deepEqual(pairs.map(p => [p.a,p.b]), keys);
    assert.equal(sum(pairs.map(p => p.train)), training.used);
    assert.equal(sum(pairs.map(p => p.test)), holdout.scored);
    assert.ok(holdout.prompts > 0 && holdout.prompts <= holdout.scored);
  }
});

// The decisive slice contains only binary outcomes. Differences in sample
// sizes across policies then identify each kind of tie for every matchup.
function outcomes(index, split) {
  const [all, ordinary, decisive] = [reports.half, reports.drop_bad, reports.decisive]
    .map(r => r.pairs[index]);
  const ties = ordinary[split] - decisive[split];
  const bothBad = all[split] - ordinary[split];
  // Undo the one-win/one-loss smoothing in the direct training baseline.
  const raw = split === 'train' ? decisive.expected.direct * (decisive.train + 2) - 1
    : decisive.actual * decisive.test;
  const wins = Math.round(raw), losses = decisive[split] - wins;
  close(raw, wins);
  for (const n of [ties,bothBad,wins,losses]) assert.ok(Number.isInteger(n) && n >= 0);
  return { wins, losses, ties, bothBad };
}

test('reconstructed outcomes account for all ordinary ties and both-bad judgments', () => {
  const train = keys.map((_,i) => outcomes(i,'train'));
  const held = keys.map((_,i) => outcomes(i,'test'));
  assert.equal(sum(train.map(r => r.ties)), reports.half.training.ties);
  assert.equal(sum(train.map(r => r.bothBad)), reports.half.training.bothBad);
  assert.equal(sum(held.map(r => r.ties)), 278);
  assert.equal(sum(held.map(r => r.bothBad)), 317);
});

for (const [policy, report] of Object.entries(reports)) {
  const kept = counts => policy === 'half' ? counts.ties + counts.bothBad
    : policy === 'drop_bad' ? counts.ties : 0;

  test(policy + ' training baselines and ranking fit agree with reconstructed votes', () => {
    const stats = new Map(names.map(name => [name,{ points: 0, total: 0, gradient: 0, strength: 0 }]));
    report.pairs.forEach((pair,i) => {
      const a = stats.get(pair.a), b = stats.get(pair.b);
      const votes = outcomes(i,'train'), points = votes.wins + kept(votes)/2;
      const p = pair.expected.ranking;
      const logit = Math.log(p/(1-p));
      close(pair.expected.direct, (points+1)/(pair.train+2));
      a.points += points;
      b.points += pair.train - points;
      a.total += pair.train;
      b.total += pair.train;
      // Every pair is present. The mean log odds against the entire roster,
      // including zero against oneself, gives a centered model strength.
      a.strength += logit / names.length;
      b.strength -= logit / names.length;
      a.gradient += points - pair.train*p;
      b.gradient -= points - pair.train*p;
    });
    for (const s of stats.values()) close(s.gradient, s.strength * report.settings.trainingPenalty, 1e-7);
    const odds = s => (1+s.points)/(1+s.total-s.points);
    for (const pair of report.pairs) {
      const a = stats.get(pair.a), b = stats.get(pair.b);
      close(pair.expected.ranking, 1/(1 + Math.exp(b.strength-a.strength)));
      close(pair.expected.pooled, odds(a)/(odds(a)+odds(b)));
      assert.equal(pair.expected.flat, .5);
    }
  });

  test(policy + ' pair losses and ballot-weighted total losses reconstruct from outcome counts', () => {
    for (const method of methods) {
      let total = 0;
      report.pairs.forEach((pair,i) => {
        const votes = outcomes(i,'test'), draws = kept(votes), p = pair.expected[method];
        assert.ok(p >= 0 && p <= 1);
        assert.equal(votes.wins + votes.losses + draws, pair.test);
        close(pair.actual, (votes.wins + draws/2) / pair.test);
        const loss = votes.wins*(1-p)**2 + votes.losses*p**2 + draws*(.5-p)**2;
        close(pair.mse[method], loss / pair.test);
        total += loss;
      });
      close(report.mse[method], total / report.holdout.scored);
      if (method !== 'ranking') {
        const { delta, interval } = report.rankingMinus[method];
        close(delta, report.mse.ranking - report.mse[method]);
        assert.ok(-1 <= interval[0] && interval[0] <= interval[1] && interval[1] <= 1);
      }
    }
  });
}
