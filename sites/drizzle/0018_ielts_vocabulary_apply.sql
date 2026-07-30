CREATE TABLE vocabulary_apply_0018_reconciliation_manifest (
  id INTEGER PRIMARY KEY,
  normalized_word TEXT NOT NULL,
  source_key TEXT NOT NULL UNIQUE
);
INSERT INTO vocabulary_apply_0018_reconciliation_manifest (id, normalized_word, source_key)
VALUES
(1, 'eloquent', 'local-vocabulary-retention:0393508eb1799784c7c3837b56b1c6c121a93239e804ef2bd58f48994c9beb6b'),
(2, 'mitigate', 'ielts-active:mitigate'),
(3, 'pervasive', 'local-vocabulary-retention:03d30e134e4d0c1887c07cc125b21c76579022fb7ab4ddcd7b8ca467707bd3c8');

CREATE TABLE vocabulary_apply_0018_guard (
  ok INTEGER NOT NULL CHECK (ok = 1)
);

INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN (
  (
    (SELECT COUNT(*) FROM words) = 3
    AND (
      SELECT COUNT(*)
      FROM words AS live
      JOIN vocabulary_apply_0018_reconciliation_manifest AS manifest
        ON manifest.id = live.id
       AND lower(trim(live.word)) = manifest.normalized_word
       AND (live.source_key IS NULL OR live.source_key = manifest.source_key)
    ) = 3
  )
  OR (
    (SELECT COUNT(*) FROM words) = 3856
    AND (SELECT COUNT(*) FROM words WHERE source_key IS NOT NULL) = 3856
    AND (SELECT COUNT(*) FROM words WHERE level = 'A') = 623
    AND (SELECT COUNT(*) FROM words WHERE level = 'B') = 626
    AND (SELECT COUNT(*) FROM words WHERE level = 'C') = 2607
    AND (
      SELECT COUNT(*)
      FROM vocabulary_import_staging AS staged
      JOIN words AS live
        ON live.source_key = staged.source_key
       AND lower(trim(live.word)) = lower(trim(staged.word))
       AND live.level = staged.level
    ) = 3856
  )
)
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'ielts-active:strike'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '打；击；撞'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to hit or come into contact with something forcefully'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'The ball struck the window and broke it.'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'local-vocabulary-retention:66cea0367919249af4145533f0cb620c93cd8288884681b3f1d60336a6bcd35f'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '罢工'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to refuse to work as a protest'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'The workers decided to strike for better pay.'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'local-vocabulary-retention:c287e0aa24eadaf6c8a43149be7ea03d78d2e1e38e47b9dc16a4a95c5f7c5bb0'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '突然想到；给人印象'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to suddenly come into someone''s mind or give a particular impression'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'It suddenly struck me that I had forgotten my keys.'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'local-vocabulary-retention:6f7213b2cc1f4dbdbc056f8faf83c9e1ef6ed39bf3b349cb19eb1340af6202c0'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '袭击；侵袭'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to affect or attack suddenly, especially something harmful'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'An earthquake struck the city last night.'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'local-vocabulary-retention:db38ed51e093bc5cda3c3d2c2dcd083ce08821f2aee1cff1f1dcced9453a94f9'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '敲（钟）；报时'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to produce a sound by hitting, especially to indicate time'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'The clock struck midnight.'
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = 'local-vocabulary-retention:4fff3bdbf4eae32792fffa26d462a06d36db776693df5a628bc918579b0f910f'
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = 'verb'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = '划火柴；点燃'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = 'to cause a match to light by rubbing it against a surface'
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = 'He struck a match to light the candle.'
      )
  )
THEN 1 ELSE 0 END;

UPDATE words
SET source_key = (
  SELECT manifest.source_key
  FROM vocabulary_apply_0018_reconciliation_manifest AS manifest
  WHERE manifest.id = words.id
)
WHERE source_key IS NULL
  AND id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest);

DELETE FROM vocabulary_apply_0018_guard;
INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN (
  SELECT COUNT(*)
  FROM words AS live
  JOIN vocabulary_apply_0018_reconciliation_manifest AS manifest
    ON manifest.id = live.id
   AND live.source_key = manifest.source_key
) = 3 THEN 1 ELSE 0 END;

UPDATE words
SET tags = (
  SELECT COALESCE(json_group_array(value), '[]')
  FROM json_each(
    CASE
      WHEN json_valid(words.tags) AND json_type(words.tags) = 'array' THEN words.tags
      ELSE '[]'
    END
  )
  WHERE value NOT IN ('pronunciation', 'meaning', 'memory')
);

