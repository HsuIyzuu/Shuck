const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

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

test('lexicon cards render in a four-column desktop grid with pronunciation beside the word', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.word-grid\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(html, /\.wfront\s*\{\s*display:\s*flex;\s*flex-direction:\s*column;/);
  assert.match(html, /\.word-copy\s*\{\s*flex:\s*1 1 auto;\s*min-width:\s*0;/);
  assert.match(html, /class="word-heading-line"/);
  assert.match(html, /class="word-pronunciation-inline"/);
  assert.match(html, /\.word-footer-row\s*\{[\s\S]*margin-top:\s*auto;[\s\S]*padding-top:\s*14px;[\s\S]*padding-bottom:\s*2px;/);
  assert.doesNotMatch(html, /\.word-footer-row\s*\{[\s\S]*border-top:/);
});

test('lexicon card fronts keep their exact structural order while flipped cards size independently', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(
    html,
    /\.word-grid\s*\{\s*display:\s*grid;\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);\s*gap:\s*var\(--space-md\);\s*align-items:\s*start;/
  );
  assert.match(html, /\.word-card\.flipped\s*\{\s*height:\s*auto;\s*\}/);
  assert.doesNotMatch(html, /\.word-card\s*\{[^}]*\b(?:height|min-height)\s*:/);

  const front = html.match(/<div class="wfront">([\s\S]*?)<div class="wback">/);
  assert.ok(front, 'expected the vocabulary card front before its back');
  assert.match(
    front[1],
    /class="word-header"[\s\S]*class="word-heading-line"[\s\S]*\$\{pronunciationInline\}[\s\S]*class="word-pos"[\s\S]*class="word-hint"[\s\S]*class="word-footer-row"/
  );
});

test('vocabulary uses a wide four three one responsive grid with full-width long details', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /#sec-vocab\s*\{\s*max-width:\s*min\(1500px,\s*calc\(100vw - 48px\)\);/);
  assert.match(
    html,
    /@media\(max-width:1100px\)\s*\{[\s\S]*?\.word-grid\s*\{\s*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/
  );
  assert.match(
    html,
    /@media\(max-width:620px\)\s*\{[\s\S]*?\.word-grid[\s\S]*?grid-template-columns:\s*1fr;/
  );
  assert.match(html, /\.word-detail-stack\s*\{[\s\S]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(html, /\.word-detail-full\s*\{\s*grid-column:\s*1\s*\/\s*-1;/);
  for (const label of [
    'Definition',
    'IELTS Example',
    'Collocations',
    'Sentence Pattern',
    'Synonyms',
    'Notes',
  ]) {
    assert.match(
      html,
      new RegExp(`renderWordDetail\\('${label}',[^\\n]+,'[^']*word-detail-full`)
    );
  }
});

test('background vocabulary renders preserve the focused card control when it still exists', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const renderer = html.match(/function renderWordResults\(\) \{([\s\S]*?)\n\}/);
  assert.ok(renderer);
  assert.match(renderer[1], /const focusState=captureWordGridFocus\(\)/);
  assert.match(renderer[1], /restoreWordGridFocus\(focusState\)/);
  assert.match(html, /function captureWordGridFocus\(\)\{[\s\S]*document\.activeElement/);
  assert.match(html, /function restoreWordGridFocus\(focusState\)\{[\s\S]*\.focus\(\)/);
});

test('hidden vocabulary status banners stay out of the successful layout', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /\.status-banner\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
});

test('lexicon card backs conditionally render escaped rich details without empty or quoted placeholders', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const renderer = html.match(/function renderWordDetail\(label,value,className = ''\)\{([\s\S]*?)\n\}/);
  const cardRenderer = html.match(/function renderWordCard\(w\)\{([\s\S]*?)\n\}\n\nfunction renderWordResults/);

  assert.ok(renderer, 'expected a conditional word detail helper');
  assert.ok(cardRenderer, 'expected vocabulary card renderer');
  const back = cardRenderer[1].match(/<div class="wback">([\s\S]*?)<\/div>\s*<\/div>`;/);
  assert.ok(back, 'expected the vocabulary card back');
  assert.match(renderer[1], /String\(value\|\|''\)\.trim\(\)/);
  assert.match(renderer[1], /if\(!text\) return ''/);
  assert.match(renderer[1], /escapeHtml\(label\)/);
  assert.match(renderer[1], /escapeHtml\(text\)/);

  for (const label of [
    'Core Meaning',
    'Topic',
    'Definition',
    'IELTS Example',
    'Collocations',
    'Sentence Pattern',
    'Synonyms',
    'Learning Action',
    'Notes',
  ]) {
    assert.match(cardRenderer[1], new RegExp(`renderWordDetail\\('${label}'`));
  }
  assert.doesNotMatch(back[1], /<div class="word-pos">\$\{/);
  assert.doesNotMatch(back[1], /<div class="word-def">\$\{/);
  assert.doesNotMatch(back[1], /<div class="word-ex">"\$\{/);
  assert.doesNotMatch(back[1], /\.slice\(0,\s*2\)/);
});

test('malformed list-shaped word details cannot blank card rendering', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const VocabularyState = require('../../public/vocabulary-state.js');
  const cardRenderer = html.match(/function renderWordCard\(w\)\{([\s\S]*?)\n\}\n\nfunction renderWordResults/);
  const detailRenderer = html.match(/function renderWordDetail\(label,value,className = ''\)\{([\s\S]*?)\n\}/);

  assert.equal(typeof VocabularyState.normalizeWordDetailItems, 'function');
  assert.deepEqual(VocabularyState.normalizeWordDetailItems([' one ', null, {}, 'two', '']), ['one', 'two']);
  assert.deepEqual(VocabularyState.normalizeWordDetailItems('["one"," two ",null]'), ['one', 'two']);
  assert.deepEqual(VocabularyState.normalizeWordDetailItems('plain text'), ['plain text']);
  for (const unsupported of [null, 7, {}, { join() { throw new Error('must not call join'); } }]) {
    assert.deepEqual(VocabularyState.normalizeWordDetailItems(unsupported), []);
  }

  assert.ok(cardRenderer);
  assert.ok(detailRenderer);
  assert.doesNotMatch(cardRenderer[1], /\(w\.(?:collocations|synonyms)\|\|\[\]\)\.join/);
  const context = {
    VocabularyState,
    LEVEL_CFG: {
      A: { label: 'A' },
      B: { label: 'B' },
      C: { label: 'C' },
    },
    TAG_CFG: {},
    escapeHtml: (value) => String(value ?? '').replace(/[&<>"']/g, ''),
    getLevelStyleVars: () => '',
    getTagStyleVars: () => '',
  };
  vm.runInNewContext(
    `function renderWordDetail(label,value,className = ''){${detailRenderer[1]}\n}
     function renderWordCard(w){${cardRenderer[1]}\n}
     this.renderWordCard = renderWordCard;`,
    context
  );
  const malformed = {
    id: 1,
    word: 'safe',
    level: 'C',
    tags: [],
    topic: 'Still rendered',
    collocations: { join() { throw new Error('must not call join'); } },
    synonyms: 42,
    sentence_pattern: null,
  };
  assert.doesNotThrow(() => [malformed, { ...malformed, id: 2, word: 'second' }]
    .map((word) => context.renderWordCard(word)).join(''));
  const rendered = context.renderWordCard(malformed);
  assert.match(rendered, /Still rendered/);
  assert.doesNotMatch(rendered, /<div class="card-label">Collocations<\/div>/);
  assert.doesNotMatch(rendered, /<div class="card-label">Synonyms<\/div>/);
});

test('lexicon word cards render full collocations and synonyms lists', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.doesNotMatch(html, /collocations\|\|\[\]\)\.slice\(0,2\)/);
  assert.match(html, /class="word-detail-stack"/);
  assert.match(html, /Collocations/);
  assert.match(html, /Synonyms/);
});

test('level controls replace legacy vocabulary tags while keeping Mastered fourth', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const tagConfig = html.match(/const TAG_CFG = \{([\s\S]*?)\n\};/);
  const levelConfig = html.match(/const LEVEL_CFG = \{([\s\S]*?)\n\};/);

  assert.ok(tagConfig, 'expected TAG_CFG to exist');
  assert.ok(levelConfig, 'expected LEVEL_CFG to exist');
  assert.doesNotMatch(html, />Pronunciation<\/button>/);
  assert.doesNotMatch(html, />Meaning confused<\/button>/);
  assert.doesNotMatch(html, />Hard to remember<\/button>/);
  assert.doesNotMatch(tagConfig[1], /pronunciation|meaning|memory/);
  assert.match(tagConfig[1], /mastered:[\s\S]*label:'Mastered'/);
  assert.match(levelConfig[1], /\bA:[\s\S]*label:'A'/);
  assert.match(levelConfig[1], /\bB:[\s\S]*label:'B'/);
  assert.match(levelConfig[1], /\bC:[\s\S]*label:'C'/);

  const modalControls = html.match(/<div class="tag-picker">([\s\S]*?)<\/div>\s*<\/div>\s*<div class="modal-actions">/);
  assert.ok(modalControls, 'expected modal controls in the original picker location');
  assert.match(modalControls[1], /data-level="A"[\s\S]*data-level="B"[\s\S]*data-level="C"[\s\S]*data-tag="mastered"/);

  const cardControls = html.match(/const dots=([\s\S]*?)\.join\(''\);/);
  assert.ok(cardControls, 'expected card controls in the existing footer location');
  assert.match(cardControls[1], /LEVEL_CFG/);
  assert.match(cardControls[1], /TAG_CFG/);
  assert.match(html, /const badges=\[\s*`<span[\s\S]*Level \$\{currentLevel\}[\s\S]*tags\.filter\(tag=>TAG_CFG\[tag\]\)/);
  assert.doesNotMatch(html, /const badges=tags\.map/);
});

test('level mutation updates only a changed level without refreshing the list', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const mutation = html.match(/async function toggleWordLevel\(id,level,currentLevel\)\{([\s\S]*?)\n\}/);

  assert.ok(mutation);
  assert.match(html, /async function toggleWordLevel\(id,level,currentLevel\)\{\s*if\(currentLevel===level\) return;/);
  assert.match(mutation[1], /enqueueWordMutation\([\s\S]*\{level\}/);
  assert.doesNotMatch(mutation[1], /refreshWords/);
  assert.match(html, /const wordMutationQueue=VocabularyState\.createWordMutationQueue\([\s\S]*onError:\(error\)=>showVocabularyError\(error\)/);
});

test('mastered mutation remains independent from the A B C level', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const mutation = html.match(/async function toggleMastered\(id,currentTags\)\{([\s\S]*?)\n\}/);

  assert.ok(mutation);
  assert.match(html, /async function toggleMastered\(id,currentTags\)\{/);
  assert.match(mutation[1], /currentTags\.includes\('mastered'\)/);
  assert.match(mutation[1], /enqueueWordMutation\([\s\S]*\{tags\}/);
  assert.doesNotMatch(mutation[1], /refreshWords/);
  assert.doesNotMatch(html, /toggleMastered\([^)]*\)[\s\S]{0,250}DB\.updateWord\([^)]*\{level/);
});

test('draft level controls render A B C Mastered and persist the selected level', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const draftRenderer = html.match(/function renderDraftGroup\(group\)\{([\s\S]*?)\n\}/);
  const persistDraft = html.match(/async function persistDraftCardEdits\(card\)\{([\s\S]*?)\n\}/);

  assert.ok(draftRenderer, 'expected draft review renderer');
  assert.ok(persistDraft, 'expected draft edit persistence');
  assert.match(draftRenderer[1], /const currentLevel=VocabularyState\.getDraftLevel\(card\)/);
  assert.match(
    draftRenderer[1],
    /Object\.entries\(LEVEL_CFG\)[\s\S]*data-level="\$\{level\}"[\s\S]*aria-label="Level \$\{cfg\.label\}, \$\{currentLevel===level\?'selected':'not selected'\}"[\s\S]*setDraftLevel\(\$\{card\.id\}, '\$\{level\}', '\$\{currentLevel\}'\)[\s\S]*Object\.entries\(TAG_CFG\)/
  );
  assert.match(
    html,
    /function setDraftLevel\(id,level,currentLevel\)\{\s*if\(currentLevel===level\) return;\s*if\(!activeDraftGroup\) return;[\s\S]*VocabularyState\.setDraftLevelValue\(card,level\)[\s\S]*renderDraftGroup\(activeDraftGroup\);\s*\}/
  );
  assert.match(persistDraft[1], /level: VocabularyState\.getDraftLevel\(card\)/);
});

test('word query maps level mastered search limit and cursor to the API', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const stateModule = fs.readFileSync(path.join(__dirname, '../../public/vocabulary-state.js'), 'utf8');

  assert.match(html, /<script src="vocabulary-state\.js"><\/script>/);
  assert.match(html, /const WORD_DB = VocabularyState\.createWordsApi\(\{apiBase:API\}\)/);
  assert.match(stateModule, /new URLSearchParams\(\)/);
  assert.match(stateModule, /params\.set\('level', query\.level\)/);
  assert.match(stateModule, /params\.set\('mastered', String\(query\.mastered\)\)/);
  assert.match(stateModule, /params\.set\('q', query\.q\)/);
  assert.match(stateModule, /params\.set\('limit', String\(query\.limit\)\)/);
  assert.match(stateModule, /params\.set\('cursor', query\.cursor\)/);
  assert.match(stateModule, /if \(!response\.ok\) throw responseError/);
});

test('archive page maps All A B C and Mastered to mutually exclusive queries', () => {
  const { setVocabularyPage } = require('../../public/vocabulary-state.js');
  assert.equal(typeof setVocabularyPage, 'function');

  const state = { level: 'B', mastered: true, q: 'mitigate' };
  setVocabularyPage(state, 'all');
  assert.deepEqual(state, { level: 'all', mastered: null, q: 'mitigate' });

  for (const level of ['A', 'B', 'C']) {
    setVocabularyPage(state, level);
    assert.deepEqual(state, { level, mastered: false, q: 'mitigate' });
  }

  setVocabularyPage(state, 'mastered');
  assert.deepEqual(state, { level: 'all', mastered: true, q: 'mitigate' });
  assert.throws(() => setVocabularyPage(state, 'unknown'), /Unknown vocabulary page/);
});

test('word query starts at sixty items and filter changes reset pagination', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const stateModule = fs.readFileSync(path.join(__dirname, '../../public/vocabulary-state.js'), 'utf8');

  assert.match(stateModule, /level: 'all',[\s\S]*mastered: null,[\s\S]*limit: 60/);
  assert.match(html, /const wordQuery=vocabularyController\.state/);
  assert.match(html, /function filterWords\(filter,el\)\{[\s\S]*VocabularyState\.setVocabularyPage\(wordQuery,filter\);[\s\S]*refreshWords\(\{reset:true\}\);[\s\S]*\}/);
  assert.match(stateModule, /const requestQuery = queryFor\(reset \? null : previousCursor\)/);
  assert.match(stateModule, /getWords\(requestQuery\)/);
});

test('debounce waits 250ms before resetting the word search', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const stateModule = fs.readFileSync(path.join(__dirname, '../../public/vocabulary-state.js'), 'utf8');

  assert.match(html, /oninput="scheduleWordSearch\(this\.value\)"/);
  assert.match(html, /vocabularyController\.scheduleSearch\(value\)/);
  assert.match(stateModule, /if \(searchTimer !== null\) clearTimer\(searchTimer\)/);
  assert.match(stateModule, /state\.q = String\(value \|\| ''\)\.trim\(\);[\s\S]*refresh\(\{ reset: true \}\);[\s\S]*\}, 250\)/);
});

test('load more appends items and null pagination hides and disables its control', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const stateModule = fs.readFileSync(path.join(__dirname, '../../public/vocabulary-state.js'), 'utf8');

  assert.match(html, /id="load-more-words"[\s\S]*onclick="loadMoreWords\(\)"/);
  assert.match(html, /function loadMoreWords\(\)\{\s*return vocabularyController\.loadMore\(\);\s*\}/);
  assert.match(stateModule, /\[\.\.\.previousItems, \.\.\.result\.items\]/);
  assert.match(stateModule, /state\.cursor = result\.next_cursor/);
  assert.match(html, /const visibility=VocabularyState\.getVocabularyVisibility\(wordQuery\)/);
  assert.match(html, /loadMore\.hidden=!visibility\.showLoadMore/);
  assert.match(html, /loadMore\.disabled=visibility\.disableLoadMore/);
  assert.match(html, /id="lexicon-error"[\s\S]*onclick="retryWords\(\)"/);
});

test('executable word query maps the exact query and rejects failed or malformed responses', async () => {
  const { createWordsApi } = require('../../public/vocabulary-state.js');
  const requests = [];
  const api = createWordsApi({
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => ({ ok: true, data: { items: [], next_cursor: null } }) };
    },
  });

  await api.getWords({
    level: 'A',
    mastered: true,
    q: 'climate change',
    limit: 60,
    cursor: 'next page',
  });
  assert.equal(
    requests[0].url,
    '/api/words?level=A&mastered=true&q=climate+change&limit=60&cursor=next+page'
  );
  await api.getWords({ level: 'B', mastered: false, q: 'mitigate', limit: 60 });
  assert.equal(
    requests[1].url,
    '/api/words?level=B&mastered=false&q=mitigate&limit=60'
  );

  const failed = createWordsApi({
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      json: async () => ({ ok: false, error: 'offline' }),
    }),
  });
  await assert.rejects(() => failed.getWords({ limit: 60 }), /offline/);
  await assert.rejects(() => failed.addWord({ word: 'alpha' }), /offline/);
  await assert.rejects(() => failed.updateWord(1, { level: 'A' }), /offline/);
  await assert.rejects(() => failed.deleteWord(1), /offline/);

  const malformed = createWordsApi({
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, data: [] }) }),
  });
  await assert.rejects(() => malformed.getWords({ limit: 60 }), /response/i);
  await assert.rejects(() => malformed.addWord({ word: 'alpha' }), /response/i);
  await assert.rejects(() => malformed.updateWord(1, { level: 'A' }), /response/i);
  await assert.rejects(() => malformed.deleteWord(1), /response/i);
});

