"use strict";
// Bounds-checked little-endian reader. winmail.dat comes from strangers: every length in it is
// a claim to verify.
Object.defineProperty(exports, "__esModule", { value: true });
exports.Reader = exports.TruncatedError = void 0;
class TruncatedError extends Error {
}
exports.TruncatedError = TruncatedError;
class Reader {
    constructor(bytes) {
        this.bytes = bytes;
        this.pos = 0;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    get remaining() {
        return this.bytes.length - this.pos;
    }
    advance(n) {
        if (n < 0 || n > this.remaining)
            throw new TruncatedError(`${n} bytes wanted at ${this.pos}`);
        const at = this.pos;
        this.pos += n;
        return at;
    }
    u8() {
        return this.view.getUint8(this.advance(1));
    }
    u16() {
        return this.view.getUint16(this.advance(2), true);
    }
    i32() {
        return this.view.getInt32(this.advance(4), true);
    }
    u32() {
        return this.view.getUint32(this.advance(4), true);
    }
    take(n) {
        const at = this.advance(n);
        return this.bytes.subarray(at, at + n);
    }
    skip(n) {
        this.advance(n);
    }
    /** Padding at the very end of a block is sometimes left out. */
    align(length, to = 4) {
        this.skip(Math.min((to - (length % to)) % to, this.remaining));
    }
}
exports.Reader = Reader;
