# Early Stage Founder CRM como app de ChatGPT y Claude (MCP: lectura y, si la persona dueña lo aprueba, escritura)

**URL del servidor MCP:** `https://tu-dominio.example/mcp`. ChatGPT y Claude necesitan una URL pública con **HTTPS**: el MCP no sirve con `localhost`. Despliega el CRM (ver README, «Deploy») o expón tu servidor local con un túnel HTTPS. La API REST (`docs/AGENT-API.md`) sí funciona en local.

## Conectar (una vez)
1. ChatGPT → Ajustes → Apps y conectores → Avanzado → activar **Modo desarrollador** (los nombres de menú cambian según el plan).
2. **Crear app/conector** → Nombre: `Early Stage Founder CRM` → URL del servidor MCP: la de arriba → Autenticación: **OAuth**.
3. ChatGPT abre la pantalla «Conectar ChatGPT al Early Stage Founder CRM». Escribe **tú** la contraseña del CRM (`CRM_PASSWORD`) y pulsa «Autorizar solo lectura». No la compartas en el chat.
4. En un chat nuevo activa la app y pregunta, por ejemplo: «¿Qué seguimientos tengo vencidos?».

## Qué puede y qué no
- Puede **leer** con 14 herramientas (las 12 de siempre más `list_deals` y `list_accelerators`): `get_crm_overview`, `search_contacts`, `get_contact`, `list_interviews`, `get_interview`, `list_design_partners`, `list_pilots`, `list_meetings`, `get_market_insights`, `get_fundraising_status`, `get_cofounder_pipeline`, `get_pending_followups`.
- **Por defecto no escribe.** Alcance `crm:read`. Para editar, en la pantalla de aprobación marca **«Permitir también editar»** (alcance `crm:write`); si la app ya estaba conectada, quítala y vuelve a conectarla.
- **Con edición** aparecen 11 herramientas más (descritas abajo). Todas pasan por las mismas rutas y reglas que la API del agente y **no hay ninguna que borre**.
- La llave del agente (`CRM_API_KEY`) y la cookie de pantalla **no** sirven en `/mcp`; los tokens de `/mcp` no sirven en la API del agente.
- Las transcripciones solo salen si ChatGPT pide `include_transcript` (máx. 20000 caracteres). `get_cofounder_pipeline` es información privada de la persona dueña.
- `list_meetings` solo trae tarjetas guardadas en el CRM, no eventos de Google Calendar sin tarjeta. Fundraising no guarda montos, valoración ni cap table.

## Herramientas de escritura (solo con «Permitir también editar»)
Cada una devuelve `uid` o `id`, `changed` (lista de campos que cambiaron; vacía si no hubo nada que cambiar) y el registro final. Un rechazo vuelve como error legible (`El CRM rechazó el cambio (409): …`). Repetir la misma llamada no duplica nada.

| Herramienta | Qué hace | Reglas |
|---|---|---|
| `update_contact` `{id, fields}` | Cambia campos de un contacto | Solo los campos permitidos; sobrescribe |
| `set_countries` `{items:[{id,country}]}` | País de hasta 50 contactos | Solo si lo confirma una fuente |
| `create_contact` `{name, …}` | Alta de un contacto | No duplica por correo o LinkedIn |
| `log_followup` `{lead_id, note?, next?, contacted?}` | Seguimiento de un contacto | La nota se **agrega** con fecha, no pisa; no cambia el estado |
| `save_meeting` `{lead_id, title, date, …}` | Tarjeta de reunión | Una por contacto, fecha y hora |
| `save_interview_fields` `{lead_id, uid?, fields}` | Documenta una entrevista | No confirma puntajes `.sc`, no marca Revisada, no pisa lo escrito, no toca revisadas, no acuerda pilotos |
| `create_deal` `{contact_id, name, etapa?, notes?, next?, nextdate?, followup?}` | Oportunidad ligada a un contacto | 409 si el contacto ya tiene una abierta; sin valor, probabilidad ni cierre; nunca Ganado/Perdido |
| `update_deal` `{uid, etapa?, notes?, next?, nextdate?, followup?}` | Avanza una oportunidad | La etapa solo avanza; notas acumulativas; no toca una cerrada |
| `create_accelerator` `{name, estado?, applied?, deadline?, loc?, cohorts?, source?, verified?, notes?, next?, nextdate?, followup?}` | Programa o aceleradora | 409 si programa + cohorte ya existen; estado inicial «Por investigar»; sin inversión, términos ni confianza |
| `update_accelerator` `{uid, … }` | Actualización parcial | Notas acumulativas; el nombre no cambia; el estado exige fuente |
| `record_accelerator_decision` `{uid, estado, source, verified, notes?}` | Decisión recibida y verificada | `source` (enlace o referencia) y `verified` (AAAA-MM-DD, no futura) obligatorios; queda en el historial con autor y fecha |

