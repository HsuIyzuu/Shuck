const { createHash } = require('node:crypto');

class VocabularyQueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VocabularyQueryError';
  }
}

class VocabularyCursorError extends Error {
  constructor(message) {
    super(message);
    this.name = 'VocabularyCursorError';
  }
}

function singleQueryValue(value, name) {
  if (Array.isArray(value) || (value !== undefined && typeof value !== 'string')) {
    throw new VocabularyQueryError(`${name} must be a single value`);
  }
  return value;
}

function normalizeVocabularyQuery(input = {}) {
  const rawLevel = singleQueryValue(input.level, 'level');
  const rawMastered = singleQueryValue(input.mastered, 'mastered');
  const rawTag = singleQueryValue(input.tag, 'tag');
  const rawQ = singleQueryValue(input.q, 'q');

  let level = null;
  if (rawLevel !== undefined) {
    level = rawLevel.trim().toUpperCase();
    if (!['A', 'B', 'C'].includes(level)) {
      throw new VocabularyQueryError('level must be A, B, or C');
    }
  }

  let mastered = null;
  if (rawMastered !== undefined) {
    if (rawMastered === 'true') mastered = true;
    else if (rawMastered === 'false') mastered = false;
    else throw new VocabularyQueryError('mastered must be true or false');
  }

  if (rawTag !== undefined && rawTag !== 'all' && rawTag !== 'mastered') {
    throw new VocabularyQueryError('tag must be mastered or all');
  }
  if (rawTag === 'mastered') {
    if (mastered === false) {
      throw new VocabularyQueryError('tag=mastered conflicts with mastered=false');
    }
    mastered = true;
  }

  const q = (rawQ || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return { level, mastered, q };
}

function queryFingerprint(query) {
  return createHash('sha256')
    .update(JSON.stringify({
      level: query.level,
      mastered: query.mastered,
      q: query.q,
    }))
    .digest('base64url')
    .slice(0, 22);
}

function normalizeLimit(value) {
  if (value === undefined) return 60;
  if (Array.isArray(value) || typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw new VocabularyQueryError('limit must be an integer from 1 to 100');
  }

  const limit = Number(value);
  if (limit > 100) {
    throw new VocabularyQueryError('limit must be an integer from 1 to 100');
  }
  return limit;
}

function validateCursorPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new VocabularyCursorError('Invalid cursor payload');
  }

  const keys = Object.keys(payload).sort();
  if (
    keys.join(',') !== 'fingerprint,id,normalizedWord'
    || typeof payload.normalizedWord !== 'string'
    || !Number.isSafeInteger(payload.id)
    || payload.id < 1
    || typeof payload.fingerprint !== 'string'
    || !/^[A-Za-z0-9_-]{22}$/.test(payload.fingerprint)
  ) {
    throw new VocabularyCursorError('Invalid cursor payload');
  }

  return payload;
}

function encodeCursor(payload) {
  const validPayload = validateCursorPayload(payload);
  return Buffer.from(JSON.stringify(validPayload), 'utf8').toString('base64url');
}

function decodeCursor(value, expectedFingerprint) {
  if (
    Array.isArray(value)
    || typeof value !== 'string'
    || !value
    || value.length > 2048
    || !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new VocabularyCursorError('Invalid cursor');
  }

  let payload;
  try {
    const decoded = Buffer.from(value, 'base64url');
    if (decoded.toString('base64url') !== value) {
      throw new Error('non-canonical base64url');
    }
    payload = JSON.parse(decoded.toString('utf8'));
  } catch {
    throw new VocabularyCursorError('Invalid cursor');
  }

  validateCursorPayload(payload);
  if (payload.fingerprint !== expectedFingerprint) {
    throw new VocabularyCursorError('Cursor does not match the current query');
  }
  return payload;
}

module.exports = {
  VocabularyCursorError,
  VocabularyQueryError,
  decodeCursor,
  encodeCursor,
  normalizeLimit,
  normalizeVocabularyQuery,
  queryFingerprint,
};
