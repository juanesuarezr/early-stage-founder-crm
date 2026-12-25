// node test/test-ical.js — lector iCal: zonas, recurrencias, excepciones, todo el día, URL permitida
const assert = require('assert'), { parse, URL_OK, normUrl } = require('../lib/ical');
const ics = ['BEGIN:VCALENDAR',
  'BEGIN:VEVENT', 'UID:a', 'DTSTART;TZID=America/Bogota:20261214T090000', 'DTEND;TZID=America/Bogota:20261214T093000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE', 'EXDATE;TZID=America/Bogota:20261216T090000', 'SUMMARY:Semanal\\, ficticia', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a', 'RECURRENCE-ID;TZID=America/Bogota:20261221T090000', 'DTSTART;TZID=America/Bogota:20261221T150000', 'DTEND;TZID=America/Bogota:20261221T160000', 'SUMMARY:Movida', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Dos dias', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c', 'DTSTART:20261218T150000Z', 'DTEND:20261218T160000Z', 'SUMMARY:UTC', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:d', 'DTSTART:20261219T150000Z', 'STATUS:CANCELLED', 'SUMMARY:Cancelado', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e', 'DTSTART;VALUE=DATE:20260101', 'RRULE:FREQ=YEARLY', 'SUMMARY:Anual', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const L = parse(ics, '2026-12-13', '2026-12-31', 'America/Bogota').map(e => `${e.date} ${e.start || 'todo'} ${e.title}`);
assert.deepEqual(L, ['2026-12-14 09:00 Semanal, ficticia', '2026-12-18 10:00 UTC', '2026-12-21 15:00 Movida', '2026-12-23 09:00 Semanal, ficticia', '2026-12-25 todo Dos dias', '2026-12-26 todo Dos dias', '2026-12-28 09:00 Semanal, ficticia', '2026-12-30 09:00 Semanal, ficticia'], L.join('\n'));
assert(!L.some(x => /Cancelado|2026-12-16/.test(x)));
assert.equal(parse(ics, '2027-01-01', '2027-01-01', 'UTC')[0].title, 'Anual');
assert(URL_OK.test(normUrl('webcal://calendar.google.com/calendar/ical/a%40b.com/private-abc123/basic.ics')));
for (const bad of ['http://calendar.google.com/calendar/ical/a/public/basic.ics', 'https://evil.com/calendar/ical/a/public/basic.ics', 'https://calendar.google.com.evil.com/calendar/ical/a/public/basic.ics', 'https://calendar.google.com/calendar/ical/a/public/basic.ics?x=1', 'file:///etc/passwd', 'http://169.254.169.254/']) assert(!URL_OK.test(normUrl(bad)), bad);
// enlace de videollamada: Meet de Google, Zoom en la descripción; nunca hosts arbitrarios
const mk = extra => ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:m', 'DTSTART:20261218T150000Z', 'DTEND:20261218T160000Z', 'SUMMARY:Reu', ...extra, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), meet = extra => parse(mk(extra), '2026-12-18', '2026-12-18', 'UTC')[0].meet;
assert.equal(meet(['X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij']), 'https://meet.google.com/abc-defg-hij');
assert.equal(meet(['DESCRIPTION:Entra https://us02web.zoom.us/j/123456?pwd=x ahora']), 'https://us02web.zoom.us/j/123456?pwd=x');
assert.equal(meet(['LOCATION:https://evil.example/meet.google.com/abc', 'DESCRIPTION:javascript:alert(1)']), '');
assert.equal(meet(['X-GOOGLE-CONFERENCE:http://meet.google.com/abc-defg-hij']), '');   // solo https
assert.equal(meet([]), '');
console.log('ical OK');
// Outlook e iCloud también; nada fuera de esos servidores
for (const ok of ['https://outlook.office365.com/owa/calendar/abc123@empresa.com/def456/calendar.ics', 'https://outlook.live.com/owa/calendar/abc/def/reachcalendar.ics', 'https://p42-caldav.icloud.com/published/2/AbCd_123-xyz']) assert(URL_OK.test(normUrl(ok)), ok);
assert(URL_OK.test(normUrl('webcal://p42-caldav.icloud.com/published/2/AbCd_123')));
for (const no of ['https://outlook.office365.com.evil.com/owa/calendar/a/b/calendar.ics', 'https://evil.com/owa/calendar/a/b/calendar.ics', 'https://p42-caldav.icloud.com.evil.com/published/2/x', 'http://169.254.169.254/published/2/x', 'https://outlook.live.com/owa/calendar/a/b/c/calendar.ics']) assert(!URL_OK.test(normUrl(no)), no);
console.log('ical extra ok');