`followup` es `{"type": …, "text": "…"}`: tipos `Reunión | Llamada | Correo | Nota | Tarea` en oportunidades y `Nota | Correo | Pregunta recibida | Respuesta enviada | Entrevista` en aceleradoras.

Ejemplos:
```
create_accelerator {"name":"Programa X","cohorts":"Verano 2027","deadline":"2027-02-15","source":"https://…","verified":"2026-12-22"}
record_accelerator_decision {"uid":"accel-1a2b3c4d5e6f","estado":"Aplicada","source":"Correo de confirmación del 20/12","verified":"2026-12-22"}
update_deal {"uid":"deal-1a2b3c4d5e6f","etapa":"Calificado","next":"Enviar propuesta","nextdate":"2027-01-05"}
log_followup {"lead_id":12,"note":"Pidió una demo","next":"2027-01-05","contacted":"2026-12-22"}
```
**Nunca, por ninguna herramienta:** borrar registros, tocar secretos (enlaces iCal), confirmar puntajes, marcar entrevistas Revisadas, cerrar oportunidades como Ganado o Perdido, acordar pilotos, ni escribir valor, probabilidad, cierre estimado, inversión o términos.

**Auditoría:** cada cambio queda en el registro del CRM con autor `agente-mcp` (Claude o ChatGPT por el MCP) o `agente` (un agente por la API), y cada tarjeta guarda `last_by`. Las decisiones de aceleradoras guardan además fuente, fecha de verificación y momento. ChatGPT y Claude comparten el mismo autor; el CRM no distingue entre dos agentes que usen la misma conexión.

**¿Hay que reconectar?** Las herramientas nuevas aparecen en la lista que el cliente guardó al conectar. En ChatGPT abre la app → **Actualizar** (o quítala y vuelve a conectarla); en Claude, quita el conector y vuelve a agregarlo. Si la conexión ya tenía «Permitir también editar», no hace falta volver a poner la contraseña más allá de lo que pida el flujo; si era de solo lectura, reconecta marcando la casilla.

## Seguridad
- Tokens firmados en el servidor (HMAC derivado de `CRM_PASSWORD`); no se guarda nada nuevo en la base ni hay llaves en el navegador ni en la URL.
- Access token: 1 h. Refresh token: 30 días. **Revocar todo: cambiar `CRM_PASSWORD` en tu `.env` (o en las variables de tu hosting) y reiniciar.**
- Solo se aceptan redirecciones https de `chatgpt.com`, `chat.openai.com`, `platform.openai.com`, `claude.ai` y `claude.com` (también sirve como conector de Claude).
- Lo que lee ChatGPT sale hacia OpenAI: conéctalo solo si estás de acuerdo con que vea esos datos.

## Probar en local
`node test-mcp.js` (datos ficticios, comprueba auth, las 14 herramientas de lectura y las 11 de escritura, y que un token de solo lectura no escriba).
