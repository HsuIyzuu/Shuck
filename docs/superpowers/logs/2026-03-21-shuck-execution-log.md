# Shuck Execution Log

Date: 2026-03-21
Scope: Shuck vocabulary workflow and product rename execution
Plan: `docs/superpowers/plans/2026-03-20-shuck-vocabulary-implementation.md`
Spec: `docs/superpowers/specs/2026-03-20-shuck-vocabulary-design.md`

## Conventions

- Record only meaningful execution milestones
- Capture command/test outcomes at a high level rather than raw terminal dumps
- Track commit SHAs when work is committed
- Track blockers and how they were resolved

## Timeline

### 2026-03-20 - Design and planning completed

Status:

- Brainstorming completed and approved
- Design spec written
- Implementation plan written

Artifacts:

- `docs/superpowers/specs/2026-03-20-shuck-vocabulary-design.md`
- `docs/superpowers/plans/2026-03-20-shuck-vocabulary-implementation.md`

Notes:

- Product direction narrowed to the Vocabulary module first
- Frontend must preserve the current style and navigation structure
- Product rename from `Verbly` to `Shuck` was added as an explicit requirement

### 2026-03-20 - Task 1 execution started

Task:

- Task 1: Add API test harness and importable server bootstrap

Files introduced or changed:

- `package.json`
- `server.js`
- `tests/helpers/test-server.js`
- `tests/api/vocab-drafts.test.js`

Commits:

- `1ad9a7a611700aab7c1780a900238f971d68a2fe` - `test: add api harness for vocabulary workflow`
- `df2a8baad9933f34fd8cd66022af87d29bd1bf3d` - `test: make app bootstrap a real factory`

What was done:

- Added a `test` script using `node --test`
- Added a minimal HTTP test harness
- Added the first request-level failing test for `POST /api/vocab/drafts/generate`
- Refactored `server.js` so `createApp()` is a real factory and the server only listens when run as the main module

Review outcomes:

- Spec compliance review passed after the `createApp()` refactor
- Code quality review found two important follow-up issues:
  - test harness still points at the real SQLite file
  - test app instances do not expose DB cleanup

Blockers encountered:

- Initial agent execution environment could not find `node` or `npm`
- Root cause: Node is installed via `nvm`, but the non-interactive shell used by the agent did not load `~/.zshrc`
- Resolution: future Node/npm commands should explicitly load `nvm` before execution

Current state at log creation:

- `server.js` has additional uncommitted changes related to follow-up Task 1 cleanup work
- `tests/helpers/test-server.js` has additional uncommitted changes related to test isolation work
- Task 1 is not fully closed yet because test DB isolation and cleanup still need to be finished and verified

### 2026-03-21 - Logging introduced

Task:

- Create persistent execution log for visible progress tracking

Files changed:

- `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`

Reason:

- Provide a durable record of what was changed, reviewed, tested, and blocked during subagent-driven execution

### 2026-03-21 - Session paused by user

Pause state:

- Execution intentionally stopped before Task 1 follow-up was finished
- No new implementation task beyond Task 1 should be considered started

Current working state:

- Last committed code for Task 1 ends at:
  - `df2a8baad9933f34fd8cd66022af87d29bd1bf3d` - `test: make app bootstrap a real factory`
- Working tree still contains uncommitted follow-up changes in:
  - `server.js`
  - `tests/helpers/test-server.js`
- Planning and logging docs exist but are not all committed yet

Known next step when resuming:

- Inspect current uncommitted changes
- Finish Task 1 code quality follow-up:
  - isolate tests from the real SQLite database
  - add DB cleanup path for test app instances
  - run Task 1 tests with explicit `nvm` initialization
- Update this log with the verification result
- Only then move to Task 2

Recommended resume prompt:

- `继续执行 Shuck plan，从 execution log 和当前 git 状态恢复`
- or `继续 Shuck 词汇模块实现，从 Task 1 的 test DB isolation 收尾开始`

