// Commodore PET: a cassette unit (C2N datasette) on cassette port 1, as a signal.
//
// The four wires (PET interfaces list; schematic 320351):
//   SENSE   to PIA 1 PA4: low while PLAY, REWIND or FAST FORWARD is held down on the unit
//   MOTOR   from PIA 1 CB2, through a transistor: CB2 low runs the motor
//   READ    to PIA 1 CA1: the kernal times its falling edges
//   WRITE   from VIA PB3
// The tape moves while a key is down and the motor has power, as on the real unit, where the keys are mechanical
// and the computer only switches the motor.
//
// What is on the tape. Everything is made of three lengths of pulse, one full cycle each: short (about 352 us),
// medium (512 us) and long (672 us). A data bit is a pair: short then medium is 0, medium then short is 1. A byte is
// a marker (long, medium), eight bits least significant first, and a parity bit that makes the count of 1s odd.
// A block is written twice. Each copy starts with nine countdown bytes (89h down to 81h in the first copy, 09h down
// to 01h in the second), then the bytes, then a byte that is the exclusive-or of them all; long, short ends the first copy. Before
// the first copy there is a leader of short pulses (6A00h of them before a header, 1A00h before data), between the
// copies 79 short pulses. (This is what the BASIC 2 kernal was seen to write: the motor stops straight after the
// second copy's check byte.)
// A program is two blocks: a header of 192 bytes (01h, the start address, the end address plus one, a 16-letter
// name, the rest spaces) and the program's bytes.
//
// Playing: a .prg file (two bytes of load address, then the bytes) is laid out as that train of pulses; a .tap file
// (the pulse lengths as measured from a real tape) is played as it is. Recording: the edges of the WRITE line are
// timed and turned back into bytes, and a program is handed over as a .prg when its second block ends.
const PET_TAPE = { S: 352, M: 512, L: 672, LEAD1: 0x6A00, LEAD2: 0x1A00 };
const PET_TAPE_MIX = {
  tapeBuild() {
    this.deck = { pulses: null, name: '', pos: 0, key: null, level: 1, next: 0, half: 0, moving: false, rec: null, recLast: -1, recPulses: [] };
    this.onTape = () => {};
    this.pia1.onCB2 = () => this.tapeMotor();
    this.via.onPB = v => this.tapeWrite((v >> 3) & 1);
    this.wrLevel = 1;
  },
  motorOn() { return this.pia1.cb2() === 0; },
  // ---- what goes on a tape ----
  static_petscii(s) { const o = []; for (const ch of String(s).toUpperCase()) { const c = ch.charCodeAt(0); if (c >= 32 && c < 96 && o.length < 16) o.push(c); } while (o.length < 16) o.push(32); return o; },
  // one block (twice over) as pulse lengths
  tapeBlock(out, bytes, lead) {
    const { S, M, L } = PET_TAPE, byte = v => { out.push(L, M); let p = 1; for (let i = 0; i < 8; i++) { const b = (v >> i) & 1; p ^= b; if (b) out.push(M, S); else out.push(S, M); } if (p) out.push(M, S); else out.push(S, M); };
    for (let i = 0; i < lead; i++) out.push(S);
    for (const rep of [0x80, 0x00]) {
      for (let c = 9; c >= 1; c--) byte(rep | c);
      let x = 0; for (const v of bytes) { byte(v); x ^= v; } byte(x);
      if (rep) { out.push(L, S); for (let i = 0; i < 79; i++) out.push(S); }      // long, short and 79 short pulses separate the copies
    }
  },
  // a .prg as a tape: header block, then the program
  prgPulses(prg, name) {
    const start = prg[0] | prg[1] << 8, end = start + prg.length - 2, out = [];
    const hdr = [1, start & 0xFF, start >> 8, end & 0xFF, end >> 8, ...this.static_petscii(name || 'PROGRAM')]; while (hdr.length < 192) hdr.push(32);
    this.tapeBlock(out, hdr, PET_TAPE.LEAD1); this.tapeBlock(out, prg.subarray(2), PET_TAPE.LEAD2);
    return Uint16Array.from(out);
  },
  // a .tap file (C64-TAPE-RAW): each byte is a pulse length in units of eight clock cycles; 0 is a long gap
  // (in version 1 followed by three bytes giving its length in cycles)
  tapPulses(b) {
    if (b.length < 20 || String.fromCharCode(...b.subarray(0, 12)) !== 'C64-TAPE-RAW') return null;
    const v1 = b[12] >= 1, out = [];
    for (let i = 20; i < b.length; i++) { if (b[i]) out.push(b[i] * 8); else if (v1 && i + 3 < b.length) { out.push(Math.min(65535, b[i + 1] | b[i + 2] << 8 | b[i + 3] << 16)); i += 3; } else out.push(2048); }
    return Uint16Array.from(out);
  },
  insertTape(pulses, name) { const D = this.deck; this.tapeKey(null); D.pulses = pulses; D.name = name || ''; D.pos = 0; D.half = 0; },
  // ---- the keys on the unit: 'play', 'record' (RECORD and PLAY together) or null (STOP) ----
  tapeKey(k) {
    const D = this.deck; if (D.key === 'record' && k !== 'record') this.recFlush(true);
    D.key = k; if (k === 'record') { D.recPulses = []; D.recLast = -1; }
    this.pia1.inA = k ? this.pia1.inA & ~0x10 : this.pia1.inA | 0x10; this.scanKeys();      // the SENSE line
    this.tapeMotor();
  },
  tapeRewind() { this.tapeKey(null); this.deck.pos = 0; this.deck.half = 0; },
  tapeMotor() {
    const D = this.deck, was = D.moving; D.moving = !!D.key && this.motorOn();
    if (D.moving && !was) { D.next = this.t + 2000; D.recLast = -1; }         // the tape takes a moment to get going
    if (!D.moving && was && D.key === 'record') { D.recPulses.push(65535); D.recLast = -1; this.recFlush(false); }      // the computer stops the motor after each block
  },
  // called every instruction: the READ line follows the pulses under the head
  tapeRun() {
    const D = this.deck; if (!D.moving || D.key !== 'play' || !D.pulses) return;
    while (this.t >= D.next) {
      if (D.pos >= D.pulses.length) { if (D.level === 0) { D.level = 1; this.pia1.setCA1(1); } D.moving = false; this.onTape('end'); return; }
      const len = D.pulses[D.pos];
      if (D.half === 0) { D.level = 0; this.pia1.setCA1(0); D.half = 1; D.next += len >> 1; }      // a falling edge starts each pulse
      else { D.level = 1; this.pia1.setCA1(1); D.half = 0; D.next += len - (len >> 1); D.pos++; }
    }
  },
  // ---- recording: the WRITE line ----
  tapeWrite(l) {
    if (l === this.wrLevel) return; this.wrLevel = l;
    const D = this.deck; if (!D.moving || D.key !== 'record' || l !== 1) return;      // the kernal starts each pulse by lifting the line: time from one rising edge to the next
    if (D.recLast >= 0) D.recPulses.push(Math.min(65535, this.t - D.recLast)); D.recLast = this.t;
  },
  // the pulses recorded so far, as blocks of bytes
  recDecode(P) {
    const cls = v => v < 432 ? 0 : v < 592 ? 1 : v < 1200 ? 2 : 3, blocks = []; let i = 0, cur = null, shorts = 0;
    while (i + 1 < P.length) {
      const a = cls(P[i]), b = cls(P[i + 1]);
      if (a === 2 && b === 1) {                                                // a byte marker
        let v = 0, par = 1, okb = i + 20 <= P.length;
        for (let k = 0; okb && k < 9; k++) { const x = cls(P[i + 2 + 2 * k]), y = cls(P[i + 3 + 2 * k]), bit = x === 1 && y === 0 ? 1 : x === 0 && y === 1 ? 0 : -1; if (bit < 0) okb = false; else if (k < 8) { v |= bit << k; par ^= bit; } else if (bit !== par) okb = false; }
        if (okb) { (cur || (cur = [])).push(v); i += 20; shorts = 0; continue; }
        i++; continue;
      }
      if (a === 2 && b === 0) { if (cur) blocks.push(cur); cur = null; i += 2; shorts = 0; continue; }     // end of the first copy
      if (a === 0) { if (++shorts >= 16 && cur) { blocks.push(cur); cur = null; } } else { shorts = 0; if (a === 3 && cur) { blocks.push(cur); cur = null; } }      // a leader, or the tape stopped: the second copy has ended
      i++;
    }
    if (cur) blocks.push(cur);
    // each copy: nine countdown bytes, the data, the check byte; keep the first good copy of each pair
    const good = [];
    for (const c of blocks) {
      if (c.length < 11) continue; const first = c[0] === 0x89, second = c[0] === 0x09; if (!first && !second) continue;
      let cd = true; for (let k = 0; k < 9; k++) if ((c[k] & 0x7F) !== 9 - k) cd = false; if (!cd) continue;
      const data = c.slice(9, -1); let x = 0; for (const v of data) x ^= v; if (x !== c[c.length - 1]) continue;
      if (second && good.length && good[good.length - 1].paired === false) { good[good.length - 1].paired = true; continue; }
      good.push({ data, paired: !first });
    }
    return good.map(g => g.data);
  },
  // look for a complete program in what has been recorded (last: the key has been released, so nothing more will come)
  recFlush(last) {
    const D = this.deck, P = D.recPulses; if (P.length < 400) { if (last) D.recPulses = []; return; }
    const blocks = this.recDecode(P);
    for (let i = 0; i + 1 < blocks.length; i++) {
      const h = blocks[i]; if (h.length !== 192 || (h[0] !== 1 && h[0] !== 3)) continue;
      const start = h[1] | h[2] << 8, end = h[3] | h[4] << 8, d = blocks[i + 1]; if (d.length !== end - start) continue;
      const prg = new Uint8Array(d.length + 2); prg[0] = start & 0xFF; prg[1] = start >> 8; prg.set(d, 2);
      const name = String.fromCharCode(...h.slice(5, 21).map(c => c >= 32 && c < 96 ? c : 32)).trim();
      D.recPulses = []; D.recLast = -1; this.onTape('save', prg, name, Uint16Array.from(P)); return;
    }
    if (last) { D.recPulses = []; D.recLast = -1; this.onTape('error', `The recording (${P.length.toLocaleString('en-AU')} pulses) does not hold a complete program.`); }
  },
  tapeInfo() { const D = this.deck; let left = 0; if (D.pulses) for (let i = D.pos; i < D.pulses.length; i += 97) left += D.pulses[i] * Math.min(97, D.pulses.length - i); return { key: D.key, moving: D.moving, motor: this.motorOn(), pos: D.pos, n: D.pulses ? D.pulses.length : 0, name: D.name, left: left / PET.CPU_HZ, recorded: D.recPulses.length }; }
};
if (typeof module !== 'undefined') module.exports = { PET_TAPE, PET_TAPE_MIX };
