'use strict';

const { template, analyze, jsonl } = require('../../src/reliability.js');
const settings = { batches: 200, prompts: 200, drawSeed: 73931, scheduleSeed: 73129 };
const metrics = ['same', 'swapped', 'extra', 'leftShare', 'orderFlag'];

// Two judgments per order. With probability c, the second copies the first.
// An order flag requires four left choices or four right choices.
function coin(p, c = 0) {
  const same = 2 * p * (1 - p) * (1 - c);
  const swapped = p ** 2 + (1 - p) ** 2;
  const twice = q => q * (c + (1 - c) * q);
  return { same, swapped, extra: swapped - same, leftShare: p,
    orderFlag: twice(p) ** 2 + twice(1 - p) ** 2 };
}

const stable = { same: 0, swapped: 0, extra: 0, leftShare: .5, orderFlag: 0 };
const mixed = { same: 0, swapped: .5, extra: .5, leftShare: .5, orderFlag: .5 };
const expected = { stable, left: coin(1), fair: coin(.5), lean: coin(.65),
  reuse: coin(.5, .25), mixed, refusals: stable };

// Common draws across scenarios within each batch. Both orientations have
// their own first draw, even when a response is reused on the second call.
function* batches(count = settings.batches) {
  let seed = settings.drawSeed;
  const uniform = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pairs = Array.from({ length: settings.prompts }, (_, i) => ({
    id: String(i), prompt: 'Synthetic question ' + i, model_a: 'A', model_b: 'B',
    answer_a: 'Alpha', answer_b: 'Bravo'
  }));
  for (let i = 0; i < count; i++) {
    const tasks = template(pairs, { judge: 'Synthetic', judge_version: '1', seed: settings.scheduleSeed + i });
    const first = new Map();
    yield tasks.map(task => {
      const key = task.prompt + task.left, previous = first.get(key);
      const draw = uniform(), copy = uniform() < .25;
      if (previous === undefined) first.set(key, draw);
      return { task, draw, previous, copy };
    });
  }
}

function judgments(batch, scenario) {
  if (!Object.hasOwn(expected, scenario)) throw new Error('Unknown scenario');
  return batch.map(({ task, draw, previous, copy }) => {
    const part = Number(task.prompt) % 4;
    const chooseA = task.left === 'A' ? 'left' : 'right';
    const side = x => x < .5 ? 'left' : 'right';
    let winner;
    switch (scenario) {
      case 'stable': winner = chooseA; break;
      case 'left': winner = 'left'; break;
      case 'fair': winner = side(draw); break;
      case 'lean': winner = draw < .65 ? 'left' : 'right'; break;
      case 'reuse': winner = side(copy && previous !== undefined ? previous : draw); break;
      case 'mixed':
      case 'refusals':
        winner = part < 2 ? chooseA : part === 2 ? 'left' : 'right';
        if (scenario === 'refusals' && part >= 2 && task.left === 'B' && previous !== undefined)
          winner = 'refusal';
        break;
    }
    return { ...task, winner };
  });
}

const round = value => Number(value.toFixed(8));
const project = fn => Object.fromEntries(metrics.map(k => [k, round(fn(k))]));

function run() {
  const series = Object.fromEntries(Object.keys(expected).map(k => [k, []]));
  for (const batch of batches()) {
    for (const [scenario, results] of Object.entries(series)) {
      const rows = judgments(batch, scenario);
      const { summary, cases } = analyze(rows, { budget: 0, resamples: 0 });
      const flags = cases.filter(c => c.status === 'order').length;
      results.push({ ...summary, orderFlag: flags / summary.matchedPrompts });
    }
  }
  const scenarios = {};
  for (const [name, results] of Object.entries(series)) {
    const total = key => results.reduce((n, r) => n + r[key], 0);
    const extra = results.map(r => r.extra).sort((a, b) => a - b);
    scenarios[name] = {
      trials: total('rows'), refusals: total('refusals'), matchedPrompts: total('matchedPrompts'),
      expectedComplete: project(k => expected[name][k]),
      observed: project(k => total(k) / results.length),
      extraP05P95: [.05, .95].map(p => extra[Math.ceil(p * results.length) - 1])
    };
  }
  return { settings, scenarios };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (!args.length) console.log(JSON.stringify(run(), null, 2));
  else if (args.length === 2 && args[0] === '--example' && Object.hasOwn(expected, args[1]))
    process.stdout.write(jsonl(judgments(batches(1).next().value, args[1])));
  else throw new Error('Expected no arguments or --example ' + Object.keys(expected).join('|'));
}

module.exports = { batches, judgments, coin };
