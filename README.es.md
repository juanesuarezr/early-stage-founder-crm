# Early Stage Founder CRM

Un CRM gratuito y autoalojado para **fundadores en etapa temprana**: el primer año caótico en que hablas con decenas de personas para saber si tu idea importa. Sigue a tus contactos por embudos, estructura tus **entrevistas de descubrimiento de clientes** y junta en un solo lugar tu pipeline, levantamiento de capital, aceleradoras, búsqueda de cofundador, proveedores, eventos y calendario.

- **Corre en tu computador.** Sin cuentas en la nube, sin telemetría. Tus datos viven en una carpeta local (`./data`).
- **Un comando para empezar.** La primera vez crea tu cuenta (una contraseña).
- **Listo para agentes de IA.** Una API REST y un servidor MCP opcional dejan que tu asistente lea el CRM y, si tú lo permites, lo actualice, con reglas estrictas (nunca borra tus entrevistas, nunca confirma puntajes por ti, nunca inventa datos).
- **Hazlo tuyo.** Plantillas de arranque, guion y rúbrica editables, secciones propias con tus campos, un copiloto con tu propia IA, y la interfaz en español o inglés (`i18n-en.js`).
- **Honesto por diseño.** Nada se envía solo ni se inventa: lo que no se sabe aparece como «No evaluado».

## Qué incluye

Contactos y embudos · Entrevistas de descubrimiento (guion, rúbrica 0-3 que confirmas tú, análisis, comparación, Modo Piloto) · Pipeline comercial · Fundraising y aceleradoras (cada cambio de estado guarda su fuente) · Cofundadores y proveedores · Calendario (Google Calendar en solo lectura por enlace iCal secreto) · Encuestas públicas · Inteligencia de mercado · API para agentes y MCP.

## Empezar

Necesitas **Node.js 20 o superior**.

```bash
git clone https://github.com/juanesuarezr/early-stage-founder-crm.git
cd early-stage-founder-crm
npm install
npm start
```

Abre <http://127.0.0.1:3000>. La primera vez, la página te pide **crear tu cuenta** (elige una contraseña) y te muestra tu llave de API una sola vez. Ambas quedan en `.env` (ignorado por git).

- `.env`: tu contraseña (`CRM_PASSWORD`) y la llave de API para scripts y agentes (`CRM_API_KEY`). Para cambiar la contraseña, edita el archivo y reinicia. Todas las opciones están en `.env.example`.
- `data/`: tu base de datos (Postgres embebido con [PGlite](https://pglite.dev)). Haz copia de seguridad copiando la carpeta, o exporta todo en JSON desde **Configuración → Exportar todos los datos**.
- El servidor escucha solo en `127.0.0.1`. No lo expongas a internet sin HTTPS.

## Agentes de IA

- [`docs/AGENT-API.md`](docs/AGENT-API.md): API REST (contactos, entrevistas, reuniones, oportunidades, aceleradoras) y las reglas que el servidor hace cumplir.
- [`docs/MCP.md`](docs/MCP.md): servidor MCP para ChatGPT y Claude (necesita una URL pública con HTTPS).

## Despliegue (opcional)

El mismo código corre en Vercel con una base Postgres de Neon: define `DATABASE_URL`, `CRM_PASSWORD` y `CRM_API_KEY` (instancia personal) o `MULTIUSER=1` y `SESSION_SECRET` (registro abierto: cada cuenta con sus datos aparte, sin MCP ni encuestas públicas) y despliega. Sin `DATABASE_URL` usa la base embebida (lo ideal en local).

## Contribuir

`npm test` corre todas las pruebas (base falsa en memoria, datos ficticios). Lee [CONTRIBUTING.md](CONTRIBUTING.md). Las traducciones de la interfaz son una excelente primera contribución.

## Licencia

[MIT](LICENSE).
