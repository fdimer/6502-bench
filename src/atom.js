// Acorn Atom for 6502 Bench.
// From the Atom Technical Manual (Acorn, issue 2, October 1980), Atomic Theory and Practice (chapters 18-25: the
// 8255's ports, the cassette format, the operating system), the circuit diagram 202,000 issue 3 (14 January 1981)
// and the Atom Colour Board manual (issue 1, March 1982), with the MC6847 data sheet (Motorola, 1983).
// A 6502 (IC22) at 1 MHz (the 4 MHz crystal X2, divided by 4) with:
//   RAM   0000h-03FFh   block zero: 2114s IC51 and IC52 (always fitted)
//         2800h-3BFFh   lower text space: up to five pairs, IC10/IC11 2800h ... IC18/IC19 3800h (IC6 enables them)
//         8000h-97FFh   video RAM: IC42/IC43 8000h (always fitted), then IC40/41 8400h, IC38/39 8800h, IC36/37
//                       8C00h, IC34/35 9000h, IC32/33 9400h; fitted as 1K, 2K, 3K or 6K
//   ROM   A000h-AFFFh   IC24, the utility socket (a 4K MM52132: the Toolbox in the Atom this was built for)
//         C000h-CFFFh   IC20, an 8K MM52164: Atom BASIC in its first half...
//         D000h-DFFFh   IC21, the floating-point and COLOUR ROM (a 4K MM52132)
//         E000h-EFFFh   off the board: the disc operating system, on the disc pack's card
//         F000h-FFFFh   ...and the operating system in IC20's second half
//   I/O   B000h-B3FFh   the 8255 PPI (IC25), its four registers repeated through the block
//         B400h-B7FFh   the extension connector PL8 (nothing on it here)
//         B800h-BBFFh   the optional 6522 VIA (IC1), every 16 bytes; its IRQ goes to the 6502 through link LK2
// Everything else (0400h-27FFh, 3C00h-7FFFh) is off the board: with nothing there, a read returns the last value on
// the data bus.
// The 8255 (Atomic Theory and Practice 25.5): port A (output) bits 0-3 choose the keyboard row through the 7445 at
// IC26, bits 4-7 the 6847's mode (PA4 A/G, PA5 GM0, PA6 GM1, PA7 GM2, on the circuit diagram); port B (input) bits 0-5
// are the keyboard columns, bit 6 CTRL and bit 7 SHIFT (low when pressed); port C bits 0-3 are outputs: 0 tape
// output, 1 enable 2.4 kHz to the cassette, 2 the loudspeaker, 3 the 6847's CSS (the colour set); bits 4-7 inputs:
// 4 the 2.4 kHz tone, 5 the cassette input, 6 REPT (low when pressed), 7 the 6847's FS (low during flyback).
// The video RAM's bit 6 is wired to the 6847's A/S and INT/EXT pins and bit 7 to INV, so in the alphanumeric modes a
// byte with bit 6 set is a semigraphics-4 block and bit 7 shows a character inverted.
// Cassette output (IC48, IC45): CAS OUT = NAND(PC0, NAND(PC1, NOT 2.4 kHz)): high while PC0 is low; with PC0 high, the
// 2.4 kHz tone while PC1 is high, low while PC1 is low. The 2.4 kHz comes from the 4 MHz crystal through IC47 (counting
// 3 to 15: divide by 13) and IC44 (divide by 128): 4 MHz / 1664, a period of 416 us.
// The colour board's 50 Hz converter adds 25 lines at each end of the 6847's frame, stopping its clock meanwhile:
// a 312-line frame of 64 us (20 ms) instead of 262 lines of 63.6 us (16.7 ms).

const ATOM = { CPU_HZ: 1000000 };
// the RAM pairs: [first IC, address, group]; the even-numbered IC of each pair holds data bits 0-3 (as the video RAM
// is drawn, IC42 with C0-C3 and IC43 with C4-C7)
const ATOM_RAM = [[51, 0x0000, 'zero'], [10, 0x2800, 'text'], [12, 0x2C00, 'text'], [14, 0x3000, 'text'], [16, 0x3400, 'text'], [18, 0x3800, 'text'],
  [42, 0x8000, 'video'], [40, 0x8400, 'video'], [38, 0x8800, 'video'], [36, 0x8C00, 'video'], [34, 0x9000, 'video'], [32, 0x9400, 'video']];
// the ROM sockets: [name, IC, the addresses it answers, size, part]
const ATOM_SOCKETS = [['IC20', 'IC20', [0xC000, 0xF000], 0x2000, '2364'], ['IC21', 'IC21', [0xD000], 0x1000, '2332'], ['IC24', 'IC24', [0xA000], 0x1000, '2332'],
  ['DOS', 'disc card', [0xE000], 0x1000, '2332']];
