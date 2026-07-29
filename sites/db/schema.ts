import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const pronunciations = sqliteTable("pronunciations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  word: text("word").notNull(),
  partOfSpeech: text("part_of_speech").default(""),
  phoneticText: text("phonetic_text").default(""),
  audioUrl: text("audio_url").notNull(),
  createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [uniqueIndex("pronunciations_audio_url_unique").on(table.audioUrl)]);

export const words = sqliteTable("words", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  word: text("word").notNull(),
  pos: text("pos"),
  hint: text("hint"),
  def: text("def"),
  ex: text("ex"),
  tags: text("tags").default("[]"),
  added: text("added").default(sql`(CURRENT_TIMESTAMP)`),
  partOfSpeech: text("part_of_speech"),
  ieltsUsage: text("ielts_usage"),
  register: text("register"),
  chineseMeaning: text("chinese_meaning"),
  englishDefinition: text("english_definition"),
  exampleSentence: text("example_sentence"),
  collocations: text("collocations"),
  synonyms: text("synonyms"),
  notes: text("notes"),
  source: text("source"),
  level: text("level"),
  topic: text("topic"),
  sentencePattern: text("sentence_pattern"),
  learningAction: text("learning_action"),
  sourceKey: text("source_key"),
  pronunciationId: integer("pronunciation_id"),
  updatedAt: text("updated_at"),
}, (table) => [uniqueIndex("words_source_key_unique").on(table.sourceKey)]);

export const vocabDrafts = sqliteTable("vocab_drafts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  entryGroupId: text("entry_group_id"),
  word: text("word").notNull(),
  context: text("context").default(""),
  draftPayload: text("draft_payload").notNull(),
  status: text("status").default("pending"),
  createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").default(sql`(CURRENT_TIMESTAMP)`),
});

export const expressions = sqliteTable("expressions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  phrase: text("phrase").notNull(),
  type: text("type"),
  note: text("note"),
  source: text("source"),
  added: text("added").default(sql`(CURRENT_TIMESTAMP)`),
});

export const submissions = sqliteTable("submissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  task: integer("task"),
  topic: text("topic"),
  essay: text("essay"),
  scores: text("scores"),
  date: text("date").default(sql`(CURRENT_TIMESTAMP)`),
});

export const materials = sqliteTable("materials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  content: text("content"),
  size: integer("size"),
  added: text("added").default(sql`(CURRENT_TIMESTAMP)`),
});

export const annotations = sqliteTable("annotations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  materialId: integer("material_id").notNull(),
  selectedText: text("selected_text").notNull(),
  startOffset: integer("start_offset").notNull(),
  endOffset: integer("end_offset").notNull(),
  note: text("note").notNull(),
  createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_annotations_material_id").on(table.materialId)]);

export const writingRevisions = sqliteTable("writing_revisions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  submissionId: integer("submission_id").notNull(),
  revisionType: text("revision_type").notNull(),
  selectedText: text("selected_text"),
  replacementText: text("replacement_text"),
  note: text("note"),
  startOffset: integer("start_offset").notNull(),
  endOffset: integer("end_offset").notNull(),
  createdAt: text("created_at").default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text("updated_at").default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [index("idx_writing_revisions_submission_id").on(table.submissionId)]);
