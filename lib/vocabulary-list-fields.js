const VOCABULARY_LIST_FIELDS = [
  'tags',
  'collocations',
  'synonyms',
  'sentence_pattern',
];

function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeStringArray(value) {
  const parsed = Array.isArray(value) ? value : parseJson(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateExplicitStringArrays(payload = {}) {
  const normalized = {};
  for (const field of VOCABULARY_LIST_FIELDS) {
    if (payload[field] === undefined) continue;
    if (
      !Array.isArray(payload[field])
      || payload[field].some((item) => typeof item !== 'string')
    ) {
      return { error: `${field} must be an array of strings` };
    }
    normalized[field] = normalizeStringArray(payload[field]);
  }
  return { normalized };
}

module.exports = {
  VOCABULARY_LIST_FIELDS,
  normalizeStringArray,
  validateExplicitStringArrays,
};
