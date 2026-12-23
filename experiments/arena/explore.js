'use strict';

// Build a standalone offline reader from aggregate results only.
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { settings } = require('./study.js');

function comparison(data, group, first, second) {
  const find = records => records.find(r =>
    (r.a === first && r.b === second) || (r.b === first && r.a === second));
  const edge = find(data.analyses[group].pairs);
  const forward = edge.a === first;
  const wins = forward ? edge.aWins : edge.bWins;
  const losses = forward ? edge.bWins : edge.aWins;
  const ties = edge.ties + edge.bothBad;
  const dropped = edge.played - edge.used;
  const pair = {
    wins, losses, ties, dropped, count: edge.used,
    observed: edge.used ? (wins + (ties-dropped)/2) / edge.used : null,
    estimate: forward ? edge.probability : 1-edge.probability,
    interval: forward ? edge.interval : [1-edge.interval[1],1-edge.interval[0]],
  };
  if (group === 'overall') {
    const fold = find(data.validation.folds);
    const orient = value => fold.a === first ? value : 1-value;
    pair.validation = {
      purged: fold.purged, train: fold.train,
      fitted: orient(fold.predictions.fitted), pooled: orient(fold.predictions.pooled),
    };
  }
  return pair;
}

function build(data) {
  assert.deepEqual(data.settings,settings);
  const template = readFileSync(__dirname + '/reader.html','utf8');
  return template.replace('/* comparison */', () => comparison.toString())
    .replace('<!-- aggregate -->', () => JSON.stringify(data).replaceAll('<','\\u003c'));
}

if (require.main === module) process.stdout.write(build(require('./results.json')));
module.exports = { comparison, build };
