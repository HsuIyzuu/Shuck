const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');
const smartPasteFixture = require('../fixtures/smart-paste-sample.json');

function createMockDraft(word, context = '') {
  return {
    word,
    context,
    part_of_speech: 'verb',
    ielts_usage: `Useful in IELTS when discussing how to ${word}.`,
    register: 'formal',
    chinese_meaning: `${word} 的中文释义`,
    english_definition: `Definition for ${word}.`,
    example_sentence: `Students should ${word} in formal writing.`,
    collocations: [`${word} effectively`],
    synonyms: [`improve ${word}`],
    notes: `Mock draft for ${word}.`,
  };
}

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const raw = await response.text();
  let body = null;

  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }

  return {
    response,
    body,
    raw,
  };
}

test('POST /api/vocab/drafts/generate returns a draft shell', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const response = await fetch(`${baseUrl}/api/vocab/drafts/generate`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        word: 'mitigate',
        context: 'reading passage',
      }),
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /json/i);

    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.data.id, 'number');
    assert.equal(body.data.word, 'mitigate');
    assert.equal(body.data.register, 'formal');
    assert.deepEqual(body.data.collocations, ['mitigate effectively']);
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate returns multiple draft cards for one word', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => smartPasteFixture.entries,
  });

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: smartPasteFixture,
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.word, 'bank');
    assert.equal(body.data.cards.length, 2);
    assert.equal(typeof body.data.entry_group_id, 'string');
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate supports manual add grouped response shape', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A financial institution that keeps money.',
          chinese_meaning: '银行',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.word, 'bank');
    assert.equal(body.data.cards.length, 1);
    assert.equal(body.data.cards[0].english_definition, 'A financial institution that keeps money.');
    assert.equal(typeof body.data.entry_group_id, 'string');
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate enforces required POS but allows unknown/unsure', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const missingPos = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        mode: 'manual_add',
        manual_entry: {
          english_definition: 'Fallback draft.',
          chinese_meaning: '占位释义',
        },
      }),
    });

    assert.equal(missingPos.response.status, 400);
    assert.equal(missingPos.body.ok, false);
    assert.match(missingPos.body.error, /part_of_speech/i);

    const unknownPos = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'unknown/unsure',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'unknown/unsure',
          english_definition: 'Fallback draft.',
          chinese_meaning: '占位释义',
        },
      }),
    });

    assert.equal(unknownPos.response.status, 200);
    assert.equal(unknownPos.body.ok, true);
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate rejects malformed Smart Paste payloads', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: {
          word: 'bank',
          part_of_speech: 'noun',
          entries: 'not-an-array',
        },
      }),
    });

    assert.equal(response.status, 400);
    assert.equal(body.ok, false);
    assert.match(body.error, /smart paste|entries|json/i);
  } finally {
    await close();
  }
});

test('grouped draft cards share one entry_group_id', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => smartPasteFixture.entries,
  });

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: smartPasteFixture,
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(typeof body.data.entry_group_id, 'string');
    assert.equal(body.data.entry_group_id.length > 0, true);
    assert.equal(body.data.cards.length, 2);
    assert.ok(body.data.cards.every((card) => card.entry_group_id === body.data.entry_group_id));
  } finally {
    await close();
  }
});

test('grouped confirmation reuses pronunciation data across same-word entries', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => smartPasteFixture.entries,
    lookupPronunciation: async () => ({
      phonetics: [
        { part_of_speech: 'noun', phonetic_text: '/baenk/', audio_url: 'https://audio.example/bank.mp3' },
      ],
    }),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: smartPasteFixture,
      }),
    });

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({
        draft_ids: generated.data.cards.map((card) => card.id),
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.words.length, 2);
    assert.equal(body.data.words[0].pronunciation.id, body.data.words[1].pronunciation.id);
    assert.equal(body.data.words[0].pronunciation.audio_url, body.data.words[1].pronunciation.audio_url);
  } finally {
    await close();
  }
});

test('grouped confirmation prefers POS-aligned pronunciation data when available', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => [
      {
        ...smartPasteFixture.entries[0],
        part_of_speech: 'noun',
      },
    ],
    lookupPronunciation: async () => ({
      phonetics: [
        { part_of_speech: 'verb', phonetic_text: '/bæŋk-v/', audio_url: 'https://audio.example/bank-verb.mp3' },
        { part_of_speech: 'noun', phonetic_text: '/bæŋk-n/', audio_url: 'https://audio.example/bank-noun.mp3' },
      ],
    }),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: {
          ...smartPasteFixture,
          entries: [smartPasteFixture.entries[0]],
        },
      }),
    });

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({
        draft_ids: generated.data.cards.map((card) => card.id),
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.words.length, 1);
    assert.equal(body.data.words[0].pronunciation.part_of_speech, 'noun');
    assert.equal(body.data.words[0].pronunciation.audio_url, 'https://audio.example/bank-noun.mp3');
  } finally {
    await close();
  }
});

