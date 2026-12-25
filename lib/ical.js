// Lector iCal de solo lectura (Google Calendar, enlace secreto). Sin dependencias; recurrencias simples (DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY, BYMONTHDAY, EXDATE, RECURRENCE-ID).
// shortcut: no soporta BYSETPOS/BYWEEKNO ni zonas horarias de Windows (caen a UTC); ampliar si un calendario real lo necesita.
// Direcciones de «solo lectura» que publican Google Calendar, Outlook (Microsoft 365 / outlook.com) e iCloud. Solo estos servidores; nunca se sigue una redirección.
const URL_OK = new RegExp([
  '^https://calendar\\.google\\.com/calendar/ical/[A-Za-z0-9%._@~-]+/(private-[A-Za-z0-9]+|public)/basic\\.ics$',
  '^https://outlook\\.(office365|live)\\.com/owa/calendar/[A-Za-z0-9%._@~-]+/[A-Za-z0-9%._@~-]+/(calendar|reachcalendar)\\.ics$',
  '^https://p\\d{1,3}-caldav\\.icloud\\.com/published/\\d+/[A-Za-z0-9_-]+$'].join('|'));
const normUrl = u => String(u || '').trim().replace(/^webcal:\/\//i, 'https://');
const DAY = 864e5;
const tzOff = (ms, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
function wall2ms(y, mo, d, h, mi, tz) { const w = Date.UTC(y, mo - 1, d, h, mi); if (tz === 'UTC') return w; try { let ms = w - tzOff(w, tz); ms = w - tzOff(ms, tz); return ms; } catch { return w; } }
function fmt(ms, tz) { let p; try { p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value])); } catch { p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value])); } return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; }
const ds = dn => new Date(dn * DAY).toISOString().slice(0, 10);
const unesc = s => String(s || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');

function props(text) {
  const out = []; let cur = null;
  for (const line of String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') { cur = []; continue; }
    if (line === 'END:VEVENT') { if (cur) out.push(cur); cur = null; continue; }
    if (!cur) continue; const i = line.indexOf(':'); if (i < 0) continue;
    const [name, ...ps] = line.slice(0, i).split(';'); cur.push({ n: name.toUpperCase(), v: line.slice(i + 1), p: Object.fromEntries(ps.map(x => { const [k, ...v] = x.split('='); return [k.toUpperCase(), v.join('=').replace(/"/g, '')]; })) });
  } return out;
}
function dt(pr) {
  if (!pr) return null; const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?)?(Z)?$/.exec(pr.v.trim()); if (!m) return null;
  const allday = pr.p.VALUE === 'DATE' || m[4] === undefined, tz = m[7] ? 'UTC' : pr.p.TZID || 'UTC', y = +m[1], mo = +m[2], d = +m[3], h = +m[4] || 0, mi = +m[5] || 0;
  return { allday, tz, y, mo, d, h, mi, dn: Date.UTC(y, mo - 1, d) / DAY, ms: allday ? null : wall2ms(y, mo, d, h, mi, tz) };
}
const rrule = s => Object.fromEntries(String(s || '').split(';').map(x => x.split('=')));
const CODE = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Enlace de videollamada: solo Google Meet, Zoom o Teams (nunca un esquema ni un host arbitrario).
const MEET = /https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[a-z0-9-]+\.)?zoom\.us\/[a-z]\/[^\s"<>\\]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s"<>\\]+)/i;
// events: [{title, date, start?, end?, allday, loc, meet?}] dentro de [from, to] (YYYY-MM-DD), en la zona tz.
function parse(text, from, to, tz = 'UTC') {
  const evs = props(text).map(P => { const g = n => P.find(x => x.n === n), s = dt(g('DTSTART')); if (!s) return null;
    const e = dt(g('DTEND')), du = g('DURATION')?.v, dm = du && /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(du);
    const durMs = e && !s.allday ? (e.ms ?? s.ms) - s.ms : dm ? ((+dm[1] || 0) * DAY + (+dm[2] || 0) * 36e5 + (+dm[3] || 0) * 6e4) : 0;
    const span = s.allday ? Math.max(1, e ? e.dn - s.dn : dm ? +dm[1] || 1 : 1) : 0;
    return { uid: g('UID')?.v || '', title: unesc(g('SUMMARY')?.v) || '(sin título)', loc: unesc(g('LOCATION')?.v), meet: (MEET.exec(g('X-GOOGLE-CONFERENCE')?.v || '') || MEET.exec(unesc(g('LOCATION')?.v) + ' ' + unesc(g('DESCRIPTION')?.v)) || [''])[0], s, durMs, span, rule: g('RRULE') && rrule(g('RRULE').v), ex: P.filter(x => x.n === 'EXDATE').flatMap(x => x.v.split(',').map(v => dt({ v, p: x.p }))).filter(Boolean), rid: g('RECURRENCE-ID') && dt(g('RECURRENCE-ID')), cancelled: g('STATUS')?.v === 'CANCELLED' }; }).filter(Boolean);
  const key = d => d.allday ? 'D' + d.dn : 'T' + d.ms, overridden = new Set(evs.filter(e => e.rid).map(e => e.uid + '|' + key(e.rid))), out = [];
  const f = Date.UTC(...from.split('-').map((x, i) => i == 1 ? x - 1 : +x)) / DAY, t = Date.UTC(...to.split('-').map((x, i) => i == 1 ? x - 1 : +x)) / DAY;
  const emit = (ev, dn, startMs) => {
    if (ev.s.allday) { for (let k = 0; k < ev.span; k++) if (dn + k >= f && dn + k <= t) out.push({ title: ev.title, loc: ev.loc, meet: ev.meet, allday: true, date: ds(dn + k) }); return; }
    const a = fmt(startMs, tz), b = fmt(startMs + ev.durMs, tz); if (a.date < ds(f) || a.date > ds(t)) return;
    out.push({ title: ev.title, loc: ev.loc, meet: ev.meet, allday: false, date: a.date, start: a.time, end: b.date === a.date ? b.time : '23:59' });
  };
  for (const ev of evs) {
    if (ev.cancelled) continue; const s = ev.s;
    if (!ev.rule) { emit(ev, s.dn, s.ms); continue; }
    const r = ev.rule, itv = +r.INTERVAL || 1, max = r.COUNT ? +r.COUNT : Infinity, until = r.UNTIL ? dt({ v: r.UNTIL, p: {} })?.dn : Infinity, ex = new Set(ev.ex.map(key));
    const by = (r.BYDAY || '').split(',').filter(Boolean).map(x => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x); return m && { n: +m[1] || 0, d: CODE[m[2]] }; }).filter(Boolean), bmd = (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number);
    const wd0 = new Date(s.dn * DAY).getUTCDay(), ws = dn => dn - ((new Date(dn * DAY).getUTCDay() + 6) % 7);
    let count = 0;
    for (let dn = s.dn; dn <= t && dn <= until && count < max; dn++) {
      const D = new Date(dn * DAY), wd = D.getUTCDay(), day = D.getUTCDate(), mo = D.getUTCMonth(), y = D.getUTCFullYear(), dim = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(); let ok = false;
      if (r.FREQ === 'DAILY') ok = (dn - s.dn) % itv === 0;
      else if (r.FREQ === 'WEEKLY') ok = ((ws(dn) - ws(s.dn)) / 7) % itv === 0 && (by.length ? by.some(b => b.d === wd) : wd === wd0);
      else if (r.FREQ === 'MONTHLY') ok = ((y - s.y) * 12 + mo + 1 - s.mo) % itv === 0 && (bmd.length ? bmd.some(x => x > 0 ? x === day : dim + 1 + x === day) : by.length ? by.some(b => b.d === wd && (!b.n || (b.n > 0 ? Math.ceil(day / 7) === b.n : dim - day < -b.n * 7 && dim - day >= (-b.n - 1) * 7))) : day === s.d);
      else if (r.FREQ === 'YEARLY') ok = (y - s.y) % itv === 0 && mo + 1 === s.mo && day === s.d;
      if (!ok) continue; count++;
      const ms = s.allday ? null : wall2ms(y, mo + 1, day, s.h, s.mi, s.tz), k = s.allday ? 'D' + dn : 'T' + ms;
      if (ex.has(k) || overridden.has(ev.uid + '|' + k) || dn < f - ev.span) continue; emit(ev, dn, ms);
    }
  }
  return out.sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || ''))).slice(0, 3000);
}
async function download(url) {
  const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'text/calendar' } });
  if (r.status !== 200) throw new Error(r.status === 404 ? 'Google no encuentra el enlace (¿lo regeneraste?)' : 'Google respondió ' + r.status);
  const t = await r.text(); if (t.length > 6e6) throw new Error('Calendario demasiado grande'); if (!t.includes('BEGIN:VCALENDAR')) throw new Error('El enlace no devolvió un calendario'); return t;
}
module.exports = { URL_OK, normUrl, parse, download };