### 2026-03-22 - Execution resumed, blocked on dependency install

Task:

- Resume Task 1 follow-up verification

What was checked:

- Reviewed current uncommitted changes in `server.js` and `tests/helpers/test-server.js`
- Confirmed the in-progress follow-up addresses the prior code quality issues:
  - injected DB path for tests
  - explicit DB cleanup hook for test app instances

Commands run:

- Loaded `nvm` explicitly before Node/npm commands
- Verified toolchain availability with `node --version` and `npm --version`
- Ran `npm test -- --test-name-pattern='draft shell'`
- Ran `npm install`

Outcomes:

- `npm test` no longer failed due to missing `node`; it failed because project dependencies were not yet installed
- `npm install` failed while building `better-sqlite3`

Blocker details:

- Current local Node version: `v24.14.0`
- Current npm version: `11.9.0`
- Install failure occurs in `better-sqlite3@9.6.0`
- Build output shows the native addon is not compatible with the current Node/C++ toolchain expectations in this environment

Impact:

- Task 1 verification cannot yet reach the intended route-level failure
- No further implementation should proceed until the runtime dependency strategy is clarified

Decision needed:

- Either switch this project to a compatible Node version, or
- update the SQLite dependency strategy in a controlled change

### 2026-03-22 - Dependency blocker resolved, Task 1 reached intended failure layer

Task:

- Continue Task 1 verification after switching to a compatible Node version

Commands run:

- `nvm install 20`
- `nvm use 20`
- `npm install`
- `npm test -- --test-name-pattern='draft shell'`

Outcomes:

- Installed Node `v20.20.1`
- Installed project dependencies successfully under Node 20
- Created `package-lock.json`
- Re-ran the Task 1 test successfully enough to reach the expected route-level failure

Verification result:

- Test now fails with `404 !== 200` for `POST /api/vocab/drafts/generate`
- This confirms the current active failure is the missing route itself, not the surrounding test infrastructure

What this proves:

- `nvm`-based Node execution is working when explicitly loaded
- Dependency installation is now healthy under Node 20
- Test setup can run end-to-end
- Remaining Task 1 failure is aligned with the plan expectation before the draft route exists

Current working tree after verification:

- Modified: `server.js`
- Modified: `tests/helpers/test-server.js`
- Untracked: `package-lock.json`
- Untracked docs still present under `docs/superpowers/logs/` and `docs/superpowers/plans/`

### 2026-03-22 - Task 2 schema update and compatibility work completed

Task:

- Task 2: add SQLite draft persistence scaffolding and richer word schema compatibility

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`

What was implemented:

- Added `vocab_drafts` table creation
- Added backward-safe rich vocabulary columns to `words`

### 2026-03-24 - Vocabulary frontend polish completed

Task:

- Complete a full frontend polish pass for the `Vocabulary` page only

Files changed:

- `.impeccable.md`
- `public/index.html`
- `docs/superpowers/specs/2026-03-24-shuck-vocabulary-frontend-polish-design.md`
- `docs/superpowers/plans/2026-03-24-shuck-vocabulary-frontend-polish-implementation.md`

What was implemented:

- Wrote and applied project-level design context focused on Shuck's restrained editorial tone
- Reworked the Vocabulary `Input` resting state to feel more orderly and aligned
- Moved operational status into a dedicated visible status banner
- Replaced the sticky duplicate strip with a collapsed duplicate summary plus explicit expand/collapse control
- Tightened `Draft Review` card hierarchy and editing density for repeated multi-card processing
- Increased Lexicon scan efficiency and added `Rotating picks` for empty-search browse mode
- Added restrained entry animation for rotating Lexicon picks

Verification:

- Rebuilt `better-sqlite3` under Node `v20.20.1` to restore a working native test environment
- Ran full automated suite with:
  - `export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"; npm test`
