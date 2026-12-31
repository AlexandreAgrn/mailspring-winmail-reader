const test = require('node:test');
const assert = require('node:assert');
const { decodeTnef, isTnef, baseName, htmlToText } = require('../lib/tnef');
const { meetingToIcs } = require('../lib/meeting');
const { decompressRtf, rtfToText } = require('../lib/rtf');
const { tnef, storedRtf, u32 } = require('./tnef-builder');

const APPOINTMENT = '00062002-0000-0000-c000-000000000046';
const MEETING = '6ed8da90-450b-101b-98da-00aa003f1305';
const PDF = Buffer.from('%PDF-1.4 demo');
const text = (file) => Buffer.from(file.data).toString();

test('files come out with their long names, types and bytes', () => {
  const { files, truncated } = decodeTnef(
    tnef({
      attachments: [
        { title: 'RAPPOR~1.PDF', data: PDF, props: [[0x3707, 'text', 'Rapport été 2026.pdf'], [0x370e, 'text', 'application/pdf']] },
        { title: 'notes.txt', data: Buffer.from('hello') },
      ],
    })
  );
  assert.deepStrictEqual(files.map((f) => f.name), ['Rapport été 2026.pdf', 'notes.txt']);
  assert.strictEqual(files[0].contentType, 'application/pdf');
  assert.deepStrictEqual(Buffer.from(files[0].data), PDF);
  assert.strictEqual(text(files[1]), 'hello');
  assert.strictEqual(truncated, false);
});

test('names use the code page of the message', () => {
  const name = Buffer.from([0x8c, 0xa9, 0x90, 0xcf, 0x2e, 0x74, 0x78, 0x74, 0]); // 見積.txt
  const { files } = decodeTnef(tnef({ codepage: 932, attachments: [{ title: name, data: PDF }] }));
  assert.strictEqual(files[0].name, '見積.txt');
});

test('names cannot leave their folder', () => {
  const names = ['..\\..\\evil.exe', '../../etc/passwd', 'C:\\Temp\\a.doc', '..', 'a\u0000b.txt'];
  assert.deepStrictEqual(names.map(baseName), ['evil.exe', 'passwd', 'a.doc', '', 'ab.txt']);
  const { files } = decodeTnef(
    tnef({ attachments: [{ data: PDF, props: [[0x3707, 'text', '../../../x.pdf']] }, { title: '..', data: PDF }] })
  );
  assert.deepStrictEqual(files.map((f) => f.name), ['x.pdf', 'attachment-2.pdf']);
});

test('files with the same name are told apart', () => {
  const same = { title: 'a.txt', data: PDF };
  const { files } = decodeTnef(tnef({ attachments: [same, same, { ...same, title: 'A.TXT' }] }));
  assert.deepStrictEqual(files.map((f) => f.name), ['a.txt', 'a (1).txt', 'A (2).TXT']);
});

test('data stored as a property', () => {
  const { files } = decodeTnef(
    tnef({ attachments: [{ props: [[0x3701, 'binary', PDF], [0x3707, 'text', 'b.pdf']] }] })
  );
  assert.deepStrictEqual(Buffer.from(files[0].data), PDF);
});

test('an attached message gives its files and its text', () => {
  const inner = tnef({
    props: [[0x0037, 'text', 'Budget 1/2'], [0x1000, 'text', 'Inner text']],
    attachments: [{ title: 'inner.pdf', data: PDF }],
  });
  const embedded = Buffer.concat([Buffer.alloc(16, 7), inner]);
  const { files } = decodeTnef(
    tnef({
      attachments: [
        { title: 'inner.pdf', data: PDF },
        { title: 'Budget', props: [[0x3705, 'long', 5], [0x3701, 'object', embedded]] },
      ],
    })
  );
  assert.deepStrictEqual(files.map((f) => f.name), ['inner.pdf', 'Budget 1-2.txt', 'inner (1).pdf']);
  assert.strictEqual(text(files[1]), 'Inner text');
});

