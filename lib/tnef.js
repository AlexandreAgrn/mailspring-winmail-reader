"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isTnef = isTnef;
exports.baseName = baseName;
exports.htmlToText = htmlToText;
exports.decodeTnef = decodeTnef;
const mapi_1 = require("./mapi");
const meeting_1 = require("./meeting");
const reader_1 = require("./reader");
const rtf_1 = require("./rtf");
const SIGNATURE = 0x223e9f78;
const LEVEL_MESSAGE = 1;
const LEVEL_ATTACHMENT = 2;
const MAX_DEPTH = 5;
const MAX_FILES = 500;
// The low half of an attribute's identifier. The high half is its type, and some writers get
// that one wrong.
const ATT = {
    SUBJECT: 0x8004,
    MESSAGE_CLASS: 0x8008,
    BODY: 0x800c,
    ATTACH_DATA: 0x800f,
    ATTACH_TITLE: 0x8010,
    ATTACH_REND_DATA: 0x9002,
    MSG_PROPS: 0x9003,
    ATTACHMENT: 0x9005,
    OEM_CODEPAGE: 0x9007,
};
const PR = {
    SUBJECT: 0x0037,
    MESSAGE_CLASS: 0x001a,
    BODY: 0x1000,
    RTF_COMPRESSED: 0x1009,
    BODY_HTML: 0x1013,
    INTERNET_CPID: 0x3fde,
    DISPLAY_NAME: 0x3001,
    ATTACH_DATA: 0x3701,
    ATTACH_FILENAME: 0x3704,
    ATTACH_METHOD: 0x3705,
    ATTACH_LONG_FILENAME: 0x3707,
    ATTACH_MIME_TAG: 0x370e,
};
const METHOD_EMBEDDED_MESSAGE = 5;
function isTnef(bytes) {
    return bytes.length > 6 && new reader_1.Reader(bytes).u32() === SIGNATURE;
}
// Extension for files whose name was lost, from their first bytes.
function guessExtension(data) {
    const head = Array.from(data.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
    if (head.startsWith('25504446'))
        return '.pdf';
    if (head.startsWith('89504e47'))
        return '.png';
    if (head.startsWith('ffd8ff'))
        return '.jpg';
    if (head.startsWith('47494638'))
        return '.gif';
    if (head.startsWith('504b0304'))
        return '.zip';
    if (head.startsWith('7b5c727466'))
        return '.rtf';
    return '.dat';
}
/** File name without folders: some senders leave a whole path, some do it on purpose. */
function baseName(name) {
    const last = name.split(/[\\/]/).pop() || '';
    // eslint-disable-next-line no-control-regex
    const clean = last.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    return clean === '.' || clean === '..' ? '' : clean;
}
function htmlToText(html) {
    const entities = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
    return (0, rtf_1.tidy)(html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, '')
        .replace(/\s+/g, ' ')
        .replace(/<br\b[^>]*>|<\/(p|div|li|tr|h[1-6]|blockquote|table)\s*>/gi, '\n')
        .replace(/<[^>]*>/g, '')
        .replace(/&#(x?)([0-9a-f]+);/gi, (whole, x, n) => {
        const code = parseInt(n, x ? 16 : 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
        .replace(/&([a-z]+);/gi, (whole, name) => entities[name.toLowerCase()] || whole)
        .replace(/\n +/g, '\n'));
}
function readText(props, attBody, codepage) {
    const plain = props.text(PR.BODY) || (attBody ? (0, mapi_1.decodeString)(attBody, codepage) : '');
    if (plain.trim())
        return (0, rtf_1.tidy)(plain);
    const html = props.get(PR.BODY_HTML);
    const cpid = props.get(PR.INTERNET_CPID);
    if (typeof html === 'string' && html.trim())
        return htmlToText(html);
    if (html instanceof Uint8Array && html.length) {
        return htmlToText((0, mapi_1.decodeBytes)(html, typeof cpid === 'number' ? cpid : codepage));
    }
    const rtf = props.bytes(PR.RTF_COMPRESSED);
    if (rtf) {
        try {
            return (0, rtf_1.rtfToText)((0, rtf_1.decompressRtf)(rtf));
        }
        catch (err) {
            return '';
        }
    }
    return '';
}
function uniqueName(name, taken) {
    let candidate = name;
    const dot = name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let i = 1; taken.has(candidate.toLowerCase()); i++)
        candidate = `${stem} (${i})${ext}`;
    taken.add(candidate.toLowerCase());
    return candidate;
}
function decode(bytes, depth, taken) {
    const r = new reader_1.Reader(bytes);
    if (bytes.length < 6 || r.u32() !== SIGNATURE)
        throw new Error('Not a TNEF file');
    r.u16();
    let codepage = 1252;
    let props = new mapi_1.PropertyBag();
    let attBody = null;
    let attSubject = null;
    let attClass = null;
    let truncated = false;
    const attachments = [];
    // Some files give the name or the data before the block that is meant to come first.
    let current = null;
    const open = () => {
        current = { title: '', data: null, props: new mapi_1.PropertyBag() };
        attachments.push(current);
        return current;
    };
    while (r.remaining >= 9) {
        const level = r.u8();
        // Bytes after the last block: some gateways add an empty line.
        if (level !== LEVEL_MESSAGE && level !== LEVEL_ATTACHMENT)
            break;
        const id = r.u32() & 0xffff;
        const length = r.u32();
        if (length > r.remaining) {
            truncated = true;
            break;
        }
        const data = r.take(length);
        if (r.remaining >= 2)
            r.u16();
        else
            truncated = true;
        if (level === LEVEL_MESSAGE) {
            if (id === ATT.OEM_CODEPAGE && length >= 4)
                codepage = new reader_1.Reader(data).u32() || 1252;
            else if (id === ATT.MSG_PROPS)
                props = mapi_1.PropertyBag.read(data, codepage);
            else if (id === ATT.BODY)
                attBody = data;
            else if (id === ATT.SUBJECT)
                attSubject = data;
            else if (id === ATT.MESSAGE_CLASS)
                attClass = data;
            continue;
        }
        if (attachments.length >= MAX_FILES)
            continue;
        if (id === ATT.ATTACH_REND_DATA) {
            // Opens an attachment, unless the one in progress got its parts early and has no props yet.
            if (!current || current.props.properties.length || current.data)
                open();
        }
        else if (id === ATT.ATTACH_TITLE) {
            const target = current && !current.title ? current : open();
            target.title = (0, mapi_1.decodeString)(data, codepage);
        }
        else if (id === ATT.ATTACH_DATA) {
            const target = current && !current.data ? current : open();
            target.data = data;
        }
        else if (id === ATT.ATTACHMENT) {
            const target = current && !current.props.properties.length ? current : open();
            target.props = mapi_1.PropertyBag.read(data, codepage);
        }
    }
    const files = [];
    const messageClass = props.text(PR.MESSAGE_CLASS) || (attClass ? (0, mapi_1.decodeString)(attClass, codepage) : '');
    const subject = props.text(PR.SUBJECT) || (attSubject ? (0, mapi_1.decodeString)(attSubject, codepage) : '');
    attachments.forEach((raw, index) => {
        const p = raw.props;
        const mapiData = p.bytes(PR.ATTACH_DATA);
        const contentType = p.text(PR.ATTACH_MIME_TAG);
        const name = baseName(p.text(PR.ATTACH_LONG_FILENAME)) ||
            baseName(raw.title) ||
            baseName(p.text(PR.ATTACH_FILENAME)) ||
            baseName(p.text(PR.DISPLAY_NAME));
        // A message attached to the message: a TNEF stream after a 16-byte interface identifier.
        // A winmail.dat forwarded inside another one is the same thing without the identifier.
        const inner = mapiData && mapiData.length > 22 ? mapiData.subarray(16) : null;
        const stream = [inner, mapiData, raw.data].find((d) => d && isTnef(d));
        if (stream && depth < MAX_DEPTH) {
            try {
                const nested = decode(stream, depth + 1, taken);
                const title = baseName(nested.subject.replace(/[\\/]/g, '-')) || name || `message-${index + 1}`;
                if (nested.text) {
                    files.push({
                        name: uniqueName(`${title}.txt`, taken),
                        contentType: 'text/plain',
                        data: new TextEncoder().encode(nested.text),
                    });
                }
                files.push(...nested.files);
                return;
            }
            catch (err) {
                // Fall through: keep it as a file.
            }
        }
        const isObject = p.get(PR.ATTACH_METHOD) === METHOD_EMBEDDED_MESSAGE;
        const data = raw.data && raw.data.length ? raw.data : mapiData && isObject ? inner : mapiData;
        if (!data || !data.length)
            return;
        files.push({
            name: uniqueName(name || `attachment-${index + 1}${guessExtension(data)}`, taken),
            contentType: contentType || 'application/octet-stream',
            data,
        });
    });
    return {
        subject,
        messageClass,
        text: readText(props, attBody, codepage),
        files: files.slice(0, MAX_FILES),
        meeting: (0, meeting_1.readMeeting)(props, messageClass, subject),
        truncated,
    };
}
function decodeTnef(bytes) {
    return decode(bytes, 0, new Set());
}
