'use strict';

// A fixed fictional preference study. Each prompt has three comparisons,
// with different model strengths in each category and occasional ties.
function rankingExample() {
  const models = ['Aster', 'Vela', 'Mica', 'Orchid', 'Lark', 'Fjord'];
  const tasks = {
    Writing: [1.4, 0.1, 0.9, 0.3, -0.9, -0.3],
    Reasoning: [0.5, 1.5, 0, -0.7, 0.1, -0.6],
    Code: [0.5, -0.5, 0, 1.4, 0, -1.1],
  };
  let state = 35463;
  const random = () => (state = state * 48271 % 2147483647) / 2147483647;
  const rows = [];
  for (const [group, quality] of Object.entries(tasks)) {
    for (let i = 0; i < 60; i++) {
      const prompt = group[0] + (i + 1);
      const scores = quality.map(q => q + 2 * (random() - 0.5));
      const pairs = [0, 1, 2, 3, 4, 5];
      for (let n = pairs.length - 1; n > 0; n--) {
        const other = Math.floor(random() * (n + 1));
        [pairs[n], pairs[other]] = [pairs[other], pairs[n]];
      }
      while (pairs.length) {
        const a = pairs.pop(), b = pairs.pop();
        const p = random();
        const winner = p < 0.04 ? 'both_bad' : p < 0.2 ? 'tie'
          : random() < 1 / (1 + Math.exp(scores[b] - scores[a])) ? 'left' : 'right';
        rows.push({ id: 'd' + (rows.length + 1), prompt, left: models[a], right: models[b], winner, group });
      }
    }
  }
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n';
}
if (typeof module !== 'undefined') module.exports = rankingExample;
