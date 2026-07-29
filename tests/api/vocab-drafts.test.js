const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');
const smartPasteFixture = require('../fixtures/smart-paste-sample.json');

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

test('POST /api/vocab/drafts/generate rejects unsupported generation modes', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'mitigate',
        part_of_speech: 'verb',
      }),
    });

    assert.equal(response.status, 400);
    assert.equal(body.ok, false);
    assert.match(body.error, /mode/i);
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

test('POST /api/vocab/drafts/generate keeps POS required for manual add but allows unknown/unsure', async () => {
  const { baseUrl, close } = await createTestServer();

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

test('POST /api/vocab/drafts/generate allows empty POS for smart paste', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => smartPasteFixture.entries,
  });

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: '',
        mode: 'smart_paste',
        smart_paste_payload: smartPasteFixture,
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.word, 'bank');
    assert.equal(body.data.part_of_speech, '');
    assert.equal(body.data.cards.length, 2);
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

test('POST /api/vocab/drafts/generate accepts comma and newline separated words via word field', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank,\nissue\n fine ',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A placeholder definition.',
          chinese_meaning: '占位释义',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.data.groups));
    assert.deepEqual(body.data.groups.map((group) => group.word), ['bank', 'issue', 'fine']);
    assert.ok(body.data.groups.every((group) => group.cards.length === 1));
    assert.equal(body.data.entry_group_id, undefined);
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate accepts explicit words array and keeps single-word response compatible', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const multiWord = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        words: ['bank', 'issue'],
        word: 'ignored-single-word',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A placeholder definition.',
          chinese_meaning: '占位释义',
        },
      }),
    });

    assert.equal(multiWord.response.status, 200);
    assert.equal(multiWord.body.ok, true);
    assert.deepEqual(multiWord.body.data.groups.map((group) => group.word), ['bank', 'issue']);

    const singleWord = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        words: ['bank'],
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'A placeholder definition.',
          chinese_meaning: '占位释义',
        },
      }),
    });

    assert.equal(singleWord.response.status, 200);
    assert.equal(singleWord.body.ok, true);
    assert.equal(singleWord.body.data.word, 'bank');
    assert.equal(singleWord.body.data.cards.length, 1);
    assert.equal(Array.isArray(singleWord.body.data.groups), false);
  } finally {
    await close();
  }
});

test('POST /api/vocab/drafts/generate groups multi-word smart paste payloads by word instead of raw item count', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        words: ['encapsulate', 'proprietary', 'implement'],
        mode: 'smart_paste',
        smart_paste_payload: [
          {
            word: 'encapsulate',
            part_of_speech: 'verb',
            entries: [
              {
                part_of_speech: 'verb',
                english_definition: 'to express the essential features of something briefly',
                chinese_meaning: '概括；总结',
              },
            ],
          },
          {
            word: 'proprietary',
            part_of_speech: 'adjective',
            entries: [
              {
                part_of_speech: 'adjective',
                english_definition: 'owned by a particular person or company and protected by law',
                chinese_meaning: '专有的；专利的',
              },
            ],
          },
          {
            word: 'proprietary',
            part_of_speech: 'noun',
            entries: [
              {
                part_of_speech: 'noun',
                english_definition: 'an owner of a business or property',
                chinese_meaning: '所有者；业主',
              },
            ],
          },
          {
            word: 'implement',
            part_of_speech: 'verb',
            entries: [
              {
                part_of_speech: 'verb',
                english_definition: 'to put a plan, decision, or system into effect',
                chinese_meaning: '实施；执行',
              },
            ],
          },
          {
            word: 'implement',
            part_of_speech: 'noun',
            entries: [
              {
                part_of_speech: 'noun',
                english_definition: 'a tool or instrument used to carry out a particular task',
                chinese_meaning: '工具；器具',
              },
            ],
          },
        ],
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.deepEqual(body.data.groups.map((group) => group.word), ['encapsulate', 'proprietary', 'implement']);
    assert.equal(body.data.groups[0].cards.length, 1);
    assert.equal(body.data.groups[1].cards.length, 2);
    assert.equal(body.data.groups[2].cards.length, 2);
    assert.deepEqual(body.data.groups[1].cards.map((card) => card.part_of_speech).sort(), ['adjective', 'noun']);
    assert.deepEqual(body.data.groups[2].cards.map((card) => card.part_of_speech).sort(), ['noun', 'verb']);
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

test('grouped confirmation saves words and removes the confirmed draft rows', async () => {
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

    const draftIds = generated.data.cards.map((card) => card.id);

    const { response: confirmResponse, body: confirmBody } = await requestJson(
      baseUrl,
      '/api/vocab/drafts/confirm',
      {
        method: 'POST',
        body: JSON.stringify({
          draft_ids: draftIds,
        }),
      }
    );

    assert.equal(confirmResponse.status, 200);
    assert.equal(confirmBody.ok, true);
    assert.equal(confirmBody.data.words.length, draftIds.length);
    assert.ok(confirmBody.data.words.every((word) => word.pronunciation?.audio_url));

    const { response: wordsResponse, body: wordsBody } = await requestJson(baseUrl, '/api/words');
    assert.equal(wordsResponse.status, 200);
    assert.equal(wordsBody.ok, true);
    assert.equal(wordsBody.data.items.length, draftIds.length);

    const { response: repeatResponse, body: repeatBody } = await requestJson(
      baseUrl,
      '/api/vocab/drafts/confirm',
      {
        method: 'POST',
        body: JSON.stringify({
          draft_ids: draftIds,
        }),
      }
    );

    assert.equal(repeatResponse.status, 404);
    assert.equal(repeatBody.ok, false);
    assert.match(repeatBody.error, /not found/i);
  } finally {
    await close();
  }
});

