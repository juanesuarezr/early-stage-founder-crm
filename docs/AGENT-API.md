# Agent API

Base: `http://localhost:3000` · Header on everything: `Authorization: Bearer <CRM_API_KEY>`
The agent **proposes**; the owner confirms. Nothing is invented: what isn't known stays empty (the CRM shows it as "No evaluado").
Note: field names and stage/status values (`etapa`, `estado`, `Nuevo`, `Agendado`…) are stored in Spanish; use them exactly as written.

## 0. Contacts: what exists and what doesn't
- **Search:** `GET /api/leads?q=<text>&status=<status>&crm=<list>&limit=<n>&offset=<n>` (limit 500). Returns `{leads, total}`. To find an exact email, use `q=<email>` and compare the `email` field yourself.
- **Read one:** `GET /api/leads/<id>`.
- **Write:** `PATCH /api/leads/<id>` only accepts these fields: `brief`, `brief_src`, `notes`, `summary`, `pains`, `transcript`, `country` (company country, in Spanish, e.g. "Colombia"; only if a source confirms it), and also `status`, `next`, `contacted`, `email`, `phone`, `linkedin`, `crm`. **Changing status and next step is free**: the owner no longer has to ask for it.
- **Create a contact:** `POST /api/leads` with `{ "name": "…" }` (required) and optional `company, country, role, what, email, phone, linkedin, web, crm, status, next, notes, brief, brief_src, summary, pains`. Returns 201 with the record and its `id`. If someone with that exact email or LinkedIn already exists, it returns **409 with the existing `id`**: use that one, don't create another. `crm` defaults to `Interviews` (people to interview); `Candidatos` is only for co-founder candidates, don't use it for interviewees. `status` defaults to `Nuevo`.
- **Link a survey response to a contact:** `PATCH /api/survey-responses/<uid>/contact` with exactly `{"contact": 123}` (numeric contact id) and the agent key. It only changes that link: never answers, consent or the survey, and any other field gives 400. Idempotent (repeating it with the same contact gives 200). Errors: `404` if the response doesn't exist, isn't a survey response, or the contact doesn't exist; `409` if it is already linked to a **different** contact (it is not overwritten; tell the owner). The `<uid>` comes from `GET /api/records` (records of kind `resp`).
- **Never use the browser to create contacts:** "New lead" saves an empty record instantly. **Search before creating**, always.
- **Delete a contact:** `DELETE /api/leads/<id>` (with the key). If it has saved interviews it returns 409: delete them first (`DELETE /api/interviews/<uid>`). It can't be undone; the deletion is logged with author "agente".
- **See interviews:** `GET /api/interviews` (all) to check whether one already exists before creating another.

## 0b. The meeting card (the agent's full flow)
Everything about a meeting lives in **one calendar card**, tied to the contact. What the agent writes here shows up the same in the contact's record and in their interview.
1. **Contact:** `GET /api/leads?q=<email>`; if it doesn't exist, `POST /api/leads` (section 0). Keep its `id`.
2. **Card:** `POST /api/meetings` with `{ "lead": <id>, "title": "…", "date": "YYYY-MM-DD", "start": "HH:MM", "end": "HH:MM", "place": "…" }`. **Copy the exact title, date and time of the calendar event**: that way the card replaces its calendar copy (if they don't match, you'll see both). Returns 201 (new) or 200 (already existed; no duplicate). If the contact doesn't exist: 404.
3. **How to approach it:** `PATCH /api/leads/<id>` with `brief` (who they are, what they build, likely pain, how to open, the opening question) and `brief_src`.
4. **Questions and answers, transcript, findings:** `POST /api/interviews` with `lead: <id>` (section 2). They appear on the card: answers `qNN.a`, own questions `cN.q`/`cN.a`, `transcript` and `ag.insights`.
5. The agent doesn't create calendar events or invite anyone: only the CRM card.

## 1. Before the meeting: leave the brief
1. `GET /api/leads?status=Agendado` → people with a meeting.
2. For each one without a `brief`, research (public sources) and write:

```
PATCH /api/leads/<id>
{ "brief": "Who they are, what they build, likely pain, which question to open with.",
  "brief_src": "LinkedIn, website (dates)" }
```
Rules: only verifiable text, with the source in `brief_src`. It is shown as "Sin verificar" (unverified).

## 2. After the meeting: load the interview
`POST /api/interviews` — one per meeting. New `uid` (8–40 characters `a-z0-9-`, for example a UUID), `lead` = the contact id.

```
{ "uid": "<uuid>", "lead": 12, "data": {
    "date": "2026-12-18",
    "transcript": "…transcript text…",            // max 300000 characters
    "notes": "…",
    "q01.a": "Answer to question 1",              // q01 … qNN = the base script (your own, set in Settings)
    "q01.s": "answered",                          // answered | na | unknown | declined
    "q01.r": "min 03:10: «verbatim phrase»",      // where they said it
    "q01.ps": "2",                                // PROPOSED SCORE 0–3 (rubric in Settings)
    "q01.pe": "verbatim quote that justifies it",
    "c1.q": "A new question you asked",           // own questions: c1, c2, …
    "c1.a": "Their answer",
    "an.market": "India", "an.usecase": "…",      // "Interview analysis" table
    "an.client": "Startup", "an.channel": "Hoja de cálculo", "an.barrier": "Regulación y cumplimiento",
    "solutions": "…", "pain1": "…", "frequency": "Semanal", "impact": "…", "wtp": "Sí, con cifra",
    "ag.insights": "Agent findings and observations"   // the agent's own space, always rewritable
} }
```
List values (stored in Spanish): `an.client` Individuo | Startup | Pyme | Empresa grande | Sector público | Otro · `an.channel` (how they solve it today) Hoja de cálculo | Herramienta de pago | Servicio externo | Desarrollo propio | No lo resuelve | Otro · `an.barrier` Regulación y cumplimiento | Seguridad y privacidad | Costo | Integración técnica | Confianza del cliente | Ninguna | Otra · `frequency` Diaria | Semanal | Mensual | Ocasional · `wtp` Sí, con cifra | Sí, sin cifra | No. If it wasn't said, don't send the field.

You can call again with the same `uid` to add fields (they merge).

## 3. Sales opportunities: `/api/deals`
Key only. An opportunity is a Sales pipeline card **always linked to an existing contact**. All calls return `uid` (for `PATCH`) and the card fields.
- **Read:** `GET /api/deals` (optional filters `?contact=<id>` and `?etapa=Discovery`) and `GET /api/deals/<uid>`.
- **Create:** `POST /api/deals` with `{ "contact": 12, "name": "Pilot with Acme" }` and, optionally, `etapa`, `notes`, `next` (next action) and `nextdate` (`YYYY-MM-DD`). The default stage is the first of the pipeline. Errors: `404` if the contact doesn't exist; `403` if you ask for Ganado or Perdido (Won/Lost); **`409` if that contact already has an open opportunity** (it returns its `uid`: update it with PATCH instead of creating another). A Won or Lost opportunity doesn't block opening a new one.
- **Update:** `PATCH /api/deals/<uid>` only accepts `etapa`, `notes`, `next` and `nextdate`. Any other field gives 400.
  - `etapa` only **advances** (going back gives 409; repeating the same one is 200). Valid stages are those of the owner's pipeline.
  - `notes` are **appended** with `[agente date]`; they never overwrite what the owner wrote, and repeating the same text doesn't duplicate it.
  - `next` and `nextdate` are replaced.
