"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decompressRtf = decompressRtf;
exports.rtfToText = rtfToText;
exports.tidy = tidy;
const mapi_1 = require("./mapi");
const reader_1 = require("./reader");
// Outlook stores the text of a message as compressed RTF ([MS-OXRTFCP]).
const DICTIONARY = '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern ' +
    '\\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0\\blue0' +
    '\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx';
const COMPRESSED = 0x75465a4c;
const UNCOMPRESSED = 0x414c454d;
const MAX_RTF = 20 * 1024 * 1024;
function decompressRtf(data) {
    const r = new reader_1.Reader(data);
    r.u32();
    const rawSize = r.u32();
    const kind = r.u32();
    r.u32();
    if (rawSize > MAX_RTF)
        throw new Error('RTF too large');
    if (kind === UNCOMPRESSED)
        return r.take(Math.min(rawSize, r.remaining));
    if (kind !== COMPRESSED)
        throw new Error('Not compressed RTF');
    const window = new Uint8Array(4096);
    for (let i = 0; i < DICTIONARY.length; i++)
        window[i] = DICTIONARY.charCodeAt(i);
    let write = DICTIONARY.length;
    const out = new Uint8Array(rawSize);
    let size = 0;
    const emit = (byte) => {
        out[size++] = byte;
        window[write] = byte;
        write = (write + 1) % 4096;
    };
    while (size < rawSize && r.remaining > 0) {
        const control = r.u8();
        for (let bit = 0; bit < 8 && size < rawSize; bit++) {
            if (!(control & (1 << bit))) {
                if (!r.remaining)
                    return out.subarray(0, size);
                emit(r.u8());
                continue;
            }
            if (r.remaining < 2)
                return out.subarray(0, size);
            const reference = (r.u8() << 8) | r.u8();
            const offset = reference >> 4;
            if (offset === write)
                return out.subarray(0, size);
            for (let i = 0; i < (reference & 15) + 2 && size < rawSize; i++) {
                emit(window[(offset + i) % 4096]);
            }
        }
    }
    return out.subarray(0, size);
}
// Groups that hold tables and settings, not text.
const SKIPPED = new Set(('fonttbl colortbl stylesheet info pict object themedata colorschememapping latentstyles ' +
    'datastore listtable listoverridetable rsidtbl generator xmlnstbl filetbl revtbl ' +
    'header footer headerl headerr footerl footerr fldinst').split(' '));
const CHARACTERS = {
    par: '\n',
    line: '\n',
    sect: '\n',
    page: '\n',
    row: '\n',
    cell: '\t',
    tab: '\t',
    emdash: '\u2014',
    endash: '\u2013',
    bullet: '\u2022',
    lquote: '\u2018',
    rquote: '\u2019',
    ldblquote: '\u201c',
    rdblquote: '\u201d',
};
/** The readable text of an RTF document. Also handles HTML wrapped in RTF (\fromhtml). */
function rtfToText(rtf) {
    const source = (0, mapi_1.decodeBytes)(rtf, 1252);
    // In wrapped HTML, \htmlrtf ... \htmlrtf0 encloses RTF that repeats the markup, and
    // {\*\htmltag} groups hold the tags themselves.
    const wrapped = /\\fromhtml1/.test(source.slice(0, 2000));
    let codepage = 1252;
    let out = '';
    let pending = [];
    let skipAfterUnicode = 0;
    let state = { skip: false, muted: false, uc: 1 };
    const stack = [];
    const flush = () => {
        if (pending.length)
            out += (0, mapi_1.decodeBytes)(Uint8Array.from(pending), codepage);
        pending = [];
    };
    const write = (text) => {
        if (state.skip || state.muted)
            return;
        flush();
        out += text;
    };
    const token = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi;
    let m;
    while ((m = token.exec(source))) {
        const [, word, argument, hex, symbol, brace, text] = m;
        if (brace === '{') {
            stack.push({ ...state });
        }
        else if (brace === '}') {
            flush();
            state = stack.pop() || { skip: false, muted: false, uc: 1 };
            skipAfterUnicode = 0;
        }
        else if (hex) {
            if (skipAfterUnicode > 0)
                skipAfterUnicode--;
            else if (!state.skip && !state.muted)
                pending.push(parseInt(hex, 16));
        }
        else if (symbol) {
            if (symbol === '*') {
                // Optional group: unknown ones are to be ignored, and none holds text we want.
                state.skip = true;
            }
            else if (symbol === '~')
                write('\u00a0');
            else if (symbol === '_')
                write('-');
            else if ('\\{}'.includes(symbol))
                write(symbol);
            else if (symbol === '\n' || symbol === '\r')
                write('\n');
        }
        else if (word) {
            const w = word.toLowerCase();
            if (w === 'ansicpg')
                codepage = Number(argument) || 1252;
            else if (w === 'uc')
                state.uc = Number(argument) || 0;
            else if (w === 'u' && argument) {
                const n = Number(argument);
                write(String.fromCharCode(n < 0 ? n + 65536 : n));
                skipAfterUnicode = state.uc;
            }
            else if (w === 'htmlrtf')
                state.muted = wrapped && argument !== '0';
            else if (SKIPPED.has(w))
                state.skip = true;
            else if (w === 'bin')
                token.lastIndex += Math.max(0, Number(argument) || 0);
            else if (CHARACTERS[w])
                write(CHARACTERS[w]);
        }
        else if (text) {
            const kept = skipAfterUnicode > 0 ? text.slice(skipAfterUnicode) : text;
            skipAfterUnicode = Math.max(0, skipAfterUnicode - text.length);
            write(kept);
        }
    }
    flush();
    return tidy(out);
}
function tidy(text) {
    return text
        .replace(/\0/g, '')
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