test('messages nested without end are given up on', () => {
  let data = tnef({ attachments: [{ title: 'core.pdf', data: PDF }] });
  for (let i = 0; i < 30; i++) data = tnef({ attachments: [{ title: 'winmail.dat', data }] });
  const { files } = decodeTnef(data);
  assert.strictEqual(files.length, 1);
  assert.strictEqual(files[0].name, 'winmail.dat');
});

test('text: plain, then HTML, then RTF', () => {
  const html = Buffer.from('<html><style>p{}</style><p>Bonjour &amp; <b>merci</b></p><p>\u00c0 bient\u00f4t</p></html>');
  const rtf = storedRtf('{\\rtf1\\ansi\\ansicpg1252 From RTF\\par caf\\\'e9}');
  const plain = [0x1000, 'text', 'Plain'];
  const asHtml = [[0x1013, 'binary', html], [0x3fde, 'long', 65001]];
  assert.strictEqual(decodeTnef(tnef({ props: [...asHtml, plain] })).text, 'Plain');
  assert.strictEqual(decodeTnef(tnef({ props: [[0x1009, 'binary', rtf], ...asHtml] })).text, 'Bonjour & merci\n\u00c0 bient\u00f4t');
  assert.strictEqual(decodeTnef(tnef({ props: [[0x1009, 'binary', rtf]] })).text, 'From RTF\ncaf\u00e9');
});

test('compressed RTF, with the example of the specification', () => {
  const data = Buffer.from(
    '2d0000002b0000004c5a4675f1c5c7a703000a007263706731323542320af32068656c090020627705b06c647d0a800fa0',
    'hex'
  );
  assert.strictEqual(Buffer.from(decompressRtf(data)).toString('latin1'), '{\\rtf1\\ansi\\ansicpg1252\\pard hello world}\r\n');
  assert.strictEqual(rtfToText(decompressRtf(data)), 'hello world');
});

test('RTF: tables, Unicode and wrapped HTML', () => {
  const rtf = (s) => rtfToText(Buffer.from(s, 'latin1'));
  assert.strictEqual(rtf('{\\rtf1{\\fonttbl{\\f0 Arial;}}{\\*\\generator Word;}A\\tab B\\par \\u8364?5}'), 'A\tB\n\u20ac5');
  assert.strictEqual(
    rtf('{\\rtf1\\ansi\\fromhtml1 {\\*\\htmltag64 <p>}\\htmlrtf {\\htmlrtf0 Hello\\htmlrtf\\par}\\htmlrtf0 {\\*\\htmltag72 </p>}}'),
    'Hello'
  );
  assert.strictEqual(rtf('}}}{\\rtf1 x'), 'x');
});

const start = new Date('2026-03-05T09:30:00Z');
const end = new Date('2026-03-05T10:15:00Z');
const invitation = (extra = [], messageClass = 'IPM.Schedule.Meeting.Request') =>
  tnef({
    messageClass,
    props: [
      [0x0037, 'text', 'Budget; Q2, review'],
      [0x0042, 'text', 'Nadia Klein'],
      [0x5d02, 'text', 'nadia@client.example'],
      [[APPOINTMENT, 0x820d], 'time', start],
      [[APPOINTMENT, 0x820e], 'time', end],
      [[APPOINTMENT, 0x8208], 'text', 'Room 4'],
      [[MEETING, 0x3], 'binary', Buffer.from('040000008200e00074c5b7101a82e008', 'hex')],
      [[APPOINTMENT, 'Keywords'], 'multiText', ['a', 'bcd']],
      ...extra,
    ],
  });

