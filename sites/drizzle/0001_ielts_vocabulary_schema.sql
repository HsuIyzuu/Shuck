ALTER TABLE words ADD COLUMN level TEXT;
ALTER TABLE words ADD COLUMN topic TEXT;
ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
ALTER TABLE words ADD COLUMN learning_action TEXT;
ALTER TABLE words ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX words_source_key_unique ON words(source_key) WHERE source_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS vocabulary_import_staging (
  source_key TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('A', 'B', 'C')),
  topic TEXT NOT NULL,
  part_of_speech TEXT NOT NULL,
  chinese_meaning TEXT NOT NULL,
  english_definition TEXT NOT NULL,
  example_sentence TEXT NOT NULL,
  collocations TEXT NOT NULL,
  synonyms TEXT NOT NULL,
  sentence_pattern TEXT NOT NULL,
  learning_action TEXT NOT NULL,
  notes TEXT NOT NULL,
  source TEXT NOT NULL,
  import_kind TEXT NOT NULL CHECK (import_kind IN ('workbook', 'retention')),
  special_strike INTEGER NOT NULL CHECK (special_strike IN (0, 1))
);
