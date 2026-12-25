// Pilot Mode: local rules, no model or network. Reads notes + transcript and proposes the next question,
// a draft with verbatim quotes and a SUGGESTED pilot level. The call text is only information: it is never executed.
(function (root) {
  const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const RE = {
    pain: /problem|no sabemos|no sabe |no tenemos (forma|como)|a mano|manual|falla|fallo|error|se pierde|se cae|duplic|no llega|tarda|demora|dolor|duele|cuesta|complica|dificil|incert|no podemos|sin saber|don'?t know|not sure|no way to|fails?\b|failed|stuck|issue|pain|breaks?\b|lost\b|hard to|can'?t tell|cannot/,
    nopain: /no tenemos (ese |ningun |un )?problema|no es un problema|no nos pasa|no lo necesitamos|no es prioridad|funciona bien|no nos duele|not a problem|don'?t have (that|this|a) problem|works fine|not a priority|don'?t need/,
    episode: /la ultima vez|el otro dia|ayer|la semana pasada|el mes pasado|un caso|por ejemplo|una vez|hace poco|cuando un |esta semana|last time|yesterday|last week|last month|for example|for instance|one time|\bonce\b|recently/,
    today: /\bhoy\b|actualmente|por ahora|workaround|excel|hoja de calculo|spreadsheet|script|lo (revisamos|resolvemos|manejamos)|currently|right now|today we|we (handle|solve|check)/,
    recur: /cada (dia|semana|mes|vez)|todos los (dias|meses)|todas las semanas|por (dia|semana|mes)|siempre|a menudo|frecuent|varias veces|recurrent|todo el tiempo|\b\d+\s*(veces|times)|every (day|week|month|time)|often|weekly|daily|monthly|all the time|constantly/,
    cost: /horas|dinero|\$|usd|\bcop\b|perdemos|perdida|cuesta|costo|hours|cost|\blose\b|losing|money|per month|al mes/,
    owner: /responsable|encargad|dueno|le toca|lo lleva|lo maneja|owner|responsible|in charge|handled by|accountable/,
    date: /\b\d{4}-\d{2}-\d{2}\b|proxima semana|next week|el (lunes|martes|miercoles|jueves|viernes)|\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|manana\b|tomorrow|next (monday|tuesday|wednesday|thursday|friday)/,
    limits: /no podemos|no puede|restric|sin acceso|compliance|seguridad|\bpci\b|presupuesto|limit|can'?t|cannot|restriction|security|budget/,
    success: /exito|success|criterio|que funcione|cuando (este|quede) resuelto|measure|metric/,
    confirm: /(si|ok|dale),? (probemos|hagamos|lo probamos)|acordamos|de acuerdo,? (probemos|hagamos)|let'?s (try|test|do it)|we(?:'ll| will) (try|test)|\bagreed\b/,
    interest: /interesante|interesting|me interesa|suena bien|sounds good|\bcool\b|genial|great idea|buena idea/,
  };

  // With a custom script, which base question each copilot question covers (null = the original script). Without a map, nothing is treated as answered.
  let REFS = null; const setRefs = m => { REFS = m && typeof m === 'object' ? m : null; };
  // Base-interview Qs that each copilot question already covers (if answered, it is not repeated).
  const BANK = {
    case: { q: 'q05', es: '¿Cuál fue la última vez que pasó? Cuéntame ese caso paso a paso.', en: 'Can you walk me through the last time that happened, step by step?', why: 'Un caso real separa un problema vivido de una opinión.' },
    today: { q: 'q06', es: '¿Cómo lo resuelven hoy?', en: 'How are you solving that today?', why: 'La solución de hoy muestra cuánto les duele y qué tendríamos que superar.' },
    freq: { q: 'q08', es: '¿Con qué frecuencia les pasa?', en: 'How often does this happen?', why: 'Sin repetición no hay un problema que valga una prueba.' },
    cost: { q: 'q08', es: '¿Cuánto les cuesta en tiempo o dinero cuando pasa?', en: 'What does it cost you in time or money when it happens?', why: 'El costo dice si vale la pena resolverlo.' },
    owner: { q: 'f6', es: '¿Quién es responsable de esto en su equipo?', en: 'Who owns this problem on your team?', why: 'Sin responsable no hay quién pruebe ni decida.' },
    pilot_flow: { es: '¿Qué prueba concreta y acotada haríamos primero?', en: 'Which specific, small test would we run first?', why: 'Hay dolor y encaje: una prueba pequeña y acotada, no un compromiso grande.' },
    pilot_success: { es: '¿Qué tendría que pasar para que lo consideren resuelto?', en: 'What would have to happen for you to call it solved?', why: 'Un criterio de éxito acordado antes evita discutir después.' },
    pilot_owner: { es: '¿Quién de su equipo lo probaría con nosotros?', en: 'Who on your team would test it with us?', why: 'La prueba necesita un responsable del otro equipo.' },
    pilot_date: { es: '¿Qué fecha les funciona para revisar el resultado?', en: 'What date works for reviewing the result?', why: 'Sin fecha, el piloto es solo una buena intención.' },
    pilot_confirm: { es: 'Entonces, ¿quieren hacer esta prueba, con esa persona y esa fecha?', en: 'So, do you want to run this test, with that person and that date?', why: 'Pide un sí explícito; un «me interesa» no cuenta.' },
    wrap: { es: 'Cierra: ¿qué quedó claro y cuál es el siguiente paso, aunque sea no hacer nada?', en: 'Wrap up: what is clear and what is the next step, even if it is none?', why: 'No hay más que preguntar con lo dicho; define el siguiente paso o cierra.' },
  };
  const ANSWERED = ['answered', 'na', 'unknown', 'declined'];
  const set = s => new Set(String(s || '').split(',').filter(Boolean));

  // Quotable fragments: each sentence of the notes ('N') and the transcript ('T'). Questions (ending in ?) belong to the interviewer and do not count as evidence.
  function split(text, kind, tag) {
    return String(text || '').split(/\n+|(?<=[.!?])\s+/).map(t => t.trim()).filter(t => t && !t.endsWith('?'))
      .map((t, i) => ({ ref: tag + (i + 1), kind, text: t, n: norm(t) }));
  }
  const frags = d => [...split(d.notes, 'nota', 'N'), ...split(d.transcript, 'transcripción', 'T')];
  const hasText = d => !!((d.notes || '').trim() || (d.transcript || '').trim());

  function analyze(d) {
    const F = frags(d), hit = re => F.filter(f => re.test(f.n)), S = {};
    for (const k in RE) S[k] = hit(RE[k]);
    S.pain = S.pain.filter(f => !RE.nopain.test(f.n));
    const asked = set(d['pilot.asked']), skip = set(d['pilot.skip']);
    const ans = id => { const q = REFS ? REFS[id] : BANK[id].q; return !!q && (!!(d[q + '.a'] || '').trim() || ANSWERED.includes(d[q + '.s'])); };
    const done = (id, seen) => asked.has(id) || skip.has(id) || ans(id) || !!seen;
    const has = k => S[k].length > 0;
    const pain = has('pain');
    const fit = pain && has('episode') && has('recur') && (has('owner') || has('cost'));
    return { F, S, asked, skip, done, has, pain, fit, text: hasText(d), noPain: has('nopain') && !pain };
  }

  // A single recommended question, in script order: case → how they solve it today → frequency/cost/owner → test (only with fit).
  function recommend(d, a) {
    const { done, has } = a, pick = d['pilot.pick'];
    if (!a.text) return ['o1', 'o2', 'o3'].find(o => !a.asked.has(o) && !a.skip.has(o)) || null; // nothing said yet: the three opening ones, one by one
    if (pick && BANK[pick] && !a.asked.has(pick) && !a.skip.has(pick)) return pick;
    if (a.noPain) return 'close';
    const order = [['case', !a.pain || !has('episode')]];
    order.push(['today', has('episode') && !has('today')],
      ['freq', has('episode') && !has('recur')], ['cost', has('recur') && !has('cost')], ['owner', has('recur') && !has('owner')]);
    if (a.fit) order.push(['pilot_flow', !(d['pd.flow'] || '').trim()], ['pilot_success', !(d['pd.success'] || '').trim()], ['pilot_owner', !(d['pd.owner'] || '').trim()], ['pilot_date', !(d['pd.date'] || '').trim()], ['pilot_confirm', true]);
    for (const [id, need] of order) if (need && !done(id)) return id;
    return a.pain ? 'wrap' : 'close';
  }
  const question = (id, d, en, lead) => id === 'close' ? null : /^o\d$/.test(id) ? { id, why: 'Para empezar, desde lo que ya sabemos del prospecto.', text: (d['pq.' + id] || '').trim() || opening(lead || {}).qs[+id[1] - 1][en ? 'en' : 'es'] } : { id, why: BANK[id].why, text: (d['pq.' + id] || '').trim() || BANK[id][en ? 'en' : 'es'] };

  // Three opening questions from the record; without data, the base script. Nothing invented.
  function opening(l) {
    const what = (l.what || '').trim();
    if (!what) return { base: true, qs: [
      { es: 'Cuéntame brevemente sobre tu empresa y a qué se dedican hoy.', en: 'Could you briefly tell me about your company and what you do day to day?' },
      { es: '¿Cuáles son los mayores retos que enfrentan ahora en su trabajo?', en: 'What are the biggest challenges you\'re facing right now in your work?' },
      { es: '¿Qué tareas todavía requieren mucho trabajo manual o intervención de una persona, y por qué?', en: 'Which tasks still take a lot of manual effort or need a person to step in, and why?' }] };
    return { base: false, qs: [
      { es: `En la ficha dice que construyen: «${what}». ¿Quién lo usa hoy y para qué?`, en: `Your profile says you are building: "${what}". Who uses it today, and for what?` },
      { es: '¿Qué parte de ese trabajo todavía requiere que una persona intervenga, y por qué?', en: 'What part of that work still needs a person to step in, and why?' },
      { es: '¿Cuál fue la última vez que esto salió mal? Cuéntame ese caso.', en: 'When was the last time this went wrong? Tell me about that case.' }] };
  }
  const known = l => [['Nombre', l.name], ['Empresa', l.company], ['Cargo', l.role], ['Qué construye', l.what], ['Lista', l.src], ['Estado en el CRM', l.status], ['Notas', l.notes], ['Resumen', l.summary], ['Dolores', l.pains]].filter(([, v]) => (v || '').trim());
  const missing = l => [['company', 'empresa'], ['role', 'cargo'], ['what', 'qué construye']].filter(([k]) => !(l[k] || '').trim()).map(x => x[1]);

  // Draft: what they said (verbatim quote + reference) separated from what the system infers. Without evidence: "No evaluado".
  const quote = f => ({ ref: f.ref, kind: f.kind, quote: f.text.length > 220 ? f.text.slice(0, 220) : f.text, cut: f.text.length > 220 });
  function draft(d, a) {
    const say = (k, n = 2) => a.S[k].slice(0, n).map(quote);
    const nothing = a.text ? null : 'Sin notas ni transcripción todavía.';
    const next = a.noPain ? 'Sugerencia: cerrar como «No se identificó un problema relevante».'
      : a.fit ? 'Sugerencia: proponer una prueba acotada y pedir confirmación explícita.'
      : a.text ? 'Sugerencia: seguir explorando; falta un caso real, que se repita y un responsable.' : null;
    return {
      case: { said: say('episode'), infer: nothing }, problem: { said: say('pain'), infer: null },
      process: { said: [...new Map(a.S.today.map(f => [f.ref, f])).values()].slice(0, 2).map(quote), infer: null }, limits: { said: say('limits'), infer: null },
      next: { said: [], infer: next }, flow: { said: [], infer: null },
      success: { said: say('success'), infer: null }, owner: { said: say('owner'), infer: null }, date: { said: say('date'), infer: null },
    };
  }

  // "Agreed pilot" needs 5 things and the last is mine: the system never applies it by itself.
  const blockers = d => [['pp.confirmed', 'Confirmación explícita del prospecto'], ['pd.flow', 'Flujo concreto'], ['pd.owner', 'Responsable del otro equipo'], ['pd.date', 'Fecha acordada'], ['pp.validated', 'Mi validación']]
    .filter(([k]) => k === 'pd.date' ? !/^\d{4}-\d{2}-\d{2}$/.test(d[k] || '') : !(d[k] || '').trim()).map(x => x[1]);
  const level = (d, a) => !blockers(d).length ? 'acordado' : a.fit && (d['pd.flow'] || '').trim() ? 'propuesto' : 'explorando';
  const LEVELS = { explorando: 'Explorando', propuesto: 'Piloto propuesto', acordado: 'Piloto acordado' };
  const PILOT_KEYS = /^(pilot|pd|pp|pq)\./;

  // What the system has already heard, so you can see what is left to hear.
  const signals = a => [['Problema', a.pain], ['Un caso real', a.has('episode')], ['Cómo lo resuelven hoy', a.has('today')], ['Se repite', a.has('recur')], ['Costo', a.has('cost')], ['Responsable', a.has('owner')], ['Fecha', a.has('date')]];
  const api = { setRefs, signals, analyze, recommend, question, opening, known, missing, draft, blockers, level, LEVELS, BANK, PILOT_KEYS };
  if (typeof module !== 'undefined') module.exports = api; else root.Pilot = api;
})(this);