test('meeting invitations', () => {
  const { meeting } = decodeTnef(invitation());
  assert.deepStrictEqual(meeting, {
    kind: 'request',
    title: 'Budget; Q2, review',
    start,
    end,
    allDay: false,
    location: 'Room 4',
    organizer: { name: 'Nadia Klein', email: 'nadia@client.example' },
    recurring: false,
    uid: '040000008200E00074C5B7101A82E008',
  });
  const ics = meetingToIcs(meeting, 'Line 1\nLine 2');
  for (const line of [
    'METHOD:PUBLISH',
    'UID:040000008200E00074C5B7101A82E008',
    'DTSTART:20260305T093000Z',
    'DTEND:20260305T101500Z',
    'SUMMARY:Budget\\; Q2\\, review',
    'LOCATION:Room 4',
    'DESCRIPTION:Line 1\\nLine 2',
    'ORGANIZER;CN="Nadia Klein":mailto:nadia@client.example',
  ]) {
    assert.ok(ics.split('\r\n').includes(line), line);
  }
});

test('long calendar lines are folded, also in Japanese', () => {
  const { meeting } = decodeTnef(invitation());
  const ics = meetingToIcs({ ...meeting, title: '会議'.repeat(60) }, 'x'.repeat(300));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(ics.replace(/\r\n /g, '').includes(`SUMMARY:${'会議'.repeat(60)}`));
});

test('a field cannot add lines to the calendar file', () => {
  const { meeting } = decodeTnef(invitation());
  const ics = meetingToIcs(
    { ...meeting, title: 'a\r\nATTACH:file:///etc/passwd', uid: 'u\r\nX:1', organizer: { name: 'n"\r\nX:2', email: 'a@b.example' } },
    ''
  );
  assert.ok(!/^(ATTACH|X):?/m.test(ics), ics);
});

test('cancellations, replies and repeated meetings', () => {
  const cancelled = decodeTnef(invitation([], 'IPM.Schedule.Meeting.Canceled')).meeting;
  assert.strictEqual(cancelled.kind, 'cancelled');
  assert.strictEqual(meetingToIcs(cancelled, ''), null);
  assert.strictEqual(decodeTnef(invitation([], 'IPM.Schedule.Meeting.Resp.Pos')).meeting.kind, 'response');
  assert.ok(decodeTnef(invitation([[[APPOINTMENT, 0x8223], 'bool', true]])).meeting.recurring);
  assert.strictEqual(decodeTnef(invitation([], 'IPM.Note')).meeting, null);
});

test('damaged files never hang nor throw anything but an error', () => {
  assert.throws(() => decodeTnef(Buffer.from('nothing to see')), /Not a TNEF/);
  assert.throws(() => decodeTnef(Buffer.alloc(0)), /Not a TNEF/);
  assert.ok(!isTnef(Buffer.alloc(3)));

  const good = invitation([[0x1009, 'binary', storedRtf('{\\rtf1 x}')]]);
  const whole = Buffer.concat([good, tnef({ attachments: [{ title: 'a.pdf', data: PDF }] }).subarray(6)]);
  for (let cut = 6; cut < whole.length; cut += 3) decodeTnef(whole.subarray(0, cut));
  // Pseudo-random damage, the same at every run.
  let seed = 42;
  const next = (n) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff), seed % n);
  for (let i = 0; i < 3000; i++) {
    const copy = Buffer.from(whole);
    for (let j = 0; j < 4; j++) copy[6 + next(copy.length - 6)] = next(256);
    decodeTnef(copy);
  }
});

test('what follows the last block is ignored', () => {
  const data = tnef({ attachments: [{ title: 'a.pdf', data: PDF }], tail: Buffer.from('\r\n\r\n-- footer') });
  const { files, truncated } = decodeTnef(data);
  assert.strictEqual(files.length, 1);
  assert.strictEqual(truncated, false);
  assert.ok(decodeTnef(Buffer.concat([data.subarray(0, 60), u32(9)])).truncated);
});

test('HTML to text', () => {
  assert.strictEqual(htmlToText('<title>x</title><p>a<br>b</p>\n<div>&lt;c&gt; &#233;</div>'), 'a\nb\n<c> \u00e9');
});
