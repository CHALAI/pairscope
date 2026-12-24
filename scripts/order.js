#!/usr/bin/env node
'use strict';

const { readInput } = require('./rank.js');
const { analyzeOrder } = require('../src/order.js');

const usage = [
  'Usage: node scripts/order.js FILE.jsonl [--resamples N] [--seed N] [--ties POLICY]',
  '                             [--group NAME | --ungrouped] [--html]',
  'Write a pairscope-order/v1 report to stdout. Use --html for standalone HTML.',
  '  --ties half       Split ties and both_bad (default).',
  '  --ties drop_bad   Omit both_bad and split ordinary ties.',
  '  --ties decisive   Omit both kinds of ties.',
  '  --resamples N     Bootstrap prompt clusters 0–10000 times (default 500).',
  '  --seed N          Integer in 1–2147483646 (default 73129).',
  '  --group NAME      Select one exact group.',
  '  --ungrouped       Select comparisons with no group.',
  'The report includes model names and the selected group. See docs/order.md.',
].join('\n');

function load(argv) {
  const { rows, options, source, html } = readInput(argv, true);
  const report = { ...analyzeOrder(rows, options), source };
  return html ? require('../src/order-html.js').renderOrderHtml(report) : report;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(usage);
  else {
    try {
      const result = load(args);
      process.stdout.write((typeof result === 'string' ? result : JSON.stringify(result, null, 2)) + '\n');
    } catch (error) {
      console.error('PairScope order: ' + (error.path ? 'Cannot read input file.' : error.message));
      process.exitCode = 1;
    }
  }
}
module.exports = { load };