test('archive pagination and search preserve the active page query', async () => {
  const {
    createVocabularyController,
    setVocabularyPage,
  } = require('../../public/vocabulary-state.js');
  assert.equal(typeof setVocabularyPage, 'function');
  const calls = [];
  const timers = [];
  const controller = createVocabularyController({
    getWords: async (query) => {
      calls.push({ ...query });
      return {
        items: [{ id: calls.length, word: `word-${calls.length}` }],
        next_cursor: calls.length < 2 ? 'next-page' : null,
      };
    },
    setTimer: (callback) => {
      timers.push(callback);
      return timers.length;
    },
  });

  setVocabularyPage(controller.state, 'A');
  await controller.refresh({ reset: true });
  await controller.loadMore();
  controller.scheduleSearch('  mitigate  ');
  await timers[0]();

  assert.deepEqual(
    calls.map(({ level, mastered, q, cursor }) => ({ level, mastered, q, cursor })),
    [
      { level: 'A', mastered: false, q: '', cursor: null },
      { level: 'A', mastered: false, q: '', cursor: 'next-page' },
      { level: 'A', mastered: false, q: 'mitigate', cursor: null },
    ]
  );
  assert.deepEqual(controller.state.items.map(({ word }) => word), ['word-3']);
  assert.equal(controller.state.cursor, null);
});

