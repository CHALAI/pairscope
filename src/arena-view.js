'use strict';

// All inputs stay in this tab. Worker scripts contain only the fixed engine
// source. Imported strings travel as messages and appear as text nodes.
function arenaView({ $, element, download, confirmAction, activeSession }) {
  const count = n => n.toLocaleString('en-US');
  const percent = n => (100 * n).toFixed(1) + '%';
  const score = n => (Math.round(n) > 0 ? '+' : '') + Math.round(n);
  const range = (v, format) => v ? v.map(format).join(' to ') : 'Unavailable';
  const groupPicker = $('arenaGroup');
  const first = $('arenaFirst'), second = $('arenaSecond');
  let initial = true, positionCheck = false, data, pending, fit, request = 0;
  let groups = [], selection = [];
  const orderSelection = new Map();

  // A parser and a fit can be active independently. Cancelling one never
  // changes the other, and a replaced job cannot publish stale results.
  function task() {
    let active;
    function stop() {
      if (!active) return;
      active.worker?.terminate();
      if (active.url) URL.revokeObjectURL(active.url);
      active = null;
    }
    function run(payload, success, failure, engine = PairArena) {
      stop();
      const job = active = {};
      function finish(next, value) {
        if (active !== job) return;
        stop();
        next(value);
      }
      try {
        job.url = URL.createObjectURL(new Blob([engine.workerSource()], { type: 'text/javascript' }));
        const worker = job.worker = new Worker(job.url);
        worker.onmessage = ({ data }) => {
          if (data.error) finish(failure, data.error);
          else finish(success, data);
        };
        worker.onmessageerror = () => finish(failure, 'Could not read the analysis. Try a smaller file.');
        worker.onerror = () => finish(failure, 'Could not run the offline worker. Allow local workers or use the ranking CLI.');
        worker.postMessage(payload);
      } catch {
        finish(failure, 'Could not start the analysis. Allow local workers or use the ranking CLI.');
      }
    }
    return { run, stop };
  }
  const parser = task(), calculation = task();

  function scale(parent, className, value, interval, position) {
    const track = element('div', '', className);
    track.setAttribute('aria-hidden', 'true');
    if (interval) {
      const band = element('i');
      band.style.left = position(interval[0]) + '%';
      band.style.width = (position(interval[1]) - position(interval[0])) + '%';
      track.append(band);
    }
    const point = element('b');
    point.style.left = position(value) + '%';
    track.append(point);
    parent.append(track);
  }

  function board() {
    const body = $('arenaRows');
    body.replaceChildren();
    for (const g of fit.components) {
      const models = fit.models.filter(m => m.component === g.id);
      const max = Math.max(...models.flatMap(m => [Math.abs(m.score), ...(m.interval || []).map(Math.abs)]));
      const limit = Math.max(50, 50 * Math.ceil(max / 50));
      const block = element('section');
      if (fit.components.length > 1) block.append(element('h3', 'Component ' + g.id));
      const axis = element('span', '', 'rankAxis');
      for (const v of [-limit, 0, limit]) axis.append(element('span', score(v)));
      const head = element('div', '', 'rankHeader rankRow');
      head.append(element('span', '#'), element('span', 'Model'), axis, element('span', 'Score'));
      block.append(head);
      for (const m of models) {
        const row = element('button', '', 'rankRow');
        const name = element('span', m.model, 'rankName');
        name.append(element('small', count(m.used) + ' used'));
        row.append(element('span', m.rank ?? '–', 'rankNo'), name);
        if (m.score === null) {
          row.disabled = true;
          row.append(element('span'), element('span', 'Unranked', 'rankNo'));
        } else {
          scale(row, 'rankScale', m.score, m.interval, n => 50 + 50 * n / limit);
          const estimate = element('span', score(m.score), 'rankScore');
          if (m.interval) estimate.append(element('small', range(m.interval, score)));
          row.append(estimate);
          row.dataset.key = m.model;
          row.onclick = () => {
            select(m.model, second.value === m.model ? first.value : second.value);
            if (window.matchMedia('(max-width:990px)').matches) {
              first.focus({ preventScroll: true });
              $('arenaDuel').scrollIntoView({ block: 'start' });
            }
          };
        }
        block.append(row);
      }
      body.append(block);
    }
  }

  function chooseModel(control, models, selected) {
    control.replaceChildren(...models.map(m => new Option(m.model, m.model)));
    if (models.some(m => m.model === selected)) control.value = selected;
    control.title = control.value;
  }
  function select(left, right) {
    const models = fit.models.filter(m => m.rank !== null);
    $('arenaDuel').hidden = !models.length;
    if (!models.length) return;
    chooseModel(first, models, left);
    const selected = models.find(m => m.model === first.value);
    chooseModel(second, models.filter(m => m.component === selected.component && m.model !== first.value), right);
    selection = [first.value, second.value];
    for (const button of $('arenaRows').querySelectorAll('[data-key]')) {
      button.setAttribute('aria-pressed', String(button.dataset.key === first.value));
      button.classList.toggle('matchPeer', button.dataset.key === second.value);
    }
    const [a, b] = selection;
    const pair = fit.pairs.find(p => (p.a === a && p.b === b) || (p.b === a && p.a === b));
    const forward = a === pair.a;
    const point = forward ? pair.probability : 1 - pair.probability;
    const interval = forward || !pair.interval ? pair.interval : [1 - pair.interval[1], 1 - pair.interval[0]];
    const detail = $('arenaDetail');
    const estimate = element('div', percent(point), 'rankEstimate');
    estimate.append(element('small', interval ? '95% interval · ' + range(interval, percent)
      : fit.settings.resamples ? 'Interval unavailable' : 'Resampling off'));
    detail.replaceChildren(element('h3', 'Fitted share for ' + a), estimate);
    scale(detail, 'rankOdds', point, interval, n => 100 * n);
    const explanation = !pair.used
      ? 'Indirect only. No direct judgments between these models entered the fit.'
      : !interval ? 'The center mark represents equal shares.'
      : interval[0] <= .5 && interval[1] >= .5 ? 'The interval includes 50%. Either model could lead.'
      : 'The interval favors ' + (point > .5 ? a : b) + ' for this comparison.';
    detail.append(element('p', explanation));
    const observed = element('div', '', 'rankObserved');
    observed.append(element('h3', 'Direct judgments · ' + count(pair.played)));
    if (pair.played) {
      const segments = element('div', '', 'rankSegments');
      segments.setAttribute('aria-hidden', 'true');
      observed.append(segments);
      const leftWins = forward ? pair.aWins : pair.bWins;
      const rightWins = forward ? pair.bWins : pair.aWins;
      for (const [style, label, n] of [['rankWinA', a, leftWins], ['rankWinB', b, rightWins],
        ['rankTie', 'Tie', pair.ties], ['rankBad', 'Both bad', pair.bothBad]]) {
        const mark = element('i', '', style);
        mark.style.width = percent(n / pair.played);
        segments.append(mark);
        const row = element('div', '', 'rankLegend');
        row.append(element('i', '', style), element('span', label), element('b', count(n)),
          element('small', percent(n / pair.played)));
        observed.append(row);
      }
      if (pair.used) {
        const includedDraws = pair.used - leftWins - rightWins;
        const direct = (leftWins + includedDraws / 2) / pair.used;
        observed.append(element('p', a + ' earned ' + percent(direct) + ' of direct credit across ' +
          count(pair.used) + ' retained judgments. The fit also uses other matchups.'));
      } else observed.append(element('p', 'The tie policy excluded all of these judgments.'));
    } else observed.append(element('p', 'These models never faced each other in this sample.'));
    detail.append(observed);
  }
  first.onchange = () => select(first.value, second.value === first.value ? selection[0] : second.value);
  second.onchange = () => select(first.value, second.value);
  $('arenaSwap').onclick = () => select(second.value, first.value);

  function support() {
    const s = fit.summary;
    const position = s.leftShare === null ? 'No decisive votes.' :
      'Left won ' + percent(s.leftShare) + ' of decisive votes (' + count(s.leftWins) + ' left, ' + count(s.rightWins) + ' right).';
    $('arenaPosition').textContent = position + ' Left and right counts below include every assignment in this selection. ' +
      'Opponents and prompts include only judgments used in the fit. A position imbalance alone cannot establish bias.';
    const roster = $('arenaSupport');
    roster.replaceChildren();
    for (const m of fit.models) {
      const item = element('div');
      item.append(element('strong', m.model), element('span', count(m.left) + ' left · ' + count(m.right) +
        ' right · ' + m.opponents + ' opponents · ' + count(m.prompts) + ' prompts'));
      if (m.rankInterval) item.append(element('p', '95% rank interval · ' + range(m.rankInterval, String)));
      roster.append(item);
    }
    if (fit.settings.resamples) for (const g of fit.components) {
      if (g.prompts >= 2) roster.append(element('div', 'Component ' + g.id + ' · ' + count(g.validDraws) +
        ' of ' + count(fit.settings.resamples) + ' bootstrap fits connected.'));
    }
  }
  function show(result) {
    const slice = groupPicker.selectedIndex ? { group: groups[groupPicker.selectedIndex - 1] ?? null } : {};
    const source = { type: data.example ? 'example' : data.summary ? 'sessions' : 'jsonl', ...slice, ...data.summary };
    fit = { ...result, source };
    const s = fit.summary;
    const lines = [count(s.used) + ' of ' + count(s.rows) + ' judgments used   ·   ' +
      count(s.prompts) + ' prompts   ·   ' + s.models + ' models   ·   ' + count(s.ties) + ' ties   ·   ' + count(s.bothBad) + ' both bad'];
    if (data.summary) {
      const c = data.summary;
      lines.push('Left out of the session import · ' + c.skipped + ' skips, ' + c.open + ' unanswered, ' + c.afterReveal + ' after reveal.');
    }
    $('arenaStatus').textContent = lines.join('\n');
    $('arenaCancel').hidden = true;
    $('arenaExport').hidden = false;
    if (positionCheck) {
      PairOrderView.show($('orderOutput'), fit, orderSelection);
      $('orderOutput').hidden = false;
      return;
    }
    $('arenaWarnings').replaceChildren(...fit.warnings.map(warning => element('p', warning)));
    $('arenaExplanation').textContent = 'Points show fitted scores in Elo units.' +
      (fit.models.some(m => m.interval) ? ' Lines show 95% prompt bootstrap intervals.' : '');
    $('arenaFoot').textContent = 'Scores center on zero within each component. Select a model to compare it with a peer.';
    board();
    select(...selection);
    support();
    $('arenaOutput').hidden = false;
  }

  function interrupt(reason) {
    calculation.stop();
    fit = null;
    $('orderOutput').replaceChildren();
    $('orderOutput').hidden = $('arenaOutput').hidden = $('arenaExport').hidden = $('arenaCancel').hidden = true;
    $('arenaStatus').textContent = reason;
    $('arenaRun').hidden = !data;
  }
  function run() {
    interrupt(positionCheck ? 'Checking display positions…' : 'Fitting comparisons…');
    if (!$('arenaSeed').checkValidity()) {
      $('arenaStatus').textContent = 'Choose a whole seed between 1 and 2147483646.';
      return;
    }
    const options = { resamples: Number($('arenaSamples').value), seed: Number($('arenaSeed').value), ties: $('arenaTies').value };
    const rows = groupPicker.selectedIndex ? data.rows.filter(row => row.group === groups[groupPicker.selectedIndex - 1]) : data.rows;
    $('arenaRun').hidden = true;
    $('arenaCancel').hidden = false;
    calculation.run({ rows, options }, ({ result }) => show(result), interrupt, positionCheck ? PairOrder : PairArena);
  }
  function setMode(check) {
    if (positionCheck === check) return;
    positionCheck = check;
    $('arenaScores').setAttribute('aria-pressed', String(!check));
    $('arenaOrder').setAttribute('aria-pressed', String(check));
    $('arenaExport').textContent = check ? 'Export check' : 'Export analysis';
    if (data) run();
  }
  for (const id of ['arenaSamples','arenaTies','arenaGroup','arenaSeed']) $(id).onchange = run;
  $('arenaSeed').oninput = () => interrupt('Apply the new seed to update the fit.');
  $('arenaCancel').onclick = () => interrupt('Analysis cancelled. Run again or choose fewer resamples.');
  $('arenaRun').onclick = run;
  $('arenaScores').onclick = () => setMode(false);
  $('arenaOrder').onclick = () => setMode(true);

  function resetResults() {
    orderSelection.clear();
    selection = [];
    for (const id of ['arenaRows','arenaDetail','arenaWarnings','arenaPosition','arenaSupport','arenaGroup','arenaFirst','arenaSecond']) {
      $(id).replaceChildren();
    }
    first.title = second.title = '';
  }
  function load(input) {
    initial = false;
    data = input;
    resetResults();
    $('arenaSource').textContent = data.label;
    const all = [...new Set(data.rows.map(row => row.group))].sort();
    // Bound the size of the native selector for high-cardinality labels.
    groups = all.length > 1 && all.length <= 1000 ? all : [];
    groupPicker.replaceChildren(new Option(all.length > 1000 ? 'All · over 1,000 groups' : 'All groups', 'all'),
      ...groups.map((name, i) => new Option(name === undefined ? 'No group assigned' : 'Group · ' + name, String(i))));
    groupPicker.disabled = !groups.length;
    $('arenaTies').value = 'half';
    $('arenaSamples').value = '500';
    $('arenaSeed').value = '73129';
    $('arenaModes').hidden = $('arenaTools').hidden = false;
    $('arenaClear').hidden = false;
    $('arenaDemo').hidden = input.example;
    run();
  }
  function example() {
    load({ example: true, label: 'Fictional example  /  Three tasks', rows: PairArena.parse(rankingExample()) });
  }
  function clear() {
    initial = false;
    data = null;
    groups = [];
    interrupt('Load judgments or restore the fictional example.');
    resetResults();
    $('arenaClear').hidden = $('arenaModes').hidden = $('arenaTools').hidden = true;
    setMode(false);
    $('arenaDemo').hidden = false;
    $('arenaSource').textContent = 'Multi-model analysis';
  }
  $('arenaDemo').onclick = example;
  $('arenaSample').onclick = () => download('ranking.jsonl', rankingExample(), 'application/x-ndjson');
  $('arenaClear').onclick = clear;
  $('arenaExport').onclick = () => {
    if (!fit) return;
    const file = positionCheck ? 'order.json' : 'ranking.json';
    confirmAction(positionCheck ? 'Export this position check?' : 'Export this analysis?', 'Includes model names, selected group, settings and aggregate results. ' +
      'Individual votes, prompt IDs and file names stay out of the file.', 'Export JSON',
    () => download(file, JSON.stringify(fit, null, 2) + '\n', 'application/json'));
  };

  function resetInput() {
    request++;
    parser.stop();
    pending = null;
    $('arenaFile').value = $('arenaMessage').textContent = '';
    $('arenaLoad').disabled = true;
  }
  $('arenaOpen').onclick = () => {
    resetInput();
    $('arenaImport').showModal();
  };
  $('arenaImport').onclose = resetInput;
  $('arenaLoad').onclick = () => {
    if (!pending) return;
    $('arenaImport').close();
    load(pending);
  };
  function ready(input) {
    pending = input;
    $('arenaMessage').textContent = count(input.rows.length) + ' validated judgments. Opening them replaces the current rankings.';
    $('arenaLoad').disabled = false;
  }
  $('arenaFile').onchange = async () => {
    const files = [...$('arenaFile').files];
    resetInput();
    if (!files.length) return;
    const token = request;
    const fail = message => { $('arenaMessage').textContent = message; };
    $('arenaMessage').textContent = 'Checking judgments…';
    try {
      const sessions = files.length > 1;
      if (sessions && (files.length > PairArenaSessions.MAX_SESSIONS ||
          files.some(f => f.size > PairScope.MAX_FILE) ||
          files.reduce((n, file) => n + file.size, 0) > PairArenaSessions.MAX_BYTES)) {
        throw new Error('Use 2–100 sessions of up to 16 MiB each and 32 MiB combined.');
      }
      if (!sessions && files[0].size > PairArena.MAX_BYTES) throw new Error('Use one JSONL file of up to 64 MiB.');
      const texts = await Promise.all(files.map(async file =>
        new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())));
      if (request !== token) return;
      if (sessions) {
        const converted = PairArenaSessions.convert(texts);
        const active = activeSession();
        if (!active.revealed) {
          const prompts = new Set(active.pairs.map(row => row.prompt));
          if (texts.some(text => JSON.parse(text).pairs.some(pair => prompts.has(pair.prompt)))) {
            throw new Error('These sessions overlap your blind comparison. Reveal models in Results first.');
          }
        }
        ready({ ...converted, label: files.length + ' review sessions' });
      } else {
        parser.run({ text: texts[0] }, ({ rows }) => ready({ rows, label: 'Imported judgments' }), fail);
      }
    } catch (error) {
      if (request === token) fail(error.message);
    }
  };
  return {
    enter() { if (initial) example(); },
    guard() { if (data && !data.example) clear(); },
  };
}
