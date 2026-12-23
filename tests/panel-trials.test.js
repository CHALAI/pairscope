const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/session.js');
const panel = require('../src/panel.js');

// Keep the reference matrix in model space. Only convert to shuffled display
// positions at the boundary, so the reference never reads the encoded votes.
function scenario(trial) {
  let state = Math.imul(trial + 1, 0x9e3779b1) >>> 0;
  function pick(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state / 2 ** 32 * n);
  }
  const reviewers = 2 + trial % 5;
  const first = trial % 2 ? 'Cedar' : 'Wren';
  const other = first === 'Cedar' ? 'Wren' : 'Cedar';
  const cells = [first, first, other, other, 'tie', 'skip', 'open', 'revealed', 'absent'];
  const matrix = new Map();
  const count = 6 + pick(18);
  for (let k = 0; k < count; ++k) {
    const votes = Array.from({ length: reviewers }, () => cells[pick(cells.length)]);
    // One common ID, but no guarantee of a shared blind judgment.
    if (!k) votes.fill(trial % 3 === 0 ? 'tie' : 'skip');
    if (trial === 0) votes.fill('open');
    if (!votes.every(v => v === 'absent')) matrix.set('p' + (k + 1), votes);
  }
  const sessions = Array.from({ length: reviewers }, (_, j) => {
    const [a, b] = j % 2 ? [other, first] : [first, other];
    const rows = [];
    for (const [id, votes] of matrix) {
      if (votes[j] === 'absent') continue;
      rows.splice(pick(rows.length + 1), 0, {
        id, model_a: a, model_b: b, prompt: 'Task ' + id,
        answer_a: a + ' on ' + id, answer_b: b + ' on ' + id,
      });
    }
    const session = core.start(rows, 100 * trial + j);
    rows.forEach(({ id }, i) => {
      const vote = matrix.get(id)[j];
      const review = session.reviews[i];
      if (vote === 'open') {
        // Clearing a decision after reveal still leaves an unanswered prompt.
        if (pick(2)) session.revealed = review.afterReveal = true;
        return;
      }
      if (vote === 'revealed') {
        session.revealed = review.afterReveal = true;
        review.choice = ['skip', 'tie', 'left', 'right'][pick(4)];
      } else if (vote === first || vote === other) {
        review.choice = rows[i]['model_' + core.sides(session, i).left] === vote ? 'left' : 'right';
      } else {
        review.choice = vote;
      }
    });
    return session;
  });
  return { first, other, matrix, sessions };
}

function reference({ first, other, matrix }) {
  const tally = {
    prompts: matrix.size, shared: 0, split: 0, votes: 0, skipped: 0, open: 0,
    afterReveal: 0, absent: 0, agreements: 0, comparisons: 0, a: 0, b: 0, tie: 0,
  };
  const margins = [];
  for (const votes of matrix.values()) {
    const judged = [];
    for (const vote of votes) {
      if (vote === 'open') ++tally.open;
      else if (vote === 'absent') ++tally.absent;
      else if (vote === 'revealed') ++tally.afterReveal;
      else if (vote === 'skip') ++tally.skipped;
      else judged.push(vote);
    }
    if (!judged.length) continue;
    tally.votes += judged.length;
    if (judged.length > 1) ++tally.shared;
    if (new Set(judged).size > 1) ++tally.split;
    const wins = model => judged.filter(v => v === model).length;
    tally.a += wins(first);
    tally.b += wins(other);
    tally.tie += wins('tie');
    margins.push((wins(first) - wins(other)) / judged.length);
    for (let i = 0; i < judged.length; ++i) {
      for (let j = i + 1; j < judged.length; ++j) {
        ++tally.comparisons;
        if (judged[i] === judged[j]) ++tally.agreements;
      }
    }
  }
  const agreement = tally.comparisons ? tally.agreements / tally.comparisons : null;
  const margin = margins.length ? margins.reduce((a, b) => a + b, 0) / margins.length : null;
  return { ...tally, scored: margins.length, agreement, margin, interval: null };
}

test('80 shuffled, partially overlapping panels match a model-space reference', () => {
  for (let trial = 0; trial < 80; ++trial) {
    const input = scenario(trial);
    const actual = panel.analyze(input.sessions, { resamples: 0 }).summary;
    for (const [field, value] of Object.entries(reference(input))) {
      const message = 'trial ' + trial + ' · ' + field;
      if (field === 'margin' && value !== null) {
        assert.equal(typeof actual.margin, 'number', message);
        assert.ok(Math.abs(actual.margin - value) < 1e-12, message);
      } else assert.equal(actual[field], value, message);
    }
  }
});
