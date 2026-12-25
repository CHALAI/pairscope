'use strict';

// Build one portable file with no network, bundler or runtime dependencies.
const { createHash } = require('node:crypto');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const version = '1.4.0';
const root = path.resolve(__dirname, '..');
const source = file => readFileSync(path.join(root, file), 'utf8').replace(/\r\n?/g, '\n');
const dataURI = (file, mime) => `data:${mime};base64,${Buffer.from(source(file)).toString('base64')}`;
const hash = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";

function build() {
  const logo = dataURI('src/mark.svg', 'image/svg+xml');
  const drawing = dataURI('src/orbit.svg', 'image/svg+xml');
  const sample = dataURI('examples/sample.jsonl', 'application/x-ndjson');
  const styles = source('src/app.css').replace('url(orbit.svg)', `url(${drawing})`) +
    '\n' + source('src/order.css') + '\n' + source('src/reliability.css');
  const license = source('LICENSE');
  const scripts = [];
  let html = source('index.html')
    .replaceAll('src/mark.svg', logo)
    .replace('href="examples/sample.jsonl"', `href="${sample}"`)
    .replace('  <link rel="stylesheet" href="src/order.css">\n', '')
    .replace('  <link rel="stylesheet" href="src/reliability.css">\n', '')
    .replace('<link rel="stylesheet" href="src/app.css">', () => `<style>${styles}</style>`)
    .replace(/  <script defer src="(src\/[\w.-]+\.js)"><\/script>\n/g, (_, file) => {
      scripts.push(source(file));
      return '';
    });

  if (scripts.length !== 14 || scripts.some(text => /<\/script/i.test(text)) ||
      /<\/style/i.test(styles) || license.includes('-->')) {
    throw new Error('Check source markup before embedding scripts, styles and attribution.');
  }

  // Inline scripts run only after the complete interface has been parsed.
  const tags = scripts.map(text => `  <script>${text}</script>`).join('\n');
  const policy = [
    "default-src 'none'",
    'script-src ' + scripts.map(hash).join(' '),
    'style-src ' + hash(styles),
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
    "connect-src 'none'",
    "worker-src blob:",
  ].join('; ');
  html = html
    .replace(/(http-equiv="Content-Security-Policy" content=")[^"]+"/, (_, prefix) => prefix + policy + '"')
    .replace('<head>', () => `<head>\n  <!-- PairScope ${version}\n${license}  -->`)
    .replace('</body>', () => tags + '\n</body>');
  if (!html.includes(policy) || /(?:src|href)="(?:src|examples)\//.test(html) ||
      html.includes('url(orbit.svg)')) throw new Error('An asset or policy failed to embed.');
  return html;
}

if (require.main === module) {
  const output = process.argv[2] || path.join(root, 'dist', `pairscope-${version}.html`);
  const html = build();
  mkdirSync(path.dirname(output), { recursive: true });
  writeFileSync(output, html);
  console.log(`Wrote ${output} (${Buffer.byteLength(html)} bytes)`);
}
module.exports = { build };
