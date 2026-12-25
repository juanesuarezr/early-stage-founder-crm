// npm test: corre cada suite en un proceso aparte (todas usan una base falsa en memoria y datos ficticios).
const { readdirSync } = require('fs'), { spawnSync } = require('child_process'), path = require('path');
const dir = path.join(__dirname, '..', 'test');
let failed = 0;
for (const f of readdirSync(dir).filter(f => /^test-.*\.js$/.test(f)).sort()) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: 'utf8' });
  const ok = r.status === 0; if (!ok) failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + f + (ok ? '' : '\n' + (r.stdout + r.stderr).split('\n').slice(0, 12).join('\n')));
}
console.log(failed ? `\n${failed} suite(s) con errores` : '\nTodas las pruebas pasan');
process.exit(failed ? 1 : 0);
