# Agent API

Base: `http://localhost:3000` · Cabecera en todo: `Authorization: Bearer <CRM_API_KEY>`
El agente **propone**; la persona dueña confirma. Nada se inventa: lo que no se sabe se deja vacío (el CRM lo muestra como «No evaluado»).

## 0. Contactos: qué hay y qué no
- **Buscar:** `GET /api/leads?q=<texto>&status=<estado>&crm=<lista>&limit=<n>&offset=<n>` (límite 500). Devuelve `{leads, total}`. Para buscar por correo exacto, usa `q=<correo>` y compara el campo `email` tú mismo.
- **Leer uno:** `GET /api/leads/<id>`.
- **Escribir:** `PATCH /api/leads/<id>` solo acepta estos campos: `brief`, `brief_src`, `notes`, `summary`, `pains`, `transcript`, `country` (país de la empresa en español, p. ej. «Colombia»; solo si lo confirma una fuente), y también `status`, `next`, `contacted`, `email`, `phone`, `linkedin`, `crm`. **Cambiar estado y siguiente paso es libre**: ya no hace falta que la persona lo pida.
- **Crear un contacto:** `POST /api/leads` con `{ "name": "…" }` (obligatorio) y opcionales `company, country, role, what, email, phone, linkedin, web, crm, status, next, notes, brief, brief_src, summary, pains`. Responde 201 con la ficha y su `id`. Si ya existe alguien con ese correo o LinkedIn exactos, responde **409 con el `id` existente**: usa ese y no crees otro. `crm` por defecto `Interviews` (personas para entrevistar); `Candidatos` es solo para candidatos a cofundador, no lo uses para entrevistados, `status` por defecto `Nuevo`.
- **Vincular una respuesta de encuesta a un contacto:** `PATCH /api/survey-responses/<uid>/contact` con exactamente `{"contact": 123}` (id numérico del contacto) y la llave de agente. Solo cambia ese vínculo: nunca respuestas, consentimiento ni encuesta, y cualquier otro campo da 400. Es idempotente (repetirlo con el mismo contacto da 200). Errores: `404` si la respuesta no existe o no es una respuesta de encuesta, o si el contacto no existe; `409` si ya está vinculada a **otro** contacto (no se pisa; avisa a la persona). El `<uid>` sale de `GET /api/records` (registros de tipo `resp`).
- **Nunca uses el navegador para crear contactos:** «Nuevo lead» guarda una ficha vacía al instante. **Buscar antes de crear**, siempre.
- **Borrar un contacto:** `DELETE /api/leads/<id>` (con la llave). Si tiene entrevistas guardadas responde 409: bórralas antes (`DELETE /api/interviews/<uid>`). No se puede deshacer; el borrado queda en el registro con el autor «agente».
- **Ver entrevistas:** `GET /api/interviews` (todas) para comprobar si ya existe una antes de crear otra.

## 0b. La tarjeta de la reunión (flujo completo del agente)
Todo lo de una reunión vive en **una tarjeta del calendario**, ligada al contacto. Lo que el agente escribe aquí aparece igual en la ficha del contacto y en su entrevista.
1. **Contacto:** `GET /api/leads?q=<correo>`; si no existe, `POST /api/leads` (sección 0). Guarda su `id`.
2. **Tarjeta:** `POST /api/meetings` con `{ "lead": <id>, "title": "…", "date": "YYYY-MM-DD", "start": "HH:MM", "end": "HH:MM", "place": "…" }`. **Copia el título, la fecha y la hora exactos del evento de Google**: así la tarjeta reemplaza a su copia de Google en el calendario (si no coinciden, se verán las dos). Responde 201 (nueva) o 200 (ya existía; no duplica). Si el contacto no existe: 404.
3. **Cómo abordarla:** `PATCH /api/leads/<id>` con `brief` (quién es, qué construye, dolor probable, cómo abrir, la pregunta de apertura) y `brief_src`.
4. **Preguntas y respuestas, transcripción, hallazgos:** `POST /api/interviews` con `lead: <id>` (sección 2). Aparecen en la tarjeta: respuestas `qNN.a`, preguntas propias `cN.q`/`cN.a`, `transcript` y `ag.insights`.
5. El agente no crea eventos de Google ni invita a nadie: solo la tarjeta del CRM.

## 1. Antes de la reunión: dejar el brief
1. `GET /api/leads?status=Agendado` → personas con reunión.
2. Para cada una sin `brief`, investigar (fuentes públicas) y escribir:

