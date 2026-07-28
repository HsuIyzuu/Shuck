# Shuck Vocabulary Input and Lexicon Design

Date: 2026-03-22
Status: Approved in brainstorming, pending spec review and implementation plan
Replaces: `docs/superpowers/specs/2026-03-20-shuck-vocabulary-design.md` for the active Vocabulary redesign direction

## Context

Shuck already has a working vocabulary draft workflow in the backend and a first-pass inline vocabulary draft UI in the frontend. That earlier design assumed a single Vocabulary page with inline quick capture and draft review.

The active product direction has now changed. Vocabulary should be reorganized into two clearer surfaces:

- `Input`: single-word intake and review workflow
- `Lexicon`: search, filter, and browse confirmed entries

This is a restructuring of the existing vocabulary module, not a restart from zero.

## Product Goal

The goal of this version is to build a single-word vocabulary entry loop that is fast to start, reviewable before save, and compatible with the user's real study flow.

The intended path is:

1. User enters one word and chooses a part of speech
2. User uses either `Smart Paste` or `Manual Add`
3. The system produces one or more draft cards for that word
4. The user reviews, edits, tags, and deselects any unwanted cards
5. The user confirms the selected cards
6. Confirmed cards become permanent Lexicon entries
7. Pronunciation is supplemented during confirmation from an external dictionary API

This version remains intentionally scoped to one word at a time. It does not introduce batch import of multiple different words.

## Global Constraints

- Preserve the current frontend visual language
- Keep the existing product style, spacing, card treatment, and form patterns
- Do not redesign site-wide navigation outside the Vocabulary module
- Keep Listening, Reading, and Writing behavior unchanged unless touched by shared copy
- Avoid replacing working backend capabilities when extension is sufficient

## Recommended Approach

The selected approach is a word-centered workflow with shared review:

- Vocabulary is split into `Input` and `Lexicon`
- `Input` accepts one `word` plus one required `part_of_speech`
- `Smart Paste` and `Manual Add` both flow into one shared `Draft Review`
- One input may produce `1..n` draft cards for the same word
- `Draft Review` defaults to all cards selected
- The user deselects unwanted cards before one unified confirm action
- Each confirmed card becomes a separate saved Lexicon entry

This approach was chosen over:

- a stricter one-draft-only flow, which would block multi-sense intake too early
- a full sense-tree model, which is too heavy for this phase

## Information Architecture

The Vocabulary module is split into two pages or same-level views:

### 1. Input

Purpose:

- Start intake for one word quickly
- Support controlled structured import or manual entry
- Review before permanent save

Primary sections:

- `Entry Bar`
- `Smart Paste Panel`
- `Manual Add Panel`
- `Draft Review`

### 2. Lexicon

Purpose:

- Search confirmed entries
- Filter by existing tags
- Browse and inspect saved word cards

Primary sections:

- Search bar
- Existing tag filters
- Confirmed word card grid/list

## Input Page Design

### Entry Bar

The top-level input strip contains:

- `word` text input
- required `part_of_speech` dropdown
- `Smart Paste` button
- `Manual Add` button

Rules:

- `part_of_speech` is always required
- the dropdown uses a fixed option list
- the list includes `unknown/unsure`
- choosing `unknown/unsure` satisfies the required-field rule while preserving uncertainty

### Smart Paste

`Smart Paste` is not a free-form paste parser in this version.

Behavior:

- the UI provides a `Copy prompt` action rather than rendering the full prompt body inline
- the copied prompt contains the fixed system template plus the current `Word: <word>` and `POS: <part_of_speech>`
- the user pastes structured JSON produced to match that template
- the system validates JSON shape and maps it into draft cards
- parse failures return field-level or structure-level validation errors

This keeps processing cost low and avoids broad natural-language parsing.

The Vocabulary backend should not directly generate AI drafts for this flow. The product contract is:

1. the user copies the template
2. the user runs it in an external AI tool
3. the user pastes the returned JSON into Shuck

### Manual Add

`Manual Add` uses the same underlying draft shape as `Draft Review`.

Behavior:

- the user fills fields directly in a structured form
- submitted values become one or more draft cards
- the result enters the same shared `Draft Review`

`Manual Add` is not a separate permanent-save flow.

### Draft Review

