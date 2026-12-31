"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PropertyBag = void 0;
exports.decodeBytes = decodeBytes;
exports.decodeString = decodeString;
exports.guidString = guidString;
exports.filetime = filetime;
const reader_1 = require("./reader");
const MULTIPLE = 0x1000;
const MAX_VALUES = 100000;
const PT = {
    SHORT: 0x02,
    LONG: 0x03,
    FLOAT: 0x04,
    DOUBLE: 0x05,
    CURRENCY: 0x06,
    APPTIME: 0x07,
    ERROR: 0x0a,
    BOOLEAN: 0x0b,
    OBJECT: 0x0d,
    INT64: 0x14,
    STRING8: 0x1e,
    UNICODE: 0x1f,
    SYSTIME: 0x40,
    CLSID: 0x48,
    BINARY: 0x102,
};
const CODEPAGES = {
    874: 'windows-874',
    932: 'shift_jis',
    936: 'gbk',
    949: 'euc-kr',
    950: 'big5',
    1200: 'utf-16le',
    1361: 'euc-kr',
    10000: 'macintosh',
    20127: 'windows-1252',
    20866: 'koi8-r',
    20932: 'euc-jp',
    21866: 'koi8-u',
    28605: 'iso-8859-15',
    50220: 'iso-2022-jp',
    50221: 'iso-2022-jp',
    50222: 'iso-2022-jp',
    51932: 'euc-jp',
    51949: 'euc-kr',
    52936: 'gb18030',
    54936: 'gb18030',
    65001: 'utf-8',
};
function decodeBytes(bytes, codepage) {
    let label = CODEPAGES[codepage];
    if (!label && codepage >= 1250 && codepage <= 1258)
        label = `windows-${codepage}`;
    if (!label && codepage >= 28591 && codepage <= 28600)
        label = `iso-8859-${codepage - 28590}`;
    try {
        return new TextDecoder(label || 'windows-1252').decode(bytes);
    }
    catch (err) {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}
/** Text up to its terminator. */
function decodeString(bytes, codepage) {
    const text = decodeBytes(bytes, codepage);
    const end = text.indexOf('\0');
    return end < 0 ? text : text.slice(0, end);
}
function guidString(bytes) {
    const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'));
    return [
        h.slice(0, 4).reverse().join(''),
        h.slice(4, 6).reverse().join(''),
        h.slice(6, 8).reverse().join(''),
        h.slice(8, 10).join(''),
        h.slice(10, 16).join(''),
    ].join('-');
}
// 100 ns ticks since 1601.
function filetime(low, high) {
    const ms = (high * 4294967296 + low) / 10000 - 11644473600000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
}
function readValue(r, type, codepage) {
    switch (type) {
        case PT.SHORT: {
            const v = r.u16();
            r.skip(2);
            return v;
        }
        case PT.BOOLEAN: {
            const v = r.u16();
            r.skip(2);
            return v !== 0;
        }
        case PT.LONG:
        case PT.ERROR:
            return r.i32();
        case PT.FLOAT:
            r.skip(4);
            return null;
        case PT.DOUBLE:
        case PT.CURRENCY:
        case PT.APPTIME:
            r.skip(8);
            return null;
        case PT.INT64: {
            const low = r.u32();
            return (BigInt(r.u32()) << BigInt(32)) | BigInt(low);
        }
        case PT.SYSTIME: {
            const low = r.u32();
            return filetime(low, r.u32());
        }
        case PT.CLSID:
            return guidString(r.take(16));
        case PT.STRING8:
        case PT.UNICODE:
        case PT.OBJECT:
        case PT.BINARY: {
            const length = r.u32();
            const bytes = r.take(length);
            r.align(length);
            if (type === PT.STRING8)
                return decodeString(bytes, codepage);
            if (type === PT.UNICODE)
                return decodeString(bytes, 1200);
            return bytes;
        }
        default:
            throw new Error(`Unknown property type 0x${type.toString(16)}`);
    }
}
const COUNTED = [PT.STRING8, PT.UNICODE, PT.OBJECT, PT.BINARY];
class PropertyBag {
    constructor(properties = []) {
        this.properties = properties;
    }
    static read(bytes, codepage) {
        const r = new reader_1.Reader(bytes);
        const bag = new PropertyBag();
        try {
            const count = r.u32();
            for (let i = 0; i < count && r.remaining > 0; i++) {
                const rawType = r.u16();
                const id = r.u16();
                let named = null;
                if (id >= 0x8000) {
                    const guid = guidString(r.take(16));
                    if (r.u32() === 0) {
                        named = { guid, key: r.u32() };
                    }
                    else {
                        const length = r.u32();
                        named = { guid, key: decodeString(r.take(length), 1200) };
                        r.align(length);
                    }
                }
                const type = rawType & ~MULTIPLE;
                const counted = (rawType & MULTIPLE) !== 0 || COUNTED.includes(type);
                const n = counted ? r.u32() : 1;
                if (n > MAX_VALUES)
                    throw new Error(`${n} values`);
                const values = [];
                for (let j = 0; j < n; j++)
                    values.push(readValue(r, type, codepage));
                bag.properties.push({ id, type, named, values });
            }
        }
        catch (err) {
            // Keep what was read: the interesting properties usually come first.
        }
        return bag;
    }
    value(match) {
        const found = this.properties.find((p) => match(p) && p.values.length > 0);
        return found ? found.values[0] : null;
    }
    get(id) {
        return this.value((p) => p.id === id && !p.named);
    }
    getNamed(guid, key) {
        return this.value((p) => !!p.named && p.named.key === key && p.named.guid === guid);
    }
    text(id) {
        const v = this.get(id);
        return typeof v === 'string' ? v : '';
    }
    bytes(id) {
        const v = this.get(id);
        return v instanceof Uint8Array ? v : null;
    }
}
exports.PropertyBag = PropertyBag;
