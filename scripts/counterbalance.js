#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { join, resolve } = require('node:path');
const scope = require('../src/session.js');
const arena = require('../src/arena.js');

const DEFAULT_SEED = 73129, MODULUS = 2147483647;
const usage = [
  'Usage: node scripts/counterbalance.js INPUT.jsonl NEWDIR [--seed 73129]',
  'Supply a raw comparison set with one pair per line. Choose a new private directory.',
  'Use an integer seed in 1–2147483646. Each seed reproduces one round.',
  'Give reviewer-1.json and reviewer-2.json to separate reviewers.',
  'Keep manifest.private.json with the organizer. See docs/counterbalance.md.',
].join('\n');

function readRows(input) {
  const info = fs.statSync(input);
  if (!info.isFile()) throw new Error('Choose a regular input file.');
  if (info.size > scope.MAX_FILE) throw new Error('Input exceeds 16 MiB.');
  const buffer = fs.readFileSync(input);
  if (buffer.length > scope.MAX_FILE) throw new Error('Input exceeds 16 MiB.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  const rows = [];
  for (const [i, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); }
    catch { throw new Error('Invalid JSON on line ' + (i+1) + '. Use raw JSON Lines, one pair per line.'); }
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        ['format','pairs','reviews','revealed','afterReveal'].some(key => Object.hasOwn(row, key)))
      throw new Error('Use raw comparison objects only. Saved sessions are not accepted.');
    rows.push(row);
    if (rows.length > 2000) throw new Error('Use at most 2,000 pairs.');
  }
  return rows;
}

// Park–Miller, followed by a Fisher–Yates shuffle. Draw the extra position
// for an odd-sized set before shuffling. Keep the original prompt order.
function create(rows, seed = DEFAULT_SEED) {
  if (!Number.isInteger(seed) || seed < 1 || seed >= MODULUS)
    throw new Error('Choose an integer seed from 1 to 2147483646.');
  const pairs = scope.start(rows, seed).pairs;
  // Check the converter's stricter model label rules before collecting votes.
  arena.validate([{ id:'v', prompt:'p', left:pairs[0].model_a, right:pairs[0].model_b, winner:'tie' }]);
  let state = seed;
  const draw = () => (state = state * 48271 % MODULUS);
  const pick = n => Math.floor(draw() / MODULUS * n);
  // Small consecutive seeds otherwise put every one-prompt round's extra
  // assignment on the same side for tens of thousands of rounds.
  for (let i = 0; i < 5; i++) draw();
  const count = pairs.length, left = Math.floor(count/2) + (count % 2 ? pick(2) : 0);
  const desired = pairs.map((_,i) => i < left ? 'a' : 'b');
  for (let i = count-1; i > 0; i--) {
    const j = pick(i+1);
    [desired[i], desired[j]] = [desired[j], desired[i]];
  }

  // Disjoint seed ranges prevent collisions across rounds with different
  // master seeds. Ask the native engine about both sides of each candidate.
  const seeds = [seed, seed + MODULUS];
  const reserved = new Set(pairs.map(pair => pair.id));
  const mapping = pairs.map((pair, i) => {
    const sourceId = pair.id;
    for (let attempt = 0; attempt < 10000; attempt++) {
      const generatedId = 'p' + draw().toString(36).padStart(6, '0');
      if (reserved.has(generatedId)) continue;
      const probe = [{ id: generatedId }];
      const shown = seeds.map(seed => scope.sides({seed, pairs:probe}, 0).left);
      if (shown[0] !== desired[i] || shown[1] === shown[0]) continue;
      reserved.add(generatedId);
      pair.id = generatedId;
      return { sourceId, generatedId };
    }
    throw new Error('Could not assign opposite positions. Try another seed.');
  });
  // Validate again after replacing IDs, which can increase normalized size.
  const sessions = seeds.map((value,i) => scope.start(pairs, value, 'Review ' + (i+1)));
  const reviewers = seeds.map((value,i) => ({
    file: 'reviewer-' + (i+1) + '.json', seed: value, modelALeft: i ? count-left : left,
  }));
  const distinctPrompts = new Set(pairs.map(pair => pair.prompt)).size;
  return { sessions, manifest: { format:'pairscope-counterbalance/v1', seed, reviewers, distinctPrompts, mapping } };
}

function writeNew(directory, files) {
  const dir = resolve(directory);
  try { fs.mkdirSync(dir, {mode:0o700}); }
  catch { throw new Error('Choose a new directory in an existing, writable parent.'); }
  const created = [];
  try {
    for (const [name, text] of files) {
      const path = join(dir, name), fd = fs.openSync(path, 'wx', 0o600);
      created.push(path);
      try { fs.writeFileSync(fd, text); }
      finally { fs.closeSync(fd); }
    }
  } catch {
    // Limit cleanup to files created by this run. Never remove a tree.
    for (const path of created) {
      try { fs.unlinkSync(path); } catch {}
    }
    try { fs.rmdirSync(dir); } catch {}
    throw new Error('Could not finish the round. Discard any incomplete files.');
  }
}

function run(args) {
  const [input, directory, option, value] = args;
  if (![2,4].includes(args.length) || !input.trim() || !directory.trim() ||
      input.startsWith('-') || directory.startsWith('-') ||
      (args.length === 4 && (option !== '--seed' || !/^\d+$/.test(value))))
    throw new Error('Supply INPUT.jsonl NEWDIR and optionally --seed N. See --help.');
  const { sessions, manifest } = create(readRows(input), value === undefined ? DEFAULT_SEED : Number(value));
  const files = sessions.map((s,i) => {
    const text = JSON.stringify(s) + '\n';
    if (scope.byteSize(text) > scope.MAX_FILE) throw new Error('A session exceeds 16 MiB.');
    return [manifest.reviewers[i].file, text];
  });
  files.push(['manifest.private.json', JSON.stringify(manifest, null, 2) + '\n']);
  writeNew(directory, files);
  return { pairs: manifest.mapping.length, distinctPrompts: manifest.distinctPrompts };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else {
    try {
      const { pairs, distinctPrompts } = run(args);
      console.log('Wrote reviewer-1.json and reviewer-2.json with ' + pairs + ' pairs each. Keep manifest.private.json private.');
      if (pairs !== distinctPrompts)
        console.error('Repeated prompts. Rankings groups identical prompt text, while Panel keeps distinct pair IDs.');
    } catch (error) {
      console.error('PairScope counterbalance failed. ' + (error.path ? 'Cannot read the input file.' : error.message));
      process.exitCode = 1;
    }
  }
}
module.exports = { run, create };