// The keyboard matrix (circuit diagram): ATOM_KEYS[row][column], rows 0-9 from the 7445, columns PB0-PB5.
// Read from the hand-drawn diagram: the gaps are places with no key.
const ATOM_KEYS = [
  [null, '3', '-', 'G', 'Q', 'ESC'],
  [null, '2', ',', 'F', 'P', 'Z'],
  ['↕', '1', ';', 'E', 'O', 'Y'],
  ['↔', '0', ':', 'D', 'N', 'X'],
  ['LOCK', 'DEL', '9', 'C', 'M', 'W'],
  ['↑', 'COPY', '8', 'B', 'L', 'V'],
  [']', 'RETURN', '7', 'A', 'K', 'U'],
  ['\\', null, '6', '@', 'J', 'T'],
  ['[', null, '5', '/', 'I', 'S'],
  ['SPACE', null, '4', '.', 'H', 'R']
];
const ATOM_KEYPOS = {}; ATOM_KEYS.forEach((row, r) => row.forEach((k, c) => { if (k) ATOM_KEYPOS[k] = [r, c]; }));
// The keyboard as it is laid out (Atomic Theory and Practice, chapter 1): [key, label, width]; SHIFT, CTRL, REPT and
// BREAK are outside the matrix.
const ATOM_LAYOUT = [
  [['ESC', 'ESC'], ['1', '1 !'], ['2', '2 "'], ['3', '3 #'], ['4', '4 $'], ['5', '5 %'], ['6', '6 &'], ['7', "7 '"], ['8', '8 ('], ['9', '9 )'], ['0', '0'], ['-', '- ='], [':', ': *'], ['↑', '↑ ~'], ['BREAK', 'BREAK']],
  [['↕', '↕', 1.4], ['Q', 'Q'], ['W', 'W'], ['E', 'E'], ['R', 'R'], ['T', 'T'], ['Y', 'Y'], ['U', 'U'], ['I', 'I'], ['O', 'O'], ['P', 'P'], ['@', '@'], ['\\', '\\'], ['↔', '↔', 1.6]],
  [['CTRL', 'CTRL', 1.7], ['A', 'A'], ['S', 'S'], ['D', 'D'], ['F', 'F'], ['G', 'G'], ['H', 'H'], ['J', 'J'], ['K', 'K'], ['L', 'L'], [';', '; +'], ['[', '['], [']', ']'], ['RETURN', 'RETURN', 1.3]],
  [['SHIFT', 'SHIFT', 2.2], ['Z', 'Z'], ['X', 'X'], ['C', 'C'], ['V', 'V'], ['B', 'B'], ['N', 'N'], ['M', 'M'], [',', ', <'], ['.', '. >'], ['/', '/ ?'], ['SHIFT', 'SHIFT', 1.4], ['DEL', 'DEL'], ['COPY', 'COPY']],
  [['LOCK', 'LOCK', 1.5], ['REPT', 'REPT', 1.5], ['SPACE', '', 8], ['REPT', 'REPT', 1.5]]
];
// The MC6847's internal character generator: 64 characters of 5 x 7 dots (@ A-Z [ \ ] ↑ ← space ! " # ... ?), drawn
// two columns in and three rows down in an 8 x 12 cell. The data sheet lists the characters (figure 20) but does not
// draw their dots: these are a 5 x 7 drawing of the same characters. Each row is five bits, the leftmost dot first.
const VDG_FONT = [
  [14, 17, 23, 21, 23, 16, 15], [4, 10, 17, 17, 31, 17, 17], [30, 17, 17, 30, 17, 17, 30], [14, 17, 16, 16, 16, 17, 14], [30, 17, 17, 17, 17, 17, 30],
  [31, 16, 16, 30, 16, 16, 31], [31, 16, 16, 30, 16, 16, 16], [15, 16, 16, 19, 17, 17, 15], [17, 17, 17, 31, 17, 17, 17], [14, 4, 4, 4, 4, 4, 14],
  [1, 1, 1, 1, 1, 17, 14], [17, 18, 20, 24, 20, 18, 17], [16, 16, 16, 16, 16, 16, 31], [17, 27, 21, 21, 17, 17, 17], [17, 17, 25, 21, 19, 17, 17],
  [14, 17, 17, 17, 17, 17, 14], [30, 17, 17, 30, 16, 16, 16], [14, 17, 17, 17, 21, 18, 13], [30, 17, 17, 30, 20, 18, 17], [14, 17, 16, 14, 1, 17, 14],
  [31, 4, 4, 4, 4, 4, 4], [17, 17, 17, 17, 17, 17, 14], [17, 17, 17, 10, 10, 4, 4], [17, 17, 17, 21, 21, 27, 17], [17, 17, 10, 4, 10, 17, 17],
  [17, 17, 10, 4, 4, 4, 4], [31, 1, 2, 4, 8, 16, 31], [14, 8, 8, 8, 8, 8, 14], [16, 16, 8, 4, 2, 1, 1], [14, 2, 2, 2, 2, 2, 14],
  [4, 14, 21, 4, 4, 4, 4], [0, 4, 8, 31, 8, 4, 0],
  [0, 0, 0, 0, 0, 0, 0], [4, 4, 4, 4, 4, 0, 4], [10, 10, 10, 0, 0, 0, 0], [10, 10, 31, 10, 31, 10, 10], [4, 15, 20, 14, 5, 30, 4],
  [24, 25, 2, 4, 8, 19, 3], [8, 20, 20, 8, 21, 18, 13], [12, 4, 8, 0, 0, 0, 0], [2, 4, 8, 8, 8, 4, 2], [8, 4, 2, 2, 2, 4, 8],
  [0, 4, 21, 14, 21, 4, 0], [0, 4, 4, 31, 4, 4, 0], [0, 0, 0, 0, 12, 4, 8], [0, 0, 0, 31, 0, 0, 0], [0, 0, 0, 0, 0, 12, 12],
  [0, 1, 2, 4, 8, 16, 0], [14, 17, 19, 21, 25, 17, 14], [4, 12, 4, 4, 4, 4, 14], [14, 17, 1, 14, 16, 16, 31], [14, 17, 1, 6, 1, 17, 14],
  [2, 6, 10, 18, 31, 2, 2], [31, 16, 30, 1, 1, 17, 14], [6, 8, 16, 30, 17, 17, 14], [31, 1, 2, 4, 8, 16, 16], [14, 17, 17, 14, 17, 17, 14],
  [14, 17, 17, 15, 1, 2, 12], [0, 12, 12, 0, 12, 12, 0], [0, 12, 12, 0, 12, 4, 8], [2, 4, 8, 16, 8, 4, 2], [0, 0, 31, 0, 31, 0, 0],
  [8, 4, 2, 1, 2, 4, 8], [14, 17, 1, 2, 4, 0, 4]
];
// the 6847's colours (data sheet table 3), as palette numbers
const VDG_C = { GREEN: 0, YELLOW: 1, BLUE: 2, RED: 3, BUFF: 4, CYAN: 5, MAGENTA: 6, ORANGE: 7, BLACK: 8, DKGREEN: 9, DKORANGE: 10 };
const VDG_NAMES = ['green', 'yellow', 'blue', 'red', 'buff', 'cyan', 'magenta', 'orange', 'black', 'dark green', 'dark orange'];
// How each comes out: on the colour board's RGB output, which decodes buff as white and orange as red and leaves the
// dark backgrounds black (the Colour Board manual); on a TV through the colour board's PAL encoder, closer to the
// 6847's own colours; on the plain Atom's black and white output, as grey levels.
const VDG_PALETTES = {
  rgb: [[0, 255, 0], [255, 255, 0], [0, 0, 255], [255, 0, 0], [255, 255, 255], [0, 255, 255], [255, 0, 255], [255, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
  pal: [[7, 255, 0], [255, 255, 67], [32, 18, 255], [182, 4, 30], [255, 255, 255], [7, 230, 160], [255, 28, 255], [255, 67, 0], [0, 0, 0], [0, 64, 0], [72, 25, 0]],
  mono: [[190, 190, 190], [235, 235, 235], [90, 90, 90], [120, 120, 120], [255, 255, 255], [205, 205, 205], [150, 150, 150], [170, 170, 170], [0, 0, 0], [40, 40, 40], [40, 40, 40]]
};
// The graphics modes, by GM2-GM0 (A/G high): [name, bytes a row, rows, pixels a byte, lines a row, colour?]
const VDG_GMODES = [['CG1', 16, 64, 4, 3, true], ['RG1', 16, 64, 8, 3, false], ['CG2', 32, 64, 4, 3, true], ['RG2', 16, 96, 8, 2, false],
  ['CG3', 32, 96, 4, 2, true], ['RG3', 16, 192, 8, 1, false], ['CG6', 32, 192, 4, 1, true], ['RG6', 32, 192, 8, 1, false]];
// the Atom's names for them (Atomic Theory and Practice: CLEAR 1-4 and the colour modes 1a-4a)
const ATOM_MODE_NAMES = { CG1: '1a', RG1: '1', CG2: '2a', RG2: '2', CG3: '3a', RG3: '3', CG6: '4a', RG6: '4' };

// ---- cassette: Atomic Theory and Practice 19.3 ----
// A 0 bit is four cycles of 1.2 kHz, a 1 bit eight cycles of 2.4 kHz, each 3.33 ms; a byte is a 0 start bit, eight data
// bits (least significant first) and a 1 stop bit. Tapes are kept as the times (cycles from the start) at which the
// signal changes polarity. atomTapeFromSamples turns a recording into that; atomWavFromTape the other way.
function atomTapeFromSamples(ch, rate) {
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < ch.length; i++) { if (ch[i] < lo) lo = ch[i]; if (ch[i] > hi) hi = ch[i]; }
  const dc = (lo + hi) / 2, pk = (hi - lo) / 2;
  const th = pk * 0.1, edges = []; let s = 0;
  for (let i = 0; i < ch.length; i++) { const v = ch[i] - dc; const n = v > th ? 1 : v < -th ? 0 : s; if (n !== s) { edges.push(Math.round(i * ATOM.CPU_HZ / rate)); s = n; } }
  return edges;
}
function atomWavFromTape(edges, rate) {
  rate = rate || 22050; const len = edges.length ? edges[edges.length - 1] : 0, n = Math.ceil(len * rate / ATOM.CPU_HZ) + rate / 2;
  const buf = new ArrayBuffer(44 + n), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  let e = 0, lv = 0;
  for (let i = 0; i < n; i++) { const t = i * ATOM.CPU_HZ / rate; while (e < edges.length && edges[e] <= t) { lv ^= 1; e++; } v.setUint8(44 + i, lv ? 200 : 56); }
  return new Uint8Array(buf);
}

class AtomMachine {
  constructor() {
    this.ram = new Uint8Array(0x10000);                              // RAM at its own addresses
    this.cfg = { text: 5, video: 6, via: true, colour: true, hz50: true };    // the Atom this was built for: 12K, the VIA, colour board
    this.sockets = ATOM_SOCKETS.map(([name, ic, addrs, size, part]) => ({ name, ic, addrs, size, part, fitted: false, label: '', data: new Uint8Array(size) }));
    this.ppi = new M8255('8255');
    this.ppi.inB = () => this.keyColumns();
    this.ppi.inC = () => this.portCIn();
    this.ppi.onA = () => {}; this.ppi.onC = v => this.portCOut(v);
    this.via = new M6522('VIA');
    this.keysDown = new Set();
    this.dbus = 0xFF;
    this.bus = { read: a => this.read(a), write: (a, v) => this.write(a, v), peek: a => this.peek(a) };
    this.cpu = new M6502(this.bus);
    const run = this.cpu.step.bind(this.cpu);
    this.cpu.step = () => {
      const why = this.heldWhy; if (!why) { this.zr = false; return run(); }
      if (!this.zr && this.cpuC.lv.RES === 0) { this.cpu.reset(); this.zr = true; }
      this.cpu.lastEvent = null; return [{ k: 'R', a: this.cpu.pc, d: 0xFF, dummy: true, held: why }];
    };
    // ---- the memory chips (src/memchips.js) ----
    const h4 = v => v.toString(16).toUpperCase().padStart(4, '0');
    this.ramPairs = ATOM_RAM.map(([ic, addr, grp], k) => [0, 4].map(nib => new MemChip('IC' + (ic + nib / 4), '2114',
      `${grp === 'zero' ? 'block zero' : grp === 'text' ? 'lower text space' : 'video RAM'}: data bits ${nib}-${nib + 3}`, `${h4(addr)}h-${h4(addr + 0x3FF)}h`, this.ram, addr, 10, { nib, en: 'CS', block: k })));
    this.cpuC = new BoardChip('IC22', '6502', 'processor (IC22)', 'address, data and control lines', { label: 'IC22' });
    this.romChips = []; this.buildRomChips();
    this.acc = new Uint32Array(12 + 4 + 3);    // accesses: 0-11 the RAM pairs, 12-15 the ROM sockets, 16 the 8255, 17 the VIA, 18 the VDG
    this.pinF = {}; this.netF = {}; this.heldWhy = null; this.fx = false; this.faulty = false;
    this.t = 0; this.ct = 0;
    // the 6847's frame: 262 lines of 227.5 cycles of 3.58 MHz (63.6 us), or 312 lines of 64 us through the colour
    // board's 50 Hz converter; FS falls at the end of the 192 active lines and rises at the end of vertical retrace
    this.frameAt = 0; this.frames = 0; this.frame = new Uint8Array(256 * 192); this.border = VDG_C.BLACK; this.frameReady = false;
    // sound and cassette
    this.spk = 0; this.audioRate = 0; this.abuf = new Float32Array(32768); this.aw = 0; this.audioT = 0;
    this.tape = null; this.rec = null; this.casOut = 1;
    this.reset(true);
  }
  buildRomChips() {
    const h4 = v => v.toString(16).toUpperCase().padStart(4, '0');
    this.romChips = this.sockets.map(s => new MemChip(s.ic === 'disc card' ? 'DOS' : s.ic, s.part, `ROM ${s.name}${s.label ? ': ' + s.label : ''}`,
      s.addrs.map(a => `${h4(a)}h-${h4(a + Math.min(s.size, 0x1000) - 1)}h`).join(', '), s.data, 0, s.size > 0x1000 ? 13 : 12, { rom: true, en: 'CS', socket: s.name }));
    this.chips = [...this.ramPairs.flat(), ...this.romChips, this.cpuC];
    this.chipById = {}; for (const c of this.chips) this.chipById[c.id] = c;
    this.banks = [...this.ramPairs, ...this.romChips.map(c => [c])];
    this.NETS = null; this.netCache = null;
    if (this.pinF) this.applyFaults();
  }
  // which RAM pairs are fitted: block zero always, then `text` pairs of lower text space and the video RAM
  pairFitted(k) {
    const g = ATOM_RAM[k][2]; if (g === 'zero') return true;
    if (g === 'text') return k - 1 < this.cfg.text;
    const v = k - 6; return v < this.cfg.video;
  }
  setConfig(c) {
    Object.assign(this.cfg, c);
    this.cfg.text = Math.max(0, Math.min(5, this.cfg.text | 0));
    this.cfg.video = [1, 2, 3, 6].includes(this.cfg.video) ? this.cfg.video : 1;
  }
  ramKB() { return 1 + this.cfg.text + this.cfg.video; }
  // put a ROM image into a socket; IC20 takes the 8K image (BASIC, then the operating system)
  fitRom(name, bytes, label) {
    const s = this.sockets.find(x => x.name === name); if (!s) return false;
    s.data.fill(0xFF); for (let i = 0; i < s.size; i++) s.data[i] = bytes[i % bytes.length];
    s.fitted = true; s.label = label || ''; this.buildRomChips(); return true;
  }
  removeRom(name) { const s = this.sockets.find(x => x.name === name); if (s) { s.fitted = false; s.label = ''; this.buildRomChips(); } }
  ready() { return this.sockets[0].fitted; }
  // ---- lines and faults (the shared scheme in memchips.js) ----
  // The 2114s share A0-A9 and the write line; each pair has its own chip select (from IC6 for the lower text space,
  // IC30 for the video RAM). The ROMs share the low address lines and the data bus, each with its own select from IC23.
  nets() {
    if (this.NETS) return this.NETS;
    const N = {}, ram = this.ramPairs.flat(), roms = this.romChips;
    for (let n = 0; n < 8; n++) N['D' + n] = { label: `data bus line D${n}`, d: -1, pins: [...roms.map(c => [c.id, 'D' + n]), ...ram.filter(c => n >= c.nib && n < c.nib + 4).map(c => [c.id, 'I/O' + (n - c.nib + 1)])] };
    for (let n = 0; n < 13; n++) N['A' + n] = { label: `address bus line A${n}`, d: -1, pins: [...(n < 10 ? ram.map(c => [c.id, 'A' + n]) : []), ...roms.filter(c => n < c.abits).map(c => [c.id, 'A' + n])] };
    this.ramPairs.forEach((p, k) => { N['CS' + k] = { label: `RAM chip select (${p[0].id}/${p[1].id})`, d: -1, pins: p.map(c => [c.id, 'CS']) }; });
    N.WE = { label: 'RAM write', d: -1, pins: ram.map(c => [c.id, 'WE']) };
    return (this.NETS = N);
  }
  refault() {
    const z = this.cpuC.lv;
    this.fx = this.cpuC.faulty;
    this.heldWhy = 'PHI0' in z ? 'no clock at the 6502\'s PHI0 pin' : z.RES === 0 ? 'RES is low at the 6502: it is held in reset' : z.RDY === 0 ? 'RDY is low at the 6502: it waits' : null;
    if (z.NMI === 0 && !this.nmiLow && this.cpu) this.cpu.nmiPending = true;
    this.nmiLow = z.NMI === 0;
    if (z.SO === 0 && !this.soLow && this.cpu) this.cpu.p |= 0x40;
    this.soLow = z.SO === 0;
  }
  held() { return this.heldWhy; }
  busA(a) { return this.fx ? this.cpuC.busA(a) : a; }
  // BREAK pulls RES low: the 6502, the 8255 and the VIA. reset(true) is power on (the RAM comes up cleared here).
  reset(cold) {
    if (cold === true) { this.ram.fill(0); this.keysDown.clear(); this.frameAt = this.ct; }
    this.ppi.reset(); this.via.reset();
    this.cpu.reset();
  }
  // ---- the frame and FS ----
  frameLen() { return this.cfg.colour && this.cfg.hz50 ? 312 * 64 : 262 * 227.5 / 3.579545; }
  fsLowLen() { return this.cfg.colour && this.cfg.hz50 ? 57 * 64 : 32 * 227.5 / 3.579545; }
  // FS: low for the last part of each frame (bottom border and retrace), high from then until the end of the next
  // 192 active lines
  fs() { const p = (this.ct - this.frameAt) % this.frameLen(); return p >= this.frameLen() - this.fsLowLen() ? 0 : 1; }
  // ---- the 8255's ports ----
  // port B: the columns of the row the 7445 has pulled low, with CTRL and SHIFT
  keyColumns() {
    const row = this.ppi.pa() & 0x0F; let v = 0xFF;
    if (row < 10) for (const k of this.keysDown) { const p = ATOM_KEYPOS[k]; if (p && p[0] === row) v &= ~(1 << p[1]); }
    if (this.keysDown.has('CTRL')) v &= ~0x40;
    if (this.keysDown.has('SHIFT')) v &= ~0x80;
    return v;
  }
  tone() { return Math.floor(this.ct / 208) & 1; }                // the 2.4 kHz from IC44: 416 us a cycle
  portCIn() {
    return 0x0F | this.tone() << 4 | this.tapeLevel() << 5 | (this.keysDown.has('REPT') ? 0 : 0x40) | this.fs() << 7;
  }
  portCOut(v) {
    const s = v >> 2 & 1; if (s !== this.spk) this.spk = s;
  }
  // CAS OUT (IC48): high while PC0 is low; otherwise the 2.4 kHz while PC1 is high
  casLevel() { const c = this.ppi.pc(); return !(c & 1) ? 1 : (c & 2) && !this.tone() ? 1 : 0; }
  // ---- memory ----
  read(a) {
    this.ct++;
    if (this.fx) { a = this.cpuC.busA(a); return (this.dbus = this.cpuC.busD(this.cpuC.lv.RW === 0 ? this.dbus : this.readM(a, false))); }
    return (this.dbus = this.readM(a, false));
  }
  ramBank(a) {
    if (a < 0x0400) return 0;
    if (a >= 0x2800 && a < 0x3C00) return 1 + ((a - 0x2800) >> 10);
    if (a >= 0x8000 && a < 0x9800) return 6 + ((a - 0x8000) >> 10);
    return -1;
  }
  romAt(a) {
    for (let i = 0; i < this.sockets.length; i++) {
      const s = this.sockets[i]; if (!s.fitted) continue;
      for (let h = 0; h < s.addrs.length; h++) { const b = s.addrs[h]; if (a >= b && a < b + 0x1000) return [i, h * 0x1000 + (a - b)]; }
    }
    return null;
  }
  readM(a, quiet) {
    const open = quiet ? 0xFF : this.dbus;
    const k = this.ramBank(a);
    if (k >= 0) {
      if (!this.pairFitted(k)) return open;
      if (!quiet) this.acc[k]++;
      return this.faulty && this.ramPairs[k].faulty ? memBankRead(this.ramPairs[k], a & 0x3FF, quiet) : this.ram[a];
    }
    if (a >= 0xB000 && a < 0xC000) {
      if (a < 0xB400) { if (!quiet) this.acc[16]++; return this.ppi.read(a & 3); }
      if (a >= 0xB800 && a < 0xBC00 && this.cfg.via) { if (!quiet) this.acc[17]++; return quiet ? this.peekVia(a) : this.via.read(a & 15); }
      return open;
    }
    const r = this.romAt(a);
    if (r) {
      const [i, o] = r; if (!quiet) this.acc[12 + i]++;
      const c = this.romChips[i];
      return this.faulty && c.faulty ? memBankRead(this.banks[12 + i], o, quiet) : this.sockets[i].data[o];
    }
    return open;
  }
  peekVia(a) { const v = this.via, r = a & 15; if (r === 0) return v.pb(); if (r === 1 || r === 15) return v.pa(); if (r === 13) return (v.ifr & 0x7F) | (v.irq() ? 0x80 : 0); return [0, 0, v.ddrb, v.ddra, v.t1 & 0xFF, v.t1 >> 8 & 0xFF, v.t1l & 0xFF, v.t1l >> 8, v.t2 & 0xFF, v.t2 >> 8 & 0xFF, v.sr, v.acr, v.pcr, 0, v.ier | 0x80, 0][r]; }
  peek(a) { if (this.fx) a = this.cpuC.busA(a); return this.readM(a, true); }
  write(a, v) {
    this.ct++;
    if (this.fx) { if (this.cpuC.lv.RW === 1) return; a = this.cpuC.busA(a); v = this.cpuC.busD(v); }
    this.dbus = v;
    const k = this.ramBank(a);
    if (k >= 0) {
      if (!this.pairFitted(k)) return;
      this.acc[k]++;
      if (this.faulty && this.ramPairs[k].faulty) memBankWrite(this.ramPairs[k], a & 0x3FF, v); else this.ram[a] = v;
      return;
    }
    if (a >= 0xB000 && a < 0xB400) { this.acc[16]++; this.ppi.write(a & 3, v); return; }
    if (a >= 0xB800 && a < 0xBC00 && this.cfg.via) { this.acc[17]++; this.via.write(a & 15, v); }
  }
  // ---- keys ----
  keyDown(k) { if (k === 'BREAK') { this.breakDown = true; this.reset(false); return; } this.keysDown.add(k); }
  keyUp(k) { if (k === 'BREAK') { this.breakDown = false; return; } this.keysDown.delete(k); }
  // ---- cassette ----
  playTape(edges, label) { this.tape = { edges, at: this.ct, pos: 0, label: label || 'tape', len: edges.length ? edges[edges.length - 1] : 0 }; }
  stopTape() { this.tape = null; }
  tapeLevel() {
    const T = this.tape; if (!T) return 0;
    const t = this.ct - T.at; while (T.pos < T.edges.length && T.edges[T.pos] <= t) T.pos++;
    return T.pos & 1;
  }
  tapeDone() { return !!this.tape && this.ct - this.tape.at >= this.tape.len; }
  startRec() { this.rec = []; this.recAt = this.ct; this.recLv = this.casLevel(); }
  stopRec() { const r = this.rec; this.rec = null; return (r || []).map(c => c - this.recAt); }
  // ---- the 6847 ----
  // the mode from port A and C: { ag, gm, css }
  vdgMode() { const a = this.ppi.pa(), c = this.ppi.pc(); return { ag: a >> 4 & 1, gm: a >> 5 & 7, css: c >> 3 & 1 }; }
  vdgModeName() { const m = this.vdgMode(); return m.ag ? VDG_GMODES[m.gm][0] : 'alphanumeric'; }
  // what the 6847 reads: the video RAM, from 8000h (where nothing is fitted, the pull-ups: FFh)
  vram(o) { const a = 0x8000 + (o & 0x1FFF); const k = this.ramBank(a); return k >= 0 && this.pairFitted(k) ? (this.faulty && this.ramPairs[k].faulty ? memBankRead(this.ramPairs[k], a & 0x3FF, true) : this.ram[a]) : 0xFF; }
  // draw the whole 256 x 192 picture into this.frame (palette numbers), and the border colour
  renderFrame() {
    const F = this.frame, m = this.vdgMode(), C = VDG_C;
    this.acc[18]++;
    if (!m.ag) {
      this.border = C.BLACK;
      const fg = m.css ? C.ORANGE : C.GREEN, bg = m.css ? C.DKORANGE : C.DKGREEN;
      for (let row = 0; row < 16; row++) for (let col = 0; col < 32; col++) {
        const b = this.vram(row * 32 + col), x0 = col * 8, y0 = row * 12;
        if (b & 0x40) {                                                // semigraphics 4: bits 0-3 the four blocks, 4-6 the colour
          const c = b >> 4 & 7;
          for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) {
            const bit = (y < 6 ? 2 : 0) + (x < 4 ? 1 : 0);
            F[(y0 + y) * 256 + x0 + x] = b >> bit & 1 ? c : C.BLACK;
          }
        } else {
          const g = VDG_FONT[b & 0x3F], inv = b >> 7 & 1;
          for (let y = 0; y < 12; y++) {
            const bits = y >= 3 && y < 10 ? g[y - 3] : 0;
            for (let x = 0; x < 8; x++) { const on = x >= 2 && x < 7 ? bits >> (6 - x) & 1 : 0; F[(y0 + y) * 256 + x0 + x] = on ^ inv ? fg : bg; }
          }
        }
      }
      return;
    }
    const [, bpr, rows, ppb, , col] = VDG_GMODES[m.gm];
    const set = m.css ? [C.BUFF, C.CYAN, C.MAGENTA, C.ORANGE] : [C.GREEN, C.YELLOW, C.BLUE, C.RED];
    this.border = col ? set[0] : (m.css ? C.BUFF : C.GREEN);
    const pw = 256 / (bpr * ppb), lh = 192 / rows;
    for (let r = 0; r < rows; r++) for (let bx = 0; bx < bpr; bx++) {
      const b = this.vram(r * bpr + bx);
      for (let p = 0; p < ppb; p++) {
        const c = col ? set[b >> (6 - 2 * p) & 3] : (b >> (7 - p) & 1 ? (m.css ? C.BUFF : C.GREEN) : C.BLACK);
        const x0 = (bx * ppb + p) * pw;
        for (let y = 0; y < lh; y++) for (let x = 0; x < pw; x++) F[(r * lh + y) * 256 + x0 + x] = c;
      }
    }
  }
  // ---- stepping ----
  irqLevel() { return this.cfg.via && this.via.irq(); }
  syncIrq() { const i = this.cpuC.lv.IRQ; this.cpu.irqLine = i !== undefined ? i === 0 : this.irqLevel(); }
  afterStep(cyc) {
    const n = cyc.length; this.t += n; if (this.ct < this.t) this.ct = this.t; else if (this.ct > this.t) this.t = this.ct;
    if (this.cfg.via) this.via.tick(n);
    if (this.cpu.lastEvent === 'IRQ') this.irqs = (this.irqs || 0) + 1;
    // a new frame: draw the picture as FS falls (the end of the active lines)
    const fl = this.frameLen();
    while (this.ct - this.frameAt >= fl) { this.frameAt += fl; this.frames++; }
    const p = this.ct - this.frameAt, fsAt = fl - this.fsLowLen();
    if (p >= fsAt && this.drawnFor !== this.frames) { this.drawnFor = this.frames; this.renderFrame(); this.frameReady = true; }
    if (this.rec) { const l = this.casLevel(); if (l !== this.recLv) { this.recLv = l; this.rec.push(this.ct); } }
    if (this.audioRate) { this.audioT += n * this.audioRate; while (this.audioT >= ATOM.CPU_HZ) { this.audioT -= ATOM.CPU_HZ; this.abuf[this.aw++ & 32767] = this.spk ? 0.25 : -0.25; } }
    return n;
  }
  step() { this.syncIrq(); return this.afterStep(this.cpu.step()); }
  run(cycles) { let t = 0; while (t < cycles) t += this.step(); return t; }
  // the alphanumeric screen as text (for tests and the listing): 16 lines of 32
  screenText() {
    const out = [];
    for (let r = 0; r < 16; r++) {
      let s = ''; for (let c = 0; c < 32; c++) { const b = this.vram(r * 32 + c); s += b & 0x40 ? (b & 15 ? '#' : ' ') : String.fromCharCode(((b & 0x3F) ^ 0x20) + 0x20); }
      out.push(s.replace(/\s+$/, ''));
    }
    return out;
  }
  // ---- listing ----
  report() {
    const h2 = v => v.toString(16).toUpperCase().padStart(2, '0'), h4 = v => v.toString(16).toUpperCase().padStart(4, '0'), out = [], c = this.cpu;
    out.push(`Acorn Atom listing: ${this.ramKB()}K RAM (block zero, ${this.cfg.text}K lower text space, ${this.cfg.video}K video RAM)${this.cfg.via ? ', VIA' : ''}${this.cfg.colour ? ', colour board' : ''}`);
    out.push(`CPU  PC ${h4(c.pc)}  A ${h2(c.a)}  X ${h2(c.x)}  Y ${h2(c.y)}  SP 01${h2(c.s)}  P ${h2(c.p)}`, '');
    out.push(`Screen mode ${this.vdgModeName()}`, '');
    out.push('ROMs'); for (const s of this.sockets) out.push(`  ${s.name.padEnd(5)} ${s.fitted ? s.addrs.map(h4).join('h, ') + 'h  ' + (s.label || 'ROM') : 'empty'}`);
    out.push('', 'Screen (alphanumeric)'); for (const l of this.screenText()) out.push('  ' + l);
    out.push('', 'RAM (rows of zeros left out)');
    for (let k = 0; k < 12; k++) {
      if (!this.pairFitted(k)) continue; const b = ATOM_RAM[k][1];
      for (let a = b; a < b + 0x400; a += 16) {
        let hx = '', as = '', zero = true; for (let i = 0; i < 16; i++) { const v = this.ram[a + i]; if (v) zero = false; hx += h2(v) + ' '; as += v >= 32 && v < 127 ? String.fromCharCode(v) : '.'; }
        if (!zero) out.push(`  ${h4(a)}  ${hx} ${as}`);
      }
    }
    return out.join('\n') + '\n';
  }
  loadBin(bytes, addr) {
    const end = addr + bytes.length;
    for (let a = addr; a < end; a++) { const k = this.ramBank(a); if (k < 0 || !this.pairFitted(k)) return { ok: false, addr, end, bad: a }; }
    this.ram.set(bytes, addr); return { ok: true, addr, end };
  }
}
Object.assign(AtomMachine.prototype, BOARD_FAULTS);
if (typeof module !== 'undefined') module.exports = { AtomMachine, ATOM, ATOM_RAM, ATOM_SOCKETS, ATOM_KEYS, ATOM_KEYPOS, ATOM_LAYOUT, VDG_FONT, VDG_C, VDG_NAMES, VDG_PALETTES, VDG_GMODES, ATOM_MODE_NAMES, atomTapeFromSamples, atomWavFromTape };