test('executable pagination preserves state on failure and recovers controls for retry', async () => {
  const { createVocabularyController } = require('../../public/vocabulary-state.js');
  const first = deferred();
  const second = deferred();
  const calls = [];
  const changes = [];
  const controller = createVocabularyController({
    getWords: (query) => {
      calls.push({ ...query });
      return calls.length === 1 ? first.promise : second.promise;
    },
    onChange: (state) => changes.push({
      items: state.items.map((item) => item.word),
      cursor: state.cursor,
      loading: state.loading,
      error: state.error,
    }),
  });
  controller.state.items = [{ word: 'alpha' }];
  controller.state.cursor = 'cursor-1';

  const failedLoad = controller.loadMore();
  first.reject(new Error('network down'));
  await failedLoad;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['alpha']);
  assert.equal(controller.state.cursor, 'cursor-1');
  assert.equal(controller.state.loading, false);
  assert.match(controller.state.error, /network down/);
  assert.equal(changes.at(-1).loading, false);

  const retry = controller.loadMore();
  second.resolve({ items: [{ word: 'beta' }], next_cursor: null });
  await retry;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['alpha', 'beta']);
  assert.equal(controller.state.cursor, null);
  assert.equal(controller.state.loading, false);
  assert.equal(controller.state.error, '');
});

