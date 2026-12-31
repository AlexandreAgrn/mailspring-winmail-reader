// Bounds-checked little-endian reader. winmail.dat comes from strangers: every length in it is
// a claim to verify.

export class TruncatedError extends Error {}

export class Reader {
  private view: DataView;
  pos = 0;

  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining() {
    return this.bytes.length - this.pos;
  }

  private advance(n: number): number {
    if (n < 0 || n > this.remaining) throw new TruncatedError(`${n} bytes wanted at ${this.pos}`);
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
  take(n: number): Uint8Array {
    const at = this.advance(n);
    return this.bytes.subarray(at, at + n);
  }
  skip(n: number) {
    this.advance(n);
  }
  /** Padding at the very end of a block is sometimes left out. */
  align(length: number, to = 4) {
    this.skip(Math.min((to - (length % to)) % to, this.remaining));
  }
}
