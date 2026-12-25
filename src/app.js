(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const storageKey = 'pairscope.session.v1';
  const labels = { left: 'A', right: 'B', tie: 'Tie', skip: 'Skip' };
  const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
  const demo = () => PairScope.start(demoPairs, randomSeed(), 'Everyday reasoning');
  const quantity = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');
  const pad = n => String(n).padStart(2, '0');
  const buttons = document.querySelectorAll('[data-choice]');
  let session = demo();
  let showResults = false;
  let timer;
  let workspace = 'solo';
  const arena = arenaView({ $, element, download, confirmAction, activeSession: () => session });
  const judge = reliabilityView({ $, element, download, confirmAction, activeSession: () => session });
  const panel = panelView({ $, element, download, confirmAction, activeSession: () => session });

  function notify(text) {
    clearTimeout(timer);
    $('status').textContent = text;
    timer = setTimeout(() => { $('status').textContent = ''; }, 3500);
  }

  function element(tag, text = '', className = '') {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = className;
    return el;
  }

  function confirmAction(title, message, action, callback) {
    $('confirmTitle').textContent = title;
    $('message').textContent = message;
    $('agree').textContent = action;
    $('agree').onclick = () => {
      $('confirmBox').close();
      callback();
    };
    $('confirmBox').showModal();
  }

  function persist() {
    if (!$('remember').checked) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(session));
    } catch {
      $('remember').checked = false;
      confirmAction('Could not save in browser', 'Saving is now off. An earlier copy may remain in browser storage. Keep your latest progress by downloading a session file with all model names, prompts, responses and reviews.', 'Download', downloadSession);
    }
  }

  function loadData() {
    try {
      const previous = localStorage.getItem(storageKey);
      if (previous) {
        session = PairScope.parse(previous, randomSeed());
        $('remember').checked = true;
        notify('Resumed the session saved in this browser.');
      }
    } catch {
      notify('Browser storage is unavailable or unreadable. Working in memory.');
    }
  }

  $('remember').onchange = () => {
    if ($('remember').checked) {
      $('remember').checked = false;
      confirmAction('Save on this device?', 'Store prompts, answers, names and reviews in this browser until you switch off saving. Anyone with access to this browser profile may read them. Imports will replace this copy.', 'Enable saving', () => {
        $('remember').checked = true;
        persist();
      });
    } else {
      try {
        localStorage.removeItem(storageKey);
        notify('Removed the browser copy. This tab still holds your session.');
      } catch {
        notify('Could not delete the browser copy. Check your site data settings.');
      }
    }
  };

  function renderProgress(stats) {
    const total = session.pairs.length;
    $('count').textContent = `${stats.reviewed} of ${total} reviewed`;
    $('meter').replaceChildren();
    if (total <= 35) {
      session.reviews.forEach(({ choice }, i) => {
        $('meter').append(element('i', '', choice ? 'done' : i === session.index ? 'here' : ''));
      });
    } else {
      const bar = element('progress');
      bar.max = total;
      bar.value = stats.reviewed;
      $('meter').append(bar);
    }
  }

  function renderPair() {
    const { pairs, index, reviews, revealed } = session;
    const { choice, note } = reviews[index];
    const pair = pairs[index];
    const { left, right } = PairScope.sides(session);
    $('promptNo').textContent = 'Prompt ' + pad(index + 1);
    $('prompt').textContent = pair.prompt;
    $('nameA').textContent = revealed ? pair['model_' + left] : 'Response A';
    $('nameB').textContent = revealed ? pair['model_' + right] : 'Response B';
    $('answerA').textContent = pair['answer_' + left];
    $('answerB').textContent = pair['answer_' + right];
    $('position').textContent = `${pad(index + 1)} / ${pad(pairs.length)}`;
    $('prev').disabled = index === 0;
    $('next').disabled = index === pairs.length - 1;
    $('noteButton').querySelector('span').textContent = note ? 'Edit note' : 'Add note';
    $('clearVote').hidden = !choice;
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset.choice === choice));
    }
  }

  function chart(label, count, total, color) {
    const heading = element('div', label, 'barLabel');
    const pct = total ? Math.round(count * 100 / total) + '%' : '—';
    heading.append(element('span', `${count} · ${pct}`));
    const track = element('div', '', 'track');
    const fill = element('div', '', color);
    fill.style.width = total ? (100 * count / total) + '%' : '0';
    track.append(fill);
    $('resultBody').append(heading, track);
  }

  function renderResults(stats) {
    const { pairs, revealed } = session;
    const body = $('resultBody');
    const headline = revealed ? 'Model preferences' : 'Preferences by position';
    body.replaceChildren(element('h2', headline),
      element('p', `${quantity(stats.judged, 'judgment')} · ${stats.skip} skipped · ${stats.open} unanswered`));
    chart(revealed ? pairs[0].model_a : 'Response A', revealed ? stats.a : stats.left, stats.judged);
    chart('Tie', stats.tie, stats.judged, 'tie');
    chart(revealed ? pairs[0].model_b : 'Response B', revealed ? stats.b : stats.right, stats.judged, 'other');
    body.append(element('p', 'Shares include ties. Skipped and unanswered pairs are excluded.'));
    if (!revealed) {
      body.append(element('p', 'A and B are randomized for each prompt. Reveal model names to see the breakdown by model.'));
    } else {
      body.append(element('p', `Position check · A preferred ${quantity(stats.left, 'time')}, B preferred ${quantity(stats.right, 'time')}. ${quantity(stats.afterReveal, 'review')} recorded after reveal.`));
    }
    $('resume').textContent = stats.open ? 'Continue review' : 'Review pairs';
    $('reveal').hidden = revealed;
    $('export').hidden = !revealed;
  }

  function render() {
    const stats = PairScope.summarize(session);
    $('compare').hidden = showResults;
    $('results').hidden = !showResults;
    $(showResults ? 'resultsTab' : 'compareTab').setAttribute('aria-current', 'page');
    $(showResults ? 'compareTab' : 'resultsTab').removeAttribute('aria-current');
    const setType = session.title === 'Everyday reasoning' && session.pairs.length === demoPairs.length &&
      session.pairs.every((row, i) => row.id === demoPairs[i].id && row.prompt === demoPairs[i].prompt)
      ? 'Demo set' : 'Custom set';
    const n = session.pairs.length;
    $('setType').textContent = showResults ? session.title : `${setType}  /  ${quantity(n, 'pair')}`;
    $('title').textContent = showResults ? 'Results' : session.title;
    $('mode').querySelector('span').textContent = session.revealed ? 'Models revealed' : 'Models hidden';
    $('mode').querySelector('svg').toggleAttribute('hidden', session.revealed);
    renderProgress(stats);
    if (showResults) renderResults(stats);
    else renderPair();
  }

  const judgeLink = () => location.hash === '#reliability' || location.hash === '#coverage';
  function showWorkspace(next) {
    workspace = next;
    const multi = next !== 'solo';
    $('panel').hidden = $('panelOpen').hidden = next !== 'panel';
    $('panelClear').hidden = next !== 'panel' || $('panelOutput').hidden;
    $('arena').hidden = $('arenaOpen').hidden = next !== 'arena';
    $('judge').hidden = $('judgeCreate').hidden = $('judgeOpen').hidden = next !== 'judge';
    document.title = next === 'judge' ? 'PairScope · Judge reliability' : 'PairScope · Blind comparison';
    if (next === 'judge' && !judgeLink()) location.hash = judge.link();
    if (next !== 'judge' && judgeLink()) location.hash = '';
    $('solo').hidden = $('import').hidden = $('shortcuts').hidden = multi;
    for (const id of ['compareTab', 'resultsTab', 'panelTab', 'arenaTab', 'judgeTab']) $(id).removeAttribute('aria-current');
    if (multi) {
      $(next + 'Tab').setAttribute('aria-current', 'page');
      $(next + 'Title').focus({ preventScroll: true });
      if (next === 'arena') arena.enter();
      if (next === 'judge') judge.enter();
      window.scrollTo(0, 0);
    }
  }
  $('panelTab').onclick = () => showWorkspace('panel');
  $('arenaTab').onclick = () => showWorkspace('arena');
  $('judgeTab').onclick = () => showWorkspace('judge');
  window.addEventListener('hashchange', () => {
    if (judgeLink()) {
      if (workspace !== 'judge') showWorkspace('judge');
      else judge.enter();
    }
    if (!location.hash && workspace === 'judge') navigate(session.index, showResults);
  });

  function navigate(index, results = false) {
    if (index < 0 || index >= session.pairs.length) return;
    if (workspace !== 'solo') showWorkspace('solo');
    session.index = index;
    showResults = results;
    persist();
    render();
    if (results) $('title').focus({ preventScroll: true });
    else $('prompt').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function choose(choice) {
    PairScope.vote(session, choice);
    const next = PairScope.nextOpen(session);
    const complete = next === -1;
    notify(`Pair ${session.index + 1} · ${labels[choice]}${complete ? ' · Review complete' : ''}`);
    navigate(complete ? session.index : next, complete);
  }

  $('compareTab').onclick = () => navigate(session.index);
  $('resultsTab').onclick = () => navigate(session.index, true);
  $('resume').onclick = () => {
    const index = session.reviews[session.index].choice ? PairScope.nextOpen(session) : session.index;
    navigate(Math.max(0, index));
  };
  $('prev').onclick = () => navigate(session.index - 1);
  $('next').onclick = () => navigate(session.index + 1);
  for (const button of buttons) button.onclick = () => choose(button.dataset.choice);
  $('clearVote').onclick = () => {
    PairScope.vote(session, null);
    navigate(session.index);
  };

  $('reveal').onclick = () => confirmAction('Reveal model names?',
    'Names will appear in results and comparisons for the rest of this session. Future votes will be marked as made after reveal.',
    'Reveal models', () => {
      session.revealed = true;
      navigate(session.index, true);
    });

  $('reset').onclick = () => confirmAction('Reset all reviews?',
    'This clears every vote and note, hides model names and shuffles the sides again. It cannot undo knowledge of a previous reveal.',
    'Reset reviews', () => {
      session = PairScope.start(session.pairs, randomSeed(), session.title);
      panel.guard();
      arena.guard();
      judge.guard();
      navigate(0);
    });

  $('noteButton').onclick = () => {
    $('note').value = session.reviews[session.index].note;
    $('noteBox').showModal();
  };
  $('saveNote').onclick = () => {
    session.reviews[session.index].note = $('note').value;
    $('noteBox').close();
    persist();
    renderPair();
  };

  function listPairs() {
    const filter = $('filter').value;
    $('list').replaceChildren();
    session.pairs.forEach(({ prompt }, i) => {
      const { note, choice } = session.reviews[i];
      if (filter !== 'all' && (filter === 'notes' ? !note : filter !== (choice || 'open'))) return;
      const row = element('button', pad(i + 1));
      row.append(element('span', prompt.slice(0, 120)), element('small', labels[choice] || 'Open'));
      if (i === session.index) row.setAttribute('aria-current', 'step');
      row.onclick = () => {
        $('browser').close();
        navigate(i);
      };
      $('list').append(row);
    });
    if (!$('list').childElementCount) $('list').append(element('p', 'No matching pairs.'));
  }
  $('progress').onclick = () => {
    $('filter').value = 'all';
    listPairs();
    $('browser').showModal();
    $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  };
  $('filter').onchange = listPairs;

  let pending;
  $('importBox').onclose = () => {
    pending = null;
    $('file').value = '';
  };
  $('import').onclick = () => {
    pending = null;
    $('file').value = '';
    $('fileStatus').textContent = '';
    $('openFile').disabled = true;
    $('importBox').showModal();
  };
  $('file').onchange = async () => {
    const file = $('file').files[0];
    $('openFile').disabled = true;
    pending = null;
    if (!file) {
      $('fileStatus').textContent = '';
      return;
    }
    try {
      if (file.size > PairScope.MAX_FILE) throw new Error('Files must be at most 16 MiB.');
      const text = await file.text();
      if (file !== $('file').files[0]) return;
      pending = PairScope.parse(text, randomSeed());
      const count = PairScope.summarize(pending);
      const n = pending.pairs.length;
      $('fileStatus').textContent = `${quantity(n, 'pair')} · ${count.reviewed} reviewed${pending.revealed ? ' · Models revealed' : ''}`;
      $('openFile').disabled = false;
    } catch (error) {
      $('fileStatus').textContent = error.message;
    }
  };
  function replace(data) {
    $('importBox').close();
    session = data;
    panel.guard();
    arena.guard();
    judge.guard();
    navigate(data.index);
  }
  $('openFile').onclick = () => replace(pending);
  $('demo').onclick = () => replace(demo());

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = element('a');
    link.href = url;
    link.download = 'pairscope-' + name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  $('export').onclick = () => download('judgments.jsonl',
    PairScope.report(session).map(row => JSON.stringify(row)).join('\n') + '\n', 'application/x-ndjson');
  function downloadSession() {
    download('session.json', JSON.stringify(session), 'application/json');
  }

  $('snapshot').onclick = () => confirmAction('Download session?',
    'This JSON file contains all prompts, answers, model names, notes and progress in plain text. Import it to resume on another device.',
    'Download', downloadSession);

  $('shortcuts').onclick = () => $('help').showModal();
  for (const button of document.querySelectorAll('.close, .cancel, .closeNote')) {
    button.onclick = () => button.closest('dialog').close();
  }
  document.addEventListener('keydown', event => {
    if (workspace !== 'solo' || event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.isComposing ||
      document.querySelector('dialog[open]') || event.target.matches('textarea,input,select,[contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (key.length === 1 && !$('enableKeys').checked) return;
    const shortcuts = new Map([
      ['?', $('shortcuts')], ['g', $('progress')],
      ['n', $('noteButton')], ['arrowleft', $('prev')], ['arrowright', $('next')],
      ['1', buttons[0]], ['2', buttons[3]], ['t', buttons[1]], ['s', buttons[2]],
    ]);
    if (!shortcuts.has(key) || (showResults && !['?', 'g'].includes(key))) return;
    event.preventDefault();
    shortcuts.get(key).click();
  });

  loadData();
  render();
  if (judgeLink()) showWorkspace('judge');
})();
