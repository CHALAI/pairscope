'use strict';

const judgeDisplay = (() => {
  const patterns = { order: 'Swap only', unstable: 'On repeat', sparse: 'Too few', stable: 'Consistent' };
  const count = n => n.toLocaleString('en-US');
  const quantity = (n, noun) => count(n) + ' ' + noun + (n === 1 ? '' : 's');
  const number = n => (100 * Math.abs(n)).toFixed(1).replace(/\.0$/, '');
  const percent = n => n == null ? '—' : number(n) + '%';
  const points = n => n == null ? '—' : (number(n) === '0' ? '' : n > 0 ? '+' : '−') + number(n);
  const interval = (values, format = percent) =>
    values ? '95% interval · ' + values.map(format).join(' to ') + (format === points ? ' pp' : '') : '95% interval unavailable';
  const symbol = { A: 'A', B: 'B', Tie: 'T', 'Both bad': '×', Refusal: 'R', Skip: 'S', Pending: '…' };
  const pick = (vote, a) => {
    if (vote.winner === 'left' || vote.winner === 'right') return vote[vote.winner] === a ? 'A' : 'B';
    return { tie: 'Tie', both_bad: 'Both bad', refusal: 'Refusal', skip: 'Skip', null: 'Pending' }[vote.winner];
  };
  const gapRange = ([low, high]) => {
    const a = points(low), b = points(high);
    if (low !== high && a === b) return '≈' + a + ' pp';
    return (a === b ? a : a + ' to ' + b) + ' pp';
  };
  const deskDemo = demo => ['selective', 'complete', 'recovered'].includes(demo);
  function coverageText(s, c, demo) {
    const title = c.missingPrompts
      ? count(c.missingPrompts) + ' of ' + quantity(s.prompts, 'prompt') + ' left out'
      : c.partialPrompts ? quantity(c.partialPrompts, 'prompt') + ' only partly covered' : 'Every prompt is covered';
    const measured = s.extra == null ? 'No estimate yet.' : 'The current gap is ' + points(s.extra) + ' pp.';
    let reason = count(c.includedVotes) + ' of ' + quantity(s.usable, 'usable vote') + ' counted.';
    if (demo === 'selective') {
      reason = 'The judge declined the last vote on eight support tickets. That excluded 24 usable votes on those tickets.';
    } else if (demo === 'complete') {
      reason = 'On the eight restored tickets, the judge always picked the left answer on four and the right answer on four.';
    } else if (demo === 'recovered') {
      reason = quantity(s.rows - 64, 'scripted follow-up') + ' added. The eight original refusals stay in the file.';
    } else if (c.missingWithRefusals) {
      reason += ' A refusal appears on ' + count(c.missingWithRefusals) + ' of ' + quantity(c.missingPrompts, 'missing prompt') + '.';
    } else if (c.partialPrompts) {
      reason += ' On ' + quantity(c.partialPrompts, 'prompt') + ', only some judge or answer combinations qualified.';
    } else if (c.excludedUsable) {
      reason += ' The other ' + count(c.excludedUsable) + ' came from incomplete cases.';
    } else if (c.missingPrompts) {
      reason += ' Each case needs two usable votes per order.';
    } else {
      reason += ' Every case has two or more usable votes in each order.';
    }
    let note = 'All recorded prompts contribute to this difference between swapped and same-order disagreement.';
    if (demo === 'selective') {
      note = 'On covered tickets, swapping adds 0 percentage points of disagreement. Eight new votes could raise that gap to 50 points.';
    } else if (c.needed) {
      const [low, high] = c.completionRange;
      const implication = low < 0 && high > 0 ? 'Either direction is possible.'
        : low > 0 ? 'Every completion gives more changes after a swap.'
        : high < 0 ? 'Every completion gives more changes in the same order.'
        : 'A gap of zero is possible.';
      note = measured + ' Completing every case takes ' + quantity(c.needed, 'more usable vote') + '. ' + implication;
    } else if (deskDemo(demo)) {
      note = 'With refusals the gap was 0 pp. With all 16 tickets, swapping changes the verdict half the time.';
    }
    return { title, reason, note };
  }
  function explanation(s, demo) {
    if (s.extra == null) return 'Collect two usable votes in each order from the same judge and version on the same pair.';
    if (demo === 'repeatable') return 'This judge always repeats a pick in the same order. Swapping the answers changes the pick on 8 of 16 prompts.';
    if (demo === 'variable') return 'Still 50% after a swap. This judge changes picks just as often when the order stays the same.';
    if (demo === 'selective') return 'The interval only uses the eight covered tickets. Select All 64 votes to reveal the pattern on the other eight.';
    if (demo === 'complete') return 'Eight tickets still favor the same answer. On the other eight, swapping the answers changes the winner every time.';
    if (s.sparseCells) return 'Only cases with two usable votes in each order count here. Missing verdicts could change the conclusion.';
    if (!s.extraInterval) return 'The gap is descriptive. Include more independent prompts with repeated votes in both orders.';
    if (s.extraInterval[0] <= 0 && s.extraInterval[1] >= 0) return 'The interval includes zero. Ordinary variation could explain the observed gap.';
    if (s.extraInterval[1] < 0) return 'Verdicts changed more often within the same order. Check repeatability before interpreting the swap rate.';
    return 'Verdicts changed more often across orders. Check those prompts for other differences before attributing the gap to order.';
  }
  function matches(item, filter, search) {
    if (filter === 'planned' && !item.planned) return false;
    if (filter === 'refusal' && !item.refusals) return false;
    if ((filter === 'missing' || filter === 'partial') && item.promptCoverage !== filter) return false;
    if (Object.hasOwn(patterns, filter) && item.status !== filter) return false;
    return !search || [item.prompt, item.prompt_text, item.a, item.b, item.judge, item.judge_version]
      .some(value => value && value.toLowerCase().includes(search));
  }
  function both(engine) {
    return ['repeatable', 'variable'].flatMap(judge => engine.demo(judge).map(r => ({
      ...r, id: judge + '-' + r.id, judge,
    })));
  }
  // A single-judge plan must still fit when its rows return to the full file.
  function fitsOriginal(engine, all, rows, plan) {
    if (all === rows || !plan.spent) return true;
    if (all.length + plan.added > engine.MAX_ROWS) return false;
    const existing = new Set(all.map(r => r.id));
    const added = plan.tasks.filter(r => !existing.has(r.id));
    if (added.length !== plan.added) return false;
    const size = new TextEncoder().encode(engine.jsonl([...all, ...added])).byteLength;
    return size + 6 * plan.spent <= engine.MAX_BYTES;
  }
  function guard(rows, active) {
    if (active.revealed) return;
    const prompts = new Set(active.pairs.map(p => p.prompt));
    const answers = new Set(active.pairs.flatMap(p => [p.answer_a, p.answer_b]));
    if (rows.some(r => prompts.has(r.prompt_text) || (answers.has(r.answer_left) && answers.has(r.answer_right)))) {
      throw new Error('These votes overlap your blind comparison. Reveal the models in Results first.');
    }
  }
  return { both, fitsOriginal, quantity, count, patterns, symbol, percent, points, gapRange, coverageText,
    deskDemo, interval, pick, explanation, matches, guard };
})();

