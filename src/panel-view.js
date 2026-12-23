'use strict';
function panelView({ $, element, download, confirmAction, activeSession }) {

  const PAGE = 20;
  const percent = n => (100 * n).toFixed(1) + '%';
  const points = n => (n > 0 ? '+' : n < 0 ? '−' : '') + (Math.abs(n) * 100).toFixed(1);
  const outcome = { split: 'Split', unanimous: 'Unanimous', sparse: 'Limited' };
  let panel, pending, request = 0;
  let visible = [], offset = 0;
  const cellNames = () => ({
    a: panel.models[0], b: panel.models[1], tie: 'Tie', skipped: 'Skipped',
    open: 'Unanswered', afterReveal: 'After reveal', absent: 'Unassigned',
  });
  function reviewLabel(cell) {
    if (!cell) return 'Unassigned';
    const names = cellNames();
    return cell.category === 'afterReveal' ? 'After reveal · ' + names[cell.outcome] : names[cell.category];
  }

  function clearInspector() {
    for (const id of ['inspectAnswers', 'inspectReviews', 'inspectTitle', 'inspectId']) $(id).replaceChildren();
  }
  $('inspect').onclose = clearInspector;
  function inspect(index) {
    const row = visible[index];
    $('inspectId').textContent = row.id + '  /  ' + outcome[row.outcome];
    $('inspectTitle').textContent = row.prompt;
    $('inspectAnswers').replaceChildren(...['a', 'b'].map((key, k) => {
      const card = element('article');
      const title = element('h3', panel.models[k]);
      const text = element('div', row[key], 'answer');
      text.dir = 'auto';
      card.append(title, text);
      return card;
    }));
    $('inspectReviews').replaceChildren(...row.cells.map((cell, k) => {
      const line = element('div');
      line.append(element('b', 'R' + (k + 1)),
        element('span', reviewLabel(cell), 'badge ' + (cell?.category || 'absent')));
      const note = element('p', cell?.note || '—');
      note.dir = 'auto';
      if (cell) {
        const order = cell.left === 'a' ? panel.models : panel.models.slice().reverse();
        note.append(element('small', 'Shown as A · ' + order[0] + '    /    B · ' + order[1]));
      }
      line.append(note);
      return line;
    }));
    $('inspectBack').disabled = index === 0;
    $('inspectForward').disabled = index === visible.length - 1;
    $('inspectBack').onclick = () => inspect(index - 1);
    $('inspectForward').onclick = () => inspect(index + 1);
    if (!$('inspect').open) $('inspect').showModal();
    $('inspect').scrollTop = 0;
  }

  function page() {
    const names = cellNames();
    const container = $('panelRows');
    container.replaceChildren();
    container.classList.toggle('many', panel.reviewers.length > 4);
    const head = element('div', '', 'panelRow panelHead');
    head.append(element('span', 'Prompt'), element('span', 'Decision'));
    if (panel.reviewers.length <= 4) {
      for (const { reviewer } of panel.reviewers) head.append(element('span', reviewer));
    } else head.append(element('span', 'Reviewers'));
    container.style.setProperty('--reviewers', panel.reviewers.length);
    if (visible.length) container.append(head);
    const end = Math.min(offset + PAGE, visible.length);
    for (let i = offset; i < end; i++) {
      const row = visible[i];
      const button = element('button', '', 'panelRow');
      const prompt = element('span', '', 'promptLabel');
      const id = element('small', row.id);
      const text = element('span', row.prompt);
      text.dir = 'auto';
      prompt.append(id, text);
      button.append(prompt, element('span', outcome[row.outcome], 'decision ' + row.outcome));
      const cells = element('span', '', 'cells');
      row.cells.forEach((cell, k) => {
        const key = cell?.category ?? 'absent';
        const badge = element('span', '', 'badge ' + key);
        badge.append(element('small', 'R' + (k + 1)), element('span', names[key]));
        badge.title = badge.ariaLabel = 'R' + (k + 1) + ' · ' + names[key];
        cells.append(badge);
      });
      button.append(cells);
      button.onclick = () => inspect(i);
      container.append(button);
    }
    $('panelRange').textContent = visible.length
      ? (offset + 1) + '–' + end + ' of ' + visible.length + ' prompts'
      : 'No matching prompts. Try a different filter.';
    $('panelPrev').disabled = offset === 0;
    $('panelNext').disabled = end === visible.length;
  }

  function filter() {
    const search = $('panelSearch').value.trim().toLowerCase();
    const kind = $('panelFilter').value;
    visible = panel.rows.filter(row => {
      if (kind === 'repeated' ? !row.repeated : kind !== 'all' && kind !== row.outcome) return false;
      return !search || row.id.toLowerCase().includes(search) || row.prompt.toLowerCase().includes(search);
    });
    offset = 0;
    page();
  }
  $('panelSearch').oninput = $('panelFilter').onchange = filter;
  function movePage(step) {
    offset += step;
    page();
    $('panelRows').scrollIntoView({ block: 'start' });
    $('panelRows').querySelector('button')?.focus({ preventScroll: true });
  }
  $('panelPrev').onclick = () => movePage(-PAGE);
  $('panelNext').onclick = () => movePage(PAGE);

  function display(data, example) {
    panel = data;
    const s = panel.summary;
    const [a, b] = panel.models;
    const lead = example ? 'Fictional panel' : 'Session panel';
    $('panelLabel').textContent = lead + '  /  ' + panel.reviewers.length + ' reviewers  /  ' + s.prompts + ' prompts';
    $('panelTitle').textContent = a + ' vs ' + b;
    $('panelIntro').hidden = true;
    $('panelOutput').hidden = $('panelExport').hidden = $('panelClear').hidden = false;
    $('marginValue').textContent = s.margin === null ? '—' : points(s.margin) + ' pp';
    $('negative').textContent = '← ' + b;
    $('positive').textContent = a + ' →';
    const position = n => (1 + n) * 50 + '%';
    $('marginPoint').hidden = s.margin === null;
    if (s.margin !== null) $('marginPoint').style.left = position(s.margin);
    $('marginBand').hidden = !s.interval;
    if (s.interval) {
      $('marginBand').style.left = position(s.interval[0]);
      $('marginBand').style.width = (s.interval[1] - s.interval[0]) * 50 + '%';
    }
    $('intervalValue').textContent = s.interval
      ? '95% interval  ' + points(s.interval[0]) + ' to ' + points(s.interval[1]) + ' pp'
      : 'Interval needs two judged prompts.';
    $('agreementValue').textContent = s.agreement === null ? '—' : percent(s.agreement);
    $('agreementNote').textContent = s.comparisons ? s.agreements + ' matches across ' + s.comparisons +
      ' pairs of judgments on shared prompts.' : 'No co-judged prompts.';
    $('splitValue').textContent = s.split + ' / ' + s.shared;
    $('splitNote').textContent = 'Shared prompts with conflicting judgments, including model vs tie.';
    const warning = [];
    if (panel.repeated) warning.push(panel.repeated + ' IDs reuse prompt text. Check independence before interpreting the interval.');
    if (!s.shared) warning.push('No shared judgments. Check prompt IDs and assignment overlap.');
    else if (s.scored < 10) warning.push('Small sample. Interpret the interval as exploratory.');
    $('overlapWarning').textContent = warning.join(' ');
    $('overlapWarning').hidden = !warning.length;
    $('panelMethod').open = false;
    $('panelCount').textContent = s.votes + ' blind judgments · ' + s.skipped + ' skipped · ' +
      s.afterReveal + ' after reveal · ' + s.open + ' unanswered · ' + s.absent + ' unassigned';
    $('coverage').textContent = s.a + ' for ' + a + ' · ' + s.b + ' for ' + b + ' · ' + s.tie +
      ' ties. All other decisions are excluded. Each row represents one session.';
    $('roster').replaceChildren(...panel.reviewers.map(r => element('div',
      r.reviewer + ' · ' + r.judged + ' blind judgments of ' + r.assigned + ' assigned · ' +
      r.skipped + ' skipped · ' + r.afterReveal + ' after reveal · ' + r.open + ' unanswered')));
    $('marginNote').textContent = 'Margin is the percentage choosing ' + a + ' minus the percentage choosing ' + b +
      ', averaged equally across ' + s.scored + ' judged prompts. Ties contribute zero. Units are percentage points (pp).';
    $('panelSearch').value = '';
    $('panelFilter').value = 'all';
    filter();
    $('panelTitle').focus({ preventScroll: true });
  }
  function overlaps(data) {
    const active = activeSession();
    if (active.revealed) return false;
    const prompts = new Set(active.pairs.map(p => p.prompt));
    return data.rows.some(row => prompts.has(row.prompt));
  }

  function clear() {
    panel = null;
    visible = [];
    $('panelIntro').hidden = false;
    $('panelOutput').hidden = $('panelExport').hidden = $('panelClear').hidden = true;
    $('panelSearch').value = '';
    $('panelFilter').value = 'all';
    $('panelLabel').textContent = 'Multiple reviewers';
    $('panelTitle').textContent = 'Reviewer panel';
    clearInspector();
    for (const id of ['roster', 'panelRows', 'marginNote', 'negative', 'positive', 'coverage',
      'marginValue', 'agreementValue', 'agreementNote', 'intervalValue', 'splitValue',
      'overlapWarning', 'panelRange', 'panelCount']) $(id).replaceChildren();
    $('marginPoint').removeAttribute('style');
    $('marginBand').removeAttribute('style');
  }
  $('panelClear').onclick = () => { clear(); $('panelStart').focus(); };
  $('panelExport').onclick = () => confirmAction('Export the full panel?',
    'This file includes model names, prompt IDs, summaries and per-reviewer decisions for all prompts, including filtered rows. It omits notes, prompts, answers and filenames.',
    'Export JSON', () => download('panel.json', JSON.stringify(PairPanel.report(panel), null, 2), 'application/json'));

  $('panelDemo').onclick = () => {
    const example = PairPanel.analyze(panelExample());
    if (overlaps(example)) {
      confirmAction('This example overlaps your review', 'Finish the active blind review and reveal its models in Results before opening the example.', 'Close', () => {});
      return;
    }
    display(example, true);
  };
  function resetUpload() {
    request++;
    pending = null;
    $('panelFiles').replaceChildren();
    $('panelLoad').disabled = true;
    $('panelMessage').textContent = '';
    $('sessions').value = '';
  }
  $('panelOpen').onclick = $('panelStart').onclick = () => {
    resetUpload();
    $('panelImport').showModal();
  };
  $('panelImport').onclose = resetUpload;
  $('panelChoose').onclick = () => $('sessions').click();
  $('sessions').onchange = async () => {
    const files = [...$('sessions').files];
    resetUpload();
    if (!files.length) return;
    const token = request;
    try {
      if (files.length < 2 || files.length > PairPanel.MAX_SESSIONS)
        throw new Error('Choose 2–20 session files together.');
      if (files.reduce((n, f) => n + f.size, 0) > PairPanel.MAX_BYTES)
        throw new Error('Choose files totaling at most 32 MiB.');
      const filenames = files.map(f => f.name);
      $('panelFiles').replaceChildren(...filenames.map(name => element('li', name)));
      $('panelMessage').textContent = 'Checking sessions…';
      const text = await Promise.all(files.map(async file => {
        if (file.size > PairScope.MAX_FILE) throw new Error('One session exceeds 16 MiB.');
        return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      }));
      if (request !== token) return;
      const data = PairPanel.analyze(text);
      if (overlaps(data)) throw new Error('Prompts overlap the active blind review. Finish it and reveal models in Results first.');
      pending = data;
      $('panelMessage').textContent = data.summary.prompts + ' prompts · R1, R2, … follow this file order.';
      $('panelLoad').disabled = false;
    } catch (error) {
      if (request === token) $('panelMessage').textContent = error.message;
    }
  };
  $('panelLoad').onclick = () => {
    if (!pending) return;
    $('panelImport').close();
    display(pending, false);
  };

  return { guard() { if (panel && overlaps(panel)) clear(); } };
}
