# Shuck — Local Setup Guide

## Your folder structure

```
shuck/
  server.js          ← the backend (you have this)
  package.json       ← dependency list (you have this)
  shuck.db           ← created automatically on first run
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
Shuck is pinned to `v20.20.1`.

Recommended: use Volta so this project always picks the correct Node version automatically.

Install Volta:
```
curl https://get.volta.sh | bash
```

Then from the project folder run:
```
volta install node@20.20.1 npm@10.8.2
volta pin node@20.20.1 npm@10.8.2
```

If you prefer `nvm`, run:
```
nvm install 20.20.1
nvm use 20.20.1
```

Then confirm:
```
node --version
```
You should see `v20.20.1`.

---

## Step 2 — Navigate to your project folder

In Terminal / Command Prompt:
```
cd path/to/shuck
```

For example, if you saved it to your Desktop:
```
# Mac
cd ~/Desktop/shuck

# Windows
cd C:\Users\YourName\Desktop\shuck
```

---

## Step 3 — Install dependencies

Run this once to install Express, SQLite, and CORS:
```
npm install
```

You will see packages downloading. This creates a `node_modules/` folder.
Important: install dependencies with the same Node version you will use to run Shuck. Do not install under Node 24 and run under Node 20, or native modules like `better-sqlite3` will fail to load. Volta avoids this by pinning the project runtime automatically.

---

## Step 4 — Set your OpenAI API key

The server needs your API key to call OpenAI for writing feedback and vocabulary draft generation.
Get a key from: https://platform.openai.com/api-keys

Pronunciation lookup during vocabulary confirmation uses the public Free Dictionary API (`dictionaryapi.dev`).
That lookup does not require an OpenAI key, but it does require network access when you confirm words.

**Mac / Linux** — run this in Terminal before starting the server:
```
export OPENAI_API_KEY=your-key-here
```

**Windows Command Prompt:**
```
set OPENAI_API_KEY=your-key-here
```

**Windows PowerShell:**
```
$env:OPENAI_API_KEY="your-key-here"
```

Tip: To avoid setting it every time, add it to your shell profile (~/.zshrc or ~/.bashrc on Mac).

---

## Step 5 — Start the server

```
node server.js
```

Or use the launcher:
```
npm run shuck
```

You should see:
```
✅ Shuck server running at http://localhost:3000
   Database: shuck.db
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
2. `cd path/to/shuck`
3. If you use Volta, no manual Node switching is needed
4. `node server.js`
5. Open http://localhost:3000

Press `Ctrl+C` in the terminal to stop the server.

---

## Your data

All your words, expressions, writing submissions, and reading materials are saved in `shuck.db` — a single file on your computer.

To back it up, just copy `shuck.db` somewhere safe.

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
