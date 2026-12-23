// Merge saved sessions locally without passing prompts or notes to the ranker.
const PairArenaSessions = (() => {
  'use strict';
  const session = typeof module === 'undefined' ? PairScope : require('./session.js');
  const arena = typeof module === 'undefined' ? PairArena : require('./arena.js');
  const MAX_SESSIONS = 100;
  const MAX_BYTES = 32 * 1024 * 1024;

  function restore(text, number) {
    let source;
    try { source = JSON.parse(text.trim()); }
    catch { throw new Error('File ' + number + ' needs a downloaded JSON session.'); }
    if (source?.format !== 'pairscope/v1' || !Array.isArray(source.pairs))
      throw new Error('File ' + number + ' needs a downloaded session.');
    // Session import normally fills missing IDs from row numbers. During
    // conversion that could silently change which model was displayed left.
    if (source.pairs.some(p => typeof p?.id !== 'string' || !p.id.trim() || p.id !== p.id.trim()))
      throw new Error('File ' + number + ' needs the original pair IDs to recover the shown sides.');
    try { return session.parse(text); }
    catch (error) { throw new Error('File ' + number + '. ' + error.message); }
  }

  function convert(texts) {
    if (!Array.isArray(texts) || texts.length < 2 || texts.length > MAX_SESSIONS)
      throw new Error('Choose 2–100 downloaded JSON session files.');
    let bytes = 0;
    const seeds = new Set();
    const files = texts.map((text, index) => {
      if (typeof text !== 'string') throw new Error('Each session needs JSON text.');
      const size = session.byteSize(text);
      if (size > session.MAX_FILE) throw new Error('One session exceeds 16 MiB.');
      bytes += size;
      if (bytes > MAX_BYTES) throw new Error('Together the files must be at most 32 MiB.');
      const file = restore(text, index + 1);
      if (seeds.has(file.seed))
        throw new Error('File ' + (index + 1) + ' repeats a session seed. Keep one snapshot per review.');
      seeds.add(file.seed);
      return file;
    });

    const summary = { sessions: files.length, assigned: 0, kept: 0, skipped: 0,
      open: 0, afterReveal: 0, prompts: 0 };
    const prompts = new Map();
    // Stable cluster numbering even when files arrive in a different order.
    files.sort((a, b) => a.seed - b.seed);
    for (const file of files) {
      file.pairs.forEach((pair, i) => {
        summary.assigned++;
        const { choice, afterReveal } = file.reviews[i];
        if (choice === null) { summary.open++; return; }
        if (afterReveal) { summary.afterReveal++; return; }
        if (choice === 'skip') { summary.skipped++; return; }
        const { left, right } = session.sides(file, i);
        if (!prompts.has(pair.prompt)) prompts.set(pair.prompt, []);
        prompts.get(pair.prompt).push({
          left: pair['model_' + left], right: pair['model_' + right], winner: choice,
        });
      });
    }

    // Group by prompt rather than reviewer. A prompt can span many pairs.
    const rows = [];
    const order = (a, b) => a === b ? 0 : a < b ? -1 : 1;
    for (const votes of prompts.values()) {
      const prompt = 'p' + (++summary.prompts);
      votes.sort((a, b) => order(a.left, b.left) || order(a.right, b.right) || order(a.winner, b.winner));
      for (const vote of votes) rows.push({ id: 'v' + (++summary.kept), prompt, ...vote });
    }
    if (!rows.length) throw new Error('No blind wins or ties were recorded in these sessions.');
    // Check the same constraints as the judgment-file importer before output.
    const checked = arena.parse(rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    return { rows: checked, summary };
  }

  return { convert, MAX_SESSIONS, MAX_BYTES };
})();

if (typeof module !== 'undefined') module.exports = PairArenaSessions;