`Draft Review` is the single review surface for both `Smart Paste` and `Manual Add`.

Behavior:

- shows `1..n` draft cards for the current word
- all cards are selected by default
- the user can edit cards
- the user can deselect any cards they do not want to save
- the user can add tags during review
- the user confirms selected cards in one action

Each draft card represents one eventual saved entry, not one field block inside a larger compound word record.

### Frontend Refinement Addendum

The Input page should be refined for better legibility and better alignment with the current Shuck frontend, without introducing a new visual language.

#### Header and Intro Copy

- the main page title should be `Build Your Vocabulary`
- the descriptive paragraph directly under the main title should be removed
- the Entry Bar should carry the concise workflow sentence:
  - `Route one word at a time, review one or more draft cards, then confirm them into Lexicon.`

#### Entry Bar Layout

- spacing between `word` and `part_of_speech` should be tighter than the current implementation
- the part-of-speech dropdown arrow should sit slightly farther from the right edge and appear vertically centered
- `Smart Paste`, `Manual Add`, and `Clear` should sit in one horizontal row below the `part_of_speech` control

#### Smart Paste Panel Layout

- do not intentionally narrow the `Prompt template` and `Structured JSON` modules
- keep their horizontal footprint coordinated with the Entry Bar and surrounding layout so they do not feel visually disconnected
- reduce obvious vertical waste, but do not compress the panel aggressively
- preserve comfortable spacing between explanatory text, buttons, and text areas
- add a `Clear` action for `Structured JSON`
- the `Clear` action does not need to be anchored tightly to the section title as long as its placement is visually coherent

#### Duplicate Strip

- `Possible duplicates / related entries` should become a more space-efficient summary strip
- it should be `sticky` within the Draft Review container rather than a global floating panel
- it should use real pronunciation data when available and must not incorrectly show `No audio yet` for entries that already have audio or phonetic data

#### Draft Review Layout and Lifecycle

- Draft Review should use a more space-efficient two-column card editor
- one column should prioritize compact fields:
  - `word`
  - `part_of_speech`
  - `register`
  - `synonyms`
  - `tags`
  - `chinese_meaning`
- the other column should prioritize larger text fields:
  - `english_definition`
  - `ielts_usage`
  - `example_sentence`
  - `collocations`
  - `notes`
- after successful confirm, the confirmed draft records should be physically deleted rather than retained as confirmed draft history
- the active Draft Review should clear those confirmed cards from both the UI and the backing draft table

## Duplicate and Multi-Sense Rules

This version does not treat duplicate detection as a hard automatic blocker. It uses layered screening plus human review.

### Duplicate Screening

Base duplicate candidate matching should use normalized `word` text, including:

- case normalization
- whitespace normalization
- basic character normalization

Because `part_of_speech` is collected at input time:

- same word with different POS is treated as related but not directly duplicate
- same word with the same POS is treated as a duplicate candidate, not an automatic rejection

After draft creation, the system may use richer draft fields such as definition, notes, or example sentence to estimate duplicate risk.

AI may assist in this stage, but only as an advisory classifier such as:

- `likely same`
- `possibly related`
- `likely different`

AI does not make the final decision.

### Duplicate UX in Draft Review

If duplicate candidates exist, `Draft Review` shows a related/possible-duplicate area above the draft cards.

That area should summarize existing entries with fields such as:

- word
- POS
- short definition
- tags
- pronunciation availability

The user may:

- continue saving new cards
- inspect the existing entries
- cancel some or all current draft cards

This version does not support overwrite or automatic merge.

### Multi-Sense Handling

If one input produces multiple meanings for the same word:

- the system creates multiple draft cards
- the user reviews them side by side
- selected cards are saved as separate Lexicon entries

This version does not introduce a parent word record with nested senses.

In Lexicon:

- same-word entries are shown as separate cards by default
- the system may show related-entry affordances, but not grouped-by-default rendering

## Pronunciation Design

Pronunciation is part of this version and is not generated by AI.

### Source

Pronunciation should be supplemented at confirm time via Free Dictionary API:

- `https://dictionaryapi.dev/`

The expected useful data includes:

- phonetic text
- one or more audio URLs

### Confirm-Time Behavior

When the user confirms selected draft cards:

1. the backend queries the dictionary API once for the word
2. if the response supports a clear POS-based selection, prefer the pronunciation data aligned with the selected POS
3. if the response does not support stable POS-level matching, share the same pronunciation result across the confirmed entries for that word
4. if the API returns no usable audio, save the entries anyway and leave pronunciation as missing

### De-duplication

If the dictionary API returns the same audio file for multiple same-word entries:

- do not create duplicate pronunciation resources
- reuse the existing pronunciation reference

A practical version-one rule is:

- normalize the audio URL
- use the normalized audio URL as the deduplication key
- if the URL already exists, reference it instead of inserting a new record

## Lexicon Page Design

Lexicon continues to focus on confirmed entries only.

Required behavior:

- search confirmed entries
- preserve existing tag filtering
- render entries as independent cards
- support richer fields where available
- optionally show related same-word entry affordances

Lexicon is not responsible for draft generation or draft review.

## API Direction

The existing backend draft workflow should be extended rather than replaced.

Recommended API responsibilities:

- `POST /api/vocab/drafts/generate`
  - accepts `word`, `part_of_speech`, and input mode details
  - returns one or more draft cards for the current input
- `PUT /api/vocab/drafts/:id`
  - updates one draft card
- `POST /api/vocab/drafts/confirm`
  - confirms a selected set of draft IDs in one request
- `DELETE /api/vocab/drafts/:id`
  - discards one draft card
- `GET /api/words`
  - serves Lexicon search/filter/listing

Duplicate candidate data may be returned as part of draft-generation responses or through a dedicated helper endpoint if that proves cleaner during implementation.

Pronunciation lookup does not require its own public endpoint in this phase if confirmation can perform it internally.

## Data Model Direction

The current draft and confirmed-word split remains valid, but the active design needs two additions.

### Draft Grouping

Drafts should support a grouping concept so multiple cards from one intake action can be managed together.

Suggested addition:

- `entry_group_id` or `draft_batch_id` on `vocab_drafts`

Purpose:

- tie multiple cards back to the same word intake session
- support shared review and shared confirm actions

### Confirmed Words

Confirmed words remain separate entries even for the same word text.

The saved-word model should support:

- richer vocabulary fields already introduced by the earlier draft workflow
- tags
- pronunciation references
- optional same-word relation metadata if useful for UI linking

### Pronunciation Storage

Preferred direction:

- keep pronunciation data in a dedicated reusable structure or table

Reason:

- same-word entries may share the same audio asset
- URL-level deduplication is cleaner if pronunciation is separately addressable

If implementation pressure is high, a lighter equivalent structure is acceptable as long as URL deduplication and reuse still work.

## Error Handling

Required error behavior:

- invalid `Smart Paste` JSON must not produce draft cards
- duplicate detection failure must not block draft review
- pronunciation lookup failure must not block confirmation
- missing pronunciation data must be represented cleanly
- deselected draft cards must not be confirmed accidentally

Response shapes should continue to use readable failure messages and predictable JSON.

## Testing Direction

Planning and implementation should cover at least:

- `Input` flow with required `word` and required POS
- `Smart Paste` JSON validation
- `Manual Add` into shared draft review
- generation of multiple draft cards for one word
- deselection behavior before unified confirm
- duplicate candidate surfacing without hard blocking
- confirm-time pronunciation lookup
- pronunciation URL deduplication and reuse
- save behavior when pronunciation lookup fails
- Lexicon search and tag filter continuity

## Implementation Notes for the Existing Codebase

The codebase already contains a first-pass inline vocabulary draft workflow. This design intentionally updates that direction rather than replacing it wholesale.

Implementation should:

- preserve working backend draft-generation, draft-edit, and confirmation foundations where practical
- reorganize the frontend vocabulary information architecture into `Input` and `Lexicon`
- keep frontend styling consistent with the current product
- convert the existing manual-entry path into the new shared-review model

## Deferred Feature List

The following items were discussed and should be recorded, but are intentionally out of scope for this version:

- more advanced multi-stage duplicate engines
- stronger definition similarity scoring
- automatic merge or overwrite of existing entries
- true parent-word plus nested-sense data modeling
- batch import of multiple different words
- multi-source pronunciation fallback strategies
- local caching or download management for pronunciation files
- grouped Lexicon view as the default presentation
- richer existing-entry inspection and return-to-review flows
