import { PropertyBag } from './mapi';

// Meeting invitations sent as winmail.dat: the date and place are only in the MAPI properties.
// Properties: [MS-OXOCAL].

export interface Meeting {
  kind: 'request' | 'cancelled' | 'response';
  title: string;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  location: string;
  organizer: { name: string; email: string } | null;
  // Only the first date is known: the repetition itself is not decoded.
  recurring: boolean;
  uid: string;
}

const APPOINTMENT = '00062002-0000-0000-c000-000000000046';
const MEETING = '6ed8da90-450b-101b-98da-00aa003f1305';

const PR_START_DATE = 0x0060;
const PR_END_DATE = 0x0061;
const PR_SENT_REPRESENTING_NAME = 0x0042;
const PR_SENT_REPRESENTING_EMAIL = 0x0065;
const PR_SENT_REPRESENTING_SMTP = 0x5d02;
const PR_SENDER_NAME = 0x0c1a;
const PR_SENDER_EMAIL = 0x0c1f;
const PR_SENDER_SMTP = 0x5d01;

function kindOf(messageClass: string): Meeting['kind'] | null {
  const c = messageClass.toLowerCase();
  if (/^ipm\.schedule\.meeting\.request|schedule\.mtgreq|^ipm\.appointment/.test(c)) return 'request';
  if (/^ipm\.schedule\.meeting\.canceled|schedule\.mtgcncl/.test(c)) return 'cancelled';
  if (/^ipm\.schedule\.meeting\.resp|schedule\.mtgresp/.test(c)) return 'response';
  return null;
}

const asDate = (v: unknown) => (v instanceof Date ? v : null);
const asEmail = (v: string) => (/^[^\s@]+@[^\s@]+$/.test(v) ? v : '');

// Invitations made outside Outlook carry their own identifier inside Outlook's.
function uidFrom(id: unknown): string {
  if (!(id instanceof Uint8Array) || !id.length) return '';
  const ascii = String.fromCharCode(...id.subarray(0, 2000));
  const at = ascii.indexOf('vCal-Uid');
  if (at >= 0) return ascii.slice(at + 12).split('\0')[0];
  return Array.from(id, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function readMeeting(props: PropertyBag, messageClass: string, subject: string): Meeting | null {
  const kind = kindOf(messageClass);
  if (!kind) return null;
  const location = props.getNamed(APPOINTMENT, 0x8208);
  const name = props.text(PR_SENT_REPRESENTING_NAME) || props.text(PR_SENDER_NAME);
  const email =
    [PR_SENT_REPRESENTING_SMTP, PR_SENT_REPRESENTING_EMAIL, PR_SENDER_SMTP, PR_SENDER_EMAIL]
      .map((id) => asEmail(props.text(id)))
      .find(Boolean) || '';
  return {
    kind,
    title: subject,
    start: asDate(props.getNamed(APPOINTMENT, 0x820d)) || asDate(props.get(PR_START_DATE)),
    end: asDate(props.getNamed(APPOINTMENT, 0x820e)) || asDate(props.get(PR_END_DATE)),
    allDay: props.getNamed(APPOINTMENT, 0x8215) === true,
    location: typeof location === 'string' ? location.trim() : '',
    organizer: name || email ? { name, email } : null,
    recurring:
      props.getNamed(APPOINTMENT, 0x8223) === true || props.getNamed(MEETING, 0x5) === true,
    uid: uidFrom(props.getNamed(MEETING, 0x23)) || uidFrom(props.getNamed(MEETING, 0x3)),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const utcStamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
// All-day events run from local midnight to local midnight.
const localDay = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const escapeText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
// Values that are not free text: a line break in one would start a new line of the file.
// eslint-disable-next-line no-control-regex
const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, '');
const quoteParam = (s: string) => `"${oneLine(s).replace(/"/g, '')}"`;

// Lines are limited to 75 bytes; the rest continues after a space.
function fold(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const n = new TextEncoder().encode(char).length;
    if (size + n > (parts.length ? 74 : 75)) {
      parts.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += n;
  }
  return [...parts, current].join('\r\n ');
}

/** The meeting as an iCalendar file, or null when there is nothing to add to a calendar. */
export function meetingToIcs(meeting: Meeting, description: string): string | null {
  const { start, end } = meeting;
  if (meeting.kind !== 'request' || !start) return null;
  const until = end && end >= start ? end : start;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Winmail Reader for Mailspring//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${oneLine(meeting.uid) || `${utcStamp(start)}-${escapeText(meeting.title)}`}`,
    `DTSTAMP:${utcStamp(start)}`,
    ...(meeting.allDay
      ? [`DTSTART;VALUE=DATE:${localDay(start)}`, `DTEND;VALUE=DATE:${localDay(until)}`]
      : [`DTSTART:${utcStamp(start)}`, `DTEND:${utcStamp(until)}`]),
    `SUMMARY:${escapeText(meeting.title)}`,
  ];
  if (meeting.location) lines.push(`LOCATION:${escapeText(meeting.location)}`);
  if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
  if (meeting.organizer && meeting.organizer.email) {
    const { name, email } = meeting.organizer;
    lines.push(`ORGANIZER${name ? `;CN=${quoteParam(name)}` : ''}:mailto:${oneLine(email)}`);
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