- Result:
  - `21` tests passed
  - `0` tests failed
- Ran local smoke verification by starting the app server under Node 20 and confirming the served HTML includes the new Vocabulary structures:
  - `draft-status-banner`
  - `duplicate-toggle-btn`
  - `lexicon-picks`
  - `Rotating picks`

Blockers encountered:

- The default Node `v24.14.0` environment was incompatible with `better-sqlite3@9.6.0`
- Running tests inside the sandbox also blocked local port binding

Resolution:

- Switched verification to Node `v20.20.1`
- Rebuilt `better-sqlite3` under Node 20
- Ran the full suite and local smoke checks with escalated permissions where required

### 2026-03-24 - Single-command launcher added

Task:

- Add a simpler terminal startup flow for local use

Files changed:

- `package.json`
- `scripts/shuck`
- `docs/superpowers/specs/2026-03-24-shuck-launch-command-design.md`
- `docs/superpowers/plans/2026-03-24-shuck-launch-command-implementation.md`

What was implemented:

- Added `npm run shuck`
- Added a dedicated launcher script that:
  - uses Node `v20.20.1`
  - stops any existing listener on port `3000`
  - starts `server.js`
  - waits for the app to become reachable
  - opens the browser to `http://localhost:3000`

Verification:

- Ran `npm run shuck`
- Verified the command completed successfully
- Verified the server started and reported:
  - `Shuck is running at http://localhost:3000`
  - a new server PID
  - the launcher log path `/tmp/shuck-server.log`

### 2026-03-23 - Vocabulary frontend refinement direction captured

Task:

- Record approved UI refinement decisions for the new Vocabulary `Input` flow before further implementation

Files changed:

- `docs/superpowers/specs/2026-03-22-shuck-vocabulary-input-lexicon-design.md`
- `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`

What was captured:

- `Build Your Vocabulary` becomes the main heading
- the standalone description under the heading is removed
- the Entry Bar carries the workflow sentence instead
- `Smart Paste / Manual Add / Clear` move into a horizontal action row under POS
- `Smart Paste` keeps comfortable spacing and no longer tries to visually compress the panel too aggressively
- the prompt is copied via `Copy prompt` rather than shown inline in full
- duplicate candidates become a compact sticky strip inside `Draft Review`
- duplicate pronunciation badges must reflect real pronunciation data
- `Draft Review` moves toward a two-column field layout
- confirmed drafts should be physically deleted rather than retained as confirmed draft history

Reason:

- The implementation direction is now stable enough that these UI details should be preserved in docs before the next coding pass
- Added word serialization that keeps legacy fields working while exposing richer normalized fields
- Updated `GET /api/words` to return normalized rows
- Updated `POST /api/words` and `PUT /api/words/:id` to return normalized rows
- Added Task 2 tests for:
  - confirming a draft creates a rich word entry
  - `GET /api/words` returns normalized fields for legacy rows

Verification:

- Ran `npm test -- --test-name-pattern='confirming|words|draft shell'` under Node 20
- Result:
  - `GET /api/words returns normalized fields for legacy rows` passes
  - draft-related tests fail with `404 !== 200`

Interpretation:

- Schema and compatibility work are in place
- Failures now occur at the expected route layer because draft endpoints are still unimplemented
- This is the correct stopping point before Task 3

Current working tree after Task 2:

- Modified: `server.js`
- Modified: `tests/api/vocab-drafts.test.js`
- Untracked docs still present under `docs/superpowers/plans/`

### 2026-03-22 - Task 3 draft route implementation completed

Task:

