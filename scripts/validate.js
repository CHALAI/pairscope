#!/usr/bin/env node
'use strict';

const { readFileSync, statSync } = require('node:fs');
const { MAX_BYTES, parse } = require('../src/arena.js');
const { evaluate, reserve } = require('../src/holdout.js');

function read(path) {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('Choose regular files up to 64 MiB each.');
  return parse(new TextDecoder('utf-8', {fatal:true}).decode(readFileSync(path)));
}

function run(argv) {
  const files = [], options = {};
  for (let i=0; i<argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { files.push(arg); continue; }
    const key = arg.slice(2);
    if (!['ties','resamples','seed','fraction'].includes(key) || Object.hasOwn(options,key))
      throw new Error('Unknown or repeated flag. See --help.');
    const value = argv[++i];
    if (!value || value.startsWith('--')) throw new Error('Supply a value for ' + arg);
    if (key === 'fraction' && !/^(0?\.)[0-9]+$/.test(value)) throw new Error('Expected a decimal fraction.');
    if (key !== 'ties' && key !== 'fraction' && !/^\d+$/.test(value)) throw new Error('Expected an integer for ' + arg);
    options[key] = key === 'ties' ? value : Number(value);
  }
  if (Object.hasOwn(options,'fraction')) {
    if (files.length !== 1) throw new Error('Supply one input when reserving a fraction of prompts.');
    const {fraction, ...config} = options;
    const {train,test} = reserve(read(files[0]), fraction, config.seed);
    const result = evaluate(train, test, config);
    result.settings.reservedFraction = fraction;
    return result;
  }
  if (files.length !== 2) throw new Error('Supply training and held-out votes, in that order. See --help.');
  return evaluate(read(files[0]), read(files[1]), options);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log('node scripts/validate.js TRAIN.jsonl TEST.jsonl [--ties half|drop_bad|decisive] [--resamples N] [--seed N] [--html]');
    console.log('node scripts/validate.js VOTES.jsonl --fraction 0.2 [--ties POLICY] [--resamples N] [--seed N] [--html]');
    console.log('Use distinct judgment IDs and consistent prompt IDs across files. Repeated training prompts are excluded from testing.');
  } else {
    try {
      const html = args.indexOf('--html');
      if (html >= 0) args.splice(html, 1);
      const report = run(args);
      process.stdout.write(html >= 0 ? require('../src/holdout-view.js').render(report) : JSON.stringify(report, null, 2) + '\n');
    }
    catch (error) { console.error('PairScope holdout: ' + error.message); process.exitCode = 1; }
  }
}
module.exports = {run};