function reliabilityView({ $, element, download, confirmAction, activeSession }) {
  const { both, fitsOriginal, quantity, count, patterns, symbol, percent, points, gapRange, coverageText,
    deskDemo, interval, pick, explanation, matches, guard } = judgeDisplay;
  const engine = PairReliability;
  const parser = workerTask(engine), analysis = workerTask(engine);
  const pageSize = 6;
  const jsonl = (file, rows) => download(file + '.jsonl', engine.jsonl(rows), 'application/x-ndjson');
  const json = (file, result) => download(file + '.json', JSON.stringify(result, null, 2) + '\n', 'application/json');
  const select = $('judgeSelect'), budget = $('judgeBudget'), query = $('judgeSearch'), filter = $('judgeFilter');
  const person = r => r.judge + ' · ' + r.judge_version;
  const key = r => JSON.stringify([r.judge, r.judge_version]);
  let initial = true, merging, demo, all, rows, report, cases, visible, pending, pairs, first, index;
  const toggles = { repeatable: $('judgeRepeatable'), variable: $('judgeVariable'), selective: $('judgeSelective') };
  const reportButtons = [$('judgeReport'), $('judgeMobileReport'), $('judgeCoverageExport')];
  const priority = () => $('judgePriority').checked ? 'coverage' : 'cases';
  const link = () => deskDemo(demo) ? '#coverage' : '#reliability';

  function rate(label, value, limits, className) {
    const line = element('div', '', 'judgeRate ' + className);
    const heading = element('div');
    heading.append(element('b', label), element('small', interval(limits)), element('strong', percent(value)));
    line.append(heading);
    if (value != null) {
      const track = element('div', '', 'judgeTrack');
      track.setAttribute('aria-hidden', 'true');
      const bar = element('i');
      bar.style.width = value * 100 + '%';
      track.append(bar);
      if (limits) {
        const band = element('span');
        band.style.left = limits[0] * 100 + '%';
        band.style.width = (limits[1] - limits[0]) * 100 + '%';
        track.append(band);
      }
      const point = element('b');
      point.style.left = value * 100 + '%';
      track.append(point);
      line.append(track);
    }
    return line;
  }

  function reachBar(label, n, total) {
    const row = element('div', '', 'reachBar');
    const track = element('span', '', 'reachTrack');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('i');
    fill.style.width = (100 * n / total) + '%';
    track.append(fill);
    row.append(element('b', label), track, element('span', count(n) + ' / ' + count(total)),
      element('strong', percent(n / total)));
    return row;
  }
  function rangeBar(label, limits) {
    // Both sensitivity checks use the same theoretical limits, in fractions.
    const position = value => (value + .5) * 100 / 1.5;
    const [lower, upper] = limits;
    const line = element('div', '', 'reachBound');
    const rail = element('span');
    const band = element('i');
    rail.setAttribute('aria-hidden', 'true');
    band.style.left = position(lower) + '%';
    band.style.width = (position(upper) - position(lower)) + '%';
    rail.append(band);
    line.append(element('b', label), rail, element('strong', gapRange(limits)));
    return line;
  }
  function reach(s, c) {
    const example = deskDemo(demo);
    $('judgeReach').hidden = !example && !s.sparseCells && s.rows === s.usable;
    $('judgeDesk').hidden = !example;
    if ($('judgeReach').hidden) return;
    $('judgeReach').classList.toggle('complete', !c.needed);
    $('judgeObserved').setAttribute('aria-pressed', String(demo === 'selective'));
    $('judgeComplete').setAttribute('aria-pressed', String(demo === 'complete'));
    const text = coverageText(s, c, demo);
    $('judgeReachTitle').textContent = text.title;
    $('judgeReachBars').replaceChildren(reachBar('Usable votes', s.usable, s.rows),
      reachBar('Covered prompts', c.coveredPrompts, s.prompts));
    $('judgeReachReason').textContent = text.reason;
    $('judgeRangeTitle').textContent = c.needed ? 'Possible extra change after a swap' : 'Extra change with full coverage';
    $('judgeCompletion').textContent = gapRange(c.completionRange);
    $('judgeRangeNote').textContent = text.note;
    $('judgeMissing').hidden = $('judgePlanGaps').hidden = !c.needed;
    $('judgeMissing').textContent = c.missingPrompts ? 'Inspect missing prompts' : 'Inspect incomplete cases';
    $('judgeReachDetails').open = false;
    const orders = $('judgeOrderCounts');
    orders.replaceChildren();
    for (const [name, o] of [['AB', c.ab], ['BA', c.ba]]) {
      const line = element('div');
      line.append(element('b', name + ' order · ' + count(o.usable) + ' of ' + count(o.rows) + ' usable'),
        element('p', quantity(o.refusals, 'refusal') + ' · ' + quantity(o.skips, 'skip') + ' · ' +
          count(o.pending) + ' pending · ' + count(o.needed) + ' needed'));
      orders.append(line);
    }
    $('judgeMissingCounts').textContent = quantity(c.fullPrompts, 'fully covered prompt') + ' · ' +
      count(c.partialPrompts) + ' partly covered · ' + count(c.missingPrompts) + ' missing. ' +
      'AB puts answer A first. BA puts B first. A prompt counts when at least one case has two usable votes per order. ' +
      quantity(c.includedVotes, 'vote') + ' counted.' +
      (c.excludedUsable ? ' Incomplete cases held ' + quantity(c.excludedUsable, 'other usable vote') + '.' : '') +
      (c.unassigned ? ' No trial was recorded for ' + quantity(c.unassigned, 'required slot') + '.' : '');
    $('judgeBounds').hidden = !c.needed;
    if (c.needed) {
      $('judgeBroadRange').replaceChildren(rangeBar('Allow any result on missing prompts', c.extraRange));
      $('judgeFixedRange').replaceChildren(rangeBar('Keep every usable vote', c.completionRange));
    }
    $('judgeTightRange').textContent = c.needed
      ? 'The second check fills each case to the minimum in each order, including cases on partly covered prompts. These ranges show possible outcomes. The 95% intervals below reflect resampling covered prompts only.'
      : 'The 95% intervals below describe resampling across prompts. All recorded cases already have enough votes.';
  }

  function summary(s) {
    reach(s, report.coverage);
    $('judgeBars').replaceChildren(rate('Same order', s.same, s.sameInterval, 'same'),
      rate('Swapped order', s.swapped, s.swappedInterval, 'swapped'));
    $('judgeGap').replaceChildren();
    if (s.extra == null) $('judgeGap').append(element('strong', 'Insufficient repeats'));
    else {
      const unit = element('small', 'pp');
      unit.title = 'Percentage points';
      unit.setAttribute('aria-label', unit.title);
      $('judgeGap').append(element('span', points(s.extra)), unit);
    }
    $('judgeInterval').textContent = interval(s.extraInterval, points);
    $('judgeExplanation').textContent = explanation(s, demo);
    const metrics = $('judgeMetrics');
    metrics.replaceChildren();
    for (const [label, field, n] of [['Left credit', 'leftShare', s.matchedPrompts],
      ['Longer answer credit', 'longerShare', s.lengthPrompts],
      ['Different judges disagree', 'betweenJudges', s.sharedPrompts]]) {
      const line = element('div');
      line.append(element('b', label), element('strong', percent(s[field])),
        element('p', interval(s[field + 'Interval'])), element('p', quantity(n, 'eligible prompt')));
      metrics.append(line);
    }
    $('judgeCoverage').textContent = count(s.matchedCells) + ' of ' + quantity(s.cells, 'case') + ' matched · ' +
      quantity(s.usable, 'usable vote') + ' · ' + quantity(s.ties, 'draw') + ' (including ' + count(s.bothBad) +
      ' both bad) · ' + quantity(s.refusals, 'refusal') + ' · ' + quantity(s.skips, 'skip') + ' · ' + count(s.pending) + ' pending';
  }

  function picks(item, forward) {
    const group = element('span', '', 'judgePicks');
    group.append(element('small', forward ? 'AB' : 'BA'));
    const votes = item.votes.filter(v => (v.left === item.a) === forward);
    for (const vote of votes.slice(0, 2)) {
      const value = pick(vote, item.a);
      const token = element('span', symbol[value], 'judgePick');
      if (value === 'A' || value === 'B') token.classList.add('pick' + value);
      if (['Skip', 'Refusal', 'Pending'].includes(value)) token.classList.add('pickMissing');
      token.title = value;
      token.setAttribute('aria-label', value);
      group.append(token);
    }
    if (!votes.length) group.append('—');
    if (votes.length > 2) group.append('+' + count(votes.length - 2));
    return group;
  }
  function list(offset = 0) {
    first = offset;
    const search = query.value.trim().toLowerCase();
    visible = cases.filter(c => matches(c, filter.value, search));
    const end = Math.min(visible.length, first + pageSize);
    const body = $('judgeList');
    body.replaceChildren();
    for (let i = first; i < end; i++) {
      const item = visible[i];
      const button = element('button', '', 'judgeRow');
      const label = element('span', '', 'judgePrompt');
      label.append(element('bdi', item.prompt_text || item.prompt),
        element('small', (item.prompt_text ? item.prompt + ' · ' : '') + person(item)));
      const pattern = element('span', item.status === 'sparse' ? 'Needs ' + (item.needAB + item.needBA) : patterns[item.status],
        'judgePattern ' + item.status);
      button.append(label, picks(item, true), picks(item, false), pattern);
      button.onclick = () => inspect(i);
      body.append(button);
    }
    $('judgePrev').disabled = first === 0;
    $('judgeNext').disabled = end === visible.length;
    $('judgeRange').textContent = visible.length ? count(first + 1) + '–' + count(end) + ' of ' + count(visible.length) : 'No matching cases';
    $('judgeExport').disabled = !visible.length || !$('judgeApply').disabled;
  }
  function inspect(i) {
    index = i;
    const item = visible[i];
    const info = [item.prompt, person(item)];
    if (item.prompt_version) info.push('Prompt ' + item.prompt_version);
    if (item.rubric_version) info.push('Rubric ' + item.rubric_version);
    $('judgeInfo').textContent = info.join(' · ');
    $('judgeQuestion').textContent = item.prompt_text || item.prompt;
    const answers = $('judgeAnswers');
    answers.replaceChildren();
    for (const letter of ['a', 'b']) {
      const block = element('article');
      const label = element('h3');
      const version = item['answer_' + letter + '_version'];
      const model = item[letter] + (version ? ' · ' + version : '');
      label.append(element('span', letter.toUpperCase()), element('bdi', 'Model ' + model));
      const answer = element('div', item['answer_' + letter], 'answer');
      answer.dir = 'auto';
      block.append(label, answer);
      answers.append(block);
    }
    const pattern = item.same == null ? ' Possible gap in this case after completion · ' + gapRange(item.completionRange) + '.' : ' Same order ' + percent(item.same) + ' · Swapped ' + percent(item.swapped) + '.';
    const peers = item.betweenJudges == null ? '' : ' Disagreement with other judges ' + percent(item.betweenJudges) + '.';
    $('judgeReason').textContent = item.reason + pattern + peers + (item.planned && $('judgeApply').disabled ? ' Next round · ' + quantity(item.planned, 'vote') + '.' : '');
    const evidence = $('judgeEvidence');
    evidence.replaceChildren();
    for (const [order, left] of [['AB', item.a], ['BA', item.b]]) {
      const group = element('div');
      const votes = item.votes.filter(v => v.left === left);
      group.append(element('b', order + ' order · ' + quantity(votes.length, 'vote')));
      if (!votes.length) group.append(element('p', 'No votes yet.'));
      for (const vote of votes.slice(0, 50)) {
        const row = element('p');
        const value = pick(vote, item.a);
        row.append(element('bdi', vote.id), element('span', (value === 'A' || value === 'B')
          ? value + ' won (' + vote.winner + ')' : value));
        group.append(row);
      }
      if (votes.length > 50) group.append(element('p', 'First 50 shown. Export the review list to see all votes.'));
      evidence.append(group);
    }
    $('judgeBack').disabled = index === 0;
    $('judgeForward').disabled = index + 1 === visible.length;
    if (!$('judgeInspect').open) $('judgeInspect').showModal();
    $('judgeQuestion').focus({ preventScroll: true });
    $('judgeInspect').scrollTop = 0;
  }
  $('judgeBack').onclick = () => inspect(index - 1);
  $('judgeForward').onclick = () => inspect(index + 1);
  $('judgeInspect').onclose = () => {
    for (const id of ['judgeInfo', 'judgeQuestion', 'judgeAnswers', 'judgeReason', 'judgeEvidence']) $(id).replaceChildren();
  };
  $('judgePrev').onclick = () => list(first - pageSize);
  $('judgeNext').onclick = () => list(first + pageSize);
  query.oninput = filter.onchange = () => list();

  function plan() {
    const { spent, remaining, reused, added, capacityLimited } = report.plan;
    const fits = fitsOriginal(engine, all, rows, report.plan);
    const warnings = [...report.warnings];
    if (!fits) warnings.push('These tasks cannot be added to the full file. Split it by prompt or reduce the budget first.');
    if (report.summary.judgeVersions > 1000) warnings.push('More than 1,000 judge configurations. Showing the pooled analysis only.');
    $('judgeCaution').hidden = !warnings.length;
    $('judgeCaution').open = !fits || capacityLimited || !deskDemo(demo);
    const matched = report.summary.matchedPrompts;
    $('judgeCautionTitle').textContent = !matched ? 'More votes are needed to estimate a gap'
      : matched < 10 ? 'Few prompts support the estimates. Check the limitations.'
      : 'Check the limitations of these estimates';
    $('judgeWarnings').replaceChildren(...warnings.map(w => element('p', w)));
    $('judgeSpent').textContent = quantity(spent, 'vote') + ' scheduled · ' + count(remaining) + ' unused';
    const groups = cases.filter(c => c.planned);
    const n = groups.filter(c => c.status === 'sparse').length;
    const lines = [];
    const c = report.coverage;
    $('judgePriorityLabel').hidden = !c.missingPrompts && !$('judgePriority').checked;
    $('judgePlanHint').textContent = (c.missingPrompts
      ? 'To cover all prompts, collect at least ' + quantity(c.minimumToCover, 'additional usable vote') + '. ' : '') +
      (report.settings.priority === 'coverage' ? 'Cover distinct missing prompts first, then fill other gaps.' :
        'Fill the smallest gaps first, then repeat both orders for conflicting verdicts.');
    if (c.missingPrompts) lines.push('If all votes count · ' +
      count(c.coveredPrompts + report.plan.newPrompts) + ' of ' + quantity(report.summary.prompts, 'prompt') + ' covered');
    if (n) lines.push('Fill gaps in ' + quantity(n, 'case'));
    if (groups.length > n) lines.push('Repeat ' + quantity(groups.length - n, 'conflicting case'));
    if (spent) lines.push(quantity(reused, 'pending task') + ' reused · ' + count(added) + ' new');
    else if (capacityLimited) lines.push('Split the file by prompt before issuing repeats.');
    else lines.push(cases.every(c => c.status === 'stable') ? 'All cases are consistent.' : 'Increase the budget to cover a full set of repeats.');
    $('judgeAllocation').replaceChildren(...lines.map(line => element('div', line)));
    $('judgePractice').hidden = demo !== 'selective' || !spent;
    $('judgeSimulate').textContent = 'Try ' + quantity(spent, 'example result');
    $('judgePlanned').disabled = !spent;
    $('judgeDownload').disabled = !spent || !fits;
    $('judgeMerge').disabled = !spent && !report.summary.pending;
    for (const button of reportButtons) button.disabled = false;
    $('judgeScheduled').disabled = false;
    $('judgeApply').disabled = true;
  }
  budget.oninput = $('judgePriority').onchange = () => {
    $('judgePractice').hidden = true;
    $('judgeMerge').disabled = $('judgePlanned').disabled = $('judgeDownload').disabled = true;
    $('judgeApply').disabled = false;
    for (const button of reportButtons) button.disabled = true;
    $('judgeScheduled').disabled = $('judgeExport').disabled = true;
    $('judgeAllocation').replaceChildren();
    if (filter.value === 'planned') {
      filter.value = 'all';
      list();
    }
    $('judgeSpent').textContent = 'Update to apply the new plan.';
  };
  $('judgeApply').onclick = () => {
    if (!budget.reportValidity()) return;
    try {
      report = engine.replan(rows, report, Number(budget.value), priority());
      review();
    } catch (error) { $('judgeSpent').textContent = error.message; }
  };
  function focusCases(kind) {
    filter.value = kind;
    query.value = '';
    list();
    filter.focus();
    $('judgeHeading').scrollIntoView({ block: 'start' });
  }
  $('judgePlanned').onclick = () => focusCases('planned');
  $('judgeMissing').onclick = () => focusCases(report.coverage.missingPrompts ? 'missing' : 'sparse');
  $('judgePlanGaps').onclick = () => {
    budget.focus({ preventScroll: true });
    $('judgePlanTitle').scrollIntoView({ block: 'start' });
  };
  $('judgeSimulate').onclick = () => {
    if (demo !== 'selective' || !report?.plan.spent || !$('judgeApply').disabled) return;
    try {
      const issued = new Set(report.plan.tasks.map(r => r.id));
      const answers = engine.recovery().filter(r => issued.has(r.id));
      if (answers.length !== issued.size) throw new Error('The sample returns do not match this plan.');
      const updated = engine.merge(rows, answers, { budget: report.plan.budget, priority: priority() });
      load(updated, 'recovered', '', report.plan.budget, priority());
      $('judgeTitle').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    } catch (error) { $('judgeSpent').textContent = error.message; }
  };
  $('judgeDownload').onclick = () => confirmAction('Download the next round?',
    'These tasks include prompt IDs, model names, judge details and full answers. Run each task once. Set winner and use Add results with this same plan.',
    'Download JSONL', () => jsonl('judge-next', report.plan.tasks));
  $('judgeExport').onclick = () => confirmAction('Export ' + quantity(visible.length, 'case') + '?',
    'Exports all pages matching your filters, including prompts, answers, model names, judge details and individual votes. Keep this file private.',
    'Export JSON', () => json('judge-review', visible));
  $('judgeCoverageExport').onclick = () => confirmAction('Export coverage totals?',
    'Includes rates, coverage, ranges, settings and planned counts for the selected judges. Names, IDs, individual cases and answer text stay out of the file. Small groups may still be recognizable.',
    'Export JSON', () => json('coverage', engine.coverageReport(report)));
  $('judgeMobileReport').onclick = $('judgeReport').onclick = () => confirmAction('Export this judge check?',
    'The report includes results, case counts, model and judge names, IDs and the current plan for the selected judges. It omits prompt text and answers. Review filters do not limit this file.',
    'Export JSON', () => json('judge-report', engine.report(report)));

  function review() {
    const order = { sparse: 0, unstable: 1, order: 2, stable: 3 };
    cases = engine.review(rows, report).sort((a, b) => order[a.status] - order[b.status]);
    plan();
    list();
  }
  function interrupt(message) {
    analysis.stop();
    report = cases = visible = null;
    for (const button of reportButtons) button.disabled = true;
    $('judgeOutput').hidden = $('judgeStop').hidden = true;
    $('judgeRetry').hidden = !all;
    $('judgeStatus').className = '';
    $('judgeStatus').textContent = message;
    for (const id of ['judgeList', 'judgeBars', 'judgeWarnings', 'judgeAllocation', 'judgeMetrics',
      'judgeOrderCounts', 'judgeMissingCounts', 'judgeBroadRange', 'judgeFixedRange', 'judgeTightRange', 'judgeReachTitle', 'judgePlanHint',
      'judgeRangeNote', 'judgeReachBars', 'judgeReachReason', 'judgeCompletion', 'judgeGap', 'judgeInterval', 'judgeExplanation', 'judgeCoverage', 'judgeRange', 'judgeSpent']) $(id).replaceChildren();
  }
  function run() {
    interrupt('Checking repeated votes…');
    $('judgeStop').hidden = false;
    $('judgeRetry').hidden = true;
    query.value = '';
    filter.value = 'all';
    $('judgeMore').open = demo === 'both';
    rows = select.value ? all.filter(r => key(r) === select.value) : all;
    const options = { resamples: 500, seed: 73129, priority: priority(), budget: budget.checkValidity() ? Number(budget.value) : 8 };
    budget.value = String(options.budget);
    analysis.run({ rows, options }, ({ result }) => {
      report = result;
      const s = report.summary;
      const source = deskDemo(demo) ? 'Synthetic tickets' : demo ? 'Synthetic example' : 'Local data';
      $('judgeSource').textContent = source + '  /  ' + quantity(s.prompts, 'prompt') + '  /  ' +
        quantity(s.rows, demo && !deskDemo(demo) ? 'vote' : 'row');
      $('judgeStatus').className = demo || s.sparseCells || s.rows !== s.usable ? 'srOnly' : '';
      $('judgeStatus').textContent = count(s.matchedPrompts) + ' of ' + quantity(s.prompts, 'prompt') + ' covered · ' + quantity(report.coverage.includedVotes, 'vote') + ' included';
      $('judgeStop').hidden = true;
      summary(s);
      review();
      $('judgeOutput').hidden = false;
    }, interrupt);
  }
  function load(input, example, keepScope = '', limit = 8, planPriority = 'cases') {
    initial = false;
    all = input;
    demo = example;
    $('judgePriority').checked = planPriority === 'coverage';
    budget.value = String(limit);
    if (location.hash !== link()) location.hash = link();
    $('judgeBoth').hidden = !demo || demo === 'both' || deskDemo(demo);
    $('judgeSource').textContent = example ? 'Synthetic example' : 'Local votes';
    $('judgeExamples').hidden = $('judgeSample').hidden = !demo;
    $('judgeRestore').hidden = !!demo;
    $('judgeClear').hidden = false;
    const active = deskDemo(demo) ? 'selective' : demo;
    for (const [name, button] of Object.entries(toggles)) button.setAttribute('aria-pressed', String(name === active));
    const roster = new Map(all.map(r => [key(r), person(r)]));
    select.replaceChildren(new Option('All judges', ''));
    $('judgeScope').hidden = roster.size < 2 || roster.size > 1000;
    if (!$('judgeScope').hidden) {
      for (const [id, label] of roster) select.append(new Option(label, id));
      select.value = keepScope;
    }
    run();
  }
  function clear() {
    all = rows = demo = null;
    select.replaceChildren();
    query.value = '';
    $('judgeExamples').hidden = false;
    $('judgeScope').hidden = $('judgeSample').hidden = $('judgeClear').hidden = $('judgeRestore').hidden = true;
    $('judgeSource').textContent = 'Local analysis';
    for (const button of Object.values(toggles)) button.setAttribute('aria-pressed', 'false');
    interrupt('Load votes or choose a synthetic example.');
  }
  for (const [name, button] of Object.entries(toggles)) button.onclick = () => load(engine.demo(name), name);
  function desk(name) {
    load(engine.demo(name), name, '', report?.plan.budget ?? 8, report?.settings.priority ?? 'cases');
  }
  $('judgeObserved').onclick = () => desk('selective');
  $('judgeComplete').onclick = () => desk('complete');
  $('judgeRestore').onclick = () => {
    toggles.repeatable.onclick();
    $('judgeTitle').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  };
  $('judgeBoth').onclick = () => load(both(engine), 'both');
  $('judgeSample').onclick = $('judgeExampleFile').onclick = () => {
    const name = demo || 'repeatable';
    jsonl('judge-' + name, demo ? all : engine.demo(name));
  };
  $('judgeClear').onclick = clear;
  $('judgeStop').onclick = () => interrupt('Analysis cancelled.');
  $('judgeRetry').onclick = select.onchange = run;

  async function read(file) {
    if (file.size > engine.MAX_BYTES) throw new Error('Choose a file of up to 32 MiB.');
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  }
  function resetImport() {
    parser.stop();
    pending = null;
    $('judgeMessage').textContent = $('judgeFile').value = '';
    $('judgeLoad').disabled = true;
  }
  $('judgeImport').onclose = resetImport;
  function showImport(returns) {
    resetImport();
    merging = returns;
    $('judgeImportTitle').textContent = merging ? 'Add completed results' : 'Load judge votes';
    $('judgeImportHint').hidden = $('judgeNew').hidden = $('judgeFormat').hidden = merging;
    $('judgeReturnHint').hidden = !merging;
    $('judgeLoad').textContent = merging ? 'Download & open' : 'Open check';
    $('judgeImport').showModal();
  }
  $('judgeOpen').onclick = () => showImport(false);
  $('judgeMerge').onclick = () => showImport(true);
  $('judgeFile').onchange = async () => {
    const field = $('judgeFile'), file = field.files[0];
    parser.stop();
    pending = null;
    $('judgeLoad').disabled = true;
    const status = $('judgeMessage');
    status.textContent = file ? 'Checking votes…' : '';
    if (!file) return;
    const fail = message => { status.textContent = message; };
    function ready(input) {
      try {
        if (merging && select.value) {
          const others = all.filter(r => key(r) !== select.value);
          input = engine.parse(engine.jsonl([...others, ...input]));
        }
        guard(input, activeSession());
      } catch (error) { fail(error.message); return; }
      pending = input;
      status.textContent = quantity(input.length, 'row') + ' validated. Opening replaces this judge check.';
      $('judgeLoad').disabled = false;
    }
    try {
      const text = await read(file);
      if (field.files[0] !== file) return;
      parser.run({ text }, ({ rows: input }) => {
        if (!merging) return ready(input);
        const { seed, budget, priority } = report.settings;
        parser.run({ rows, completed: input, options: { seed, budget, priority } }, data => ready(data.rows), fail);
      }, fail);
    } catch (error) { if (file === field.files[0]) fail(error.message); }
  };
  $('judgeLoad').onclick = () => {
    if (!pending) return;
    $('judgeImport').close();
    if (merging) {
      jsonl('judge-combined', pending);
      load(pending, null, select.value, report.plan.budget, report.settings.priority);
    } else load(pending);
    window.scrollTo(0, 0);
  };

  function resetBuilder() {
    pairs = null;
    $('judgeBuild').disabled = true;
    $('judgePairs').value = $('judgePairStatus').textContent = '';
    $('judgeName').value = 'Judge 1';
    $('judgeVersion').value = 'v1';
    $('judgeSeed').value = '73129';
  }
  $('judgeBuilder').onclose = resetBuilder;
  $('judgeCreate').onclick = $('judgeStart').onclick = $('judgeNew').onclick = () => {
    $('judgeImport').close();
    resetBuilder();
    $('judgeBuilder').showModal();
  };
  $('judgePairExample').onclick = () => {
    const examples = new Map();
    for (const r of engine.demo('repeatable')) {
      if (!examples.has(r.prompt)) examples.set(r.prompt, {
        id: r.prompt, prompt: r.prompt_text, model_a: r.left, answer_a: r.answer_left, model_b: r.right, answer_b: r.answer_right,
      });
    }
    jsonl('judge-pairs', [...examples.values()]);
  };
  $('judgePairs').onchange = async () => {
    const field = $('judgePairs'), file = field.files[0], status = $('judgePairStatus');
    $('judgeBuild').disabled = true;
    pairs = null;
    status.textContent = file ? 'Checking pairs…' : '';
    if (!file) return;
    try {
      const text = await read(file);
      if (field.files[0] !== file) return;
      pairs = engine.parsePairs(text);
      status.textContent = quantity(pairs.length, 'pair') + ' · ' + count(4 * pairs.length) + ' tasks';
      $('judgeBuild').disabled = false;
    } catch (error) { if (file === field.files[0]) status.textContent = error.message; }
  };
  $('judgeBuild').onclick = () => {
    if (!pairs || !['judgeName', 'judgeVersion', 'judgeSeed'].every(id => $(id).reportValidity())) return;
    try {
      const tasks = engine.template(pairs, {
        judge: $('judgeName').value.trim(), judge_version: $('judgeVersion').value.trim(), seed: Number($('judgeSeed').value),
      });
      jsonl('judge-tasks', tasks);
      $('judgeBuilder').close();
    } catch (error) { $('judgePairStatus').textContent = error.message; }
  };
  return {
    link,
    enter() {
      if (initial || (demo && location.hash !== link())) {
        toggles[location.hash === '#coverage' ? 'selective' : 'repeatable'].onclick();
      }
    },
    guard() { if (all && !demo) clear(); },
  };
}

if (typeof module !== 'undefined') module.exports = judgeDisplay;
