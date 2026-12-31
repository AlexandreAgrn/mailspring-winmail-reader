import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { AttachmentStore, File } from 'mailspring-exports';
import { Meeting, meetingToIcs } from './meeting';
import { TnefFile, decodeTnef } from './tnef';

// Unpacks winmail.dat files and writes what they hold next to Mailspring's own attachments, so
// that opening, saving, previewing and dragging work exactly as for any other attachment.
//
// Mailspring stores an attachment in files/<2 letters of its id>/<next 2>/<id>/<name>. Ids made
// here start with "tnef-", so everything lives in files/tn/ef/tnef-*, which nothing else uses.

const ID_PREFIX = 'tnef-';
const OWN_FOLDER = /^tnef-[0-9a-f]{20}-\d+$/;
const MAX_INPUT = 100 * 1024 * 1024;
const MAX_NAME_BYTES = 180;
const KEEP_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

export interface Extraction {
  files: any[];
  calendarFile: any | null;
  meeting: Meeting | null;
  text: string;
  truncated: boolean;
}

export function isWinmail(file: any): boolean {
  const type = (file.contentType || '').toLowerCase();
  if (/^application\/(vnd\.)?ms-tnef\b/.test(type)) return true;
  return /^(winmail|win)\s*(\(\d+\)|-\d+|_\d+)?\.dat$/i.test((file.filename || '').trim());
}

// File systems limit names to 255 bytes, and Mailspring adds ".png" for previews.
export function shortenName(name: string): string {
  if (Buffer.byteLength(name) <= MAX_NAME_BYTES) return name;
  const ext = path.extname(name).slice(0, 20);
  let stem = Array.from(name.slice(0, name.length - path.extname(name).length));
  while (stem.length && Buffer.byteLength(stem.join('') + ext) > MAX_NAME_BYTES) {
    stem = stem.slice(0, -1);
  }
  return stem.join('') + ext;
}

async function writeOnce(target: string, data: Uint8Array) {
  const existing = await fs.promises.stat(target).catch(() => null);
  if (existing && existing.size === data.length) {
    // Still in use: keep it from the clean-up.
    const now = new Date();
    await fs.promises.utimes(path.dirname(target), now, now).catch(() => {});
    return;
  }
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  // Several windows can show the same message: never leave a half-written file in place.
  const partial = `${target}.${process.pid}.part`;
  await fs.promises.writeFile(partial, data, { mode: 0o600 });
  await fs.promises.rename(partial, target);
}

async function extract(file: any): Promise<Extraction> {
  const source = await AttachmentStore.resolvePathForFile(file);
  const { size } = await fs.promises.stat(source);
  if (size > MAX_INPUT) throw new Error('File too large');
  const content = decodeTnef(await fs.promises.readFile(source));

  const hash = createHash('sha256').update(String(file.id)).digest('hex').slice(0, 20);
  const store = async (entry: TnefFile, index: number) => {
    const extracted = new File({
      id: `${ID_PREFIX}${hash}-${index}`,
      accountId: file.accountId,
      filename: shortenName(entry.name),
      contentType: entry.contentType,
      size: entry.data.length,
      messageId: file.messageId,
    });
    await writeOnce(AttachmentStore.pathForFile(extracted), entry.data);
    return extracted;
  };

  const files = [];
  for (const entry of content.files) files.push(await store(entry, files.length));

  let calendarFile = null;
  const ics = content.meeting ? meetingToIcs(content.meeting, content.text) : null;
  if (ics) {
    calendarFile = await store(
      { name: 'invite.ics', contentType: 'text/calendar', data: new TextEncoder().encode(ics) },
      files.length
    );
  }
  return {
    files,
    calendarFile,
    meeting: content.meeting,
    text: content.text,
    truncated: content.truncated,
  };
}

const MAX_CACHED = 50;
const cache = new Map<string, Promise<Extraction>>();

/** Unpacks a winmail.dat once per window. A failure is not remembered, so it can be retried. */
export function extractionFor(file: any): Promise<Extraction> {
  const cached = cache.get(file.id);
  if (cached) return cached;
  const pending = extract(file);
  cache.set(file.id, pending);
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
  pending.catch(() => cache.delete(file.id));
  return pending;
}

export function clearExtractions() {
  cache.clear();
}

/** Deletes files unpacked long ago. They are unpacked again if their message is opened. */
export async function cleanUp(now = Date.now()) {
  const folder = path.join(AppEnv.getConfigDirPath(), 'files', 'tn', 'ef');
  const names = await fs.promises.readdir(folder).catch(() => [] as string[]);
  for (const name of names) {
    if (!OWN_FOLDER.test(name)) continue;
    const target = path.join(folder, name);
    try {
      const { mtimeMs } = await fs.promises.lstat(target);
      if (now - mtimeMs > KEEP_DAYS * DAY) await fs.promises.rm(target, { recursive: true });
    } catch (err) {
      console.warn(`Winmail Reader could not delete ${name}`, err);
    }
  }
}