```
PATCH /api/leads/<id>
{ "brief": "Quién es, qué construye, dolor probable, con qué pregunta abrir.",
  "brief_src": "LinkedIn, sitio web (fechas)" }
```
Reglas: solo texto verificable, con fuente en `brief_src`. Se muestra como «Sin verificar».

## 2. Después de la reunión: cargar la entrevista
`POST /api/interviews` — una por reunión. `uid` nuevo (8–40 caracteres `a-z0-9-`, por ejemplo un UUID), `lead` = id del contacto.

```
{ "uid": "<uuid>", "lead": 12, "data": {
    "date": "2026-12-18",
    "transcript": "…texto de la transcripción…",            // máx. 300000 caracteres
    "notes": "…",
    "q01.a": "Respuesta de la pregunta 1",        // q01 … q10 = guion base
    "q01.s": "answered",                          // answered | na | unknown | declined
    "q01.r": "min 03:10: «frase textual»",        // dónde lo dijo
    "q01.ps": "2",                                // PUNTAJE PROPUESTO 0–3 (rúbrica en Configuración)
    "q01.pe": "cita textual que lo justifica",
    "c1.q": "Pregunta nueva que hiciste",         // preguntas propias: c1, c2, …
    "c1.a": "Su respuesta",
    "an.market": "India", "an.usecase": "…",      // tabla «Análisis de la entrevista»
    "an.client": "Startup", "an.channel": "Hoja de cálculo", "an.barrier": "Regulación y cumplimiento",
    "solutions": "…", "pain1": "…", "frequency": "Semanal", "impact": "…", "wtp": "Sí, con cifra",
    "ag.insights": "Hallazgos y observaciones del agente"   // espacio propio del agente, siempre reescribible
} }
```
Valores de lista: `an.client` Individuo | Startup | Pyme | Empresa grande | Sector público | Otro · `an.channel` (cómo lo resuelve hoy) Hoja de cálculo | Herramienta de pago | Servicio externo | Desarrollo propio | No lo resuelve | Otro · `an.barrier` Regulación y cumplimiento | Seguridad y privacidad | Costo | Integración técnica | Confianza del cliente | Ninguna | Otra · `frequency` Diaria | Semanal | Mensual | Ocasional · `wtp` Sí, con cifra | Sí, sin cifra | No. Si no se dijo: no mandes el campo.

Se puede volver a llamar con la misma `uid` para agregar campos (se combinan).

## 3. Oportunidades comerciales: `/api/deals`
Solo con la llave. Una oportunidad es una tarjeta del Pipeline comercial **siempre vinculada a un contacto existente**. Todas devuelven `uid` (para `PATCH`) y los campos de la tarjeta.
- **Leer:** `GET /api/deals` (filtros opcionales `?contact=<id>` y `?etapa=Discovery`) y `GET /api/deals/<uid>`.
- **Crear:** `POST /api/deals` con `{ "contact": 12, "name": "Piloto con Acme" }` y, si quieres, `etapa`, `notes`, `next` (próxima acción) y `nextdate` (`YYYY-MM-DD`). La etapa por defecto es la primera del pipeline. Errores: `404` si el contacto no existe; `403` si pides Ganado o Perdido; **`409` si ese contacto ya tiene una oportunidad abierta** (responde su `uid`: actualízala con PATCH en vez de crear otra). Una oportunidad Ganada o Perdida no bloquea abrir una nueva.
- **Actualizar:** `PATCH /api/deals/<uid>` solo acepta `etapa`, `notes`, `next` y `nextdate`. Cualquier otro campo da 400.
  - `etapa` solo **avanza** (retroceder da 409; repetir la misma es 200). Las etapas válidas son las del pipeline de la persona dueña.
  - `notes` **se agregan al final** con `[agente fecha]`; nunca pisan lo que escribió la persona dueña, y repetir el mismo texto no duplica.
  - `next` y `nextdate` sí se reemplazan.
- **Historial:** `followup: {"type": "Reunión|Llamada|Correo|Nota|Tarea", "text": "…"}` (en POST o PATCH) agrega una entrada al historial de la tarjeta; repetir la misma no la duplica.
- **Respuesta:** la tarjeta final más `changed` (campos que cambiaron; `[]` si no había nada que cambiar, y entonces no se escribe) y `last_by`. Ejemplo: `PATCH /api/deals/deal-1a2b3c4d5e6f` con `{"etapa":"Calificado","nextdate":"2027-01-05"}` → `200 {"uid":"deal-…","etapa":"Calificado",…,"changed":["etapa","nextdate"],"last_by":"agente"}`.
- **Lo que el agente no hace nunca aquí:** **Ganado y Perdido** (403: piden fecha de cierre, valor final o motivo, y los decide la persona dueña), tocar una oportunidad ya cerrada (403), ni escribir **valor, moneda, probabilidad, cierre estimado, responsable, producto ni problema** (400). No inventes esos datos: si los conoces, díselos a la persona dueña. Cambiar el contacto vinculado tampoco se puede.