test('executable uncached reset keeps visible state until replacement data arrives', async () => {
  const { createVocabularyController } = require('../../public/vocabulary-state.js');
  const resetRequest = deferred();
  const controller = createVocabularyController({
    getWords: async () => resetRequest.promise,
  });
  controller.state.items = [{ word: 'keep-me' }];
  controller.state.cursor = 'keep-cursor';

  const reset = controller.refresh({ reset: true });
  assert.deepEqual(controller.state.items.map((item) => item.word), ['keep-me']);
  assert.equal(controller.state.cursor, 'keep-cursor');
  assert.equal(controller.state.loading, true);
  resetRequest.reject(new Error('reset failed'));
  await reset;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['keep-me']);
  assert.equal(controller.state.cursor, 'keep-cursor');
  assert.equal(controller.state.loading, false);
  assert.match(controller.state.error, /reset failed/);
});

test('executable reset renders a cached page immediately and revalidates it in the background', async () => {
  const {
    createVocabularyController,
    setVocabularyPage,
  } = require('../../public/vocabulary-state.js');
  const revalidation = deferred();
  const calls = [];
  const controller = createVocabularyController({
    getWords: (query) => {
      calls.push({ ...query });
      if (calls.length === 1) {
        return Promise.resolve({
          items: [{ id: 1, word: 'alpha', level: 'A', tags: [] }],
          next_cursor: null,
        });
      }
      if (calls.length === 2) {
        return Promise.resolve({
          items: [{ id: 2, word: 'beta', level: 'B', tags: [] }],
          next_cursor: null,
        });
      }
      return revalidation.promise;
    },
  });

  setVocabularyPage(controller.state, 'A');
  await controller.refresh({ reset: true });
  setVocabularyPage(controller.state, 'B');
  await controller.refresh({ reset: true });

  setVocabularyPage(controller.state, 'A');
  const refresh = controller.refresh({ reset: true });
  assert.deepEqual(controller.state.items.map((item) => item.word), ['alpha']);
  assert.equal(controller.state.loading, false);

  revalidation.resolve({
    items: [{ id: 1, word: 'alpha updated', level: 'A', tags: [] }],
    next_cursor: null,
  });
  await refresh;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['alpha updated']);
  assert.equal(calls.length, 3);
});

test('executable query cache separates level mastered search and cursor pages', async () => {
  const {
    createVocabularyController,
    setVocabularyPage,
  } = require('../../public/vocabulary-state.js');
  const calls = [];
  const controller = createVocabularyController({
    getWords: async (query) => {
      calls.push({ ...query });
      return {
        items: [{ id: calls.length, word: JSON.stringify(query) }],
        next_cursor: query.cursor ? null : `cursor-${calls.length}`,
      };
    },
  });

  setVocabularyPage(controller.state, 'A');
  await controller.refresh({ reset: true });
  await controller.loadMore();
  controller.state.q = 'mitigate';
  await controller.refresh({ reset: true });
  setVocabularyPage(controller.state, 'mastered');
  await controller.refresh({ reset: true });

  assert.equal(calls.length, 4);
  assert.deepEqual(
    calls.map(({ level, mastered, q, cursor }) => ({ level, mastered, q, cursor })),
    [
      { level: 'A', mastered: false, q: '', cursor: null },
      { level: 'A', mastered: false, q: '', cursor: 'cursor-1' },
      { level: 'A', mastered: false, q: 'mitigate', cursor: null },
      { level: 'all', mastered: true, q: 'mitigate', cursor: null },
    ]
  );
});

