#!/usr/bin/env node
'use strict';

const { readFileSync, statSync } = require('node:fs');
const engine = require('../src/reliability.js');

const usage = [
  'Usage: node scripts/reliability.js FILE.jsonl [--resamples N] [--seed N] [--budget N]',
  '                                   [--priority cases|coverage] [--plan | --cases | --coverage]',
  '       node scripts/reliability.js PAIRS.jsonl --template --judge ID --judge-version VERSION',
  '                                   [--rubric-version VERSION] [--seed N]',
  '       node scripts/reliability.js FILE.jsonl --returns DONE.jsonl [--seed N] [--budget N] [--priority MODE]',
  '       node scripts/reliability.js --demo repeatable|variable|selective|complete [--rows | analysis options]',
  '       node scripts/reliability.js --demo recovery --rows',
  '',
  'Write a pairscope-reliability/v1 JSON report to stdout, including IDs and counts.',
  '  --budget N      Allow 0–10000 follow-up judgments, including pending tasks (default 8).',
  '  --priority MODE Pick cases (cheapest gaps first, default) or coverage (uncovered prompts first).',
  '  --coverage      Show only aggregate statistics, coverage ranges and plan counts without IDs.',
  '  --resamples N   Resample prompts 0–10000 times (default 500).',
  '  --seed N        Integer in 1–2147483646 (default 73129).',
  '  --plan          Export private JSONL tasks within budget.',
  '  --cases         Export private JSONL evidence for all cases, including sparse cases.',
  '  --template      Turn raw pairs into private JSONL tasks with two trials in each order.',
  '  --returns FILE  Merge completed pending or planned tasks into a new private JSONL file on stdout.',
  '  --rows          Export demo judgments as JSONL.',
  '',
  'Examples',
  '  node scripts/reliability.js --demo selective --coverage --priority coverage',
  '  node scripts/reliability.js examples/sample.jsonl --template --judge J --judge-version v1',
  'See docs/reliability.md for the schema, matching and limitations.',
].join('\n');

function read(path) {
  const info = statSync(path);
  if (!info.isFile()) throw new Error('Choose a regular file.');
  if (info.size > engine.MAX_BYTES) throw new Error('File exceeds 32 MiB.');
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
}

function load(argv) {
  const flags = new Map(), modes = ['--template', '--rows', '--plan', '--cases', '--coverage'];
  const numbers = ['--resamples', '--budget', '--seed'];
  const labels = ['--judge', '--judge-version', '--rubric-version'];
  let path = null;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (!flag.startsWith('-')) {
      if (path !== null) throw new Error('Supply one input file.');
      path = flag;
      continue;
    }
    if (flags.has(flag)) throw new Error('Supply each flag only once.');
    if (modes.includes(flag)) { flags.set(flag, true); continue; }
    if (![...numbers, ...labels, '--demo', '--returns', '--priority'].includes(flag)) throw new Error('Unknown flag. See --help.');
    const value = argv[++i];
    if (!value || value.startsWith('--')) throw new Error('Missing value for ' + flag + '.');
    if (numbers.includes(flag) && !/^\d+$/.test(value)) throw new Error('Use an integer for ' + flag + '.');
    flags.set(flag, numbers.includes(flag) ? Number(value) : value);
  }
  if (Number(!!path) + Number(flags.has('--demo')) !== 1)
    throw new Error('Choose one input file or --demo. See --help.');
  if (modes.filter(f => flags.has(f)).length > 1) throw new Error('Choose one output mode.');
  const mode = modes.find(f => flags.has(f)), demo = flags.get('--demo'), returned = flags.get('--returns');
  if (returned && (demo || mode || flags.has('--resamples')))
    throw new Error('Use --returns with an input file and optional seed, budget and priority.');
  flags.delete(mode);
  flags.delete('--demo');
  flags.delete('--returns');
  const options = Object.fromEntries([...flags].map(([k, v]) => [k.slice(2).replace('-', '_'), v]));
  if (mode === '--template') {
    if (!path || flags.has('--budget') || flags.has('--resamples') || flags.has('--priority'))
      throw new Error('Use --template with raw pairs, judge settings and an optional seed.');
    return engine.jsonl(engine.template(engine.parsePairs(read(path)), options));
  }
  if (mode === '--rows' && (!demo || flags.size)) throw new Error('Use --rows with --demo only.');
  if (labels.some(f => flags.has(f))) throw new Error('Judge settings apply only to --template.');
  if (demo === 'recovery') {
    if (mode !== '--rows') throw new Error('Use --demo recovery --rows for the eight completed example tasks.');
    return engine.jsonl(engine.recovery());
  }
  const rows = demo ? engine.demo(demo) : engine.parse(read(path));
  if (returned) return engine.jsonl(engine.merge(rows, engine.parse(read(returned)), options));
  if (mode === '--rows') return engine.jsonl(rows);
  const result = engine.analyze(rows, options);
  if (mode === '--cases') return engine.jsonl(engine.review(rows, result));
  if (mode === '--plan') return engine.jsonl(result.plan.tasks);
  const report = engine.report(result);
  if (mode === '--coverage') {
    const { cases, ...aggregate } = report;
    return { ...aggregate, format: 'pairscope-coverage/v1' };
  }
  return report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else {
    try {
      const result = load(args);
      process.stdout.write(typeof result === 'string' ? result : JSON.stringify(result, null, 2) + '\n');
    } catch (error) {
      console.error('PairScope reliability: ' + (error.path ? 'Cannot read input file.' : error.message));
      process.exitCode = 1;
    }
  }
}

module.exports = { load };
