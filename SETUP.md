# Verbly — Local Setup Guide

## Your folder structure

```
verbly-backend/
  server.js          ← the backend (you have this)
  package.json       ← dependency list (you have this)
  verbly.db          ← created automatically on first run
  public/
    index.html       ← the frontend (you have this)
```

---

## Step 1 — Install Node.js

Download and install from: https://nodejs.org
Choose the "LTS" version (recommended).

After installing, open Terminal (Mac) or Command Prompt (Windows) and check:
```
node --version
```
You should see something like `v20.11.0`. If yes, Node.js is ready.

---

## Step 2 — Navigate to your project folder

In Terminal / Command Prompt:
```
cd path/to/verbly-backend
```

For example, if you saved it to your Desktop:
```
# Mac
cd ~/Desktop/verbly-backend

# Windows
cd C:\Users\YourName\Desktop\verbly-backend
```

---

## Step 3 — Install dependencies

Run this once to install Express, SQLite, and CORS:
```
npm install
```

You will see packages downloading. This creates a `node_modules/` folder.

---

## Step 4 — Set your Anthropic API key

The server needs your API key to call Claude for writing feedback.
Get a free key at: https://console.anthropic.com

**Mac / Linux** — run this in Terminal before starting the server:
```
export ANTHROPIC_API_KEY=your-key-here
```

**Windows Command Prompt:**
```
set ANTHROPIC_API_KEY=your-key-here
```

**Windows PowerShell:**
```
$env:ANTHROPIC_API_KEY="your-key-here"
```

Tip: To avoid setting it every time, add it to your shell profile (~/.zshrc or ~/.bashrc on Mac).

---

## Step 5 — Start the server

```
node server.js
```

You should see:
```
✅ Verbly server running at http://localhost:3000
   Database: verbly.db
   Press Ctrl+C to stop
```

---

## Step 6 — Open the app

Open your browser and go to:
```
http://localhost:3000
```

That's it! Your app is running locally with a real SQLite database.

---

## Daily use

Every time you want to use the app:
1. Open Terminal
2. `cd path/to/verbly-backend`
3. `node server.js`
4. Open http://localhost:3000

Press `Ctrl+C` in the terminal to stop the server.

---

## Your data

All your words, expressions, writing submissions, and reading materials are saved in `verbly.db` — a single file on your computer.

To back it up, just copy `verbly.db` somewhere safe.

---

## Backend features you may want to add later

Here is a clear list of things the backend does NOT do yet, that you could add:

### 1. Listening session storage
Currently, the "Save session" button just shows an alert. 
You could add a `sessions` table to save dictation + transcript pairs.
```
POST /api/sessions  — save { title, date, dictation, transcript }
GET  /api/sessions  — list all past sessions
```

### 2. Vocabulary statistics
Track how many times you've reviewed each word, and when.
Useful for spaced repetition (show forgotten words more often).
```
POST /api/words/:id/review  — log a review event
GET  /api/stats             — return review counts per word
```

### 3. Export / backup
Add an endpoint to download all your data as JSON:
```
GET /api/export  — returns all tables as one JSON file
```

### 4. Search
```
GET /api/words?search=mit  — filter words by partial match
GET /api/expressions?search=wake  — search expressions
```

### 5. IELTS band score chart over time
Currently submissions are saved but not visualised.
You could add a `/api/stats/writing` endpoint that returns band scores over time
for a chart on a new Dashboard tab.
