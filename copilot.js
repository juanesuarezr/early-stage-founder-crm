// Copiloto: chat flotante que usa tu propia IA (Anthropic u OpenAI) con las herramientas del CRM.
(() => {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').split('\n').map(l => /^\s*[-•*] /.test(l) ? `<div class="cp-li">${l.replace(/^\s*[-•*] /, '')}</div>` : l ? `<p>${l}</p>` : '').join('');
  const css = document.createElement('style');
  css.textContent = `
#cpf{position:fixed;right:22px;bottom:22px;z-index:25;display:flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:12px 18px;background:var(--ink);color:#fff;font:600 14px "Inter Tight",system-ui,sans-serif;cursor:pointer;box-shadow:0 14px 34px -12px rgba(18,20,28,.55);transition:transform .15s}
#cpf:hover{transform:translateY(-2px)}#cpf svg{width:17px;height:17px}
#cpp{position:fixed;right:14px;bottom:14px;top:14px;width:min(430px,calc(100% - 28px));z-index:26;display:none;flex-direction:column;background:#fff;border:1px solid var(--line);border-radius:22px;box-shadow:0 40px 80px -30px rgba(18,20,28,.5);overflow:hidden}
#cpp.on{display:flex}
#cpp header{padding:16px 18px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}
#cpp header b{font:600 16px "Inter Tight",sans-serif;flex:1}#cpp header button{border:0;background:none;cursor:pointer;font-size:18px;color:var(--mute);padding:4px 8px;border-radius:8px}#cpp header button:hover{background:rgba(18,20,28,.06)}
#cpm{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
.cp-b{max-width:88%;padding:10px 14px;border-radius:16px;line-height:1.5;font-size:14px}.cp-b p{margin:0 0 6px}.cp-b p:last-child{margin:0}
.cp-u{align-self:flex-end;background:var(--acc);color:#fff;border-bottom-right-radius:5px}
.cp-a{align-self:flex-start;background:#f1f2f6;border-bottom-left-radius:5px}.cp-a code{background:#e4e6ee;border-radius:5px;padding:0 4px}
.cp-li{padding-left:14px;position:relative;margin:2px 0}.cp-li:before{content:"•";position:absolute;left:2px}
.cp-act{align-self:flex-start;display:flex;flex-wrap:wrap;gap:5px}.cp-act span{font:500 11px "Inter Tight",sans-serif;border:1px solid var(--line);border-radius:999px;padding:2px 9px;color:var(--mute)}.cp-act span.w{border-color:var(--acc);color:var(--acc)}.cp-act span.x{border-color:#b91c1c;color:#b91c1c}
.cp-sug{display:flex;flex-direction:column;gap:8px;margin-top:4px}.cp-sug button{text-align:left;border:1px solid var(--line);background:#fff;border-radius:14px;padding:10px 12px;cursor:pointer;font:inherit}.cp-sug button:hover{border-color:var(--acc);background:var(--lime)}
#cpp form.cp-in{display:flex;gap:8px;padding:12px 14px;border-top:1px solid var(--line)}
#cpp .cp-in textarea{flex:1;min-height:0;height:44px;max-height:120px;resize:none;border:1px solid var(--line);border-radius:14px;padding:11px 13px;font:inherit;outline:none}#cpp .cp-in textarea:focus{border-color:var(--acc)}
#cpp .cp-in button,#cpp .cp-set button.p{border:0;background:var(--acc);color:#fff;border-radius:999px;padding:0 18px;font-weight:600;cursor:pointer}#cpp .cp-in button:disabled{opacity:.5;cursor:default}
.cp-set{padding:18px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:12px}.cp-set label{font:600 11px "Inter Tight",sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--mute);display:block;margin-bottom:5px}
.cp-set input,.cp-set select{width:100%;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:inherit;background:#fff}.cp-set .p{padding:11px 18px}.cp-set small{display:block;line-height:1.5}
@media(max-width:700px){#cpp{inset:0;width:auto;border-radius:0}#cpf{bottom:14px;right:14px}}`;
  document.head.appendChild(css);
  const root = document.createElement('div');
  root.innerHTML = `<button id="cpf" aria-label="Abrir el copiloto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>Copiloto</button>
<aside id="cpp" aria-label="Copiloto"><header><b>Copiloto</b><button id="cpg" title="Ajustes" aria-label="Ajustes">⚙</button><button id="cpx" title="Cerrar" aria-label="Cerrar">✕</button></header><div id="cpb" style="display:contents"></div></aside>`;
  document.body.append(...root.children);
  const $ = id => document.getElementById(id), P = $('cpp'); let S = null, H = JSON.parse(sessionStorage.getItem('cph') || '[]'), busy = false;
  const api = async (m, u, b) => { const r = await fetch(u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { ok: r.ok, j: await r.json().catch(() => ({})) }; };
  const save = () => sessionStorage.setItem('cph', JSON.stringify(H.slice(-30)));

  function settings(msg = '') {
    const prov = S.providers, cur = S.provider || 'anthropic';
    $('cpb').innerHTML = `<div class="cp-set"><p style="margin:0">Conecta la IA que ya usas. Le hablas desde aquí y consulta tu CRM.</p>
<div><label for="cps_p">Proveedor</label><select id="cps_p">${Object.entries(prov).map(([k, v]) => `<option value="${k}" ${k == cur ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
<div><label for="cps_m">Modelo</label><input id="cps_m" value="${esc(S.model || prov[cur].model)}" autocomplete="off"></div>
<div><label for="cps_k">Tu llave de API ${S.saved ? `<span style="text-transform:none;letter-spacing:0;font-weight:500">(guardada ${esc(S.hint)}; deja vacío para conservarla)</span>` : ''}</label><input id="cps_k" type="password" autocomplete="off" placeholder="${S.saved ? '••••••••' : 'Pega aquí tu llave'}"></div>
<label style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-size:14px;color:var(--ink);font-weight:500"><input id="cps_w" type="checkbox" style="width:auto" ${S.write ? 'checked' : ''}>Permitir que el copiloto edite el CRM (nunca borra)</label>
<small class="mu">La llave se guarda en tu cuenta y solo se usa para llamar a tu proveedor. Lo que el copiloto lea del CRM (contactos, notas) se envía a ese proveedor para responderte. Tú pagas el uso a tu proveedor.</small>
<div style="display:flex;gap:8px;align-items:center"><button class="p" id="cps_s">Guardar</button>${S.saved ? '<button id="cps_f" style="border:0;background:none;color:#b91c1c;cursor:pointer">Olvidar llave</button>' : ''}<span id="cps_msg" class="mu">${esc(msg)}</span></div></div>`;
    $('cps_p').onchange = e => { if ($('cps_m').value == prov[cur].model || !$('cps_m').value) $('cps_m').value = prov[e.target.value].model; };
    $('cps_s').onclick = async () => { const b = { provider: $('cps_p').value, model: $('cps_m').value.trim(), write: $('cps_w').checked }; if ($('cps_k').value.trim()) b.key = $('cps_k').value.trim();
      const r = await api('PUT', '/api/copilot/settings', b); if (!r.ok) return $('cps_msg').textContent = r.j.error || 'No se pudo guardar'; S = r.j; S.saved ? chat() : settings('Falta la llave de API.'); };
    if ($('cps_f')) $('cps_f').onclick = async () => { const r = await api('PUT', '/api/copilot/settings', { forget: true }); if (r.ok) { S = r.j; settings('Llave olvidada.'); } };
  }

  function bubble(m) { return `<div class="cp-b ${m.role == 'user' ? 'cp-u' : 'cp-a'}">${m.role == 'user' ? esc(m.content).replace(/\n/g, '<br>') : fmt(m.content)}</div>${m.actions?.length ? `<div class="cp-act">${m.actions.map(a => `<span class="${a.ok ? (a.write ? 'w' : '') : 'x'}">${a.write ? 'Editó · ' : ''}${esc(a.title || a.tool)}${a.ok ? '' : ' · falló'}</span>`).join('')}</div>` : ''}`; }
  const SUG = ['¿Qué seguimientos tengo vencidos o para esta semana?', 'Hazme un resumen de cómo va mi CRM', '¿Qué dolores se repiten en mis entrevistas?', '¿Qué reuniones tengo en los próximos 7 días?'];
  function chat() {
    $('cpb').innerHTML = `<div id="cpm">${H.length ? H.map(bubble).join('') : `<div class="cp-b cp-a"><p>Hola. Pregúntame lo que quieras de tu CRM${S.write ? ' o pídeme que actualice algo' : ''}.</p></div><div class="cp-sug">${SUG.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>`}</div>
<form class="cp-in" id="cpfm"><textarea id="cpt" placeholder="Escribe tu pregunta…" rows="1" aria-label="Mensaje"></textarea><button id="cpsd">Enviar</button></form>`;
    const m = $('cpm'); m.scrollTop = m.scrollHeight;
    m.querySelectorAll('.cp-sug button').forEach(b => b.onclick = () => send(b.textContent));
    $('cpfm').onsubmit = e => { e.preventDefault(); send($('cpt').value); };
    $('cpt').onkeydown = e => { if (e.key == 'Enter' && !e.shiftKey) { e.preventDefault(); $('cpfm').requestSubmit(); } };
    $('cpt').focus();
  }
  async function send(text) {
    text = (text || '').trim(); if (!text || busy) return; busy = true; H.push({ role: 'user', content: text }); save(); chat();
    const m = $('cpm'); m.insertAdjacentHTML('beforeend', '<div class="cp-b cp-a mu" id="cpw">Pensando…</div>'); m.scrollTop = m.scrollHeight; $('cpsd').disabled = true;
    const r = await api('POST', '/api/copilot/chat', { messages: H.map(({ role, content }) => ({ role, content })) });
    busy = false; if (r.ok) H.push({ role: 'assistant', content: r.j.reply, actions: r.j.actions }); else H.push({ role: 'assistant', content: '⚠ ' + (r.j.error || 'Algo falló.') });
    save(); chat();
  }
  async function open() { P.classList.add('on'); $('cpf').style.display = 'none'; if (!S) { const r = await api('GET', '/api/copilot/settings'); if (!r.ok) { $('cpb').innerHTML = '<div class="cp-set"><p>Inicia sesión como dueña de la cuenta para usar el copiloto.</p></div>'; return; } S = r.j; } S.saved ? chat() : settings(); }
  $('cpf').onclick = open; $('cpx').onclick = () => { P.classList.remove('on'); $('cpf').style.display = ''; };
  $('cpg').onclick = async () => { if (!S) { const r = await api('GET', '/api/copilot/settings'); if (!r.ok) return; S = r.j; } settings(); };
  document.addEventListener('keydown', e => { if (e.key == 'Escape' && P.classList.contains('on')) $('cpx').click(); });
})();
