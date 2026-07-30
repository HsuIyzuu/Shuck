(function exposeVocabularyState(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.VocabularyState = api;
})(typeof globalThis === 'object' ? globalThis : this, function createVocabularyStateLibrary() {
  function responseError(body, fallback) {
    return new Error(
      body && typeof body.error === 'string' && body.error.trim()
        ? body.error
        : fallback
    );
  }

  async function readResponse(response, fallback) {
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error(`${fallback}: invalid response`);
    }
    if (!response.ok) throw responseError(body, fallback);
    if (
      !body ||
      body.ok !== true ||
      !Object.prototype.hasOwnProperty.call(body, 'data')
    ) {
      throw new Error(`${fallback}: invalid response envelope`);
    }
    return body.data;
  }

  function validateWordPage(data) {
    if (
      !data ||
      !Array.isArray(data.items) ||
      !(data.next_cursor === null || typeof data.next_cursor === 'string')
    ) {
      throw new Error('Could not load vocabulary: invalid response data');
    }
    return data;
  }

  function validateWordMutation(data, action) {
    if (!data || Array.isArray(data) || typeof data !== 'object') {
      throw new Error(`${action}: invalid response data`);
    }
    return data;
  }

  function createWordsApi({ apiBase = '/api', fetchImpl } = {}) {
    const request = fetchImpl || (
      typeof fetch === 'function' ? fetch.bind(globalThis) : null
    );
    if (!request) throw new Error('A fetch implementation is required');

    return {
      async getWords(query = {}) {
        const params = new URLSearchParams();
        if (query.level && query.level !== 'all') params.set('level', query.level);
        if (typeof query.mastered === 'boolean') {
          params.set('mastered', String(query.mastered));
        }
        if (query.q) params.set('q', query.q);
        if (query.limit) params.set('limit', String(query.limit));
        if (query.cursor) params.set('cursor', query.cursor);
        const suffix = params.toString() ? `?${params}` : '';
        const response = await request(`${apiBase}/words${suffix}`);
        return validateWordPage(await readResponse(response, 'Could not load vocabulary'));
      },

      async addWord(word) {
        const response = await request(`${apiBase}/words`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(word),
        });
        return validateWordMutation(
          await readResponse(response, 'Could not add word'),
          'Could not add word'
        );
      },

      async updateWord(id, payload) {
        const response = await request(`${apiBase}/words/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return validateWordMutation(
          await readResponse(response, 'Could not update word'),
          'Could not update word'
        );
      },

      async deleteWord(id) {
        const response = await request(`${apiBase}/words/${id}`, { method: 'DELETE' });
        const data = validateWordMutation(
          await readResponse(response, 'Could not delete word'),
          'Could not delete word'
        );
        if (!Object.prototype.hasOwnProperty.call(data, 'deleted')) {
          throw new Error('Could not delete word: invalid response data');
        }
        return data;
      },
    };
  }

  function validateControllerPage(result) {
    return validateWordPage(result);
  }

  function vocabularyQueryKey(query = {}) {
    return JSON.stringify([
      query.level && query.level !== 'all' ? query.level : 'all',
      typeof query.mastered === 'boolean' ? query.mastered : null,
      String(query.q || '').trim().toLowerCase(),
      Number(query.limit) || 60,
    ]);
  }

  function normalizedWordTags(word) {
    if (Array.isArray(word && word.tags)) return word.tags;
    try {
      const parsed = JSON.parse(word && word.tags ? word.tags : '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function wordMatchesVocabularyQuery(word, query = {}) {
    const level = ['A', 'B', 'C'].includes(word && word.level) ? word.level : 'C';
    const tags = normalizedWordTags(word);
    if (query.level && query.level !== 'all' && level !== query.level) return false;
    if (query.mastered === true && !tags.includes('mastered')) return false;
    if (query.mastered === false && tags.includes('mastered')) return false;
    const search = String(query.q || '').trim().toLowerCase();
    if (!search) return true;
    const values = [
      word.word,
      word.chinese_meaning,
      word.hint,
      word.english_definition,
      word.def,
      word.notes,
      word.topic,
      word.sentence_pattern,
      word.learning_action,
      word.collocations,
      word.synonyms,
    ];
    return values.some((value) => {
      const text = Array.isArray(value) ? value.join(' ') : value;
      return String(text || '').toLowerCase().includes(search);
    });
  }

  function patchWordPage(items, word, query) {
    const list = Array.isArray(items) ? items : [];
    const existingIndex = list.findIndex((item) => Number(item.id) === Number(word.id));
    if (!wordMatchesVocabularyQuery(word, query)) {
      return existingIndex < 0
        ? [...list]
        : list.filter((item) => Number(item.id) !== Number(word.id));
    }
    const next = existingIndex < 0
      ? [...list, word]
      : list.map((item, index) => index === existingIndex ? word : item);
    next.sort((left, right) => {
      const byWord = String(left.word || '').localeCompare(String(right.word || ''), undefined, {
        sensitivity: 'base',
      });
      return byWord || Number(left.id) - Number(right.id);
    });
    const pageSize = Math.max(list.length, 1);
    return next.slice(0, pageSize);
  }

  function createWordMutationQueue({
    updateWord,
    applyWord,
    onError = () => {},
  }) {
    if (typeof updateWord !== 'function') throw new Error('updateWord is required');
    if (typeof applyWord !== 'function') throw new Error('applyWord is required');
    const entries = new Map();

    function enqueue({ previousWord, optimisticWord, payload }) {
      const id = optimisticWord && optimisticWord.id;
      if (id === undefined || id === null) throw new Error('word id is required');
      let entry = entries.get(id);
      if (!entry) {
        entry = {
          confirmedWord: previousWord,
          latestVersion: 0,
          tail: Promise.resolve(),
        };
        entries.set(id, entry);
      }
      const version = ++entry.latestVersion;
      applyWord(optimisticWord);
      const operation = entry.tail.then(async () => {
        try {
          const savedWord = await updateWord(id, payload);
          entry.confirmedWord = savedWord;
          if (version === entry.latestVersion) applyWord(savedWord);
          return true;
        } catch (error) {
          if (version === entry.latestVersion) {
            applyWord(entry.confirmedWord);
            onError(error);
          }
          return false;
        }
      });
      entry.tail = operation.then(() => undefined);
      return operation;
    }

    return { enqueue };
  }

  function editableText(value) {
    return String(value || '').trim();
  }

  function editableListText(value) {
    return normalizeWordDetailItems(value).join('\n');
  }

  function createWordEditDraft(word = {}) {
    const tags = normalizedWordTags(word);
    return {
      id: word.id,
      word: editableText(word.word),
      part_of_speech: editableText(word.part_of_speech || word.pos),
      level: ['A', 'B', 'C'].includes(word.level) ? word.level : 'C',
      mastered: tags.includes('mastered'),
      preservedTags: tags.filter((tag) => tag !== 'mastered'),
      chinese_meaning: editableText(word.chinese_meaning || word.hint),
      english_definition: editableText(word.english_definition || word.def),
      example_sentence: editableText(word.example_sentence || word.ex),
      register: editableText(word.register),
      sentence_pattern: editableListText(word.sentence_pattern),
      collocations: editableListText(word.collocations),
      synonyms: editableListText(word.synonyms),
      notes: editableText(word.notes),
    };
  }

  function parseEditableList(value) {
    return String(value || '')
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function buildWordEditPayload(draft = {}) {
    const word = editableText(draft.word);
    if (!word) throw new Error('Word is required');
    const level = editableText(draft.level).toUpperCase();
    if (!['A', 'B', 'C'].includes(level)) {
      throw new Error('Level must be A, B, or C');
    }
    const preservedTags = Array.isArray(draft.preservedTags)
      ? draft.preservedTags.filter((tag) => typeof tag === 'string' && tag !== 'mastered')
      : [];
    return {
      word,
      part_of_speech: editableText(draft.part_of_speech),
      level,
      tags: draft.mastered ? [...preservedTags, 'mastered'] : preservedTags,
      chinese_meaning: editableText(draft.chinese_meaning),
      english_definition: editableText(draft.english_definition),
      example_sentence: editableText(draft.example_sentence),
      register: editableText(draft.register),
      sentence_pattern: parseEditableList(draft.sentence_pattern),
      collocations: parseEditableList(draft.collocations),
      synonyms: parseEditableList(draft.synonyms),
      notes: editableText(draft.notes),
    };
  }

  function getDialogFocusTargetIndex({
    key,
    shiftKey,
    currentIndex,
    count,
  } = {}) {
    if (key !== 'Tab' || !Number.isInteger(count) || count < 1) return null;
    if (shiftKey && currentIndex === 0) return count - 1;
    if (!shiftKey && currentIndex === count - 1) return 0;
    return null;
  }

  function createVocabularyController({
    getWords,
    onChange = () => {},
    onError = () => {},
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  }) {
    if (typeof getWords !== 'function') throw new Error('getWords is required');
    const state = {
      level: 'all',
      mastered: null,
      q: '',
      cursor: null,
      items: [],
      limit: 60,
      loading: false,
      error: '',
    };
    let generation = 0;
    let loadMorePromise = null;
    let resetPromise = null;
    let searchTimer = null;
    const queryCache = new Map();

    function notify() {
      onChange(state);
    }

    function queryFor(cursor) {
      return {
        level: state.level,
        mastered: state.mastered,
        q: state.q,
        limit: state.limit,
        cursor,
      };
    }

    function run(reset) {
      const requestGeneration = reset ? ++generation : generation;
      const previousItems = state.items;
      const previousCursor = state.cursor;
      const requestQuery = queryFor(reset ? null : previousCursor);
      const cacheKey = vocabularyQueryKey(requestQuery);
      const cached = reset ? queryCache.get(cacheKey) : null;
      if (cached) {
        state.items = [...cached.items];
        state.cursor = cached.cursor;
      }
      state.loading = !cached;
      state.error = '';
      notify();

      let requestPromise;
      requestPromise = Promise.resolve()
        .then(() => getWords(requestQuery))
        .then(validateControllerPage)
        .then((result) => {
          if (requestGeneration !== generation) return false;
          state.items = reset
            ? [...result.items]
            : [...previousItems, ...result.items];
          state.cursor = result.next_cursor;
          queryCache.set(cacheKey, {
            items: [...state.items],
            cursor: state.cursor,
            query: { ...requestQuery, cursor: null },
          });
          state.error = '';
          return true;
        })
        .catch((error) => {
          if (requestGeneration === generation) {
            state.items = cached ? [...cached.items] : previousItems;
            state.cursor = cached ? cached.cursor : previousCursor;
            state.error = error && error.message ? error.message : 'Could not load vocabulary';
            onError(error);
          }
          return false;
        })
        .finally(() => {
          if (requestGeneration === generation) {
            state.loading = false;
            notify();
          }
          if (!reset && loadMorePromise === requestPromise) loadMorePromise = null;
          if (reset && resetPromise === requestPromise) resetPromise = null;
        });
      return requestPromise;
    }

    function refresh({ reset = false } = {}) {
      if (reset) loadMorePromise = null;
      const promise = run(Boolean(reset));
      if (reset) resetPromise = promise;
      return promise;
    }

    function loadMore() {
      if (loadMorePromise) return loadMorePromise;
      if (resetPromise || state.loading || !state.cursor) {
        return resetPromise || Promise.resolve(false);
      }
      loadMorePromise = run(false);
      return loadMorePromise;
    }

    function scheduleSearch(value) {
      if (searchTimer !== null) clearTimer(searchTimer);
      searchTimer = setTimer(() => {
        searchTimer = null;
        state.q = String(value || '').trim();
        return refresh({ reset: true });
      }, 250);
    }

    function applyWordRecord(word) {
      const activeQuery = queryFor(null);
      state.items = patchWordPage(state.items, word, activeQuery);
      for (const [key, cachedPage] of queryCache.entries()) {
        queryCache.set(key, {
          ...cachedPage,
          items: patchWordPage(cachedPage.items, word, cachedPage.query),
        });
      }
      notify();
      return word;
    }

    function optimisticallyReplaceWord(word) {
      let previousWord = state.items.find((item) => Number(item.id) === Number(word.id));
      if (!previousWord) {
        for (const cachedPage of queryCache.values()) {
          previousWord = cachedPage.items.find((item) => Number(item.id) === Number(word.id));
          if (previousWord) break;
        }
      }
      applyWordRecord(word);
      let active = true;
      return () => {
        if (!active || !previousWord) return false;
        active = false;
        applyWordRecord(previousWord);
        return true;
      };
    }

    return {
      state,
      refresh,
      loadMore,
      scheduleSearch,
      applyWordRecord,
      optimisticallyReplaceWord,
    };
  }

  function setVocabularyPage(state, page) {
    if (page === 'all') {
      state.level = 'all';
      state.mastered = null;
    } else if (page === 'mastered') {
      state.level = 'all';
      state.mastered = true;
    } else if (['A', 'B', 'C'].includes(page)) {
      state.level = page;
      state.mastered = false;
    } else {
      throw new Error('Unknown vocabulary page');
    }
  }

  function getDraftLevel(card) {
    return card && ['A', 'B', 'C'].includes(card.level) ? card.level : 'C';
  }

  function setDraftLevelValue(card, level) {
    const nextLevel = ['A', 'B', 'C'].includes(level) ? level : 'C';
    if (getDraftLevel(card) === nextLevel) return false;
    card.level = nextLevel;
    return true;
  }

  function normalizeWordDetailItems(value) {
    let items = value;
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text) return [];
      if (text.startsWith('[') && text.endsWith(']')) {
        try {
          const parsed = JSON.parse(text);
          items = Array.isArray(parsed) ? parsed : [text];
        } catch {
          items = [text];
        }
      } else {
        items = [text];
      }
    }
    if (!Array.isArray(items)) return [];
    return items
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function getVocabularyVisibility(state) {
    const showError = Boolean(state.error);
    const loading = Boolean(state.loading);
    const hasItems = Array.isArray(state.items) && state.items.length > 0;
    const showLoadMore = Boolean(state.cursor);
    return {
      showEmpty: !loading && !showError && !hasItems,
      showError,
      showLoadMore,
      disableLoadMore: loading || !showLoadMore,
    };
  }

  async function seedWordsIfEmpty({ getWords, addWord, seeds }) {
    const page = validateWordPage(await getWords({ limit: 1 }));
    if (page.items.length) return false;
    for (const word of seeds) await addWord(word);
    return true;
  }

  return {
    buildWordEditPayload,
    createVocabularyController,
    createWordEditDraft,
    createWordMutationQueue,
    createWordsApi,
    getDialogFocusTargetIndex,
    getDraftLevel,
    getVocabularyVisibility,
    normalizeWordDetailItems,
    vocabularyQueryKey,
    seedWordsIfEmpty,
    setDraftLevelValue,
    setVocabularyPage,
  };
});
