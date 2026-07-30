import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { closeResources, serveDatabase } from './vocabulary-browser-resources.mjs';

const require = createRequire(import.meta.url);
const { importVocabularyDatabase } = require('../../scripts/import-ielts-vocabulary');

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const baselinePath = process.env.VOCAB_FRONT_BASELINE_JSON;
const fixturePath = process.env.VOCAB_FRONT_FIXTURE_DB;
assert.ok(baselinePath, 'VOCAB_FRONT_BASELINE_JSON is required');
assert.ok(fixturePath, 'VOCAB_FRONT_FIXTURE_DB is required');
assert.ok(fs.existsSync(baselinePath), `baseline JSON not found: ${baselinePath}`);
assert.ok(fs.existsSync(fixturePath), `fixture database not found: ${fixturePath}`);

const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocab-browser-'));

async function copyDatabase(source, destination) {
  const Database = require('better-sqlite3');
  const sourceDb = new Database(source, { readonly: true, fileMustExist: true });
  try {
    await sourceDb.backup(destination);
  } finally {
    sourceDb.close();
  }
}

async function openLexicon(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Lexicon' }).click();
  await page.locator('.word-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('#lexicon-error').isVisible(), false);
  assert.equal(await page.getByRole('button', { name: 'Retry', exact: true }).isVisible(), false);
}

async function cardSnapshot(page) {
  return page.locator('.word-card').evaluateAll((cards) => cards.map((card) => {
    const rect = card.getBoundingClientRect();
    const footer = card.querySelector('.word-footer-row');
    const footerRect = footer.getBoundingClientRect();
    const word = card.querySelector('.word-en')?.textContent?.trim();
    const classes = (element) => [...element.children].map((child) => child.className);
    return {
      word,
      rect: {
        x: rect.x,
        y: rect.y,
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        right: rect.right,
        bottom: rect.bottom,
      },
      footerRelative: {
        x: footerRect.x - rect.x,
        y: footerRect.y - rect.y,
        distanceRight: rect.right - footerRect.right,
        distanceBottom: rect.bottom - footerRect.bottom,
        width: footerRect.width,
        height: footerRect.height,
      },
      elementOrder: {
        front: classes(card.querySelector('.wfront')),
        header: classes(card.querySelector('.word-header')),
        copy: classes(card.querySelector('.word-copy')),
        footer: classes(footer),
      },
    };
  }));
}

function assertWithin(actual, expected, label, tolerance = 1) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected}±${tolerance}, received ${actual}`
  );
}

function normalizedFixtureWord(value) {
  return String(value || '').trim().toLowerCase();
}

async function assertBaseline(page, captureName) {
  const expected = baseline.captures[captureName];
  await page.setViewportSize(expected.requestedDomViewport);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Lexicon' }).click();
  await page.locator('.word-card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('#lexicon-error').isVisible(), false);
  assert.equal(await page.getByRole('button', { name: 'Retry', exact: true }).isVisible(), false);

  const actual = await cardSnapshot(page);
  const encodedViewportWidth = expected.imageEncoding?.width || expected.requestedDomViewport.width;
  const widthAdjustment = expected.requestedDomViewport.width - encodedViewportWidth;
  const expectedByWord = new Map(expected.cards.map((card) => [
    normalizedFixtureWord(card.word),
    card,
  ]));
  const actualByWord = new Map(actual.map((card) => [
    normalizedFixtureWord(card.word),
    card,
  ]));
  assert.equal(expectedByWord.size, expected.cards.length, 'baseline fixture words must be unique');
  assert.equal(actualByWord.size, actual.length, 'rendered fixture words must be unique');
  assert.deepEqual([...actualByWord.keys()].sort(), [...expectedByWord.keys()].sort());
  const normalizedOrder = [...expectedByWord.keys()].sort();
  assert.deepEqual(
    actual.map(({ word }) => normalizedFixtureWord(word)),
    normalizedOrder,
    'fixture cards must retain normalized-word API order'
  );
  assert.equal(await page.locator('.word-card.flipped').count(), 0);
  const expectedSlots = expected.cards.map((card) => card.rect);
  const verticalOffset = actual[0].rect.y - expectedSlots[0].y;
  for (const [index, word] of normalizedOrder.entries()) {
    const card = actualByWord.get(word);
    const reference = expectedByWord.get(word);
    const slot = expectedSlots[index];
    assert.deepEqual(card.elementOrder, reference.elementOrder);
    const expectedRect = {
      x: slot.x,
      left: slot.x,
      y: slot.y + verticalOffset,
      top: slot.y + verticalOffset,
      width: slot.width + widthAdjustment,
      height: slot.height,
      right: slot.right + widthAdjustment,
      bottom: slot.bottom + verticalOffset,
    };
    for (const edge of ['x', 'y', 'top', 'left', 'width', 'height', 'right', 'bottom']) {
      assertWithin(card.rect[edge], expectedRect[edge], `${captureName} ${card.word} rect.${edge}`);
    }
    const expectedFooter = reference.footerPosition.relativeToCard;
    for (const key of ['x', 'y', 'distanceRight', 'distanceBottom']) {
      assertWithin(
        card.footerRelative[key],
        expectedFooter[key],
        `${captureName} ${card.word} footer.${key}`
      );
    }
    assertWithin(
      card.rect.width - card.footerRelative.width,
      reference.rect.width - reference.footerPosition.rect.width,
      `${captureName} ${card.word} card/footer width inset`
    );
    assertWithin(card.footerRelative.height, reference.footerPosition.rect.height, `${captureName} ${card.word} footer.height`);
    if (index > 0) {
      const previousActual = actual[index - 1].rect;
      const previousExpected = expectedSlots[index - 1];
      assertWithin(
        card.rect.x - previousActual.x,
        slot.x - previousExpected.x,
        `${captureName} card ${index} horizontal spacing`
      );
      assertWithin(
        card.rect.y - previousActual.y,
        slot.y - previousExpected.y,
        `${captureName} card ${index} vertical spacing`
      );
    }
  }
  const screenshotPath = captureName === 'desktop'
    ? process.env.VOCAB_POST_DESKTOP_SCREENSHOT
    : process.env.VOCAB_POST_MOBILE_SCREENSHOT;
  if (screenshotPath) {
    await page.waitForTimeout(250);
    await page.screenshot({ path: screenshotPath });
  }
}

async function cardLevels(page) {
  return page.locator('.word-card').evaluateAll((cards) => cards.map((card) => {
    const badge = [...card.querySelectorAll('.tag-badge')]
      .find((item) => item.textContent.trim().startsWith('Level '));
    return badge?.textContent.trim().replace('Level ', '');
  }));
}

async function waitForCards(page, predicate, argument) {
  await page.waitForFunction(predicate, argument);
}

async function run() {
  const fixtureDb = path.join(tempRoot, 'fixture.db');
  const importedDb = path.join(tempRoot, 'imported.db');
  const backupDir = path.join(tempRoot, 'backups');
  fs.mkdirSync(backupDir);
  await copyDatabase(fixturePath, fixtureDb);
  await copyDatabase(fixturePath, importedDb);
  const Database = require('better-sqlite3');
  const importedSeed = new Database(importedDb);
  importedSeed.pragma('journal_mode = DELETE');
  importedSeed.close();

  const workbookArtifact = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'data/ielts-active-vocabulary.v1.json'), 'utf8')
  );
  const retentionArtifact = JSON.parse(
    fs.readFileSync(path.join(repoRoot, 'data/vocabulary-retention.v1.json'), 'utf8')
  );
  await importVocabularyDatabase({
    databasePath: importedDb,
    workbookArtifact,
    retentionArtifact,
    backupDirectory: backupDir,
  });
  const archiveSeed = new Database(importedDb);
  const allRows = archiveSeed.prepare('SELECT id, tags FROM words').all();
  const updateTags = archiveSeed.prepare('UPDATE words SET tags = ? WHERE id = ?');
  const updateSearchMarker = archiveSeed.prepare('UPDATE words SET notes = ? WHERE id = ?');
  const masteredByLevel = archiveSeed.transaction(() => {
    for (const row of allRows) {
      const tags = JSON.parse(row.tags || '[]').filter((tag) => tag !== 'mastered');
      updateTags.run(JSON.stringify(tags), row.id);
    }
    return ['A', 'B', 'C'].map((level) => {
      const row = archiveSeed.prepare(`
        SELECT id, word, level, tags
        FROM words
        WHERE level = ?
        ORDER BY lower(trim(word)), id
        LIMIT 1
      `).get(level);
      assert.ok(row, `expected a deterministic level ${level} fixture word`);
      const tags = [...JSON.parse(row.tags || '[]'), 'mastered'];
      const searchMarker = `archive-only-${level.toLowerCase()}-${row.id}`;
      updateTags.run(JSON.stringify(tags), row.id);
      updateSearchMarker.run(searchMarker, row.id);
      return { id: row.id, word: row.word, level: row.level, searchMarker };
    });
  })();
  archiveSeed.close();

  let fixtureServer = null;
  let importedServer = null;
  let browser = null;
  let primaryError = null;
  try {
    fixtureServer = await serveDatabase(fixtureDb);
    importedServer = await serveDatabase(importedDb);
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const fixtureContext = await browser.newContext({
      viewport: baseline.captures.desktop.requestedDomViewport,
    });
    const fixturePage = await fixtureContext.newPage();
    await openLexicon(fixturePage, fixtureServer.url);
    await assertBaseline(fixturePage, 'desktop');
    await assertBaseline(fixturePage, 'mobile');
    assert.ok(
      await fixturePage.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      ),
      'mobile fixture page must not overflow horizontally'
    );
    await fixtureContext.close();

    const fullContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await fullContext.newPage();
    await openLexicon(page, importedServer.url);
    assert.ok(await page.locator('.word-card').count() <= 60);
    assert.ok(
      await page.locator('.word-card').filter({ has: page.locator('.tag-badge', { hasText: 'Mastered' }) }).count() > 0,
      'All must include mastered words without a search'
    );
    assert.ok(
      await page.locator('.word-card').filter({ hasNot: page.locator('.tag-badge', { hasText: 'Mastered' }) }).count() > 0,
      'All must include unmastered words without a search'
    );
    await page.getByRole('button', { name: /load more/i }).click();
    await waitForCards(page, () => document.querySelectorAll('.word-card').length > 60);
    assert.ok(await page.locator('.word-card').count() > 60);

    for (const level of ['A', 'B', 'C']) {
      await page.getByRole('button', { name: `Level ${level}`, exact: true }).click();
      await waitForCards(page, (expected) => {
        const cards = [...document.querySelectorAll('.word-card')];
        return cards.length > 0 && cards.every((card) =>
          [...card.querySelectorAll('.tag-badge')].some((badge) =>
            badge.textContent.trim() === `Level ${expected}`
          ) && ![...card.querySelectorAll('.tag-badge')].some((badge) =>
            badge.textContent.trim() === 'Mastered'
          )
        );
      }, level);
      assert.ok((await cardLevels(page)).every((value) => value === level));
      assert.equal(
        await page.locator('.word-card .tag-badge', { hasText: 'Mastered' }).count(),
        0,
        `Level ${level} must exclude mastered cards`
      );

      const archived = masteredByLevel.find((word) => word.level === level);
      await page.locator('#lexicon-search').fill(archived.searchMarker);
      await page.locator('#vocab-empty').waitFor({ state: 'visible' });
      assert.equal(
        await page.locator('.word-card').count(),
        0,
        `Level ${level} search must not reveal a mastered word`
      );
      await page.locator('#lexicon-search').fill('');
      await waitForCards(page, (expected) => {
        const cards = [...document.querySelectorAll('.word-card')];
        return cards.length > 0 && cards.every((card) =>
          [...card.querySelectorAll('.tag-badge')].some((badge) =>
            badge.textContent.trim() === `Level ${expected}`
          ) && ![...card.querySelectorAll('.tag-badge')].some((badge) =>
            badge.textContent.trim() === 'Mastered'
          )
        );
      }, level);

      if (level === 'C') {
        await page.getByRole('button', { name: /load more/i }).click();
        await waitForCards(page, () => document.querySelectorAll('.word-card').length > 60);
        assert.ok((await cardLevels(page)).every((value) => value === 'C'));
        assert.equal(
          await page.locator('.word-card .tag-badge', { hasText: 'Mastered' }).count(),
          0,
          'Load More must retain the active Level C archive rule'
        );
      }
    }

    await page.getByRole('button', { name: 'All words', exact: true }).click();
    await waitForCards(page, () => document.querySelectorAll('.word-card').length === 60);
    assert.ok(await page.locator('.word-card .tag-badge', { hasText: 'Mastered' }).count() > 0);
    await page.getByRole('button', { name: 'Mastered', exact: true }).click();
    await waitForCards(page, () => {
      const cards = [...document.querySelectorAll('.word-card')];
      return cards.length === 3 && cards.every((card) =>
        [...card.querySelectorAll('.tag-badge')].some((badge) => badge.textContent.trim() === 'Mastered')
      );
    });
    assert.deepEqual((await cardLevels(page)).sort(), ['A', 'B', 'C']);
    assert.equal(await page.locator('.word-card .tag-badge', { hasText: 'Mastered' }).count(), 3);

    await page.getByRole('button', { name: 'Mastered', exact: true }).click();
    assert.equal(
      await page.getByRole('button', { name: 'Mastered', exact: true }).getAttribute('aria-pressed'),
      'true',
      'clicking the current page again must keep Mastered selected'
    );
    const masteredSearchWord = masteredByLevel.find((word) => word.level === 'B');
    await page.locator('#lexicon-search').fill(masteredSearchWord.searchMarker);
    await waitForCards(page, () => {
      const cards = [...document.querySelectorAll('.word-card')];
      return cards.length === 1;
    });
    assert.equal(
      (await page.locator('.word-en').first().textContent()).trim().toLowerCase(),
      masteredSearchWord.word.trim().toLowerCase()
    );
    assert.equal(await page.locator('.word-card .tag-badge', { hasText: 'Level B' }).count(), 1);
    await page.locator('#lexicon-search').fill('');
    await waitForCards(page, () => document.querySelectorAll('.word-card').length === 3);
    await page.getByRole('button', { name: 'All words', exact: true }).click();
    await waitForCards(page, () => document.querySelectorAll('.word-card').length === 60);
    assert.equal(await page.locator('.word-card').count(), 60, 'clearing search resets to page one');

    await page.getByRole('button', { name: 'Level A', exact: true }).click();
    await waitForCards(page, () => {
      const cards = [...document.querySelectorAll('.word-card')];
      return cards.length > 1 && cards.every((card) =>
        [...card.querySelectorAll('.tag-badge')].some((badge) => badge.textContent.trim() === 'Level A')
      );
    });
    const rich = page.locator('.word-card').first();
    const richWord = await rich.locator('.word-en').textContent();
    await rich.scrollIntoViewIfNeeded();
    const richBox = await rich.boundingBox();
    const siblingBoxesBefore = await page.locator('.word-card').evaluateAll((cards, selected) =>
      cards.filter((card) =>
        card.querySelector('.word-en')?.textContent.trim() !== selected.word
        && Math.abs(card.getBoundingClientRect().y - selected.y) <= 1
      )
        .map((card) => {
          const rect = card.getBoundingClientRect();
          return { word: card.querySelector('.word-en')?.textContent.trim(), x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        }), { word: richWord.trim(), y: richBox.y });
    await rich.click();
    assert.equal(await rich.locator('.tag-badge', { hasText: 'Level A' }).count(), 1);
    assert.ok(await rich.locator('.word-detail', { hasText: 'Topic' }).count() > 0);
    assert.ok(await rich.locator('.word-detail', { hasText: 'Core Meaning' }).count() > 0);
    assert.ok(await rich.locator('.word-detail', { hasText: 'Sentence Pattern' }).count() > 0);
    const siblingBoxesAfter = await page.locator('.word-card').evaluateAll((cards, selected) =>
      cards.filter((card) =>
        card.querySelector('.word-en')?.textContent.trim() !== selected.word
        && selected.words.includes(card.querySelector('.word-en')?.textContent.trim())
      )
        .map((card) => {
          const rect = card.getBoundingClientRect();
          return { word: card.querySelector('.word-en')?.textContent.trim(), x: rect.x, y: rect.y, width: rect.width, height: rect.height };
        }), { word: richWord.trim(), words: siblingBoxesBefore.map(({ word }) => word) });
    assert.equal(siblingBoxesAfter.length, siblingBoxesBefore.length);
    for (const [index, before] of siblingBoxesBefore.entries()) {
      const after = siblingBoxesAfter[index];
      assert.equal(after.word, before.word);
      for (const key of ['x', 'y', 'width', 'height']) {
        assertWithin(after[key], before[key], `${before.word} sibling ${key}`);
      }
    }

    await page.getByRole('button', { name: 'Level B', exact: true }).click();
    await waitForCards(page, () => {
      const cards = [...document.querySelectorAll('.word-card')];
      return cards.length > 0 && cards.every((card) =>
        [...card.querySelectorAll('.tag-badge')].some((badge) => badge.textContent.trim() === 'Level B')
      );
    });
    const richB = page.locator('.word-card').first();
    await richB.click();
    assert.equal(await richB.locator('.tag-badge', { hasText: 'Level B' }).count(), 1);
    assert.ok(await richB.locator('.word-detail', { hasText: 'IELTS Example' }).count() > 0);
    assert.ok(await richB.locator('.word-detail', { hasText: 'Collocations' }).count() > 0);
    assert.ok(await richB.locator('.word-detail', { hasText: 'Learning Action' }).count() > 0);

    await page.getByRole('button', { name: 'Level C', exact: true }).click();
    await waitForCards(page, () => {
      const cards = [...document.querySelectorAll('.word-card')];
      return cards.length > 0 && cards.every((card) =>
        [...card.querySelectorAll('.tag-badge')].some((badge) => badge.textContent.trim() === 'Level C')
      );
    });
    const sparse = page.locator('.word-card').first();
    await sparse.click();
    assert.equal(await sparse.locator('.tag-badge', { hasText: 'Level C' }).count(), 1);
    assert.equal(
      await sparse.locator('.word-detail').evaluateAll((details) =>
        details.filter((detail) => !detail.querySelector(':scope > div:last-child')?.textContent.trim()).length
      ),
      0,
      'sparse backs must not include empty labeled details'
    );
    assert.equal(await sparse.locator('.word-ex').count(), 0, 'backs must not render quoted empty examples');

    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth
      ),
      'mobile full-corpus page must not overflow horizontally'
    );
    await fullContext.close();
  } catch (error) {
    primaryError = error;
  } finally {
    await closeResources([
      browser ? { label: 'browser', close: () => browser.close() } : null,
      fixtureServer ? { label: 'fixture server', close: () => fixtureServer.close() } : null,
      importedServer ? { label: 'imported server', close: () => importedServer.close() } : null,
    ], primaryError);
  }
}

try {
  await run();
  process.stdout.write('Vocabulary browser checks passed.\n');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
