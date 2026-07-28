const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildCorrectionLines,
  buildCorrectionModel,
  renderCorrectionHtml,
} = require('../../public/listening-diff.js');

test('listening correction groups local mistakes instead of cascading repeated tokens', () => {
  const mine = "GM's stock source after all the maker reports better than the expected earning for the third quarter. Plus, while Warner brothers's Dicovery is exploring a sale.";
  const original = "GM's stock soars after the automaker reports better than expected earnings for the third quarter. Plus, why Warner Bros. Discovery is exploring a sale.";

  const lines = buildCorrectionLines(mine, original);

  assert.equal(lines.length, 1);
  const replaceSegments = lines[0].segments.filter((segment) => segment.type === 'replace');

  assert.ok(replaceSegments.some((segment) => segment.mine === 'source' && segment.original === 'soars'));
  assert.ok(
    replaceSegments.some(
      (segment) => segment.mine === 'all the maker' && segment.original === 'the automaker'
    )
  );
  assert.ok(replaceSegments.some((segment) => segment.mine === 'earning' && segment.original === 'earnings'));
  assert.ok(replaceSegments.some((segment) => segment.mine === 'while' && segment.original === 'why'));
  assert.ok(
    replaceSegments.some(
      (segment) =>
        segment.mine.includes("brothers's Dicovery") &&
        segment.original.includes('Bros. Discovery')
    )
  );

  const mineText = lines[0].segments
    .map((segment) => (segment.type === 'equal' ? segment.text : segment.mine))
    .filter(Boolean)
    .join(' ');
  const originalText = lines[0].segments
    .map((segment) => (segment.type === 'equal' ? segment.text : segment.original))
    .filter((value) => value !== undefined && value !== null)
    .join(' ');

  assert.equal(mineText.replace(/\s+/g, ' ').trim(), mine);
  assert.equal(originalText.replace(/\s+/g, ' ').trim(), original);
  assert.equal(
    replaceSegments.filter((segment) => segment.mine === 'better' || segment.original === 'better').length,
    0
  );
});

test('listening correction classifies extra, missing, spelling, and misheard changes', () => {
  const misheard = buildCorrectionModel('source after', 'soars after');
  const extra = buildCorrectionModel('source the after', 'soars after');
  const spelling = buildCorrectionModel('earning after', 'earnings after');
  const missing = buildCorrectionModel('source after', 'soars the after');

  assert.ok(misheard.lines[0].segments.some((segment) => segment.type === 'change' && segment.kind === 'misheard' && segment.mine === 'source' && segment.original === 'soars'));
  assert.ok(extra.lines[0].segments.some((segment) => segment.type === 'change' && segment.kind === 'extra' && segment.mine === 'the' && segment.original === ''));
  assert.ok(spelling.lines[0].segments.some((segment) => segment.type === 'change' && segment.kind === 'spelling' && segment.mine === 'earning' && segment.original === 'earnings'));
  assert.ok(missing.lines[0].segments.some((segment) => segment.type === 'change' && segment.kind === 'missing' && segment.mine === '' && segment.original === 'the'));
});

test('manual correction keeps proper-noun fixes local without wrapping the whole phrase', () => {
  const html = renderCorrectionHtml(
    "Plus, while Warner brothers's Dicovery is exploring a sale.",
    'Plus, why Warner Bros. Discovery is exploring a sale.',
    { mode: 'manual' }
  );

  assert.doesNotMatch(html, /diff-named-fragment/);
  assert.match(html, /Warner <span class="diff-change/);
  assert.match(html, /diff-removed[^>]*>brothers&#39;s Dicovery</);
  assert.match(html, /diff-added[^>]*>Bros\. Discovery</);
});

test('manual correction renders extra words as deletions only and missing words as insertions only', () => {
  const extraHtml = renderCorrectionHtml('source the after', 'soars after', { mode: 'manual' });
  const missingHtml = renderCorrectionHtml('source after', 'soars the after', { mode: 'manual' });

  assert.match(extraHtml, /diff-change-extra/);
  assert.doesNotMatch(extraHtml, /diff-change-extra[\s\S]*diff-added/);
  assert.match(missingHtml, /diff-change-missing/);
  assert.doesNotMatch(missingHtml, /diff-change-missing[\s\S]*diff-removed/);
});

test('detailed diff mode remains available', () => {
  const html = renderCorrectionHtml('source', 'soars', { mode: 'detailed' });

  assert.match(html, /Comparison result/);
  assert.match(html, /diff-output-detailed/);
});
