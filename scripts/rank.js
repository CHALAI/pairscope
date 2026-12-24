#!/usr/bin/env node
'use strict';

const { readFileSync, statSync } = require('node:fs');
const arena = require('../src/arena.js');

const usage = [
  'Usage: node scripts/rank.js FILE.jsonl [--resamples N] [--seed N] [--ties POLICY] [--group NAME | --ungrouped]',
  'Write a pairscope-rank/v1 comparison report to stdout.',
  '  --ties half       Split ties and both_bad (default).',
  '  --ties drop_bad   Omit both_bad and split ordinary ties.',
  '  --ties decisive   Omit both kinds of ties.',
  '  --resamples N     Bootstrap prompt clusters 0–10000 times (default 500).',
  '  --seed N          Integer in 1–2147483646 (default 73129).',
  '  --group NAME      Restrict the analysis to one exact group value.',
  '  --ungrouped       Restrict the analysis to comparisons with no group field.',
  'The report includes model names and the selected group. Record your input version privately.',
].join('\n');

function readInput(argv, allowHtml = false) {
  let path = null;
  const flags = new Map();
  const allowed = new Set(['--resamples', '--seed', '--ties', '--group', '--ungrouped']);
  if (allowHtml) allowed.add('--html');
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith('-')) {
      if (path !== null) throw new Error('Choose one JSON Lines file.');
      path = key;
      continue;
    }
    if (!allowed.has(key)) throw new Error('Unknown flag. See --help.');
    if (flags.has(key)) throw new Error('Supply ' + key + ' only once.');
    if (key === '--ungrouped' || key === '--html') {
      flags.set(key, true);
      continue;
    }
    const value = argv[++i];
    if (value === undefined || value.startsWith('--') || !value.trim())
      throw new Error('Missing value for ' + key + '.');
    if (key === '--resamples' || key === '--seed') {
      if (!/^\d+$/.test(value)) throw new Error('Use an integer for ' + key + '.');
      flags.set(key, Number(value));
    } else flags.set(key, value);
  }
  if (!path) throw new Error('Choose a JSON Lines file. See --help.');
  const info = statSync(path);
  if (!info.isFile()) throw new Error('Choose a regular file.');
  if (info.size > arena.MAX_BYTES) throw new Error('File exceeds 64 MiB.');
  let rows = arena.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path)));
  const source = { type: 'jsonl' };
  if (flags.has('--group') || flags.has('--ungrouped')) {
    if (flags.has('--group') && flags.has('--ungrouped'))
      throw new Error('Choose either --group or --ungrouped.');
    rows = rows.filter(row => row.group === flags.get('--group'));
    if (!rows.length) throw new Error('No comparisons in this group.');
    source.group = flags.get('--group') ?? null;
    flags.delete('--group');
    flags.delete('--ungrouped');
  }
  const html = flags.delete('--html');
  const options = Object.fromEntries([...flags].map(([key, value]) => [key.slice(2), value]));
  return { rows, options, source, html };
}

function load(argv) {
  const { rows, options, source } = readInput(argv);
  return { ...arena.analyze(rows, options), source };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else {
    try {
      process.stdout.write(JSON.stringify(load(args), null, 2) + '\n');
    } catch (error) {
      console.error('PairScope rankings: ' + error.message);
      process.exitCode = 1;
    }
  }
}
module.exports = { load, readInput };
