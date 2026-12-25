# Early Stage Founder CRM as a ChatGPT and Claude app (MCP: read, and write if the owner approves)

**MCP server URL:** `https://your-domain.example/mcp`. ChatGPT and Claude need a public **HTTPS** URL: MCP does not work with `localhost`. Deploy the CRM (see the README, "Deploy") or expose your local server through an HTTPS tunnel. The REST API (`docs/AGENT-API.md`) does work locally.

## Connect (once)
1. ChatGPT → Settings → Apps & connectors → Advanced → turn on **Developer mode** (menu names vary by plan). In Claude: Settings → Connectors → Add custom connector.
2. **Create app/connector** → Name: `Early Stage Founder CRM` → MCP server URL: the one above → Authentication: **OAuth**.
3. A consent screen from the CRM opens. **You** type the CRM password (`CRM_PASSWORD`; in multi-user mode, your email and password) and press "Authorize read-only". Never share it in the chat.
4. In a new chat, enable the app and ask, for example: "Which follow-ups are overdue?".

## What it can and cannot do
- It **reads** with 15 tools: `get_crm_overview`, `search_contacts`, `get_contact`, `list_interviews`, `get_interview`, `list_design_partners`, `list_pilots`, `list_meetings`, `get_market_insights`, `get_fundraising_status`, `get_cofounder_pipeline`, `get_pending_followups`, `list_deals`, `list_accelerators`, `list_sections`.
- **It does not write by default.** Scope `crm:read`. To allow edits, tick **"Also allow editing"** on the approval screen (scope `crm:write`); if the app was already connected, remove it and connect it again.
- **With editing** 12 more tools appear (below). They go through the same routes and rules as the agent API and **none of them deletes anything**.
- The agent key (`CRM_API_KEY`) and the screen cookie do **not** work on `/mcp`; `/mcp` tokens do not work on the agent API.
- Transcripts only come back if the assistant asks for `include_transcript` (max 20,000 characters). `get_cofounder_pipeline` is private to the owner.
- `list_meetings` only returns cards saved in the CRM, not calendar events without a card. Fundraising stores no amounts, valuation or cap table.

## Write tools (only with "Also allow editing")
Each returns `uid` or `id`, `changed` (the fields that changed; empty if there was nothing to change) and the final record. A rejection comes back as a readable error (`El CRM rechazó el cambio (409): …`). Repeating the same call never duplicates anything.

| Tool | What it does | Rules |
|---|---|---|
| `update_contact` `{id, fields}` | Changes contact fields | Allowed fields only; overwrites |
| `set_countries` `{items:[{id,country}]}` | Country for up to 50 contacts | Only if a source confirms it |
| `create_contact` `{name, …}` | Adds a contact | No duplicates by email or LinkedIn |
| `log_followup` `{lead_id, note?, next?, contacted?}` | Follow-up on a contact | The note is **appended** with a date, never overwritten; status unchanged |
| `save_meeting` `{lead_id, title, date, …}` | Meeting card | One per contact, date and time |
| `save_interview_fields` `{lead_id, uid?, fields}` | Documents an interview | Never confirms `.sc` scores, never marks Reviewed, never overwrites written text, never touches reviewed ones, never agrees pilots |
| `create_deal` `{contact_id, name, etapa?, notes?, next?, nextdate?, followup?}` | Opportunity linked to a contact | 409 if the contact already has an open one; no value, probability or close date; never Won/Lost |
| `update_deal` `{uid, etapa?, notes?, next?, nextdate?, followup?}` | Moves an opportunity forward | Stage only advances; notes accumulate; closed ones are untouched |
| `create_accelerator` `{name, estado?, applied?, deadline?, loc?, cohorts?, source?, verified?, notes?, next?, nextdate?, followup?}` | Program or accelerator | 409 if program + cohort exist; initial status "Por investigar"; no investment, terms or confidence |
| `update_accelerator` `{uid, … }` | Partial update | Notes accumulate; the name never changes; a status change needs a source |
| `record_accelerator_decision` `{uid, estado, source, verified, notes?}` | A received, verified decision | `source` (link or reference) and `verified` (YYYY-MM-DD, not in the future) are required; kept in the history with author and date |
| `save_section_record` `{section, …}` | Creates or updates a record in one of your own sections | Validates the section, its states, field types and list options |

`followup` is `{"type": …, "text": "…"}`: types `Reunión | Llamada | Correo | Nota | Tarea` on opportunities and `Nota | Correo | Pregunta recibida | Respuesta enviada | Entrevista` on accelerators. (Status and stage values are stored in Spanish.)

Examples:
```
create_accelerator {"name":"Program X","cohorts":"Summer 2027","deadline":"2027-02-15","source":"https://…","verified":"2026-12-22"}
record_accelerator_decision {"uid":"accel-1a2b3c4d5e6f","estado":"Aplicada","source":"Confirmation email of 12/20","verified":"2026-12-22"}
update_deal {"uid":"deal-1a2b3c4d5e6f","etapa":"Calificado","next":"Send proposal","nextdate":"2027-01-05"}
log_followup {"lead_id":12,"note":"Asked for a demo","next":"2027-01-05","contacted":"2026-12-22"}
```
**Never, through any tool:** delete records, touch secrets (iCal links), confirm scores, mark interviews Reviewed, close opportunities as Won or Lost, agree pilots, or write value, probability, estimated close, investment or terms.

**Audit:** every change is logged in the CRM with author `agente-mcp` (Claude or ChatGPT through MCP) or `agente` (an agent through the API), and each card stores `last_by`. Accelerator decisions also store source, verification date and time. ChatGPT and Claude share the same author; the CRM cannot tell apart two agents using the same connection.

**Do I need to reconnect?** New tools appear in the list the client saved when it connected. In ChatGPT open the app → **Refresh** (or remove and reconnect it); in Claude, remove the connector and add it again. If the connection already had "Also allow editing" you only need to re-enter the password if the flow asks; if it was read-only, reconnect with the box ticked.

## Security
- Tokens are signed on the server (HMAC derived from `CRM_PASSWORD`, or `SESSION_SECRET` in multi-user mode); nothing new is stored in the database, and no keys live in the browser or the URL.
- Access token: 1 h. Refresh token: 30 days. **Revoke everything: change `CRM_PASSWORD` in your `.env` (or your hosting variables) and restart.** In multi-user mode, regenerating your API key revokes your MCP tokens.
- Only https redirects from `chatgpt.com`, `chat.openai.com`, `platform.openai.com`, `claude.ai` and `claude.com` are accepted.
- What ChatGPT reads goes to OpenAI (and what Claude reads goes to Anthropic): connect only if you are fine with them seeing that data.

## Test locally
`node test/test-mcp.js` (fictional data; checks auth, all read and write tools, and that a read-only token cannot write).