- **History:** `followup: {"type": "Reunión|Llamada|Correo|Nota|Tarea", "text": "…"}` (in POST or PATCH) adds an entry to the card's history; repeating the same one doesn't duplicate it.
- **Response:** the final card plus `changed` (fields that changed; `[]` if there was nothing to change, and then nothing is written) and `last_by`. Example: `PATCH /api/deals/deal-1a2b3c4d5e6f` with `{"etapa":"Calificado","nextdate":"2027-01-05"}` → `200 {"uid":"deal-…","etapa":"Calificado",…,"changed":["etapa","nextdate"],"last_by":"agente"}`.
- **What the agent never does here:** **Ganado and Perdido** (403: they need a close date, final value or reason, and the owner decides), touching an already closed opportunity (403), or writing **value, currency, probability, estimated close, owner, product or problem** (400). Don't invent that data: if you know it, tell the owner. Changing the linked contact isn't possible either.

## 4. Accelerators and programs: `/api/accelerators`
Key only. Same response format as opportunities (`changed`, `last_by`).
- **Read:** `GET /api/accelerators` (filters `?estado=Aplicada` and `?q=text`) and `GET /api/accelerators/<uid>`.
- **Create:** `POST /api/accelerators` with `name` (program, required) and optional `applied` (application date), `deadline`, `loc` (location), `cohorts`, `source`, `verified` (verification date), `notes`, `next` (next action), `nextdate` (follow-up date), `followup`. Dates `YYYY-MM-DD`. Initial status "Por investigar" with the base checklist unticked. **409** if the same program and cohort already exist (ignoring case, accents and spaces); it returns its `uid`. The same program with another cohort is created.
- **Update:** `PATCH /api/accelerators/<uid>` with any of those fields plus `estado`. Partial: what you don't send stays as is. `notes` are appended with author and date. The program name can't be changed (if there's a mistake, tell the owner). Repeating the same call changes nothing.
- **Statuses** (`Por investigar`, `Elegible`, `Preparando aplicación`, `Aplicada`, `Entrevista`, `Aceptada`, `Rechazada`, `Retirada`, `Pausada`): **changing the status requires, in the same call, `source`** (link or reference to the email or page where it is recorded, at least 3 characters) **and `verified`** (the date you verified it, not in the future); if either is missing, 400. Every change is kept in `decisions` with status, source, date, time and author. **Don't presume** an acceptance, an investment or an interview: only record what you already received and is backed by a source.
- **Never:** write `investment`, `terms`, `confidence`, `checklist`, `decisions`, `log` or `last_by` by hand (400), or delete (405).

Examples:
```
POST /api/accelerators        {"name":"Program X","cohorts":"Summer 2027","deadline":"2027-02-15","source":"https://…","verified":"2026-12-22"}
PATCH /api/accelerators/accel-1a2b3c4d5e6f   {"estado":"Aplicada","source":"Confirmation email of 12/20","verified":"2026-12-22","next":"Wait for a reply","nextdate":"2027-01-10"}
PATCH /api/accelerators/accel-1a2b3c4d5e6f   {"followup":{"type":"Correo","text":"They asked about the deck"}}
```

## Agent freedom and what it still can't do
**It can, with the key:**
- Edit and **overwrite** fields of an interview, including **Reviewed** ones (editing one returns it to "pending review").
- **Delete** an unreviewed interview: `DELETE /api/interviews/<uid>` (200; 404 if it doesn't exist; **409 if Reviewed**).
- Delete contacts (see above), change status and next step freely.
- Read and write **all** records (`GET/POST /api/records`: calendar, surveys, pipeline, co-founders, settings, secrets, and your own sections with kinds like `x-abc123`), write to `/api/validation`, and use `GET /api/export` and `GET /api/ical`. Secret iCal links remain write-only: they can be set and changed, never read back.

**It still can't (the server returns an error):**
- Confirm scores (`qNN.sc`): 403. It only proposes them with `qNN.ps`.
- Mark the interview as Reviewed or agree a pilot (`pp.level=acordado`): 403/400. That is a person's confirmation.
- Delete a Reviewed interview (409) or a contact that still has interviews (409).
- Scores outside 0–3: 400.
- Reviewed interviews from Pilot Mode (`pilot.*`, `pd.*`, `pp.*`, `pq.*`): 409.
