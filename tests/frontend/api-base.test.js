const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('frontend API base uses a relative /api path', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const match = html.match(/const API = '([^']+)';/);

  assert.ok(match, 'expected API constant to exist in public/index.html');
  assert.equal(match[1], '/api');
});

test('draft review renders duplicate candidates in a dedicated sticky aside', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /class="draft-review-layout"/);
  assert.match(html, /class="draft-review-aside"/);
  assert.match(html, /class="draft-review-main"/);
});

test('duplicate comparison uses a single-column item layout without pronunciation side rail', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.duplicate-item\s*\{\s*display:grid;[\s\S]*grid-template-columns:\s*1fr;/);
  assert.doesNotMatch(html, /class="duplicate-side"/);
  assert.doesNotMatch(html, /class="duplicate-audio/);
});

test('draft editor uses a 3:7 split and manual add reuses the same field layout', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.draft-editor-grid\s*\{\s*display:grid;\s*grid-template-columns:\s*minmax\(180px,\s*\.6fr\)\s*minmax\(0,\s*1\.4fr\);/);
  assert.match(html, /<div class="draft-editor-grid manual-add-grid">/);
  assert.match(html, /<div class="draft-editor-compact">/);
  assert.match(html, /<div class="draft-editor-long">/);
});

test('duplicate sticky panel keeps spacing below controls and scrolls internally', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.duplicate-summary-inline\s*\{[\s\S]*margin-bottom:\s*6px;/);
  assert.match(html, /\.duplicate-list\s*\{[\s\S]*max-height:\s*calc\(100vh - 220px\);/);
  assert.match(html, /\.duplicate-list\s*\{[\s\S]*overflow-y:\s*auto;/);
});

test('smart paste input is compact and lexicon removes helper copy', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /<textarea id="smart-paste-input" style="min-height:\d+px"/);
  assert.doesNotMatch(html, /<textarea id="smart-paste-input" style="min-height:180px"/);
  assert.doesNotMatch(html, /Use search when you know what you want/);
  assert.doesNotMatch(html, /Search runs locally on the confirmed Lexicon entries currently loaded from the server/);
  assert.doesNotMatch(html, /Filters stay lightweight on purpose so the shelf remains quick to scan before you commit to a search/);
});

test('lexicon cards render in a three-column grid with pronunciation beside the word', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.word-grid\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(html, /\.wfront\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;/);
  assert.match(html, /\.word-copy\s*\{\s*flex:\s*1 1 auto;\s*min-width:\s*0;/);
  assert.match(html, /class="word-heading-line"/);
  assert.match(html, /class="word-pronunciation-inline"/);
  assert.match(html, /\.word-footer-row\s*\{[\s\S]*margin-top:\s*auto;[\s\S]*padding-top:\s*14px;[\s\S]*padding-bottom:\s*2px;/);
  assert.doesNotMatch(html, /\.word-footer-row\s*\{[\s\S]*border-top:/);
});

test('lexicon word cards render full collocations and synonyms lists', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.doesNotMatch(html, /collocations\|\|\[\]\)\.slice\(0,2\)/);
  assert.match(html, /class="word-detail-stack"/);
  assert.match(html, /Collocations/);
  assert.match(html, /Synonyms/);
});

test('listening comparison exposes manual and detailed correction view controls', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /id="diff-view-controls"/);
  assert.match(html, /data-listen-view="manual"/);
  assert.match(html, /data-listen-view="detailed"/);
  assert.match(html, /Manual correction/);
  assert.match(html, /Detailed diff/);
});