## 4. Aceleradoras y programas: `/api/accelerators`
Solo con la llave. Mismo formato de respuesta que las oportunidades (`changed`, `last_by`).
- **Leer:** `GET /api/accelerators` (filtros `?estado=Aplicada` y `?q=texto`) y `GET /api/accelerators/<uid>`.
- **Crear:** `POST /api/accelerators` con `name` (programa, obligatorio) y opcionales `applied` (fecha de aplicación), `deadline` (fecha límite), `loc` (ubicación), `cohorts` (cohorte), `source` (fuente), `verified` (fecha de verificación), `notes`, `next` (próxima acción), `nextdate` (fecha de seguimiento), `followup`. Fechas `AAAA-MM-DD`. Estado inicial «Por investigar» con la checklist base sin marcar. **409** si ya existe el mismo programa y cohorte (ignora mayúsculas, tildes y espacios); responde su `uid`. El mismo programa con otra cohorte sí se crea.
- **Actualizar:** `PATCH /api/accelerators/<uid>` con cualquiera de esos campos más `estado`. Parcial: lo que no mandas queda igual. `notes` se agregan al final con autor y fecha. El nombre del programa no se cambia (si hay un error, díselo a la persona dueña). Repetir la misma llamada no cambia nada.
- **Estados** (`Por investigar`, `Elegible`, `Preparando aplicación`, `Aplicada`, `Entrevista`, `Aceptada`, `Rechazada`, `Retirada`, `Pausada`): **cambiar el estado exige en la misma llamada `source`** (enlace o referencia del correo o página donde consta, mínimo 3 caracteres) **y `verified`** (fecha en que la verificaste, no futura); si falta alguna, 400. Cada cambio queda en `decisions` con estado, fuente, fecha, momento y autor. **No presupongas** una aceptación, una inversión ni una entrevista: solo registra lo que ya recibiste y consta en una fuente.
- **Nunca:** escribir `investment`, `terms`, `confidence`, `checklist`, `decisions`, `log` ni `last_by` a mano (400), ni borrar (405).

Ejemplos:
```
POST /api/accelerators        {"name":"Programa X","cohorts":"Verano 2027","deadline":"2027-02-15","source":"https://…","verified":"2026-12-22"}
PATCH /api/accelerators/accel-1a2b3c4d5e6f   {"estado":"Aplicada","source":"Correo de confirmación del 20/12","verified":"2026-12-22","next":"Esperar respuesta","nextdate":"2027-01-10"}
PATCH /api/accelerators/accel-1a2b3c4d5e6f   {"followup":{"type":"Correo","text":"Preguntaron por el deck"}}
```

## Libertad del agente y lo que sigue sin poder
**Puede, con la llave:**
- Editar y **sobrescribir** campos de una entrevista, también de las **Revisadas** (al editarla vuelve a «pendiente de revisión»).
- **Borrar** una entrevista no revisada: `DELETE /api/interviews/<uid>` (200; 404 si no existe; **409 si está Revisada**).
- Borrar contactos (ver arriba), cambiar estado y siguiente paso libremente.
- Leer y escribir **todos** los registros (`GET/POST /api/records`: calendario, encuestas, pipeline, cofundadores, ajustes, secretos), escribir en `/api/validation`, y usar `GET /api/export` y `GET /api/ical`. Los enlaces secretos de iCal siguen siendo de solo escritura: se pueden poner y cambiar, nunca se leen de vuelta.

**Sigue sin poder (el servidor responde error):**
- Confirmar puntajes (`qNN.sc`): 403. Solo los propone con `qNN.ps`.
- Marcar la entrevista como Revisada o acordar piloto (`pp.level=acordado`): 403/400. Es la confirmación de una persona.
- Borrar una entrevista Revisada (409) o un contacto que aún tiene entrevistas (409).
- Puntajes fuera de 0–3: 400.
- Entrevistas Revisadas desde el Modo Piloto (`pilot.*`, `pd.*`, `pp.*`, `pq.*`): 409.
