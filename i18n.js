// Interface languages: Spanish (the source text) and English. In English it translates the visible text in the browser using i18n-en.js;
// in Spanish it only translates the server's English messages (i18n-es.js). Anything missing from the dictionary stays as written.
// The language comes from the browser, can be switched at any time with the ES | EN pill, and is remembered in localStorage.
(() => {
  const L = localStorage.getItem('lang') || (/^es/i.test(navigator.language) ? 'es' : 'en');
  window.LANG = L; document.documentElement.lang = L;
  window.setLang = l => { localStorage.setItem('lang', l); location.reload(); };
  // always-visible language switch (login and setup pages too)
  const pill = () => { if (document.getElementById('lgsel')) return; const d = document.createElement('div'); d.id = 'lgsel'; d.setAttribute('data-i18n-skip', ''); d.innerHTML = '<style>#lgsel{position:fixed;right:22px;bottom:28px;z-index:24;display:flex;gap:2px;padding:3px;background:rgba(255,255,255,.92);border:1px solid rgba(18,20,28,.12);border-radius:999px;box-shadow:0 8px 20px -10px rgba(18,20,28,.35);font:600 12px system-ui}body:has(#cpf) #lgsel{right:150px}#lgsel button{border:0;background:none;border-radius:999px;padding:5px 10px;cursor:pointer;color:#656b7c;font:inherit}#lgsel button[aria-pressed=true]{background:#12141c;color:#fff}@media(max-width:700px){#lgsel{bottom:30px;right:auto;left:16px}body:has(#cpf) #lgsel{right:auto}}</style>' + [['es', 'ES', 'Español'], ['en', 'EN', 'English']].map(([v, t, n]) => `<button type="button" aria-label="${n}" aria-pressed="${L === v}" onclick="setLang('${v}')">${t}</button>`).join(''); document.body.appendChild(d); };
  document.body ? pill() : document.addEventListener('DOMContentLoaded', pill);
  const D = (L === 'es' ? window.I18N_ES : window.I18N_EN) || {}, MES = { ene: 'Jan', feb: 'Feb', mar: 'Mar', abr: 'Apr', may: 'May', jun: 'Jun', jul: 'Jul', ago: 'Aug', sep: 'Sep', oct: 'Oct', nov: 'Nov', dic: 'Dec' };
  const RULES = L === 'es' ? [] : [
    [/^(\d+) contactos$/, '$1 contacts'], [/^(\d+) de (\d+) contactados$/, '$1 of $2 contacted'], [/^Hoy (\d+) · próximos 7 días (\d+)$/, 'Today $1 · next 7 days $2'],
    [/^(\d+) agendados · (\d+) respondieron$/, '$1 scheduled · $2 replied'], [/^Nuevo evento el (.+)$/, 'New event on $1'], [/^Puntaje (\d) de la pregunta (\d+)$/, 'Score $1 for question $2'],
    [/^(\d+) guardados · al insertarlos en un programa se copian$/, '$1 saved · inserting one into a program copies it'], [/^(\d+) de (\d+) respuestas$/, '$1 of $2 responses'],
    [/^(\d+) de (\d+)$/, '$1 of $2'], [/^(\d+)% del total$/, '$1% of total'], [/^Sección propia: (.+)\.$/, 'Custom section: $1.'], [/^Todavía no hay (.+)\.$/, 'No $1 yet.'], [/^Limpiar filtros \((\d+)\)$/, 'Clear filters ($1)'], [/^en (\d+) d · (.+)$/, 'in $1 d · $2'], [/^vencida (.+)$/, 'overdue $1'],
  ];
  const t1 = s => D[s] ?? (RULES.reduce((r, [re, to]) => r ?? (re.test(s) ? s.replace(re, to) : null), null));
  const tr = raw => {
    const s = raw.replace(/\s+/g, ' ').trim(); if (!s || /^[\d\s\W]+$/.test(s)) return null;
    let o = t1(s);
    if (o == null && s.includes(' · ')) { const p = s.split(' · '), q = p.map(x => t1(x) ?? x); if (q.some((x, i) => x !== p[i])) o = q.join(' · '); }   // «Etiqueta · 3»
    if (o == null && L !== 'es' && /\b(ene|abr|ago|dic)\b/.test(s) && /\d{4}/.test(s)) o = s.replace(/\b(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)\b/g, m => MES[m]);
    return o == null || o === s ? null : raw.replace(s, () => o);
  };
  const SKIP = 'SCRIPT,STYLE,TEXTAREA,INPUT,CODE,PRE,[data-i18n-skip],[contenteditable="true"]', ATTR = ['placeholder', 'title', 'aria-label'];
  const text = n => { const p = n.parentElement; if (!p || p.closest(SKIP)) return; const o = tr(n.nodeValue); if (o == null) return;
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', n.nodeValue.trim());   // el valor sigue siendo el original
    n.nodeValue = o; };
  const attrs = e => { if (e.closest?.(SKIP) && e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA') return; for (const a of ATTR) { const v = e.getAttribute?.(a); if (v) { const o = tr(v); if (o != null) e.setAttribute(a, o); } } };
  const run = root => { if (root.nodeType === 3) return text(root); if (root.nodeType !== 1) return; attrs(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n; while ((n = w.nextNode())) n.nodeType === 3 ? text(n) : attrs(n); };
  const start = () => { run(document.body); document.title = tr(document.title) ?? document.title;
    new MutationObserver(ms => { for (const m of ms) { if (m.type === 'childList') m.addedNodes.forEach(run); else if (m.type === 'characterData') text(m.target); else attrs(m.target); } })
      .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR }); };
  document.body ? start() : document.addEventListener('DOMContentLoaded', start);
})();
