# Contributing

Thanks for helping early-stage founders! Issues and pull requests are welcome.

## Run it

```bash
npm install
npm start        # http://127.0.0.1:3000, data in ./data
npm test         # all suites
```

Use a throwaway folder for experiments: `DATA_DIR=/tmp/crm-dev npm start`. To start over, stop the server and delete the data folder.

## How the code is laid out

| Path | What it is |
|---|---|
| `bin/server.js` | Local server: reads `.env`, creates the account on first run, serves static files and the API |
| `api/index.js` | The whole HTTP API as one handler (also the Vercel function): login, leads, auth roles, routes |
| `lib/` | Server logic by area: `interviews`, `records` (calendar, surveys, pipeline, providers…), `deals`, `accels`, `validation`, `ical`, `mcp`, `db`, `schema` |
| `ui/app.html` | The app shell (HTML, CSS and the contacts/funnel code) |
| `mods.js`, `interview.js`, `pilot.js`, `val.js` | Front-end modules loaded by `app.html` (no bundler, plain scripts) |
| `test/` | One suite per area; they mock the database and use fictional people |
| `docs/` | Agent API and MCP docs |

Ground rules the code already follows, please keep them:

- **No invented data.** Unknown means empty or "No evaluado". Agents propose, the person confirms (scores, reviewed interviews, closing deals).
- **No new dependencies** unless they are really worth it. No build step.
- **Server rules live on the server.** The UI hides things, the API enforces them; add a test for each rule.
- **Tests use fictional data only.** Never commit real contacts, keys or screenshots of real data.

## Pull requests

1. Open an issue first for anything big.
2. Keep the change small and focused; add or update a test in `test/`.
3. `npm test` must pass.
4. UI text is Spanish for now. To translate the UI, open an issue to agree on the approach first (a small `t()` helper and a `locales/` folder is the likely path).

## Good first contributions

English (and other) translations of the UI · a demo-data seed script · a Dockerfile · better empty states · dark mode · accessibility fixes.

By contributing you agree your work is released under the [MIT license](LICENSE).
