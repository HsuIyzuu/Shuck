# Shuck Vocabulary Module Design

Date: 2026-03-20
Status: Approved in brainstorming, pending implementation plan

## Context

This project is currently a lightweight local IELTS English-learning app with four modules:

- Vocabulary
- Listening
- Reading
- Writing

The current product already has a working frontend, a Node.js + Express backend, and SQLite persistence. The near-term goal is not to redesign the whole product or build a full exam platform. The goal is to make the product useful as a daily English-learning workstation, with each module keeping its own entry point and workflow.

Within that direction, the first priority is the Vocabulary module.

## Product Decision

The Vocabulary module should become an IELTS-oriented word processing workflow rather than a simple storage list.

Target use case:

- The user studies vocabulary in an external word app.
- When the user encounters an unfamiliar or uncertain word, they enter it into Shuck.
- Shuck generates a structured IELTS-oriented vocabulary draft.
- The user reviews and edits the draft.
- Only after confirmation does the entry become part of the permanent vocabulary library.

This keeps the module aligned with the user's real study habits and avoids duplicating the full role of the external vocabulary app.

## Naming Direction

The project should be renamed from `Verbly` to `Shuck`.

This includes:

- Product-facing name in the UI
- Setup and onboarding copy
- Server startup message
- Package metadata where appropriate
- Data or API names only when changing them improves clarity and does not create unnecessary migration complexity

Implementation should favor a pragmatic rename:

- Rename user-facing product references everywhere in the current app
- Rename internal identifiers only where they are visible, confusing, or part of the vocabulary redesign
- Avoid broad mechanical renames that do not improve product clarity

## Design Principles

- Preserve the current frontend visual language
- Do not redesign the overall navigation or page structure
- Limit visible UI changes to the Vocabulary module
- Reuse the existing color palette, typography, spacing, card treatment, button style, and general layout system
- Build a clearer workflow without making the app feel like a different product

This is a same-style expansion, not a new UI direction.

## Recommended Approach

The selected approach is an AI draft workflow:

1. User enters a word
2. The system generates a structured IELTS-style entry draft
3. The user reviews and edits the result
4. The user confirms and saves it
5. The saved word appears in the permanent vocabulary list

This approach was chosen over:

- Simple manual storage, which adds too little value
- A heavier AI tutor workflow, which is too broad for the current phase

## Vocabulary Entry Template

Each generated draft should follow a fixed IELTS-oriented structure. The user selected an exam-focused template rather than a minimal dictionary template.

Required fields:

- `word`
- `part_of_speech`
- `ielts_usage`
- `register`
- `chinese_meaning`
- `english_definition`
- `example_sentence`
- `collocations`
- `synonyms`
- `notes`

Optional support fields:

- `source`
- `tags`

Field guidance:

- `ielts_usage` explains how the word is typically useful in IELTS reading, listening, or writing contexts
- `register` describes formality or tone, especially where this matters for writing
- `collocations` should focus on common and high-value combinations rather than exhaustive coverage
- `synonyms` should favor usable substitution candidates, not just loose semantic neighbors
- `notes` can capture distinctions, restrictions, common misuse, or quick memory cues

## User Workflow

The Vocabulary module should move from a direct-save modal toward a three-part workflow inside the existing module.

### 1. Quick Input Area

Purpose:

- Accept a single unfamiliar word quickly
- Optionally accept short context if useful

Behavior:

- User inputs the word
- User optionally adds a short note such as source or mistaken meaning
- User clicks a generate action

### 2. Draft Review Area

Purpose:

- Show the AI-generated IELTS vocabulary draft before saving

Behavior:

- Generated content appears as a structured draft, not a permanent word card
- User can edit important fields before saving
- User can discard the draft
- User can regenerate if the response quality is poor

Editable fields should include at minimum:

- chinese meaning
- example sentence
- collocations
- synonyms
- register
- notes

### 3. Permanent Vocabulary Library

Purpose:

- Store only user-confirmed entries

Behavior:

- Confirmed words are saved to the persistent vocabulary list
- Existing weak-point tagging remains available
- Existing card-based browsing can remain, but cards should evolve to show the new richer structure where useful

## Frontend Scope

The frontend will change, but only in a constrained way.

In scope:

- Replace or demote the current direct-save-only flow for vocabulary entry
- Add a quick input surface in the Vocabulary module
- Add a visible draft review state
- Add a confirm-save action
- Adjust saved vocabulary cards to support the richer word schema
- Rename visible product copy from `Verbly` to `Shuck`

Out of scope for this phase:

- Redesigning all modules
- Changing the site-wide navigation model
- Introducing a separate design system
- Large visual restyling of the product

## Backend Design

Drafts and confirmed words should not be stored as the same entity. Their responsibilities are different, and mixing them will make later changes harder.

### Draft Entity

Purpose:

- Store AI-generated but unconfirmed entries
- Support edit, regenerate, confirm, or discard workflows

Suggested fields:

- `id`
- `word`
- `context`
- `draft_payload`
- `status`
- `created_at`
- `updated_at`

### Word Entity

Purpose:

- Store confirmed vocabulary entries that become part of the user's long-term study library

Suggested fields:

- `id`
- `word`
- `part_of_speech`
- `ielts_usage`
- `register`
- `chinese_meaning`
- `english_definition`
- `example_sentence`
- `collocations`
- `synonyms`
- `notes`
- `source`
- `tags`
- `created_at`
- `updated_at`

Storage guidance:

- `collocations`, `synonyms`, and `tags` can be stored as JSON text in SQLite for now
- This is sufficient for the current product stage and avoids premature schema complexity

## API Design

Recommended API boundaries:

- `POST /api/vocab/drafts/generate`
- `PUT /api/vocab/drafts/:id`
- `POST /api/vocab/drafts/:id/confirm`
- `DELETE /api/vocab/drafts/:id`
- `GET /api/words`
- `PUT /api/words/:id`

Endpoint roles:

- `generate` accepts a word and optional context, calls AI, and returns a draft
- draft `PUT` updates editable draft content before confirmation
- `confirm` converts a reviewed draft into a permanent vocabulary record
- draft `DELETE` discards unused drafts
- existing word endpoints continue serving the confirmed vocabulary library

## AI Behavior

The AI should produce structured vocabulary content for review, not final truth to be auto-saved.

Rules:

- Generation is draft-first
- The user is the final quality gate
- Responses should be deterministic in structure, even if content varies
- The output format should be easy to render directly in the review UI

The system prompt or formatting contract should emphasize:

- IELTS relevance
- concise, usable explanations
- natural example sentences
- practical collocations and substitution candidates
- avoiding overlong dictionary-style output

## Error Handling

The design should explicitly cover the failure cases below:

- AI request fails because API key is missing
- AI request fails because the provider returns an error
- Generated draft is incomplete or malformed
- User cancels a draft before saving
- User edits a draft and then regenerates it

Expected behavior:

- Failures should be shown inline in the Vocabulary module
- Failed generation should not create a misleading permanent record
- Users should be able to retry without losing their typed word

## Testing Strategy

Implementation should include verification for:

- draft generation request and response handling
- draft confirmation flow
- persistence of confirmed vocabulary entries
- rendering of saved entries with the richer schema
- backward compatibility or migration behavior for any preexisting saved words
- rename safety for visible product copy from `Verbly` to `Shuck`

Manual testing should cover:

- entering a new word
- reviewing a generated draft
- editing the draft
- confirming save
- viewing the saved word
- retrying after AI failure

## Phase Boundaries

This phase should only deliver the minimum closed loop:

- enter word
- generate draft
- review and edit draft
- confirm save
- view saved result

Explicitly not included in this phase:

- spaced repetition scheduling
- statistics dashboards
- bulk import
- synonym quizzes
- writing substitution exercises
- cross-module unified intake

## Implementation Sequence

Recommended order:

1. Update the Vocabulary frontend flow within the existing visual style
2. Add draft-oriented backend endpoints and persistence
3. Connect AI generation to the draft workflow
4. Update saved word rendering for the richer schema
5. Apply the `Shuck` rename across visible product surfaces and relevant identifiers

This order produces a usable slice quickly and keeps risk localized to one module.

## Risks and Open Questions

- Existing saved words may not match the new schema and may need fallback rendering
- The current app is not in a git repository, so the normal spec commit step is blocked until version control is initialized
- If the AI model output is too verbose or inconsistent, the review UI will become noisy unless the output contract is strict
- The rename should be scoped carefully so it improves clarity without creating unnecessary churn in stable code paths

## Next Step

After user review of this spec, the next step is to create a detailed implementation plan for the vocabulary workflow and rename changes.
