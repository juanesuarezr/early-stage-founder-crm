// El diccionario inglés debe cargar, no tener valores vacíos y cubrir los menús principales.
const assert = require('assert'), fs = require('fs');
global.window = {}; eval(fs.readFileSync(require('path').join(__dirname, '..', 'i18n-en.js'), 'utf8'));
const D = window.I18N_EN;
assert(Object.keys(D).length > 500);
for (const [k, v] of Object.entries(D)) assert(k.trim() && String(v).trim(), 'vacío: ' + k);
for (const k of ['Centro de operaciones', 'Configuración', 'Mis secciones', 'Conecta tu IA', 'Guardar', 'Cerrar sesión']) assert(D[k], 'falta ' + k);
// todo texto de navegación de app.html debe estar traducido
const nav = [...fs.readFileSync(require('path').join(__dirname, '..', 'ui', 'app.html'), 'utf8').matchAll(/'(Centro de operaciones|Tareas y seguimientos|Desarrollo de clientes|Construcción de la empresa|Red y ecosistema)'/g)].map(m => m[1]);
for (const n of nav) assert(D[n], 'nav sin traducir: ' + n);
console.log('i18n OK');
global.window = {}; eval(fs.readFileSync(require('path').join(__dirname, '..', 'i18n-es.js'), 'utf8'));
assert(window.I18N_ES['Incorrect email or password.'] && Object.keys(window.I18N_ES).length > 100);
console.log('i18n-es OK');