test('executable optimistic word replacement respects All A B C and Mastered membership', async () => {
  const {
    createVocabularyController,
    setVocabularyPage,
  } = require('../../public/vocabulary-state.js');
  const word = { id: 7, word: 'mitigate', level: 'A', tags: [] };
  const controller = createVocabularyController({
    getWords: async () => ({ items: [word], next_cursor: null }),
  });

  await controller.refresh({ reset: true });
  const allRollback = controller.optimisticallyReplaceWord({
    ...word,
    tags: ['mastered'],
  });
  assert.deepEqual(controller.state.items.map((item) => item.id), [7]);
  assert.deepEqual(controller.state.items[0].tags, ['mastered']);
  allRollback();
  assert.deepEqual(controller.state.items[0].tags, []);

  setVocabularyPage(controller.state, 'A');
  await controller.refresh({ reset: true });
  const levelRollback = controller.optimisticallyReplaceWord({
    ...word,
    level: 'B',
  });
  assert.deepEqual(controller.state.items, []);
  levelRollback();
  assert.equal(controller.state.items[0].level, 'A');

  const masteredWord = { ...word, tags: ['mastered'] };
  setVocabularyPage(controller.state, 'mastered');
  controller.optimisticallyReplaceWord(masteredWord);
  const masteredRollback = controller.optimisticallyReplaceWord({
    ...masteredWord,
    tags: [],
  });
  assert.deepEqual(controller.state.items, []);
  masteredRollback();
  assert.deepEqual(controller.state.items[0].tags, ['mastered']);
});

test('executable word mutation queue prevents older results from replacing newer optimistic state', async () => {
  const { createWordMutationQueue } = require('../../public/vocabulary-state.js');
  const first = deferred();
  const second = deferred();
  const applied = [];
  const calls = [];
  const queue = createWordMutationQueue({
    updateWord: (id, payload) => {
      calls.push({ id, payload });
      return calls.length === 1 ? first.promise : second.promise;
    },
    applyWord: (word) => applied.push({ ...word }),
  });
  const original = { id: 4, word: 'alpha', level: 'A', tags: [] };

  const one = queue.enqueue({
    previousWord: original,
    optimisticWord: { ...original, tags: ['mastered'] },
    payload: { tags: ['mastered'] },
  });
  const two = queue.enqueue({
    previousWord: { ...original, tags: ['mastered'] },
    optimisticWord: { ...original, tags: ['mastered'], level: 'B' },
    payload: { level: 'B' },
  });
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.deepEqual(applied.at(-1), {
    ...original,
    tags: ['mastered'],
    level: 'B',
  });

  first.resolve({ ...original, tags: ['mastered'] });
  await one;
  await Promise.resolve();
  assert.equal(calls.length, 2);
  assert.equal(applied.at(-1).level, 'B');

  second.reject(new Error('save failed'));
  await Promise.all([one, two]);
  assert.deepEqual(applied.at(-1), { ...original, tags: ['mastered'] });
});

test('executable word editor maps exactly the confirmed fields and normalizes blank values', () => {
  const {
    buildWordEditPayload,
    createWordEditDraft,
  } = require('../../public/vocabulary-state.js');
  const draft = createWordEditDraft({
    id: 9,
    word: ' Mitigate ',
    part_of_speech: ' verb ',
    level: 'A',
    tags: ['writing', 'mastered'],
    chinese_meaning: ' 减轻 ',
    english_definition: ' Make less severe. ',
    example_sentence: ' An example. ',
    register: ' academic ',
    sentence_pattern: [' mitigate + noun '],
    collocations: [' mitigate risk '],
    synonyms: [' reduce '],
    notes: ' ',
    topic: 'must stay omitted',
    ielts_usage: 'must stay omitted',
    learning_action: 'must stay omitted',
    source: 'must stay omitted',
    source_key: 'must stay omitted',
    pronunciation: { phonetic_text: 'must stay omitted' },
  });
  draft.sentence_pattern = 'mitigate + noun\n\nmitigate the impact of';
  draft.collocations = '';
  draft.synonyms = 'reduce\n lessen ';

  const payload = buildWordEditPayload(draft);
  assert.deepEqual(payload, {
    word: 'Mitigate',
    part_of_speech: 'verb',
    level: 'A',
    tags: ['writing', 'mastered'],
    chinese_meaning: '减轻',
    english_definition: 'Make less severe.',
    example_sentence: 'An example.',
    register: 'academic',
    sentence_pattern: ['mitigate + noun', 'mitigate the impact of'],
    collocations: [],
    synonyms: ['reduce', 'lessen'],
    notes: '',
  });
  for (const omitted of [
    'topic',
    'ielts_usage',
    'learning_action',
    'source',
    'source_key',
    'pronunciation',
  ]) {
    assert.equal(Object.prototype.hasOwnProperty.call(payload, omitted), false);
  }
  assert.throws(
    () => buildWordEditPayload({ ...draft, word: ' ' }),
    /word is required/i
  );
  assert.throws(
    () => buildWordEditPayload({ ...draft, level: 'D' }),
    /level must be A, B, or C/i
  );
});

