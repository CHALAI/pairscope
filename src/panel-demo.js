// Original teaching example. All reviewers, judgments and model labels are fictional.
const panelExample = (() => {
  'use strict';
  const engine = typeof module === 'undefined' ? PairScope : require('./session.js');
  const prompts = [
    ['lobby', 'Write a six-word sign for a quiet lobby.',
      'Quiet lobby. Take calls outside, please.', 'Please keep your voice down here.'],
    ['hours', 'A museum opens at 10 and closes at 16. How many hours is it open?',
      'Six hours, from 10:00 to 16:00.', 'Seven hours, counting both 10 and 16.'],
    ['route', 'Explain a switchback to a first-time hiker in one sentence.',
      'A switchback is a sharp U-turn in a path.', 'The trail zigzags up a slope to make your climb less steep.'],
    ['garden', 'Give an accessible name for a button showing a garden map.',
      'Map', 'Open garden map'],
    ['bus', 'A bus arrives every 20 minutes from 9:00. When is the first bus after 9:40?',
      '10:00', 'Ten in the morning.'],
    ['batch', 'Scale 300 g of rice from four portions to six.',
      '450 g. Each portion uses 75 g.', '500 g should be plenty.'],
    ['bridge', 'Write a headline about the reopening of a pedestrian bridge.',
      'The shorter walk home is back', 'Pedestrian bridge reopens today'],
    ['key', 'Suggest an unambiguous label for a hotel key return box.',
      'Drop room keys here', 'Returns'],
  ];
  // A suffix * marks a judgment made after unblinding. A dash denotes
  // a prompt absent from that review. null is an unanswered assignment.
  const decisions = [
    ['a', 'a', 'b', 'b', 'tie', 'a', 'a', 'a'],
    ['b', 'a', 'b', 'b', 'tie', 'a', 'tie', 'skip'],
    ['tie', 'a', 'a', 'b', 'tie', 'b*', null, '-'],
  ];
  const notes = [
    'Both fit the word limit. Only the first gives callers an alternative.',
    'The first reads like a single request.',
    'Both are polite and use exactly six words.',
  ];
  return () => decisions.map((votes, k) => {
    const pairs = prompts.filter((_, i) => votes[i] !== '-').map(([id, prompt, a, b]) => ({
      id, prompt, model_a: 'Linden', model_b: 'Heron', answer_a: a, answer_b: b,
    }));
    const session = engine.start(pairs, [17, 39, 81][k], 'Visitor center');
    session.revealed = k === 2;
    session.reviews.forEach((review, i) => {
      const v = votes[i];
      review.afterReveal = !!v?.endsWith('*');
      const label = v?.replace('*', '') ?? null;
      review.choice = ['a', 'b'].includes(label)
        ? (engine.sides(session, i).left === label ? 'left' : 'right') : label;
      if (!i) review.note = notes[k];
    });
    return session;
  });
})();
if (typeof module !== 'undefined') module.exports = panelExample;
