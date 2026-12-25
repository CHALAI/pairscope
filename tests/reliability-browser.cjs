'use strict';

// Optional offline smoke test. Use a local playwright-core and Chromium.
const { chromium } = require('playwright-core');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const R = require('../src/reliability.js');
const { build } = require('../scripts/build.js');

const root = join(__dirname, '..');
const sample = name => join(root, 'examples', 'reliability', name + '.jsonl');
const upload = rows => ({ name: 'votes.jsonl', mimeType: 'application/x-ndjson', buffer: Buffer.from(R.jsonl(rows)) });

async function exercise(browser, file, width) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  const id = name => page.locator('#' + name);
  const click = name => id(name).click();
  const text = name => id(name).textContent();
  const fit = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  const ready = async () => {
    await page.waitForSelector('#judgeOutput');
    await fit();
  };
  async function choose(name) {
    await click(name);
    await ready();
  }
  async function download(name, expected, confirm = true) {
    const event = page.waitForEvent('download');
    await click(name);
    if (confirm) await click('agree');
    const file = await event;
    assert.equal(file.suggestedFilename(), 'pairscope-' + expected);
    return readFileSync(await file.path(), 'utf8');
  }
  async function load(input) {
    await click('judgeOpen');
    await id('judgeFile').setInputFiles(input);
    await choose('judgeLoad');
  }
  try {
    await page.goto(pathToFileURL(file).href + '#coverage');
    await ready();
    assert.equal(await text('judgeReachTitle'), '8 of 16 prompts left out');
    assert.equal(await text('judgeCompletion'), '0 to +50 pp');
    assert.equal(await text('judgeGap'), '0pp');
    assert.match(await text('judgeReachBars'), /87\.5%.*50%/);
    await page.locator('#judgeReachDetails summary').click();
    assert.match(await text('judgeBroadRange'), /−25 to \+50 pp/);
    assert.match(await text('judgeOrderCounts'), /BA order · 24 of 32 usable/);
    await fit();
    await click('judgeMissing');
    assert.equal(await id('judgeFilter').inputValue(), 'missing');
    assert.equal(JSON.parse(await download('judgeExport', 'judge-review.json')).length, 8);
    await page.locator('#judgeList button').first().click();
    assert.match(await text('judgeEvidence'), /Refusal/);
    assert.match(await text('judgeReason'), /0 to \+100 pp/);
    await page.keyboard.press('Escape');
    await choose('judgeComplete');
    assert.equal(await text('judgeGap'), '+50pp');
    assert.equal(await id('judgeMissing').isVisible(), false);
    await choose('judgeObserved');
    await click('judgePlanGaps');
    await id('judgeBudget').fill('4');
    await id('judgePriority').check();
    assert.equal(await id('judgeDownload').isDisabled(), true);
    assert.equal(await id('judgeCoverageExport').isDisabled(), true);
    await click('judgeApply');
    const data = R.demo('selective');
    const actual = R.analyze(data, { budget: 4, priority: 'coverage' });
    assert.match(await text('judgeAllocation'), /12 of 16 prompts covered/);
    const aggregate = await download('judgeCoverageExport', 'coverage.json');
    assert.deepEqual(JSON.parse(aggregate), R.coverageReport(actual));
    assert.doesNotMatch(aggregate, /ticket-1|Harbor|Aspen|Birch|answer_left/);
    assert.equal(await download('judgeDownload', 'judge-next.jsonl'), R.jsonl(actual.plan.tasks));
    await choose('judgeSimulate');
    assert.equal(await text('judgeReachTitle'), '4 of 16 prompts left out');
    assert.equal(await text('judgeGap'), '+33.3pp');
    assert.equal(await text('judgeCompletion'), '+25 to +50 pp');
    await choose('judgeObserved');
    await id('judgeBudget').fill('8');
    await click('judgeApply');
    await click('judgeMerge');
    await id('judgeFile').setInputFiles(sample('recovery'));
    const combined = R.parse(await download('judgeLoad', 'judge-combined.jsonl', false));
    await ready();
    assert.equal(combined.length, 72);
    assert.equal(combined.filter(r => r.winner === 'refusal').length, 8);
    assert.equal(await text('judgeGap'), '+50pp');
    assert.equal(await text('judgeReachTitle'), 'Every prompt is covered');
    assert.equal(await id('judgeDesk').isVisible(), false);
    const additional = R.demo('complete').map(r => ({ ...r, id: 'x-' + r.id, judge: 'Other' }));
    await load(upload([...data, ...additional]));
    assert.match(await text('judgeReachTitle'), /8 prompts only partly covered/);
    await id('judgeFilter').selectOption('partial');
    assert.match(await text('judgeRange'), /of 16$/);
    await id('judgeSelect').selectOption({ index: 1 });
    await ready();
    assert.equal(await text('judgeReachTitle'), '8 of 16 prompts left out');
    assert.equal(await id('judgeSimulate').isVisible(), false);
    // A cheap partial case competes with a wholly missing prompt for two votes.
    await load(upload([...data.slice(0, 3), ...additional.slice(0, 4), ...data.slice(4, 6)]));
    await id('judgeBudget').fill('2');
    await click('judgeApply');
    assert.match(await text('judgeAllocation'), /1 of 2 prompts covered/);
    await id('judgePriority').check();
    await click('judgeApply');
    assert.match(await text('judgeAllocation'), /2 of 2 prompts covered/);
    const prioritized = R.parse(await download('judgeDownload', 'judge-next.jsonl'));
    assert.deepEqual(prioritized.map(row => row.prompt), ['ticket-102', 'ticket-102']);
    await load(upload([data.at(-1)]));
    assert.equal(await text('judgeGap'), 'Insufficient repeats');
    assert.equal(await text('judgeCompletion'), '−50 to +100 pp');
    await click('judgeClear');
    assert.equal(await text('judgeReachTitle'), '');
    await choose('judgeRepeatable');
    assert.ok(page.url().endsWith('#reliability'));
    assert.equal(await text('judgeGap'), '+50pp');
    await choose('judgeVariable');
    assert.equal(await text('judgeGap'), '0pp');
    await choose('judgeSelective');
    assert.ok(page.url().endsWith('#coverage'));
    await click('compareTab');
    await choose('judgeTab');
    assert.equal(await text('judgeGap'), '0pp');
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const dir = mkdtempSync(join(tmpdir(), 'pairscope-coverage-'));
  try {
    const portable = join(dir, 'portable.html');
    writeFileSync(portable, build());
    for (const file of [join(root, 'index.html'), portable]) {
      for (const width of [1360, 390, 320]) {
        await exercise(browser, file, width);
        console.log((file === portable ? 'portable' : 'source') + ' · ' + width + ' px passed');
      }
    }
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
