"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isWinmail = isWinmail;
exports.shortenName = shortenName;
exports.extractionFor = extractionFor;
exports.clearExtractions = clearExtractions;
exports.cleanUp = cleanUp;
const crypto_1 = require("crypto");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const mailspring_exports_1 = require("mailspring-exports");
const meeting_1 = require("./meeting");
const tnef_1 = require("./tnef");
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
function isWinmail(file) {
    const type = (file.contentType || '').toLowerCase();
    if (/^application\/(vnd\.)?ms-tnef\b/.test(type))
        return true;
    return /^(winmail|win)\s*(\(\d+\)|-\d+|_\d+)?\.dat$/i.test((file.filename || '').trim());
}
// File systems limit names to 255 bytes, and Mailspring adds ".png" for previews.
function shortenName(name) {
    if (Buffer.byteLength(name) <= MAX_NAME_BYTES)
        return name;
    const ext = path_1.default.extname(name).slice(0, 20);
    let stem = Array.from(name.slice(0, name.length - path_1.default.extname(name).length));
    while (stem.length && Buffer.byteLength(stem.join('') + ext) > MAX_NAME_BYTES) {
        stem = stem.slice(0, -1);
    }
    return stem.join('') + ext;
}
async function writeOnce(target, data) {
    const existing = await fs_1.default.promises.stat(target).catch(() => null);
    if (existing && existing.size === data.length) {
        // Still in use: keep it from the clean-up.
        const now = new Date();
        await fs_1.default.promises.utimes(path_1.default.dirname(target), now, now).catch(() => { });
        return;
    }
    await fs_1.default.promises.mkdir(path_1.default.dirname(target), { recursive: true });
    // Several windows can show the same message: never leave a half-written file in place.
    const partial = `${target}.${process.pid}.part`;
    await fs_1.default.promises.writeFile(partial, data, { mode: 0o600 });
    await fs_1.default.promises.rename(partial, target);
}
async function extract(file) {
    const source = await mailspring_exports_1.AttachmentStore.resolvePathForFile(file);
    const { size } = await fs_1.default.promises.stat(source);
    if (size > MAX_INPUT)
        throw new Error('File too large');
    const content = (0, tnef_1.decodeTnef)(await fs_1.default.promises.readFile(source));
    const hash = (0, crypto_1.createHash)('sha256').update(String(file.id)).digest('hex').slice(0, 20);
    const store = async (entry, index) => {
        const extracted = new mailspring_exports_1.File({
            id: `${ID_PREFIX}${hash}-${index}`,
            accountId: file.accountId,
            filename: shortenName(entry.name),
            contentType: entry.contentType,
            size: entry.data.length,
            messageId: file.messageId,
        });
        await writeOnce(mailspring_exports_1.AttachmentStore.pathForFile(extracted), entry.data);
        return extracted;
    };
    const files = [];
    for (const entry of content.files)
        files.push(await store(entry, files.length));
    let calendarFile = null;
    const ics = content.meeting ? (0, meeting_1.meetingToIcs)(content.meeting, content.text) : null;
    if (ics) {
        calendarFile = await store({ name: 'invite.ics', contentType: 'text/calendar', data: new TextEncoder().encode(ics) }, files.length);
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
const cache = new Map();
/** Unpacks a winmail.dat once per window. A failure is not remembered, so it can be retried. */
function extractionFor(file) {
    const cached = cache.get(file.id);
    if (cached)
        return cached;
    const pending = extract(file);
    cache.set(file.id, pending);
    if (cache.size > MAX_CACHED)
        cache.delete(cache.keys().next().value);
    pending.catch(() => cache.delete(file.id));
    return pending;
}
function clearExtractions() {
    cache.clear();
}
/** Deletes files unpacked long ago. They are unpacked again if their message is opened. */
async function cleanUp(now = Date.now()) {
    const folder = path_1.default.join(AppEnv.getConfigDirPath(), 'files', 'tn', 'ef');
    const names = await fs_1.default.promises.readdir(folder).catch(() => []);
    for (const name of names) {
        if (!OWN_FOLDER.test(name))
            continue;
        const target = path_1.default.join(folder, name);
        try {
            const { mtimeMs } = await fs_1.default.promises.lstat(target);
            if (now - mtimeMs > KEEP_DAYS * DAY)
                await fs_1.default.promises.rm(target, { recursive: true });
        }
        catch (err) {
            console.warn(`Winmail Reader could not delete ${name}`, err);
        }
    }
}