- Task 3: implement draft generation, update, and discard routes

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`
- `tests/helpers/test-server.js`

What was implemented:

- Added injectable vocabulary draft generator support through `createApp()`
- Added Anthropic-backed default draft generation helper with JSON-only response contract
- Added `POST /api/vocab/drafts/generate`
- Added `PUT /api/vocab/drafts/:id`
- Added `DELETE /api/vocab/drafts/:id`
- Added draft serialization helpers and draft field filtering
- Extended tests to cover generate, update, and discard behaviors with a mock draft generator

Verification:

- Ran `npm test -- --test-name-pattern='draft shell|editable draft|discards a saved draft|confirming'` under Node 20
- Result:
  - `POST /api/vocab/drafts/generate returns a draft shell` passes
  - `PUT /api/vocab/drafts/:id updates editable draft fields` passes
  - `DELETE /api/vocab/drafts/:id discards a saved draft` passes
  - `confirming a draft creates a word entry with IELTS fields` still fails with `404 !== 200`

Interpretation:

- Task 3 is complete
- The remaining failure is exactly the next planned gap: Task 4 confirm route implementation

### 2026-03-22 - Task 4 draft confirmation completed

Task:

- Task 4: implement draft confirmation and normalized confirmed-word responses

Files changed:

- `server.js`

What was implemented:

- Added `POST /api/vocab/drafts/:id/confirm`
- Merged stored draft payload with request overrides before persisting
- Inserted confirmed entries into `words` using both legacy and richer fields
- Marked confirmed drafts as `confirmed`
- Reused normalized word serialization for the confirm response

Verification:

- Ran `npm test -- --test-name-pattern='draft shell|editable draft|discards a saved draft|confirming|words'` under Node 20
- Result: 6 tests passed, 0 failed

Interpretation:

- Tasks 1 through 4 are now green at the request-test level
- The backend draft workflow foundation is in place
- Next planned phase is product rename and frontend integration

### 2026-03-22 - Task 5 visible rename completed

Task:

- Task 5: rename visible product references from `Verbly` to `Shuck`

Files changed:

- `package.json`
- `public/index.html`
- `server.js`
- `SETUP.md`

What was changed:

- Renamed package metadata from `verbly-backend` to `shuck`
- Renamed frontend document title and logo text to `Shuck`
- Renamed visible backend startup copy to `Shuck`
- Renamed default SQLite file path and visible setup references from `verbly.db` to `shuck.db`
- Updated setup examples and folder naming guidance to use `shuck`

Verification:

- Ran `rg -n "Verbly|verbly" public/index.html server.js SETUP.md package.json`
- Result: no matches

Interpretation:

- Task 5 is complete for the scoped, visible rename layer
- API paths and unrelated internal identifiers were intentionally left unchanged

### 2026-03-22 - Task 6 vocabulary frontend workflow completed

Task:

- Task 6: extend the Vocabulary frontend with the same-style draft workflow

Files changed:

- `public/index.html`

What was implemented:

- Added inline `Quick capture` UI inside the existing Vocabulary section
- Added inline `Draft review` UI with editable IELTS fields
- Added client-side draft API methods for generate, update, confirm, and delete
- Added draft state handling and save/discard flows
- Kept the existing modal as a secondary manual-entry path instead of the primary workflow
- Updated word-card rendering to show richer fields while preserving the existing visual language
- Changed reading-mode word pickup to feed the inline draft composer instead of forcing the old modal flow

Verification:

- Ran `npm test` under Node 20
- Result: 6 tests passed, 0 failed
- Started local server with `node server.js`
- Verified `http://localhost:3000/` returned the Shuck HTML document
- Verified `http://localhost:3000/api/words` returned JSON from the Express app

Smoke-check note:

- `127.0.0.1:3000` in this environment was occupied by VS Code Live Preview
- `localhost:3000` correctly reached the Shuck Node server

Interpretation:

- Task 6 is complete at the implementation and smoke-check level
- The remaining planned work is final verification and cleanup

### 2026-03-22 - Task 7 final verification and cleanup completed

Task:

- Task 7: final verification and cleanup

Files changed:

- `.gitignore`
- `docs/superpowers/plans/2026-03-20-shuck-vocabulary-implementation.md`

What was cleaned up:

- Added local SQLite runtime artifacts to `.gitignore`:
  - `shuck.db`
  - `shuck.db-shm`
  - `shuck.db-wal`
- Added the implementation plan document to version control so spec, plan, and execution log now all live in git

Verification summary:

- Backend request tests already pass: `npm test` -> 6 passed, 0 failed
- Frontend smoke check completed against `http://localhost:3000`
- Visible rename check already passed with zero `Verbly|verbly` matches in the scoped files

Final repository interpretation:

- Tasks 1 through 7 are complete
- Remaining untracked runtime database files are intentionally ignored
- The repository now contains the design spec, implementation plan, execution log, and incremental implementation commits

### 2026-03-22 - Provider switched from Anthropic to OpenAI

Task:

- Replace Anthropic-backed draft generation and writing feedback with OpenAI-backed requests

Files changed:

- `server.js`
- `public/index.html`
- `SETUP.md`
- `package-lock.json`

What was changed:

- Replaced the Anthropic draft generator with an OpenAI Responses API helper
- Replaced the `/api/ai` Anthropic proxy with an OpenAI-backed implementation while preserving the frontend’s expected text shape
- Changed environment variable guidance from `ANTHROPIC_API_KEY` to `OPENAI_API_KEY`
- Updated setup instructions to point at the OpenAI API keys page
- Updated frontend writing-error guidance to reference `OPENAI_API_KEY`

Verification:

- Searched for old Anthropic references in `server.js`, `public/index.html`, and `SETUP.md` and found none
- Ran `npm test` under Node 20
- Result: 6 tests passed, 0 failed

Interpretation:

- The project now uses OpenAI for both vocabulary draft generation and writing feedback
- Runtime setup now depends on `OPENAI_API_KEY`

## Open Items

- Commit final cleanup changes cleanly in git
- Use the finishing-a-development-branch workflow if we want a final branch-closeout pass

### 2026-03-22 - Revised vocabulary implementation resumed in isolated worktree

Task:

- Resume execution against the revised `Input` / `Lexicon` spec and implementation plan

Execution setup:

- Created isolated worktree:
  - `~/.config/superpowers/worktrees/Shuck/vocab-input-lexicon`
- Baseline verified under Node `v20.20.1`
- Ran `npm install`
- Ran `npm test`

Baseline result:

- Request tests passed before new work began: `18 passed, 0 failed`
- Implementation proceeded in the isolated worktree rather than `main`

Process note:

- Subagent-driven execution was attempted first
- Implementer and reviewer subagents were unreliable in this environment and repeatedly stalled without producing usable code or timely review output
- Work continued inline inside the isolated worktree to avoid blocking the implementation

### 2026-03-22 - Revised Task 1 test contract completed

Task:

- Lock the new grouped-draft request contract in tests

Files changed:

- `tests/api/vocab-drafts.test.js`
- `tests/fixtures/smart-paste-sample.json`

Commit:

- `32ea73e` - `test: define grouped draft request contract`

What was implemented:

- Added canonical Smart Paste JSON fixture for same-word multi-entry input
- Added failing tests for:
  - grouped draft generation response shape
  - manual add grouped response shape
  - required POS handling with `unknown/unsure`
  - malformed Smart Paste payload validation

Verification:

- Ran `npm test -- --test-name-pattern="multiple draft cards|manual add|required POS|Smart Paste"` under Node 20
- Result:
  - tests failed for the expected missing grouped contract and validation behavior
  - no unrelated harness or environment failures appeared

### 2026-03-22 - Revised Task 2 schema and pronunciation persistence completed

Task:

- Add draft grouping persistence and pronunciation storage groundwork

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`

Commit:

- `740c7f5` - `feat: add draft groups and pronunciation persistence`

What was implemented:

- Added `entry_group_id` support to `vocab_drafts`
- Added `pronunciations` table with audio URL uniqueness
- Added `pronunciation_id` support on `words`
- Extended word serialization to expose `pronunciation`
- Added tests for:
  - shared `entry_group_id`
  - pronunciation reuse expectations
  - null pronunciation for legacy rows

Verification:

- Ran `npm test -- --test-name-pattern="entry_group_id|pronunciation|legacy rows|grouped draft cards|grouped confirmation"` under Node 20
- Result:
  - legacy pronunciation shape passed
  - remaining failures moved to the expected later route layer

Interpretation:

- Data-model prerequisites are in place
- Remaining failures were correctly narrowed to grouped route behavior

### 2026-03-22 - Revised Task 3 grouped draft generation completed

Task:

- Refactor draft generation into grouped card flow for `smart_paste` and `manual_add`

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`

Commit:

- `3f9e7d9` - `feat: support grouped vocabulary draft cards`

What was implemented:

- Added grouped response shape with:
  - `entry_group_id`
  - `word`
  - `part_of_speech`
  - `cards`
  - `duplicate_candidates`
- Added `smart_paste` mode with JSON validation
- Added `manual_add` mode with shared grouped response shape
- Preserved the older single-draft `generate` behavior for compatibility
- Added per-card `entry_group_id` in serialized drafts

Verification:

- Ran `npm test -- --test-name-pattern="draft shell|multiple draft cards|manual add|required POS|Smart Paste|grouped draft cards"` under Node 20
- Result: all targeted grouped-generation tests passed

### 2026-03-22 - Revised Task 4 duplicate candidate surfacing completed

Task:

- Surface duplicate and related-entry candidates during draft generation without blocking the flow

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`

Commit:

- `4605fde` - `feat: surface duplicate candidates in draft review`

What was implemented:

- Added normalized same-word candidate lookup against confirmed words
- Tagged same word + same POS as `duplicate`
- Tagged same word + different POS as `related`
- Added injectable duplicate-candidate lookup path for tests
- Kept lookup failures non-blocking by returning an empty candidate list

Verification:

- Ran `npm test -- --test-name-pattern="duplicate candidates|different POS as related|non-blocking"` under Node 20
- Result: all targeted duplicate-candidate tests passed

### 2026-03-22 - Revised Task 5 grouped confirmation and pronunciation lookup completed

Task:

- Confirm grouped draft cards and supplement pronunciation from Free Dictionary API

Files changed:

- `server.js`
- `tests/api/vocab-drafts.test.js`
- `SETUP.md`

Commit:

- `6981cc1` - `feat: confirm grouped drafts with pronunciation lookup`

What was implemented:

- Added `POST /api/vocab/drafts/confirm`
- Added confirm-time pronunciation lookup integration
- Added pronunciation normalization and POS-preference selection
- Added audio URL deduplication and pronunciation record reuse
- Allowed grouped confirmation to succeed even when pronunciation lookup fails
- Updated setup docs to clarify that pronunciation lookup depends on `dictionaryapi.dev`, not OpenAI

Verification:

- Ran `npm test -- --test-name-pattern="grouped confirmation|POS-aligned pronunciation|pronunciation lookup fails|pronunciation data|confirming a draft"` under Node 20
- Result: all targeted grouped-confirm tests passed

### 2026-03-22 - Revised Task 6 frontend Input / Lexicon workflow completed

Task:

- Rebuild the Vocabulary frontend around `Input` and `Lexicon` while preserving the existing Shuck visual style

Files changed:

- `public/index.html`
- `server.js`

What was implemented:

- Replaced the single inline vocabulary draft flow with same-level `Input` and `Lexicon` views
- Added `Entry bar` with:
  - `word`
  - fixed required POS dropdown
  - `Smart Paste`
  - `Manual Add`
- Added `Smart Paste` panel with prompt-template guidance and JSON input
- Added `Manual Add` panel that feeds the same grouped draft structure
- Added grouped `Draft review` rendering with:
  - default-selected cards
  - per-card edits
  - per-card tags
  - per-card discard
  - unified confirm
- Added duplicate-candidate summary block above draft review
- Added Lexicon search while preserving tag-filter pills and independent word cards
- Added pronunciation display on confirmed cards where available
- Updated reading-mode word pickup to seed the new `Input` entry bar
- Adjusted server draft payload handling so per-card tags survive grouped confirmation

Verification:

- Searched `public/index.html` for removed single-draft DOM/JS references and found none
- Ran full backend request suite with `npm test` under Node 20
- Result: `18 passed, 0 failed`

### 2026-03-22 - Revised Task 7 smoke verification completed

Task:

- Perform smoke verification for the revised frontend and backend flow

Commands run:

- `node server.js` under Node 20
- `curl -s http://localhost:3000 | rg -n "Input|Lexicon|Smart Paste|Possible duplicates|Your <em>vocabulary</em>"`
- `curl -s http://localhost:3000/api/words`