test('word editor dialog exposes only confirmed fields and traps keyboard focus', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');
  const dialog = html.match(/<div class="modal-overlay word-edit-overlay" id="word-edit-modal"([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/);
  assert.ok(dialog, 'expected dedicated word editor dialog');
  assert.match(dialog[0], /role="dialog"/);
  for (const id of [
    'edit-word',
    'edit-part-of-speech',
    'edit-level-controls',
    'edit-mastered',
    'edit-chinese-meaning',
    'edit-english-definition',
    'edit-example-sentence',
    'edit-register',
    'edit-sentence-pattern',
    'edit-collocations',
    'edit-synonyms',
    'edit-notes',
  ]) {
    assert.match(dialog[0], new RegExp(`id="${id}"`));
  }
  assert.doesNotMatch(dialog[0], /edit-(?:topic|ielts-usage|learning-action|source|pronunciation)/);
  assert.match(html, /class="word-edit-btn"[\s\S]*openWordEditor\(\$\{w\.id\},event\)/);
  assert.match(html, /function handleWordEditKeydown\(event\)\{[\s\S]*event\.key==='Escape'[\s\S]*VocabularyState\.getDialogFocusTargetIndex/);
  assert.match(html, /wordEditTrigger\?\.isConnected\) wordEditTrigger\.focus\(\)/);
  const save = html.match(/async function saveWordEdit\(event\)\{([\s\S]*?)\n\}/);
  assert.ok(save);
  assert.match(save[1], /buildWordEditPayload/);
  assert.match(save[1], /enqueueWordMutation/);
  assert.doesNotMatch(save[1], /refreshWords/);
});

test('executable dialog focus helper wraps Tab and Shift Tab at the boundaries', () => {
  const { getDialogFocusTargetIndex } = require('../../public/vocabulary-state.js');
  assert.equal(getDialogFocusTargetIndex({
    key: 'Tab',
    shiftKey: true,
    currentIndex: 0,
    count: 4,
  }), 3);
  assert.equal(getDialogFocusTargetIndex({
    key: 'Tab',
    shiftKey: false,
    currentIndex: 3,
    count: 4,
  }), 0);
  assert.equal(getDialogFocusTargetIndex({
    key: 'Tab',
    shiftKey: false,
    currentIndex: 1,
    count: 4,
  }), null);
  assert.equal(getDialogFocusTargetIndex({
    key: 'Escape',
    shiftKey: false,
    currentIndex: 3,
    count: 4,
  }), null);
});

test('executable vocabulary visibility prioritizes retry error over normal empty state', () => {
  const { getVocabularyVisibility } = require('../../public/vocabulary-state.js');

  assert.deepEqual(
    getVocabularyVisibility({ items: [], cursor: null, loading: false, error: 'offline' }),
    { showEmpty: false, showError: true, showLoadMore: false, disableLoadMore: true }
  );
  assert.deepEqual(
    getVocabularyVisibility({ items: [], cursor: null, loading: false, error: '' }),
    { showEmpty: true, showError: false, showLoadMore: false, disableLoadMore: true }
  );
});

test('executable initial seed aborts before mutation when the vocabulary read fails', async () => {
  const { seedWordsIfEmpty } = require('../../public/vocabulary-state.js');
  let additions = 0;

  await assert.rejects(
    () => seedWordsIfEmpty({
      getWords: async () => {
        throw new Error('read failed');
      },
      addWord: async () => {
        additions += 1;
      },
      seeds: [{ word: 'demo' }],
    }),
    /read failed/
  );
  assert.equal(additions, 0);
});

test('executable pagination prevents duplicates and ignores stale load-more results after reset', async () => {
  const { createVocabularyController } = require('../../public/vocabulary-state.js');
  const loadPage = deferred();
  const resetPage = deferred();
  const calls = [];
  const controller = createVocabularyController({
    getWords: (query) => {
      calls.push({ ...query });
      return calls.length === 1 ? loadPage.promise : resetPage.promise;
    },
  });
  controller.state.items = [{ word: 'old' }];
  controller.state.cursor = 'old-cursor';

  const firstLoad = controller.loadMore();
  const duplicateLoad = controller.loadMore();
  await Promise.resolve();
  assert.equal(calls.length, 1);
  assert.equal(firstLoad, duplicateLoad);

  controller.state.level = 'A';
  const reset = controller.refresh({ reset: true });
  await Promise.resolve();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].cursor, null);
  loadPage.resolve({ items: [{ word: 'stale' }], next_cursor: 'stale-cursor' });
  await firstLoad;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['old']);
  assert.equal(controller.state.cursor, 'old-cursor');

  resetPage.resolve({ items: [{ word: 'fresh' }], next_cursor: 'fresh-cursor' });
  await reset;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['fresh']);
  assert.equal(controller.state.cursor, 'fresh-cursor');
});

test('executable completed reset detaches an unresolved stale load-more request', async () => {
  const { createVocabularyController } = require('../../public/vocabulary-state.js');
  const staleLoad = deferred();
  const resetPage = deferred();
  const freshLoad = deferred();
  const calls = [];
  const controller = createVocabularyController({
    getWords: (query) => {
      calls.push({ ...query });
      return [staleLoad.promise, resetPage.promise, freshLoad.promise][calls.length - 1];
    },
  });
  controller.state.items = [{ word: 'old' }];
  controller.state.cursor = 'old-cursor';

  controller.loadMore();
  await Promise.resolve();
  controller.state.level = 'B';
  const reset = controller.refresh({ reset: true });
  await Promise.resolve();
  resetPage.resolve({ items: [{ word: 'fresh' }], next_cursor: 'fresh-cursor' });
  await reset;

  const nextPage = controller.loadMore();
  await Promise.resolve();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].cursor, 'fresh-cursor');
  freshLoad.resolve({ items: [{ word: 'fresh-2' }], next_cursor: null });
  await nextPage;
  assert.deepEqual(controller.state.items.map((item) => item.word), ['fresh', 'fresh-2']);
  staleLoad.resolve({ items: [{ word: 'stale' }], next_cursor: null });
});

test('executable debounce applies only the latest search before resetting', async () => {
  const { createVocabularyController } = require('../../public/vocabulary-state.js');
  const timers = new Map();
  let nextTimer = 1;
  const calls = [];
  const controller = createVocabularyController({
    getWords: async (query) => {
      calls.push({ ...query });
      return { items: [], next_cursor: null };
    },
    setTimer: (callback, delay) => {
      const id = nextTimer++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimer: (id) => timers.delete(id),
  });

  controller.scheduleSearch('first');
  controller.scheduleSearch('  second  ');
  assert.equal(timers.size, 1);
  const [{ callback, delay }] = timers.values();
  assert.equal(delay, 250);
  await callback();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].q, 'second');
  assert.equal(calls[0].cursor, null);
});