INSERT INTO words (
  word, pos, hint, def, ex, tags, part_of_speech, ielts_usage, register,
  chinese_meaning, english_definition, example_sentence, collocations,
  synonyms, notes, source, pronunciation_id, level, topic,
  sentence_pattern, learning_action, source_key
)
SELECT
  staged.word,
  CASE
    WHEN staged.import_kind = 'retention' OR staged.special_strike = 1
      THEN CASE WHEN staged.source_key = 'ielts-active:strike' THEN 'verb' ELSE staged.part_of_speech END
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN '打；击；撞'
    ELSE staged.chinese_meaning
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'to hit or come into contact with something forcefully'
    WHEN staged.import_kind = 'retention' THEN staged.english_definition
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'The ball struck the window and broke it.'
    ELSE staged.example_sentence
  END,
  '[]',
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN 'verb'
    WHEN staged.import_kind = 'retention' THEN staged.part_of_speech
    ELSE ''
  END,
  '',
  '',
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN '打；击；撞'
    ELSE staged.chinese_meaning
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'to hit or come into contact with something forcefully'
    WHEN staged.import_kind = 'retention' THEN staged.english_definition
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'The ball struck the window and broke it.'
    ELSE staged.example_sentence
  END,
  staged.collocations,
  staged.synonyms,
  staged.notes,
  staged.source,
  NULL,
  staged.level,
  staged.topic,
  staged.sentence_pattern,
  staged.learning_action,
  staged.source_key
FROM vocabulary_import_staging AS staged
WHERE 1
ON CONFLICT(source_key) WHERE source_key IS NOT NULL DO UPDATE SET
  level = excluded.level,
  source = CASE
    WHEN lower(trim(excluded.word)) = 'strike'
      AND words.id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest)
      THEN 'ielts-active-vocabulary-database'
    WHEN lower(trim(excluded.word)) = 'strike' THEN words.source
    ELSE excluded.source
  END,
  topic = CASE
    WHEN lower(trim(excluded.word)) = 'strike'
      AND words.id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest)
      THEN 'General Recognition'
    WHEN lower(trim(excluded.word)) = 'strike' THEN words.topic
    WHEN excluded.source = 'ielts-active-vocabulary-database' AND excluded.topic <> ''
      THEN excluded.topic
    ELSE words.topic
  END,
  chinese_meaning = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.chinese_meaning <> ''
      THEN excluded.chinese_meaning
    ELSE words.chinese_meaning
  END,
  hint = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.chinese_meaning <> ''
      THEN excluded.chinese_meaning
    ELSE words.hint
  END,
  example_sentence = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.example_sentence <> ''
      THEN excluded.example_sentence
    ELSE words.example_sentence
  END,
  ex = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.example_sentence <> ''
      THEN excluded.example_sentence
    ELSE words.ex
  END,
  collocations = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.collocations <> '[]'
      THEN excluded.collocations
    ELSE words.collocations
  END,
  synonyms = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.synonyms <> '[]'
      THEN excluded.synonyms
    ELSE words.synonyms
  END,
  sentence_pattern = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.sentence_pattern <> '[]'
      THEN excluded.sentence_pattern
    ELSE words.sentence_pattern
  END,
  learning_action = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.learning_action <> ''
      THEN excluded.learning_action
    ELSE words.learning_action
  END,
  notes = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.notes <> ''
      THEN excluded.notes
    ELSE words.notes
  END;

DELETE FROM vocabulary_apply_0018_guard;
INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN
  (SELECT COUNT(*) FROM vocabulary_import_staging) = 3856
  AND (SELECT COUNT(*) FROM words) = 3856
  AND (SELECT COUNT(*) FROM words WHERE source_key IS NOT NULL) = 3856
  AND (SELECT COUNT(*) FROM words WHERE level = 'A') = 623
  AND (SELECT COUNT(*) FROM words WHERE level = 'B') = 626
  AND (SELECT COUNT(*) FROM words WHERE level = 'C') = 2607
  AND (
    SELECT COUNT(*)
    FROM vocabulary_import_staging AS staged
    JOIN words AS live
      ON live.source_key = staged.source_key
     AND lower(trim(live.word)) = lower(trim(staged.word))
     AND live.level = staged.level
  ) = 3856
THEN 1 ELSE 0 END;

DROP TABLE vocabulary_apply_0018_guard;
DROP TABLE vocabulary_apply_0018_reconciliation_manifest;
DROP TABLE IF EXISTS vocabulary_import_staging;
