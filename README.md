# Early Stage Founder CRM

A free, self-hosted CRM built for **early-stage founders**: the messy first year where you talk to dozens of people to find out if your idea matters. It tracks contacts through your funnels, structures your **customer discovery interviews**, and keeps your pipeline, fundraising, accelerator applications, co-founder search, vendors, events and calendar in one place.

- **Runs on your machine.** No account to create anywhere, no cloud, no telemetry. Your data lives in a local folder (`./data`).
- **One command to start.** The first run creates your account (a password) for you.
- **Agent-ready.** A REST API and an optional MCP server let your AI assistant read the CRM and, if you allow it, update it, with strict rules (it never deletes your interviews, never confirms scores for you, never invents data).
- **Honest by design.** Nothing is sent automatically, nothing is made up: whatever is not known shows as "not evaluated".

> The interface is in **Spanish** today (the project started in Latin America). Translations are a great first contribution, see [CONTRIBUTING.md](CONTRIBUTING.md). Leer en español: [README.es.md](README.es.md).

## What's inside

| Area | What it does |
|---|---|
| **Contacts & funnels** | Lists for CTOs, interviews, design partners and investors; status funnel, follow-ups, filters (country, source, priority), duplicates detection, CSV export |
| **Customer discovery** | Interview guide, 0-3 scoring rubric (you confirm the scores), analysis table, side-by-side comparison, pilot mode that suggests the next question from your notes |
| **Pipeline** | Commercial opportunities linked to a contact, board and table views |
| **Fundraising & accelerators** | Investors list; programs with deadlines, checklist and **verified decisions** (every status change keeps its source) |
| **Co-founders & vendors** | Candidate evaluation with your own criteria; vendor comparison with sources and dates |
| **Calendar** | Meeting cards, plus your Google, Outlook or iCloud calendars **read-only** through a secret link (guided steps in Settings) |
| **Surveys** | Public survey links with consent, responses stored in your CRM |
| **Market intelligence** | Hypotheses, signals and evidence, linked together |
| **Copilot** | A chat inside the CRM that uses your own AI (Anthropic or OpenAI key, stored in your account) with the same tools and rules as the MCP |
| **Agent API / MCP** | Let an assistant (ChatGPT, Claude, your own script) work with the CRM under clear permissions |
| **Make it yours** | Start from a template (customer discovery, B2B sales, fundraising, blank) and edit the interview script, rubric, pipeline stages, goals and name in Settings; add **your own sections** with custom fields and states (they get a table, filters, detail panel and MCP/copilot tools) |
| **English & Spanish** | The interface follows your browser language; switch it in Settings. Translations live in `i18n-en.js` (UI → English) and `i18n-es.js` (server messages → Spanish) — add or fix strings there (PRs welcome) |

## Quick start

You need **Node.js 20 or newer**.

```bash
git clone https://github.com/juanesuarezr/early-stage-founder-crm.git
cd early-stage-founder-crm
npm install
npm start
```

Open <http://127.0.0.1:3000>. The first time, the page asks you to **create your account** (choose a password); it also shows your API key once. Both are stored in `.env`, which is git-ignored.

Where things live:

- `.env`: your password (`CRM_PASSWORD`) and the API key for scripts and agents (`CRM_API_KEY`). Change the password by editing the file and restarting. See `.env.example` for every option.
- `data/`: your database (embedded Postgres via [PGlite](https://pglite.dev)). Back it up by copying the folder. Export everything as JSON from **Configuración → Exportar todos los datos**.
- The server listens on `127.0.0.1` only. Do not expose it to the internet without HTTPS.

## Use it with an AI agent

```bash
curl -H "Authorization: Bearer $CRM_API_KEY" "http://127.0.0.1:3000/api/leads?q=ana"
```

- [`docs/AGENT-API.md`](docs/AGENT-API.md): the REST API (contacts, interviews, meetings, opportunities, accelerators) and the rules the server enforces.
- [`docs/MCP.md`](docs/MCP.md): the MCP server for ChatGPT and Claude (needs a public HTTPS URL).

## Deploy (optional)

The same code runs on [Vercel](https://vercel.com) with a [Neon](https://neon.tech) Postgres database. Set these environment variables and deploy:

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon) |
| `CRM_PASSWORD`, `CRM_API_KEY` | **Personal instance:** your single password and API key |
| `MULTIUSER=1`, `SESSION_SECRET` | **Open sign-up instance:** anyone creates an account (email + password) and gets private data and their own API key. `SESSION_SECRET` is a long random string. Optional `MAX_ACCOUNTS` (default 500) |

Multi-user mode isolates each account in its own Postgres schema. Not available there: the MCP server and public survey links. There is no password recovery. Without `DATABASE_URL` the app uses the embedded database, which is what you want locally.

## Develop

```bash
npm test      # all suites; they use a fake in-memory database and fictional data
npm start     # local server
```

No build step: the UI is plain HTML and JavaScript. See [CONTRIBUTING.md](CONTRIBUTING.md) for the layout of the code and how to send a pull request.

## Privacy and security

Everything stays on your machine unless you deploy it or connect an assistant. Anything an assistant reads is sent to that assistant's provider, so connect only what you are comfortable sharing. Found a vulnerability? See [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).
