'use strict';

// Run after coverage.js. The test against the full study specification keeps
// small smoke runs from silently replacing the published visualization.
const assert = require('node:assert/strict');
const { settings } = require('./coverage.js');
const { results, config } = require('./coverage.json');
assert.deepEqual(config, settings);
assert.deepEqual(results.map(r => r.correlation), settings.correlations);

const dark = '#141E35', muted = '#526078', rule = '#DCDFE9';
const colors = { prompt: '#2743CA', vote: '#AE4A0D' };
const svg = [`<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="590" viewBox="0 0 1100 590" role="img" aria-labelledby="title desc">
<title id="title">Bootstrap coverage by within-prompt correlation</title>
<desc id="desc">Blue circles resample whole prompts. Orange diamonds resample individual votes. Whiskers show two Monte Carlo standard errors on each side. Detailed values are in the table below the chart.</desc>
<rect x="1" y="1" width="1098" height="588" rx="18" fill="#FFFFFF" stroke="${rule}"/>
<g font-family="Arial, sans-serif" font-size="16" fill="${dark}">`];

function text(x, y, value, color = dark, size = 16, weight = 400, anchor = 'start') {
  svg.push(`<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${value}</text>`);
}
function line(x, y, x2, y2, color = rule, thickness = 1, dash = '') {
  svg.push(`<line x1="${x}" y1="${y}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${thickness}"${dash ? ' stroke-dasharray="' + dash + '"' : ''}/>`);
}
function mark(x, y, unit) {
  svg.push(unit === 'prompt'
    ? `<circle cx="${x}" cy="${y}" r="6" fill="${colors.prompt}"/>`
    : `<path d="M ${x} ${y-7} l7 7 -7 7 -7 -7z" fill="${colors.vote}"/>`);
}
function x(coverage) { return 210 + (coverage - 0.5) * 860; }

text(36, 49, 'Do the intervals cover the true margin?', dark, 28, 700);
text(36, 81, 'Synthetic panels   /   40 prompts × 4 reviewers   /   1,000 panels per condition', muted);
mark(809, 38, 'prompt');
text(827, 44, 'Resample prompts', colors.prompt, 17, 700);
mark(809, 72, 'vote');
text(827, 78, 'Resample votes', colors.vote, 17, 700);
line(34, 106, 1066, 106);
text(36, 137, 'Correlation', dark, 17, 700);
text(210, 137, 'Coverage of a nominal 95% interval', dark, 17, 700);
text(765, 137, 'Mean interval width', dark, 17, 700);
text(36, 163, 'Within prompt', muted, 14);
text(765, 163, 'Margin units', muted, 14);
for (let j = 50; j <= 100; j += 10) {
  line(x(j/100), 176, x(j/100), 507);
  text(x(j/100), 163, j + '%', muted, 14, 400, 'middle');
}
line(x(0.95), 176, x(0.95), 507, muted, 1.5, '5 5');
line(740, 124, 740, 507);
results.forEach((row, i) => {
  const center = 214 + 84 * i;
  text(36, center + 7, row.correlation.toFixed(2), dark, 22, 700);
  if (i) line(34, center - 42, 1066, center - 42);
  for (const unit of ['prompt', 'vote']) {
    const { coverage, width } = row[unit];
    const y = center + (unit === 'prompt' ? -15 : 15);
    const color = colors[unit];
    const low = x(coverage.mean - 2 * coverage.mcse);
    const high = x(coverage.mean + 2 * coverage.mcse);
    assert.ok(low >= x(0.5) && high <= x(1) && width.mean <= 0.6);
    line(low, y, high, y, color, 2);
    for (const end of [low, high]) line(end, y-4, end, y+4, color, 2);
    mark(x(coverage.mean), y, unit);
    text(712, y+6, (100*coverage.mean).toFixed(1) + '%', color, 17, 700, 'end');
    svg.push(`<rect x="765" y="${y-6}" height="12" width="${width.mean*370}" fill="${color}" rx="3"/>`);
    text(1058, y+6, width.mean.toFixed(3), color, 17, 700, 'end');
  }
});
line(34, 516, 1066, 516);
text(36, 546, 'Dashed line at 95%. Whiskers show ±2 Monte Carlo standard errors for the estimated coverage.', muted, 15);
text(36, 571, 'Each interval uses 2,000 bootstrap resamples. The true preference margin is +0.10.', muted, 15);
svg.push('</g>', '</svg>');
console.log(svg.join('\n'));
