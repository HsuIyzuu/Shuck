# Shuck on Sites

This directory is the production adapter for the root Shuck application.

- The root project remains the local Express + SQLite development environment.
- `../public` is the shared frontend used by both local development and Sites.
- Sites API routes run as a Cloudflare-compatible Worker and store persistent
  application data in D1.
- `.openai/hosting.json` links this source tree to the existing private Shuck
  Sites project.

## Build and test

Use Node.js 22.13 or newer:

```sh
cd sites
npm ci
npm test
```

The local application continues to use the root commands:

```sh
npm install
npm test
npm run dev
```

When root backend behavior changes, update `lib/shuck-api.js` and its tests in
this directory before publishing the next Sites version.
