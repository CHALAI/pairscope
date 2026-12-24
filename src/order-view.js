'use strict';

// The workspace and the static CLI report use the same labels and charts.
// Data is always text. Only fixed tags and numeric chart coordinates become markup.
const PairOrderView = (() => {
  const h = (tag, attrs, ...children) => ({
    tag, attrs: typeof attrs === 'string' ? { class: attrs } : attrs,
    children: children.flat().filter(child => child != null),
  });
  const box = (style, ...children) => h('div', style, ...children);
  const count = n => n.toLocaleString('en-US');
  const share = (n, digits = 1) => n == null ? '—' : (100 * n).toFixed(digits) + '%';
  const delta = n => {
    if (n == null) return '—';
    const amount = (100 * Math.abs(n)).toFixed(2);
    return (Number(amount) === 0 ? '' : n < 0 ? '−' : '+') + amount;
  };
  const interval = (bounds, format = share) => bounds ? bounds.map(n => format(n)).join(' to ') : 'Unavailable';
  const text = (...children) => h('p', {}, ...children);
  const title = name => h('h2', {}, name);
  const small = label => h('small', {}, label);

  // Percentage coordinates keep dot size and line thickness fixed as the plot resizes.
  function plot(value, bounds, style) {
    const pos = n => (100 * n).toFixed(4) + '%';
    return h('svg', {class: style, 'aria-hidden': 'true', focusable: 'false'},
      h('line', {class:'orderBase', x1:0, x2:'100%', y1:'50%', y2:'50%'}),
      h('line', {class:'orderCenter', x1:'50%', x2:'50%', y1:'10%', y2:'90%'}),
      bounds && h('line', {class:'orderBand', x1:pos(bounds[0]), x2:pos(bounds[1]), y1:'50%', y2:'50%'}),
      h('circle', {cx:pos(value), cy:'50%', r:style === 'orderOdds' ? 7 : 5}));
  }

  function evidence({ summary:s, matched:m, settings }) {
    const paired = m.single;
    const splits = s.used - s.leftWins - s.rightWins;
    const credit = s.used ? (s.leftWins + splits / 2) / s.used : null;
    return box('orderCard orderEvidence', title('What did reviewers choose?'),
      box('orderObservation', h('strong', {}, share(s.leftShare)),
        box({}, h('b', {}, 'Left wins among decisive votes'),
          text(count(s.leftWins) + ' left · ' + count(s.rightWins) + ' right · Draws excluded'))),
      box('orderObservation', h('strong', {}, share(credit)),
        box({}, h('b', {}, 'Left credit after the tie policy'),
          text(count(s.used) + ' judgments · ' + count(splits) + ' split credit'))),
      box('orderObservation', h('strong', {}, share(m.leftShare)),
        box({}, h('b', {}, 'Left credit on repeated matchups'),
          m.cells ? text(count(m.cells) + ' of ' + count(m.observedCells) + ' matchups in both orders on the same prompt' +
            (settings.resamples ? ' · 95% interval ' + interval(m.leftShareInterval) : ''))
            : text('No pair was shown both ways on the same prompt.'))),
      h('details', 'orderNotes', h('summary', {}, 'How repeated matchups count'),
        text('For each prompt and pair shown both ways, average left credit equally across the two orders. ' +
          'Then average those results equally. The two orders can come from different reviewers.'),
        m.cells ? text(count(m.used) + ' judgments · ' + count(m.prompts) + ' matched prompts · ' + count(m.validDraws) + ' valid resamples.') : null,
        paired.cells ? text(count(paired.cells) + ' with one vote per order · ' +
          count(paired.sameModel) + ' same model · ' + count(paired.bothLeft) + ' both left · ' +
          count(paired.bothRight) + ' both right · ' + count(paired.bothSplit) +
          ' both split · ' + count(paired.oneSplit) + ' one split.') : null));
  }

  function estimate(c, settings, example) {
    const {leftAtParity:v, leftAtParityInterval:bounds} = c;
    const caption = !settings.resamples ? 'Resampling off' : bounds ? '95% interval · ' + interval(bounds) : 'Interval unavailable';
    const takeaway = !bounds ? 'This estimate alone cannot establish a preference for either side.'
      : bounds[0] <= .5 && bounds[1] >= .5 ? 'The interval includes 50%. The direction is uncertain.'
      : 'The interval favors the ' + (bounds[0] > .5 ? 'left' : 'right') + ' side. ' + (example
        ? 'This fictional example gives neither side a bonus. Chance can still produce a gap.'
        : 'Check how positions were assigned. This association alone cannot establish bias.');
    return box('orderCard orderParity',
      title('Left share at equal strength'),
      v == null
        ? [box('orderUnavailable', c.used ? 'Cannot separate position from model' : 'No retained judgments'),
          text(c.used ? 'Try showing the same pair in both orders. A one-sided assignment can make side and strength indistinguishable.'
            : 'Try a different tie policy or group.')]
        : [box('orderFigure', share(v), small(caption)),
          plot(v, bounds, 'orderOdds'),
          box('orderAxis', h('span', {}, '0%'), h('span', {}, '50%'), h('span', {}, '100%')),
          text(takeaway)],
      c.observedPairs ? small('Across prompts, ' + count(c.reversedPairs) + ' of ' + count(c.observedPairs) +
        ' model pairs appeared in both orders.') : null);
  }

  function pairData(report, c) {
    const pairs = report.pairs.filter(p => p.component === c.id).sort((a,b) => Math.abs(b.shift)-Math.abs(a.shift));
    const limit = Math.max(.1, Math.ceil(c.maxShift * 1000) / 10);
    return { pairs, limit };
  }

  function flip(pair) {
    const reverse = (bounds, center) => bounds && [center - bounds[1], center - bounds[0]];
    return { ...pair, a:pair.b, b:pair.a, aLeft:pair.aRight, aRight:pair.aLeft,
      standard:1-pair.standard, balanced:pair.balanced == null ? null : 1-pair.balanced,
      shift:pair.shift == null ? null : -pair.shift,
      standardInterval:reverse(pair.standardInterval, 1), balancedInterval:reverse(pair.balancedInterval, 1),
      shiftInterval:reverse(pair.shiftInterval, 0) };
  }

  function pairRows(pairs, first, reach) {
    const ordered = first ? pairs.filter(p => p.a === first || p.b === first).map(p => p.a === first ? p : flip(p)) : pairs;
    return ordered.map(p => {
      const name = h('span', 'orderName', h('bdi', {}, p.a), ' vs ', h('bdi', {}, p.b),
        p.used ? null : h('span', 'orderIndirect', 'Indirect'));
      const shift = p.shift == null ? '—' : delta(p.shift) + ' pp';
      const amount = p.shift == null ? null : .5 + p.shift / (2 * reach);
      return h('details', 'orderPair',
        h('summary', 'orderColumns', name,
          h('span', 'orderStandard', small('Standard'), share(p.standard, 2)),
          h('span', 'orderBalanced', small('Balanced'), share(p.balanced, 2)),
          amount == null ? h('span', 'orderShift') : plot(amount, [.5, amount], 'orderShift'),
          h('b', 'orderDelta', small('Change'), shift)),
        box('orderDetail', text(p.used
          ? [h('bdi', {}, p.a), ' against ', h('bdi', {}, p.b), ' · ' + count(p.aLeft) + ' on the left · ' + count(p.aRight) + ' on the right']
          : 'Indirect estimate only. No direct judgments for this pair entered the fit.'),
          text('95% intervals · Standard ' + interval(p.standardInterval) + ' · Balanced ' + interval(p.balancedInterval) +
            ' · Change ' + (p.shiftInterval ? interval(p.shiftInterval, delta) + ' pp' : 'Unavailable'))));
    });
  }

  function comparisons(report, c, selection) {
    const {pairs, limit} = pairData(report, c);
    const requested = selection?.get(c.id);
    const first = c.models.includes(requested) ? requested : null;
    if (!pairs.length) return null;
    const indirect = pairs.length - c.observedPairs;
    return box('orderCard orderPairs',
      box('orderHeading', title('How much does order change the estimates?'),
        selection ? h('label', {}, 'First model',
          h('select', {'data-component':c.id}, h('option', {value:''}, 'All matchups'),
            c.models.map(m => h('option', m === first ? {value:m, selected:''} : {value:m}, m)))) : null),
      text('Shares are for the first model. Balanced gives each display order equal weight. Open a row for counts and 95% intervals.'),
      indirect ? text('Indirect estimates rely on shared opponents. Only ' + count(c.observedPairs) +
        ' of ' + count(pairs.length) + ' model pairs have direct judgments in this component.') : null,
      box('orderColumns orderLabels', h('span', {}, 'Matchup'), h('span', {}, 'Standard'), h('span', {}, 'Balanced'),
        c.identifiable ? box('orderAxis', h('span', {}, '−' + limit), h('span', {}, '0'), h('span', {}, '+' + limit)) : h('span', {}), h('span', {}, 'Change')),
      box('orderRows', pairRows(pairs, first, limit / 100)),
      c.identifiable ? small('Changes are in percentage points (pp). The largest absolute change appears first.')
        : small('The available display orders do not support balanced estimates.'));
  }

  function coverage(report, c) {
    const models = report.models.filter(m => m.component === c.id);
    const rank = (n, score) => n == null ? '—' : '#' + n + ' (' + Math.round(score) + ')';
    return h('details', 'orderNotes orderCoverage', h('summary', {}, 'Model positions, ranks and resampling'),
      text('Counts reflect the retained judgments. Ranks show model scores in parentheses. Each component has its own center.'),
      c.overlap == null ? null : text('Assignment overlap · ' + share(c.overlap) +
        '. At 100% each model appears equally often on both sides. At 0% the fit cannot separate model identity from position.'),
      ...models.map(m => box('orderRoster', h('bdi', {}, m.model),
        h('span', {}, count(m.left) + ' left · ' + count(m.right) + ' right'),
        h('span', {}, 'Standard ' + rank(m.standardRank, m.standardScore)),
        h('span', {}, 'Adjusted ' + rank(m.balancedRank, m.balancedScore)))),
      report.settings.resamples && c.identifiable ? text(count(c.validDraws) + ' usable draws · ' +
        count(c.disconnectedDraws) + ' disconnected · ' + count(c.confoundedDraws) + ' confounded.') : null);
  }

  function view(report, selection) {
    const many = report.components.length > 1;
    // The repeated-matchup card already calls out absent same-prompt coverage.
    const warnings = report.warnings.filter(w => w !== 'No retained prompt and model pair was shown in both orders.');
    return box('orderResults',
      warnings.length ? box('orderWarnings', warnings.map(w => text(w))) : null,
      many ? evidence(report) : null,
      report.components.map(c => h('section', 'orderGroup',
        many ? box('orderHeading', title('Component ' + c.id),
          small(c.models.join(', ') + ' · ' + count(c.used) + ' judgments · ' + count(c.prompts) + ' prompts')) : null,
        box(many ? 'orderSolo' : 'orderTop', estimate(c, report.settings, report.source?.type === 'example'), many ? null : evidence(report)),
        coverage(report, c), comparisons(report, c, selection))),
      h('details', 'orderNotes', h('summary', {}, 'How to interpret this check'),
        text('The model estimates how much credit the left side would receive if the two models were equally strong. ' +
          'Each connected set of models has one common position effect. The raw left win rate also reflects which models were on each side.'),
        text('The standard fit ignores position. The balanced estimate averages the two orders from a fit that accounts for position. ' +
          'Intervals resample whole prompts and use the same draw for both fits. A dash means the quantity could not be estimated.'),
        text('Prompt mix, who reviewed which answers and how positions were assigned can all affect the results. ' +
          'This check cannot establish that display position caused the difference. Searching many matchups can magnify chance findings.')));
  }

  function dom(node) {
    if (typeof node === 'string') return document.createTextNode(node);
    const el = ['svg','line','circle'].includes(node.tag)
      ? document.createElementNS('http://www.w3.org/2000/svg', node.tag) : document.createElement(node.tag);
    for (const [key,value] of Object.entries(node.attrs)) el.setAttribute(key, value);
    el.append(...node.children.map(dom));
    return el;
  }

  function show(container, report, selection = new Map()) {
    container.replaceChildren(dom(view(report, selection)));
    for (const select of container.querySelectorAll('select[data-component]')) {
      const c = report.components.find(c => c.id === Number(select.dataset.component));
      const rows = select.closest('.orderPairs').querySelector('.orderRows');
      const { pairs, limit } = pairData(report, c);
      select.onchange = () => {
        selection.set(c.id, select.value);
        rows.replaceChildren(...pairRows(pairs, select.value, limit / 100).map(dom));
      };
    }
  }

  return {view, show};
})();
if (typeof module !== 'undefined') module.exports = PairOrderView;