Outcomes:

- Local server started successfully on `http://localhost:3000`
- Homepage HTML contained the revised Vocabulary markers:
  - `Input`
  - `Lexicon`
  - `Smart Paste`
  - `Possible duplicates / related entries`
- `GET /api/words` returned valid JSON:
  - `{"ok":true,"data":[]}`

Interpretation:

- The revised frontend shell is being served by the local app
- The revised backend API is reachable from the same running app
- Request tests and minimal live smoke checks now both pass in the isolated worktree

### 2026-03-23 - Vocabulary frontend refinement executed

Task:

- Apply the approved Vocabulary `Input` refinement pass for entry layout, Smart Paste ergonomics, duplicate presentation, and draft-review density

Files changed:

- `public/index.html`
- `server.js`
- `tests/api/vocab-drafts.test.js`

What was implemented:

- Confirmed grouped draft records are now physically deleted after successful grouped confirmation
- Added request coverage proving grouped confirm both saves words and removes the consumed draft rows
- Updated the Vocabulary header to `Build Your Vocabulary`
- Removed the old standalone vocabulary subtitle under the main title
- Moved the workflow sentence into the `Entry bar`
- Re-laid out `word` and required POS controls with a tighter top row
- Moved `Smart Paste`, `Manual Add`, and `Clear` into one action row below POS
- Adjusted the POS dropdown arrow treatment to sit farther from the right edge and read as vertically centered
- Added `Structured JSON` clear behavior in the Smart Paste panel
- Rebuilt `Possible duplicates / related entries` as a compact sticky strip inside `Draft review`
- Rebuilt draft cards into a compact-field column plus long-field column layout
- Replaced database-ID-oriented draft labels with user-facing `Draft card N`

Bug found during live smoke verification:

- `GET /api/words` and duplicate-candidate generation returned rows with `pronunciation_id` but `pronunciation: null`
- Root cause: those code paths selected from `words` without joining `pronunciations`, so `serializeWord()` had no pronunciation payload to expose

Bug fix implemented:

- Added request-level regression coverage for:
  - `GET /api/words` returning pronunciation objects for confirmed rows with pronunciation assets
  - duplicate candidates carrying pronunciation details when assets exist
- Updated word-list and duplicate-candidate queries to join `pronunciations` before serialization

Verification:

- Ran targeted Node 20 tests for grouped confirm deletion behavior
- Ran targeted Node 20 tests for pronunciation serialization regressions
- Ran full `npm test` under Node 20
- Result: `21 passed, 0 failed`
- Restarted the local app on `http://localhost:3000`
- Verified the served HTML includes:
  - `Build Your Vocabulary`
  - `Route one word at a time, review one or more draft cards, then confirm them into Lexicon.`
  - `Smart Paste`
  - `Structured JSON`
  - `Possible duplicates / related entries`
- Verified live `GET /api/words` now returns populated `pronunciation` objects for entries that have pronunciation assets