test('GET /api/words includes pronunciation objects for confirmed rows with pronunciation assets', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async () => [
      {
        ...smartPasteFixture.entries[0],
        part_of_speech: 'noun',
      },
    ],
    lookupPronunciation: async () => ({
      phonetics: [
        { part_of_speech: 'noun', phonetic_text: '/bæŋk/', audio_url: 'https://audio.example/bank-noun.mp3' },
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

    const confirm = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({
        draft_ids: generated.data.cards.map((card) => card.id),
      }),
    });

    assert.equal(confirm.response.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/words');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.items.length, 1);
    assert.equal(body.data.items[0].pronunciation.audio_url, 'https://audio.example/bank-noun.mp3');
    assert.equal(body.data.items[0].pronunciation.phonetic_text, '/bæŋk/');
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
    assert.equal(body.data.items.length, 1);
    assert.equal(body.data.items[0].pronunciation, null);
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

test('draft generation includes pronunciation details on duplicate candidates when assets exist', async () => {
  const { baseUrl, close } = await createTestServer({
    lookupPronunciation: async () => ({
      phonetics: [
        { part_of_speech: 'noun', phonetic_text: '/bæŋk/', audio_url: 'https://audio.example/bank-noun.mp3' },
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

    const draftIds = generated.data.cards.map((card) => card.id);
    const confirm = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({ draft_ids: draftIds }),
    });
    assert.equal(confirm.response.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'bank',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'Another bank definition.',
          chinese_meaning: '银行',
        },
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.duplicate_candidates.length, 1);
    assert.equal(body.data.duplicate_candidates[0].pronunciation.audio_url, 'https://audio.example/bank-noun.mp3');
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
  const { baseUrl, close } = await createTestServer();

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'coherent',
        part_of_speech: 'adjective',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'adjective',
          english_definition: 'Logical and consistent.',
          chinese_meaning: '连贯的',
        },
      }),
    });

    const draftId = generated.data.cards[0].id;
    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${draftId}/confirm`, {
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
  const { baseUrl, close } = await createTestServer();

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'mitigate',
        part_of_speech: 'verb',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'verb',
          english_definition: 'Make less severe.',
          chinese_meaning: '缓解',
        },
      }),
    });

    const draftId = generated.data.cards[0].id;
    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${draftId}`, {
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
  const { baseUrl, close } = await createTestServer();

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'discard',
        part_of_speech: 'verb',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'verb',
          english_definition: 'Throw away.',
          chinese_meaning: '丢弃',
        },
      }),
    });

    const draftId = generated.data.cards[0].id;
    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${draftId}`, {
      method: 'DELETE',
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.deleted, draftId);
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
    assert.equal(body.data.items.length, 1);

    const [word] = body.data.items;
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