test('grouped confirmation still saves words when pronunciation lookup fails', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => [
      {
        ...smartPasteFixture.entries[0],
        part_of_speech: 'noun',
      },
    ],
    lookupPronunciation: async () => {
      throw new Error('dictionary unavailable');
    },
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'smart_paste',
        smart_paste_payload: {
          ...smartPasteFixture,
          entries: [smartPasteFixture.entries[0]],
        },
      }),
    });

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({
        draft_ids: generated.data.cards.map((card) => card.id),
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.words.length, 1);
    assert.equal(body.data.words[0].pronunciation, null);
  } finally {
    await close();
  }
});

test('GET /api/words returns a null pronunciation for legacy rows without audio data', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const legacyWord = {
      word: 'legacy-audio',
      pos: 'noun',
      hint: 'old schema hint',
      def: 'A legacy definition.',
      ex: 'This is a legacy example.',
      tags: ['memory'],
    };

    const { response: createResponse } = await requestJson(baseUrl, '/api/words', {
      method: 'POST',
      body: JSON.stringify(legacyWord),
    });
    assert.equal(createResponse.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/words');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].pronunciation, null);
  } finally {
    await close();
  }
});

test('draft generation includes duplicate candidates for same word and same POS', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response: createResponse } = await requestJson(baseUrl, '/api/words', {
      method: 'POST',
      body: JSON.stringify({
        word: 'Bank',
        pos: 'noun',
        hint: '银行',
        def: 'A financial institution.',
        tags: ['finance'],
      }),
    });
    assert.equal(createResponse.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A place that stores and lends money.',
          chinese_meaning: '银行',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.duplicate_candidates.length, 1);
    assert.equal(body.data.duplicate_candidates[0].match_type, 'duplicate');
    assert.equal(body.data.duplicate_candidates[0].word, 'Bank');
  } finally {
    await close();
  }
});

test('draft generation marks same word with different POS as related entries', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response: createResponse } = await requestJson(baseUrl, '/api/words', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        pos: 'verb',
        hint: '把...倾斜',
        def: 'To tilt an aircraft or vehicle.',
      }),
    });
    assert.equal(createResponse.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'Land along the edge of a river.',
          chinese_meaning: '河岸',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.duplicate_candidates.length, 1);
    assert.equal(body.data.duplicate_candidates[0].match_type, 'related');
    assert.equal(body.data.duplicate_candidates[0].part_of_speech, 'verb');
  } finally {
    await close();
  }
});

test('draft generation remains non-blocking when duplicate lookup fails', async () => {
  const { baseUrl, close } = await createTestServer({
    findDuplicateCandidates: () => {
      throw new Error('duplicate lookup unavailable');
    },
  });

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A financial institution.',
          chinese_meaning: '银行',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.deepEqual(body.data.duplicate_candidates, []);
  } finally {
    await close();
  }
});

test('confirming a draft creates a word entry with IELTS fields', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'coherent' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ part_of_speech: 'adjective' }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.word, 'coherent');
    assert.ok(body.data.english_definition);
  } finally {
    await close();
  }
});

test('PUT /api/vocab/drafts/:id updates editable draft fields', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'mitigate' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        register: 'neutral',
        notes: 'Updated note for tests.',
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.register, 'neutral');
    assert.equal(body.data.notes, 'Updated note for tests.');
  } finally {
    await close();
  }
});

test('DELETE /api/vocab/drafts/:id discards a saved draft', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'discard' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}`, {
      method: 'DELETE',
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.deleted, generated.data.id);
  } finally {
    await close();
  }
});

test('GET /api/words returns normalized fields for legacy rows', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const legacyWord = {
      word: 'legacy',
      pos: 'noun',
      hint: 'old schema hint',
      def: 'A legacy definition.',
      ex: 'This is a legacy example.',
      tags: ['memory'],
    };

    const { response: createResponse } = await requestJson(baseUrl, '/api/words', {
      method: 'POST',
      body: JSON.stringify(legacyWord),
    });
    assert.equal(createResponse.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/words');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.length, 1);

    const [word] = body.data;
    assert.equal(word.word, 'legacy');
    assert.equal(word.pos, 'noun');
    assert.equal(word.part_of_speech, 'noun');
    assert.equal(word.hint, 'old schema hint');
    assert.equal(word.english_definition, 'A legacy definition.');
    assert.equal(word.example_sentence, 'This is a legacy example.');
    assert.deepEqual(word.tags, ['memory']);
  } finally {
    await close();
  }
});
