// Writes TNEF files for the tests, so that no real message has to be published with them.

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const pad4 = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
const utf16 = (s) => Buffer.from(`${s}\0`, 'utf16le');

function guidBytes(guid) {
  const [a, b, c, d, e] = guid.split('-').map((h) => Buffer.from(h, 'hex'));
  return Buffer.concat([a.reverse(), b.reverse(), c.reverse(), d, e]);
}

function filetime(date) {
  const ticks = (BigInt(date.getTime()) + 11644473600000n) * 10000n;
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(ticks);
  return b;
}

const counted = (data) => Buffer.concat([u32(1), u32(data.length), pad4(data)]);
const VALUES = {
  long: [0x03, (v) => u32(v)],
  bool: [0x0b, (v) => u32(v ? 1 : 0)],
  time: [0x40, filetime],
  ansi: [0x1e, (v) => counted(Buffer.isBuffer(v) ? v : Buffer.from(`${v}\0`, 'latin1'))],
  text: [0x1f, (v) => counted(utf16(v))],
  binary: [0x102, counted],
  object: [0x0d, counted],
  multiText: [0x101f, (v) => Buffer.concat([u32(v.length), ...v.map((s) => { const b = utf16(s); return Buffer.concat([u32(b.length), pad4(b)]); })])],
};

/** props: [id or [guid, key], type, value][] */
function mapi(props) {
  const parts = [u32(props.length)];
  props.forEach(([id, type, value], i) => {
    const [code, encode] = VALUES[type];
    if (Array.isArray(id)) {
      const [guid, key] = id;
      parts.push(u16(code), u16(0x8000 + i), guidBytes(guid));
      if (typeof key === 'number') parts.push(u32(0), u32(key));
      else parts.push(u32(1), u32(utf16(key).length), pad4(utf16(key)));
    } else {
      parts.push(u16(code), u16(id));
    }
    parts.push(encode(value));
  });
  return Buffer.concat(parts);
}

function attribute(level, id, data) {
  const checksum = data.reduce((sum, byte) => (sum + byte) & 0xffff, 0);
  return Buffer.concat([Buffer.from([level]), u32(id), u32(data.length), data, u16(checksum)]);
}

function tnef({ codepage = 1252, messageClass = 'IPM.Note', props = [], attachments = [], tail } = {}) {
  const blocks = [
    u32(0x223e9f78),
    u16(1),
    attribute(1, 0x00089006, u32(0x00010000)),
    attribute(1, 0x00069007, Buffer.concat([u32(codepage), u32(0)])),
    attribute(1, 0x00069003, mapi([[0x001a, 'text', messageClass], ...props])),
  ];
  for (const { title, data, props: p } of attachments) {
    blocks.push(attribute(2, 0x00069002, Buffer.alloc(14)));
    if (title) blocks.push(attribute(2, 0x00018010, Buffer.isBuffer(title) ? title : Buffer.from(`${title}\0`, 'latin1')));
    if (data) blocks.push(attribute(2, 0x0006800f, data));
    if (p) blocks.push(attribute(2, 0x00069005, mapi(p)));
  }
  if (tail) blocks.push(tail);
  return Buffer.concat(blocks);
}

/** RTF in the "stored" form of [MS-OXRTFCP]. */
function storedRtf(text) {
  const raw = Buffer.from(text, 'latin1');
  return Buffer.concat([u32(raw.length + 12), u32(raw.length), u32(0x414c454d), u32(0), raw]);
}

module.exports = { tnef, storedRtf, u16, u32 };
