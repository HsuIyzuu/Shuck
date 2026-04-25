# Shuck Launch Command Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a single `npm run shuck` command that starts Shuck with Node 20 and opens the browser automatically.

**Architecture:** Add a small shell launcher under `scripts/` and wire it into `package.json`. Keep the launcher responsible for runtime selection, port cleanup, server startup, readiness polling, and browser opening.

**Tech Stack:** `package.json`, POSIX shell script, local Node runtime in `~/.nvm/versions/node/v20.20.1/bin`

---

### Task 1: Add Launch Script Entry Point

**Files:**
- Modify: `package.json`
- Create: `scripts/shuck`

- [ ] **Step 1: Write the failing test surrogate**

Document the current failure:
- there is no `npm run shuck`
- startup still requires multiple manual commands

- [ ] **Step 2: Verify current state fails**

Run: `npm run shuck`
Expected: FAIL because the script does not exist yet

- [ ] **Step 3: Write minimal implementation**

Add:
- a `shuck` script in `package.json`
- a shell launcher that:
  - uses Node 20 from `~/.nvm/versions/node/v20.20.1/bin`
  - stops any current listener on port `3000`
  - starts `server.js`
  - polls localhost until ready
  - opens `http://localhost:3000`

- [ ] **Step 4: Run verification**

Run: `npm run shuck`
Expected:
- server starts
- browser open command is issued
- app becomes reachable at `http://localhost:3000`

- [ ] **Step 5: Update execution log**

Add a concise note to `docs/superpowers/logs/2026-03-21-shuck-execution-log.md` covering the launcher addition and verification result.