test('executable draft level helper defaults to C and treats the active level as a no-op', () => {
  const { getDraftLevel, setDraftLevelValue } = require('../../public/vocabulary-state.js');
  const card = {};

  assert.equal(getDraftLevel(card), 'C');
  assert.equal(setDraftLevelValue(card, 'C'), false);
  assert.deepEqual(card, {});
  assert.equal(setDraftLevelValue(card, 'A'), true);
  assert.equal(card.level, 'A');
  assert.equal(setDraftLevelValue(card, 'A'), false);
});

test('listening comparison exposes manual and detailed correction view controls', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /id="diff-view-controls"/);
  assert.match(html, /data-listen-view="manual"/);
  assert.match(html, /data-listen-view="detailed"/);
  assert.match(html, /Manual correction/);
  assert.match(html, /Detailed diff/);
});

test('writing submission uses manual metadata instead of AI scoring', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /id="source-note"/);
  assert.match(html, /id="question-type"/);
  assert.match(html, />Source<\/label>/);
  assert.match(html, />Type<\/label>/);
  assert.match(html, /id="question-prompt"/);
  assert.match(html, /class="btn btn-outline" for="task-image-input">Add images<\/label>/);
  assert.match(html, /id="writing-file-status">No images selected<\/span>/);
  assert.match(html, /class="writing-file-input" type="file" id="task-image-input" accept="image\/\*" multiple onchange="handleWritingImages\(this\.files\)"/);
  assert.match(html, /<button class="btn btn-dark"\s+id="t1btn" onclick="setTask\(1\)">Task 1<\/button>/);
  assert.match(html, /<button class="btn btn-primary" id="t2btn" onclick="setTask\(2\)">Task 2<\/button>/);
  assert.match(html, /class="writing-type-field"/);
  assert.match(html, /\.writing-meta-grid\.is-task-2\s*\{\s*grid-template-columns:\s*220px\s+293px;/);
  assert.match(html, /\.writing-type-field::after/);
  assert.match(html, /\.writing-image-preview\s*\{[\s\S]*grid-template-columns:\s*1fr;/);
  assert.match(html, /\.writing-image-preview img\s*\{[\s\S]*height:\s*auto;[\s\S]*border:\s*none;[\s\S]*border-radius:\s*0;/);
  assert.match(html, /class="writing-prompt-shell" id="writing-prompt-shell"/);
  assert.match(html, /id="improvement-note"/);
  assert.match(html, /id="model-essay-input"/);
  assert.match(html, />Model essay<\/label>/);
  assert.match(html, /id="estimated-score"/);
  assert.match(html, /class="writing-score-submit"/);
  assert.match(html, /<button class="btn btn-primary" onclick="submitEssay\(\)" id="submit-btn">Submit<\/button>/);
  assert.match(html, /1:\['bar chart','line chart','pie chart','table','diagram','map','Mixed Charts'\]/);
  assert.match(html, /2:\['double question','Agree\/disagree','discuss both views \+ give opinions','Problems\/solutions','advantages\/disadvantages \+ give opinions'\]/);
  assert.doesNotMatch(html, /Question type/);
  assert.doesNotMatch(html, /Source note/);
  assert.doesNotMatch(html, /Task 1 images/);
  assert.doesNotMatch(html, /Your response/);
  assert.doesNotMatch(html, /Target:/);
  assert.doesNotMatch(html, /Get AI score/);
  assert.doesNotMatch(html, /Scoring your essay/);
  assert.doesNotMatch(html, /DB\.ai\(/);
  assert.doesNotMatch(html, /`\$\{API\}\/ai`/);
});

test('server no longer exposes the generic AI proxy used by writing scoring', () => {
  const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

  assert.doesNotMatch(server, /app\.post\('\/api\/ai'/);
});

test('server supports updating writing submission scores metadata', () => {
  const server = fs.readFileSync(path.join(__dirname, '../../server.js'), 'utf8');

  assert.match(server, /app\.put\('\/api\/submissions\/:id'/);
  assert.match(server, /UPDATE submissions SET scores = \? WHERE id = \?/);
});

test('writing task switch keeps separate text drafts but does not retain images', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /const writingDrafts=\{/);
  assert.match(html, /function saveWritingDraft\(\)/);
  assert.match(html, /function restoreWritingDraft\(\)/);
  assert.match(html, /saveWritingDraft\(\);\s*currentTask=n;/);
  assert.match(html, /sourceInput\.value=draft\.sourceNote\|\|'';/);
  assert.match(html, /promptInput\.value=draft\.questionPrompt\|\|'';/);
  assert.match(html, /document\.getElementById\('question-type'\)\.value=draft\.questionType\|\|WRITING_TYPES\[currentTask\]\?\.\[0\]\|\|'';/);
  assert.match(html, /writingImages=\[\];/);
});

test('writing history renders compact summaries and expandable submission details', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../public/index.html'), 'utf8');

  assert.match(html, /<script src="writing-revisions\.js"><\/script>/);
  assert.match(html, /let activeWritingSubmissionId=null;/);
  assert.match(html, /let writingRevisionState=\{/);
  assert.match(html, /let activeWritingImageSrc='';/);
  assert.match(html, /let activeWritingEssayPage='writing';/);
  assert.match(html, /let editingWritingModelEssayId=null;/);
  assert.match(html, /let editingWritingImprovementId=null;/);
  assert.match(html, /let writingRevisionRailPlacementFrame=null;/);
  assert.match(html, /function toggleWritingSubmission\(id\)/);
  assert.match(html, /function switchWritingEssayPage\(page\)/);
  assert.match(html, /function editWritingModelEssay\(id\)/);
  assert.match(html, /function editWritingImprovement\(id\)/);
  assert.match(html, /async function saveWritingModelEssay\(id\)/);
  assert.match(html, /function openWritingRevisionMode\(id\)/);
  assert.match(html, /function renderWritingRevisionMode\(\)/);
  assert.match(html, /function applyWritingRevisionRailPlacements\(\)/);
  assert.match(html, /function requestWritingRevisionRailPlacement\(\)/);
  assert.match(html, /function rememberWritingRevisionSelection\(\)/);
  assert.match(html, /function rememberWritingRevisionInsertionPoint\(event\)/);
  assert.match(html, /function getStoredWritingRevisionSelection/);
  assert.match(html, /function findWritingRevisionAtRange\(range\)/);
  assert.match(html, /function getWritingRevisionUndoTargetId\(\)/);
  assert.match(html, /function undoWritingRevision\(\)/);
  assert.match(html, /function createWritingReplaceRevision\(\)/);
  assert.match(html, /function createWritingCommentRevision\(\)/);
  assert.match(html, /function updateWritingRevisionNote\(revision,note\)/);
  assert.match(html, /function showWritingImage\(src\)/);
  assert.match(html, /async function deleteWritingSubmission\(id\)/);
  assert.match(html, /async function saveWritingImprovement\(id\)/);
  assert.match(html, /deleteSubmission:\s*async \(id\)/);
  assert.match(html, /updateSubmission:\s*async \(id,payload\)/);
  assert.match(html, /getWritingRevisions:\s*async \(id\)/);
  assert.match(html, /addWritingRevision:\s*async \(id,payload\)/);
  assert.match(html, /updateWritingRevision:\s*async \(id,payload\)/);
  assert.match(html, /deleteWritingRevision:\s*async \(id\)/);
  assert.match(html, /confirm\('Delete this submission\?'\)/);
  assert.match(html, /await DB\.deleteSubmission\(id\);/);
  assert.match(html, /await DB\.updateSubmission\(id,\{scores:\{\.\.\.s\.scores,improvements:nextImprovement\}\}\);/);
  assert.match(html, /class="writing-submission-summary"/);
  assert.match(html, /\.writing-submission-summary\s*\{[\s\S]*grid-template-columns:\s*74px minmax\(120px,1fr\) minmax\(120px,1fr\) 70px 86px 34px;/);
  assert.match(html, /\.writing-summary-score\s*\{[\s\S]*text-align:\s*center;/);
  assert.match(html, /class="btn-ghost writing-delete-btn"/);
  assert.match(html, /class="writing-submission-detail"/);
  assert.match(html, /class="writing-detail-question"/);
  assert.match(html, /class="writing-detail-essay"/);
  assert.match(html, /class="writing-essay-tabs"/);
  assert.match(html, /My writing/);
  assert.match(html, /Model essay/);
  assert.match(html, /id="writing-model-essay-\$\{Number\(s\.id\)\}"/);
  assert.match(html, /editingWritingModelEssayId===Number\(s\.id\)/);
  assert.match(html, /Save model essay/);
  assert.match(html, /Add model essay/);
  assert.match(html, /const modelEssay=s\.scores\?\.model_essay \|\| '';/);
  assert.match(html, /model_essay:modelEssay/);
  assert.match(html, /await DB\.updateSubmission\(id,\{scores:\{\.\.\.s\.scores,model_essay:nextModelEssay\}\}\);/);
  assert.match(html, /activeWritingEssayPage==='model'/);
  assert.match(html, /class="writing-detail-improvement"/);
  assert.match(html, /id="writing-improvement-\$\{Number\(s\.id\)\}"/);
  assert.match(html, /editingWritingImprovementId===Number\(s\.id\)/);
  assert.match(html, /Save suggestion/);
  assert.match(html, /Edit suggestion/);
  assert.match(html, /Revise/);
  assert.match(html, /class="writing-revision-stage"/);
  assert.match(html, /data-writing-rail="left"/);
  assert.match(html, /data-writing-rail="right"/);
  assert.match(html, /\.writing-revision-rail\.is-positioned/);
  assert.match(html, /data-writing-note-id=/);
  assert.match(html, /class="writing-revision-toolbar"/);
  assert.match(html, /\.writing-revision-toolbar\s*\{[\s\S]*position:\s*sticky;/);
  assert.match(html, /\.writing-revision-delete\s*\{[^}]*background:\s*transparent;[^}]*color:\s*#9b2f20;[^}]*text-decoration:\s*line-through;/);
  assert.match(html, /\.writing-revision-insert\s*\{[^}]*background:\s*transparent;[^}]*color:\s*#1d4ed8;/);
  assert.match(html, /\.writing-revision-comment\s*\{[\s\S]*background:\s*#fff7ed/);
  assert.match(html, /const noteClass=\(segment\.commentRevision \|\| segment\.revision\?\.note\)\?' writing-revision-comment':'';/);
  assert.match(html, /class="writing-revision-delete\$\{noteClass\}"/);
  assert.match(html, /class="writing-revision-insert\$\{noteClass\}"/);
  assert.match(html, /class="writing-revision-caret"/);
  assert.match(html, /onmousedown="event\.preventDefault\(\)"/);
  assert.match(html, /onmouseup="rememberWritingRevisionSelection\(\)"/);
  assert.match(html, /onkeyup="rememberWritingRevisionSelection\(\)"/);
  assert.match(html, /onclick="rememberWritingRevisionInsertionPoint\(event\)"/);
  assert.match(html, /Replace/);
  assert.match(html, /Undo/);
  assert.match(html, /const targetId=getWritingRevisionUndoTargetId\(\);/);
  assert.match(html, /revision\.start_offset<=end && revision\.end_offset>=start/);
  assert.match(html, /createWritingRevision\(\{\.\.\.range,revision_type:'comment',note:note\.trim\(\)\}\);/);
  assert.match(html, /if\(revision && revision\.revision_type!=='comment' && revision\.note\)/);
  assert.match(html, /await DB\.updateWritingRevision\(id,\{note:''\}\);/);
  assert.match(html, /WritingRevisions\.distributeWritingRevisionNotesAcrossRails/);
  assert.match(html, /Comment/);
  assert.match(html, /class="writing-detail-image"/);
  assert.match(html, /View image/);
  assert.match(html, /Task \$\{escapeHtml\(s\.task\)\}/);
  assert.match(html, /escapeHtml\(questionType\|\|''\)/);
  assert.match(html, /const source=s\.scores\?\.source_note \|\| '';/);
  assert.match(html, /escapeHtml\(source\|\|''\)/);
  assert.match(html, /escapeHtml\(score\|\|''\)/);
  assert.match(html, /escapeHtml\(\(s\.date\|\|''\)\.slice\(0,10\)\)/);
  assert.doesNotMatch(html, /writing-image-side/);
});
