# Shuck Launch Command Design

Date: 2026-03-24
Status: Approved in brainstorming, ready for implementation planning

## Context

Shuck currently requires a manual startup flow:

- switch to a compatible Node runtime
- start the local server
- open the browser separately

This is inconvenient for repeated local use.

## Goal

Add a single project command so the user can start Shuck from the terminal with:

`npm run shuck`

The command should:

- use the known working Node 20 runtime
- start the Shuck server
- open the browser to `http://localhost:3000`

## Non-Goals

- creating a desktop launcher
- changing the app port
- introducing a process manager
- making the app start automatically at login

## Chosen Approach

Add a small shell launcher script and expose it through `package.json`.

### Why

- keeps `package.json` readable
- keeps startup behavior easy to adjust later
- makes the command self-documenting inside the project

## Behavior

The `npm run shuck` command should:

1. resolve the Node 20 binary from `~/.nvm/versions/node/v20.20.1/bin`
2. verify that runtime exists before continuing
3. check whether port `3000` is already occupied
4. if a process is already listening on `3000`, stop it before starting a new Shuck server
5. start `server.js`
6. wait until `http://localhost:3000` responds
7. open the default browser to `http://localhost:3000`

## Failure Handling

- If Node 20 is unavailable, print a clear error and exit
- If the server fails to start, do not try to open the browser
- If browser opening fails, keep the server running and print the URL

## Files

- Modify: `package.json`
- Create: `scripts/shuck`

## Verification

Implementation should be verified by:

- running `npm run shuck`
- confirming the server starts under Node 20
- confirming the browser launch command is invoked
- confirming the page becomes reachable at `http://localhost:3000`
