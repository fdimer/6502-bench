// Commodore PET 2001-N / CBM 3000 series ("Dynamic PET", main board assembly 320351) for 6502 Bench.
// A 6502 at 1 MHz with:
//   RAM      0000h-7FFFh   8K, 16K or 32K of 4116 dynamic RAM
//   screen   8000h-83FFh   1K of video RAM (40 x 25 characters), repeated up to 8FFFh
//   ROMs     9000h-FFFFh   sockets UD3 (9000h), UD4 (A000h), UD5 (B000h), UD6 (C000h), UD7 (D000h),
//                          UD8 (E000h-E7FFh, the screen editor) and UD9 (F000h, the kernal)
//   I/O      E800h-EFFFh   6520 PIA 1 at E810h (keyboard, cassette 1, the 60 Hz interrupt),
//                          6520 PIA 2 at E820h (IEEE-488 data), 6522 VIA at E840h (IEEE-488 control,
//                          cassette 2, user port, character set select on CA2, sound on CB2)
//   UF10     the character generator ROM (2K: two sets of 128 characters), not on the CPU's bus
// The video is built from TTL counters with no controller chip. This model is functional: the picture is drawn
// from the video RAM once per frame, and the one video signal the software sees, VIDEO ON (high while the 200
// picture lines are being drawn), is timed from the line counter: it drives PIA 1 CB1, whose falling edge is the
// machine's 60 Hz interrupt, and VIA PB5.
// Memory chips (src/memchips.js), for the pin display and fault simulation. From the 320351 parts list and layout,
// and the 320349 logic diagram (sheet 5, RAMs; sheet 8, display RAMs):
//   UI2-UI9 and UJ2-UJ9   sixteen 4116 dynamic RAMs, one per data bit: two banks of 16K (an 8K machine has 4108s in UI2-UI9)
//   UF7, UF8              two 2114s: the 1K of screen RAM, four bits each
//   UD3-UD9               the ROM sockets (6332 4K ROMs; UD8 is a 6316 2K ROM), UF10 the 6316 character generator
// UI is the bank on CAS0 (0000h-3FFFh) and UJ the one on CAS1 (4000h-7FFFh); both share RAS0. Position 9 holds data
// bit 0 and position 2 bit 7 (UI9 and UJ9 drive RD0, UI2 and UJ2 RD7). UF8 holds screen bits 0-3 and UF7 bits 4-7.
// The 74153 multiplexers put BA0-BA6 on the RAM address pins as the row; as the column, pin A0 carries BA13 and
// pins A1-A6 carry BA7-BA12.
// The interface chips (sheets 1-3) are board chips too: UC7, the 6520 PIA 1; UC6, the 6520 PIA 2; UC5, the 6522 VIA.
// See ioFaults below for what their pin faults do.
// Keyboard (graphic layout): PIA 1 PA0-PA3 go to a decoder that pulls one of ten rows low; PIA 1 port B reads the
// eight columns, low for a key that is down.

const PET = {
  CPU_HZ: 1000000, LINE_T: 64, LINES: 260, VISIBLE: 200,     // 64 us per line, 260 lines: 60.1 pictures a second
  W: 320, H: 200, BORDER: 16
};
PET.FW = PET.W + 2 * PET.BORDER; PET.FH = PET.H + 2 * PET.BORDER;
// Graphic keyboard matrix: PET_KEYS[row][bit] for PIA 1 port B bits 0-7
const PET_KEYS = [
  ['!', '#', '%', '&', '(', 'Left arrow', 'Home', 'Right'],
  ['"', '$', "'", '\\', ')', null, 'Down', 'Del'],
  ['Q', 'E', 'T', 'U', 'O', 'Up arrow', '7', '9'],
  ['W', 'R', 'Y', 'I', 'P', null, '8', '/'],
  ['A', 'D', 'G', 'J', 'L', null, '4', '6'],
  ['S', 'F', 'H', 'K', ':', null, '5', '*'],
  ['Z', 'C', 'B', 'M', ';', 'Return', '1', '3'],
  ['X', 'V', 'N', ',', '?', null, '2', '+'],
  ['Shift', '@', ']', null, '>', 'Right shift', '0', '-'],
  ['Rvs', '[', 'Space', '<', 'Stop', null, '.', '=']
];
// The interface chips' pinouts. Their clock input is the board's BΦ2 (PHI2 here).
MEM_PINOUTS['6520'] = [[1, 'VSS', 'g'], ...[0, 1, 2, 3, 4, 5, 6, 7].map(n => [2 + n, 'PA' + n, 'i']), ...[0, 1, 2, 3, 4, 5, 6, 7].map(n => [10 + n, 'PB' + n, 'i']), [18, 'CB1', 'i'], [19, 'CB2', 'i'], [20, 'VCC', 'p'],
  [21, 'R/W', 'i'], [22, 'CS0', 'i'], [23, 'CS2', 'i'], [24, 'CS1', 'i'], [25, 'PHI2', 'i'], ...[7, 6, 5, 4, 3, 2, 1, 0].map((d, k) => [26 + k, 'D' + d, 'i']), [34, 'RESET', 'i'], [35, 'RS1', 'i'], [36, 'RS0', 'i'], [37, 'IRQB', 'i'], [38, 'IRQA', 'i'], [39, 'CA2', 'i'], [40, 'CA1', 'i']];
MEM_PINOUTS['6522'] = [[1, 'VSS', 'g'], ...[0, 1, 2, 3, 4, 5, 6, 7].map(n => [2 + n, 'PA' + n, 'i']), ...[0, 1, 2, 3, 4, 5, 6, 7].map(n => [10 + n, 'PB' + n, 'i']), [18, 'CB1', 'i'], [19, 'CB2', 'i'], [20, 'VCC', 'p'],
  [21, 'IRQ', 'i'], [22, 'R/W', 'i'], [23, 'CS2', 'i'], [24, 'CS1', 'i'], [25, 'PHI2', 'i'], ...[7, 6, 5, 4, 3, 2, 1, 0].map((d, k) => [26 + k, 'D' + d, 'i']), [34, 'RESET', 'i'], [35, 'RS3', 'i'], [36, 'RS2', 'i'], [37, 'RS1', 'i'], [38, 'RS0', 'i'], [39, 'CA2', 'i'], [40, 'CA1', 'i']];
for (const n of ['CS2', 'RESET', 'IRQ', 'IRQA', 'IRQB']) MEM_ACTIVE_LOW.add(n);
const PET_KEYPOS = {}; PET_KEYS.forEach((row, r) => row.forEach((k, c) => { if (k) PET_KEYPOS[k] = [r, c]; }));
// ROM sockets: name, start address, size
const PET_SOCKETS = [['UD3', 0x9000, 0x1000], ['UD4', 0xA000, 0x1000], ['UD5', 0xB000, 0x1000], ['UD6', 0xC000, 0x1000], ['UD7', 0xD000, 0x1000], ['UD8', 0xE000, 0x0800], ['UD9', 0xF000, 0x1000]];

// BASIC keywords: tokens 80h-CBh (BASIC 2), and the disk commands BASIC 4 adds from CCh
const PET_TOKENS = ['END', 'FOR', 'NEXT', 'DATA', 'INPUT#', 'INPUT', 'DIM', 'READ', 'LET', 'GOTO', 'RUN', 'IF', 'RESTORE', 'GOSUB', 'RETURN', 'REM', 'STOP', 'ON', 'WAIT', 'LOAD', 'SAVE', 'VERIFY', 'DEF', 'POKE',
  'PRINT#', 'PRINT', 'CONT', 'LIST', 'CLR', 'CMD', 'SYS', 'OPEN', 'CLOSE', 'GET', 'NEW', 'TAB(', 'TO', 'FN', 'SPC(', 'THEN', 'NOT', 'STEP', '+', '-', '*', '/', '^', 'AND', 'OR', '>', '=', '<',
  'SGN', 'INT', 'ABS', 'USR', 'FRE', 'POS', 'SQR', 'RND', 'LOG', 'EXP', 'COS', 'SIN', 'TAN', 'ATN', 'PEEK', 'LEN', 'STR$', 'VAL', 'ASC', 'CHR$', 'LEFT$', 'RIGHT$', 'MID$', 'GO',
  'CONCAT', 'DOPEN', 'DCLOSE', 'RECORD', 'HEADER', 'COLLECT', 'BACKUP', 'COPY', 'APPEND', 'DSAVE', 'DLOAD', 'CATALOG', 'RENAME', 'SCRATCH', 'DIRECTORY'];

class PETMachine {
  constructor() {
    this.ram = new Uint8Array(0x8000); this.ramSize = 0x8000;
    this.vram = new Uint8Array(0x400);
    this.rom = new Uint8Array(0x10000); this.fitted = {};            // ROM images at their addresses; fitted[socket] = true
    this.chargen = new Uint8Array(0x800); this.hasChargen = false;
    this.keys = new Uint8Array(10);                                  // bit set = key down
    this.pia1 = new M6821('PIA 1'); this.pia2 = new M6821('PIA 2'); this.via = new M6522('VIA');
    this.fb = new Uint8Array(PET.FW * PET.FH);                       // last complete picture: 1 = lit
    this.audioRate = 0; this.abuf = new Float32Array(32768); this.aw = 0; this.audioT = 0;
    this.bus = { read: a => this.read(a), write: (a, v) => this.write(a, v), peek: a => this.peek(a) };
    this.cpu = new M6502(this.bus);
    // a held processor (no clock, or RES or RDY low at its pin) does nothing for one clock at a time
    const run = this.cpu.step.bind(this.cpu);
    this.cpu.step = () => {
      const why = this.heldWhy; if (!why) { this.zr = false; return run(); }
      if (!this.zr && this.cpuC.lv.RES === 0) { this.cpu.reset(); this.zr = true; }
      this.cpu.lastEvent = null; return [{ k: 'R', a: this.cpu.pc, d: 0xFF, dummy: true, held: why }];
    };
    const C = (id, part, what, range, arr, base, abits, extra) => new MemChip(id, part, what, range, arr, base, abits, extra);
    this.ramBanks = [[], []];
    for (let b = 0; b < 2; b++) for (let bit = 0; bit < 8; bit++)
      this.ramBanks[b].push(C('U' + 'IJ'[b] + (9 - bit), '4116', `RAM: ${b ? 'upper' : 'lower'} 16K, data bit ${bit}`, b ? '4000h-7FFFh (32K machines)' : '0000h-3FFFh', this.ram, b * 0x4000, 14, { dram: true, bit, mux: 7, amap: [0x2001, 0x0082, 0x0104, 0x0208, 0x0410, 0x0820, 0x1040], bank: b }));
    this.vBank = [C('UF8', '2114', 'screen RAM, data bits 0-3', '8000h-83FFh, repeated to 8FFFh', this.vram, 0, 10, { nib: 0, en: 'CS' }), C('UF7', '2114', 'screen RAM, data bits 4-7', '8000h-83FFh, repeated to 8FFFh', this.vram, 0, 10, { nib: 4, en: 'CS' })];
    this.romChips = PET_SOCKETS.map(([name, a, n]) => C(name, n === 0x800 ? '2316' : '2332', name === 'UD8' ? 'ROM socket: screen editor' : name === 'UD9' ? 'ROM socket: kernal' : a >= 0xB000 ? 'ROM socket: BASIC' : 'ROM socket: option ROM', `${a.toString(16).toUpperCase()}h-${(a + n - 1).toString(16).toUpperCase()}h`, this.rom, a, n === 0x800 ? 11 : 12, { rom: true, en: 'CS' }));
    this.cgChip = C('UF10', '2316', 'character generator ROM', 'not on the CPU bus: read by the video circuit', this.chargen, 0, 11, { rom: true, en: 'CS' });
    this.cpuC = new BoardChip('UC4', '6502', 'processor', 'address, data and control lines', { label: 'UC4' });
    this.chips = [...this.ramBanks[0], ...this.ramBanks[1], ...this.vBank, ...this.romChips, this.cgChip, this.cpuC];      // the processor last, so the other indexes stay put
    this.pinF = {}; this.netF = {}; this.heldWhy = null; this.fx = false;
    this.banks = [this.ramBanks[0], this.ramBanks[1], this.vBank, ...this.romChips.map(c => [c]), [this.cgChip]];
    // the interface chips, after the processor so the indexes above stay put
    this.pia1C = new BoardChip('UC7', '6520', 'PIA 1: keyboard, cassette 1, the 60 Hz interrupt (VIDEO ON on CB1)', 'E810h-E813h', { label: 'UC7' });
    this.pia2C = new BoardChip('UC6', '6520', 'PIA 2: IEEE-488 data, ATN, SRQ, NDAC and DAV', 'E820h-E823h', { label: 'UC6' });
    this.viaC = new BoardChip('UC5', '6522', 'VIA: IEEE-488 control, cassette 2, user port, character set (CA2), sound (CB2)', 'E840h-E84Fh', { label: 'UC5' });
    this.chips.push(this.pia1C, this.pia2C, this.viaC);
    this.chipById = {}; for (const c of this.chips) this.chipById[c.id] = c;
    this.acc = new Uint32Array(15);          // accesses: 0, 1 the RAM banks; 2 screen RAM; 3-9 the ROM sockets UD3-UD9; 10 the character generator; 12-14 PIA 1, PIA 2, VIA
    this.faulty = false;
    this.pia1.onPA = () => this.scanKeys();
    this.tapeBuild();                                     // the cassette unit: see pettape.js
    this.reset();
  }
  setRam(kb) { this.ramSize = kb * 1024; }
  // ---- lines and faults (the shared scheme in memchips.js) ----
  // The lines, from the 320349 logic diagram. The 6502 (UC4) drives the buffered address bus BA0-BA15 through the
  // 74LS244s UC3 and UB3 and the buffered data bus BD0-BD7 through UE9 and UE10 (sheet 1); its own data bus D0-D7 goes
  // to the ROM sockets and to the PIAs and the VIA. The sixteen 4116s (sheet 5) share the address lines FA0-FA6 from the
  // 74153 multiplexers UE3-UE6, the RAS0 and RAM R/W lines, and each bank its CAS line (CAS0 for UI, CAS1 for UJ); each
  // chip's DI and DO are joined, and the two chips of a data bit share one line, RD0-RD7, which the 74LS244s UI10 and
  // UI11 put on the buffered data bus. The buffers, multiplexers and support chips are not drawn, so a line they drive
  // has no drawn driver.
  nets() {
    if (this.NETS) return this.NETS;
    const N = {}, U = 'UC4', roms = this.romChips, ram = [...this.ramBanks[0], ...this.ramBanks[1]];
    for (let n = 0; n < 8; n++) N['D' + n] = { label: `data line D${n} (the 6502's own data bus)`, d: -1, pins: [[U, 'D' + n], ...roms.map(c => [c.id, 'D' + n])] };
    for (let n = 0; n < 12; n++) { const pins = roms.filter(c => MEM_PINOUTS[c.part].some(q => q[1] === 'A' + n)).map(c => [c.id, 'A' + n]); N['BA' + n] = { label: `buffered address line BA${n}`, d: -1, pins }; }
    for (let n = 0; n < 7; n++) N['FA' + n] = { label: `RAM address line FA${n} (from the 74153 multiplexers)`, d: -1, pins: ram.map(c => [c.id, 'A' + n]) };
    N.RAS0 = { label: 'RAM RAS0 line', d: -1, pins: ram.map(c => [c.id, 'RAS']) };
    N.CAS0 = { label: 'RAM CAS0 line (the UI bank)', d: -1, pins: this.ramBanks[0].map(c => [c.id, 'CAS']) };
    N.CAS1 = { label: 'RAM CAS1 line (the UJ bank)', d: -1, pins: this.ramBanks[1].map(c => [c.id, 'CAS']) };
    N.RAMRW = { label: 'RAM R/W line', d: -1, pins: ram.map(c => [c.id, 'WE']) };
    // the interface chips (sheets 1-3): on the 6502's own data bus; BA0-BA3 select their registers; BA4 and BA5 are the
    // PIAs' CS1 (the VIA's CS1 is BA6 AND X8XX, from F1); X8XX (BA8-BA11 = 1000) is the PIAs' CS0 and I/O (E800h-EFFFh)
    // their CS2. R/W comes straight from the 6502; their clock is BΦ2 and their reset RES, both through 7417 buffers
    // (so RES here is not the line on the 6502's own RES pin); all four IRQ outputs share the 6502's IRQ line.
    const P1 = 'UC7', P2 = 'UC6', V = 'UC5';
    for (let n = 0; n < 8; n++) N['D' + n].pins.push([P1, 'D' + n], [P2, 'D' + n], [V, 'D' + n]);
    const rs = [[[P1, 'RS0'], [P2, 'RS0'], [V, 'RS0']], [[P1, 'RS1'], [P2, 'RS1'], [V, 'RS1']], [[V, 'RS2']], [[V, 'RS3']], [[P1, 'CS1']], [[P2, 'CS1']]];
    rs.forEach((pins, n) => N['BA' + n].pins.push(...pins));
    N.RW = { label: 'R/W (from the 6502)', d: 0, pins: [[U, 'RW'], [P1, 'R/W'], [P2, 'R/W'], [V, 'R/W']] };
    N.BPHI2 = { label: 'BΦ2, the buffered clock', d: -1, pins: [[P1, 'PHI2'], [P2, 'PHI2'], [V, 'PHI2']] };
    N.RES = { label: 'RES to the interface chips (through a 7417)', d: -1, pins: [[P1, 'RESET'], [P2, 'RESET'], [V, 'RESET']] };
    N.IRQ = { label: 'IRQ', d: -1, pins: [[U, 'IRQ'], [P1, 'IRQA'], [P1, 'IRQB'], [P2, 'IRQA'], [P2, 'IRQB'], [V, 'IRQ']] };
    N.X8XX = { label: 'X8XX (BA8-BA11 = 1000)', d: -1, pins: [[P1, 'CS0'], [P2, 'CS0']] };
    N.IO = { label: 'I/O (E800h-EFFFh)', d: -1, pins: [[P1, 'CS2'], [P2, 'CS2'], [V, 'CS2']] };
    N.VIDEOON = { label: 'VIDEO ON', d: -1, pins: [[P1, 'CB1'], [V, 'PB5']] };
    for (let n = 0; n < 8; n++) N['RD' + n] = { label: `RAM data line RD${n}`, d: -1, pins: [this.ramBanks[0][n], this.ramBanks[1][n]].flatMap(c => [[c.id, 'DIN'], [c.id, 'DOUT']]) };
    return (this.NETS = N);
  }
  // Faults changed: what the 6502's pins do. An address pin at a level changes the address for everything; a data pin
  // changes every byte that passes it; R/W held high loses the writes, held low turns reads into nothing (the bus floats
  // to the last address byte); PHI0, RES and RDY hold the processor; IRQ at a level acts on it, NMI on its falling edge.
  refault() {
    const z = this.cpuC.lv;
    this.fx = this.cpuC.faulty;
    this.heldWhy = 'PHI0' in z ? 'no clock at the 6502\'s PHI0 pin' : z.RES === 0 ? 'RES is low at the 6502: it is held in reset' : z.RDY === 0 ? 'RDY is low at the 6502: it waits' : null;
    if (z.NMI === 0 && !this.nmiLow && this.cpu) this.cpu.nmiPending = true;
    this.nmiLow = z.NMI === 0;
    if (z.SO === 0 && !this.soLow && this.cpu) this.cpu.p |= 0x40;             // SO going low sets the overflow flag
    this.soLow = z.SO === 0;
    if (this.viaC) this.ioFaults();
  }
  // ---- what the interface chips' pin faults do ----
  // A chip answers when CS0 and CS1 are high and CS2 low (the VIA has no CS0). With no fault they do as the decoding
  // above: CS2 low from E800h to EFFFh and CS1 the chip's own address bit (the PIAs' CS0 is taken as high there).
  // A chip select held at the answering level makes the chip answer wherever its other selects agree, and reads carry
  // the AND of everything that answers. Any fault on PHI2 and the chip is never clocked, so it never answers. R/W at the
  // wrong level turns a read into a write of the floating bus (the last address byte, as an empty socket reads) and a
  // write into a read whose byte is lost. RS pins choose the register; a data pin puts its bit at the fault's level.
  // RESET low holds the chip in reset; cut off (or high) it misses the reset. A port or control pin at a level is what
  // both the chip and its line see. An IRQ pin cut off from the IRQ line no longer interrupts.
  ioFaults() {
    const D = this.ioDevs();
    for (const dv of D) {
      const p = dv.p, L = dv.c.lv; let fmA = 0, fvA = 0, fmB = 0, fvB = 0;
      for (let b = 0; b < 8; b++) {
        if ('PA' + b in L) { fmA |= 1 << b; if (L['PA' + b]) fvA |= 1 << b; }
        if ('PB' + b in L) { fmB |= 1 << b; if (L['PB' + b]) fvB |= 1 << b; }
      }
      if (fmA !== p.fmA || fvA !== p.fvA) { p.fmA = fmA; p.fvA = fvA; p.onPA(p.pa()); }
      if (fmB !== p.fmB || fvB !== p.fvB) { p.fmB = fmB; p.fvB = fvB; p.onPB(p.pb()); }
      for (const n of ['CA1', 'CA2', 'CB1', 'CB2']) { const want = n in L ? L[n] : null, has = n in p.fc ? p.fc[n] : null; if (want !== has) p.force(n, want); }
      p.held = L.RESET === 0; if (p.held) p.reset();
    }
    this.scanKeys();
    this.ioF = D.some(dv => dv.c.faulty);
  }
  ioDevs() { return this.IOD || (this.IOD = [{ c: this.pia1C, p: this.pia1, bit: 0x10, acc: 12, rs: 3 }, { c: this.pia2C, p: this.pia2, bit: 0x20, acc: 13, rs: 3 }, { c: this.viaC, p: this.via, bit: 0x40, acc: 14, rs: 15, via: true }]); }
  // does this access select the chip (its select pins as the chip sees them)?
  ioSel(dv, a) {
    const L = dv.c.lv, io = a >= 0xE800 && a < 0xF000, at = (k, d) => k in L ? L[k] : d;
    return at('CS2', io ? 0 : 1) === 0 && at('CS1', a & dv.bit ? 1 : 0) === 1 && (dv.via || at('CS0', io ? 1 : ((a >> 8) & 15) === 8 ? 1 : 0) === 1);
  }
  ioReg(dv, a) { const L = dv.c.lv; let r = a & dv.rs; for (let n = 0; n < 4; n++) if ('RS' + n in L) r = L['RS' + n] ? r | 1 << n : r & ~(1 << n); return r & dv.rs; }
  // one access to a chip: returns the byte it drives on a read, or -1
  ioCycle(dv, a, wr, v) {
    const c = dv.c, L = c.lv, p = dv.p;
    if ('PHI2' in L) return -1;
    this.acc[dv.acc]++; if (p.held) p.reset();
    const rw = 'R/W' in L ? L['R/W'] : wr ? 0 : 1, r = this.ioReg(dv, a);
    if (rw === 0) { if (!p.held) p.write(r, wr ? c.busD(v) : a >> 8); return -1; }
    return c.busD(p.read(r));
  }
  readIOF(a) {
    let v = 0xFF, any = false;
    for (const dv of this.ioDevs()) if (this.ioSel(dv, a)) { any = true; const d = this.ioCycle(dv, a, false); if (d >= 0) v &= d; else v &= a >> 8; }
    return any ? v : -1;
  }
  irqOn(c, pin) { return !(pin in c.f); }
  held() { return this.heldWhy; }
  busA(a) { return this.fx ? this.cpuC.busA(a) : a; }
  // put a ROM image at an address; marks every socket it covers as fitted
  loadRom(addr, bytes) {
    this.rom.set(bytes, addr);
    for (const [name, a, n] of PET_SOCKETS) if (a >= addr && a + n <= addr + bytes.length) this.fitted[name] = true;
  }
  ready() { return !!(this.fitted.UD6 && this.fitted.UD7 && this.fitted.UD8 && this.fitted.UD9); }
  reset() {
    // a chip whose RESET pin is cut off from RES (or held high) misses the reset
    const rs = c => !c || !('RESET' in c.f) || c.lv.RESET === 0;
    if (rs(this.pia1C)) this.pia1.reset(); if (rs(this.pia2C)) this.pia2.reset(); if (rs(this.viaC)) this.via.reset();
    // inputs as they sit with nothing plugged in: cassette switches open, IEEE-488 lines released, diagnostic jumper out
    this.pia1.inA = this.deck && this.deck.key ? 0xEF : 0xFF; this.pia2.inA = 0xFF; this.pia2.inB = 0xFF; this.via.inA = 0xFF; this.via.inB = 0xFF;
    this.t = 0; this.line = 0; this.nextLine = PET.LINE_T; this.frames = 0; this.irqs = 0;
    this.setVideoOn(1); this.scanKeys();
    this.cpu.reset();
  }
  // ---- memory ----
  socketAt(a) { for (const [name, s, n] of PET_SOCKETS) if (a >= s && a < s + n) return name; return null; }
  socketIndex(a) { return a >= 0xF000 ? 6 : a >= 0xE000 ? (a < 0xE800 ? 5 : -1) : a >= 0x9000 ? (a >> 12) - 9 : -1; }
  read(a) {
    if (this.fx) { a = this.cpuC.busA(a); return this.cpuC.busD(this.cpuC.lv.RW === 0 ? a >> 8 : this.readF(a, false)); }
    if (this.faulty) return this.readF(a, false);
    if (a < 0x8000) { this.acc[a >> 14]++; return a < this.ramSize ? this.ram[a] : (a >> 8); }      // empty RAM reads the bus's last value: the address high byte
    if (a < 0x9000) { this.acc[2]++; return this.vram[a & 0x3FF]; }
    if (a >= 0xE800 && a < 0xF000) return this.readIO(a);
    const i = this.socketIndex(a); this.acc[3 + i]++;
    return this.fitted[PET_SOCKETS[i][0]] ? this.rom[a] : (a >> 8);
  }
  readIO(a) {
    if (this.ioF) { const v = this.readIOF(a); return v < 0 ? a >> 8 : v; }
    let v = 0xFF;
    if (a & 0x10) this.acc[12]++; if (a & 0x20) this.acc[13]++; if (a & 0x40) this.acc[14]++;                                                            // more than one chip can be selected at once; they share the bus
    if (a & 0x10) v &= this.pia1.read(a & 3);
    if (a & 0x20) v &= this.pia2.read(a & 3);
    if (a & 0x40) v &= this.via.read(a & 15);
    return (a & 0x70) ? v : (a >> 8);
  }
  // memory with chip faults (used only while at least one pin fault is set)
  readF(a, quiet) {
    let v, sel = -1;
    if (a < 0x8000) { if (!quiet) this.acc[a >> 14]++; v = a < this.ramSize ? memBankRead(this.ramBanks[a >> 14], a & 0x3FFF, quiet) : (a >> 8); }
    else if (a < 0x9000) { if (!quiet) this.acc[2]++; v = memBankRead(this.vBank, a & 0x3FF, quiet); }
    else if (a >= 0xE800 && a < 0xF000) v = quiet ? this.peekIO(a) : this.readIO(a);
    else { sel = this.socketIndex(a); if (!quiet) this.acc[3 + sel]++; v = this.fitted[PET_SOCKETS[sel][0]] ? memBankRead(this.banks[3 + sel], a & this.romChips[sel].mask, quiet) : (a >> 8); }
    // an interface chip whose selects are stuck answers outside its own addresses too
    if (this.ioF && !(a >= 0xE800 && a < 0xF000) && !quiet) { const d = this.readIOF(a); if (d >= 0) v &= d; }
    // a ROM whose chip select is stuck low drives the bus during every read: the lines carry the AND of the two
    for (let i = 0; i < 7; i++) { const c = this.romChips[i]; if (c.always && i !== sel && this.fitted[c.id]) v &= memBankRead(this.banks[3 + i], a & c.mask, true); }
    return v;
  }
  // reading without side effects, for the memory and disassembly panes
  peekIO(a) {
    if (a & 0x40) { const r = a & 15, v = this.via; return r === 0 ? v.pb() : r === 1 || r === 15 ? v.pa() : r === 4 ? v.t1 & 0xFF : r === 8 ? v.t2 & 0xFF : r === 10 ? v.sr : v.read(r); }
    const p = a & 0x10 ? this.pia1 : a & 0x20 ? this.pia2 : null; if (!p) return a >> 8;
    switch (a & 3) { case 0: return p.cra & 4 ? p.pa() : p.ddra; case 2: return p.crb & 4 ? p.pb() : p.ddrb; default: return p.read(a & 3); }
  }
  peek(a) {
    if (this.fx) { a = this.cpuC.busA(a); return this.cpuC.busD(this.readF(a, true)); }
    if (this.faulty) return this.readF(a, true);
    if (a >= 0xE800 && a < 0xF000) return this.peekIO(a);
    if (a < 0x8000) return a < this.ramSize ? this.ram[a] : (a >> 8);
    if (a < 0x9000) return this.vram[a & 0x3FF];
    return this.fitted[this.socketAt(a)] ? this.rom[a] : (a >> 8);
  }
  write(a, v) {
    if (this.fx) { if (this.cpuC.lv.RW === 1) return; a = this.cpuC.busA(a); v = this.cpuC.busD(v); }
    if (this.ioF) { for (const dv of this.ioDevs()) if (this.ioSel(dv, a)) this.ioCycle(dv, a, true, v); if (a >= 0xE800 && a < 0xF000) return; }      // a chip with a stuck select takes writes elsewhere too
    if (a < 0x8000) { this.acc[a >> 14]++; if (a < this.ramSize) { if (this.faulty && this.ramBanks[a >> 14].faulty) memBankWrite(this.ramBanks[a >> 14], a & 0x3FFF, v); else this.ram[a] = v; } return; }
    if (a < 0x9000) { this.acc[2]++; if (this.faulty && this.vBank.faulty) memBankWrite(this.vBank, a & 0x3FF, v); else this.vram[a & 0x3FF] = v; return; }
    if (a >= 0xE800 && a < 0xF000) {
      if (a & 0x10) this.acc[12]++; if (a & 0x20) this.acc[13]++; if (a & 0x40) this.acc[14]++;
      if (a & 0x10) this.pia1.write(a & 3, v);
      if (a & 0x20) this.pia2.write(a & 3, v);
      if (a & 0x40) this.via.write(a & 15, v);
    }
  }
  // ---- keyboard ----
  key(name, down) { const p = PET_KEYPOS[name]; if (!p) return; if (down) this.keys[p[0]] |= 1 << p[1]; else this.keys[p[0]] &= ~(1 << p[1]); this.scanKeys(); }
  scanKeys() { const row = this.pia1.pa() & 15; this.pia1.inB = row < 10 ? ~this.keys[row] & 0xFF : 0xFF; }
  // ---- video ----
  setVideoOn(l) { this.videoOn = l; this.pia1.setCB1(l); this.via.inB = l ? this.via.inB | 0x20 : this.via.inB & ~0x20; }
  charSet() { return this.via.ca2() ? 1 : 0; }       // VIA CA2 high selects the second character set (lower case)
  draw() {
    const fb = this.fb, B = PET.BORDER, FW = PET.FW, cg = this.chargen, set = this.charSet() << 10; fb.fill(0);
    const vf = this.faulty && this.vBank.faulty, cf = this.faulty && this.cgChip.faulty, cgB = this.banks[this.banks.length - 1];
    for (let cy = 0; cy < 25; cy++) for (let cx = 0; cx < 40; cx++) {
      const c = vf ? memBankRead(this.vBank, cy * 40 + cx, true) : this.vram[cy * 40 + cx], inv = c & 0x80 ? 0xFF : 0, base = set | (c & 0x7F) << 3;
      for (let y = 0; y < 8; y++) {
        const bits = (cf ? memBankRead(cgB, base + y, true) : cg[base + y]) ^ inv, o = (B + cy * 8 + y) * FW + B + cx * 8;
        for (let x = 0; x < 8; x++) fb[o + x] = (bits >> (7 - x)) & 1;
      }
    }
  }
  // the screen as text (screen codes to ASCII), for tests and listings
  screenText() {
    const out = [];
    for (let y = 0; y < 25; y++) {
      let s = '';
      for (let x = 0; x < 40; x++) { const c = this.vram[y * 40 + x] & 0x7F; s += c === 0 ? '@' : c < 27 ? String.fromCharCode(64 + c) : c < 32 ? '[\\]^_'[c - 27] : c < 64 ? String.fromCharCode(c) : '.'; }
      out.push(s.replace(/\s+$/, ''));
    }
    return out;
  }
  // ---- per instruction ----
  irqLevel() {
    if (!this.ioF) return this.pia1.irqA() || this.pia1.irqB() || this.pia2.irqA() || this.pia2.irqB() || this.via.irq();
    const [a, b, c] = [this.pia1C, this.pia2C, this.viaC], on = this.irqOn;
    return (on(a, 'IRQA') && this.pia1.irqA()) || (on(a, 'IRQB') && this.pia1.irqB()) || (on(b, 'IRQA') && this.pia2.irqA()) || (on(b, 'IRQB') && this.pia2.irqB()) || (on(c, 'IRQ') && this.via.irq());
  }
  syncIrq() { const i = this.cpuC.lv.IRQ; this.cpu.irqLine = i !== undefined ? i === 0 : this.irqLevel(); }
  afterStep(cyc) {
    const n = cyc.length; this.t += n; if (!this.ioF || !('PHI2' in this.viaC.lv)) this.via.tick(n);      // the VIA's timers run on its clock
    if (this.cpu.lastEvent === 'IRQ') this.irqs++;
    if (this.deck.moving) this.tapeRun();
    if (this.audioRate) { this.audioT += n * this.audioRate; while (this.audioT >= PET.CPU_HZ) { this.audioT -= PET.CPU_HZ; this.abuf[this.aw++ & 32767] = this.via.cb2() ? 0.3 : 0; } }
    while (this.t >= this.nextLine) {
      this.nextLine += PET.LINE_T; this.line++;
      if (this.line === PET.VISIBLE) { this.setVideoOn(0); this.draw(); this.frames++; }      // picture finished: vertical retrace begins
      else if (this.line >= PET.LINES) { this.line = 0; this.setVideoOn(1); }
    }
    return n;
  }
  step() { this.syncIrq(); return this.afterStep(this.cpu.step()); }
  run(cycles) { let t = 0; while (t < cycles) t += this.step(); return t; }
  // ---- BASIC program as text ----
  peekW(a) { return this.ram[a] | this.ram[a + 1] << 8; }
  basicListing() {
    const out = []; let a = this.peekW(0x28), guard = 0; const end = this.peekW(0x2A);      // TXTTAB, VARTAB
    if (a < 0x0400 || end < a || end > this.ramSize) return out;
    while (guard++ < 5000) {
      const next = this.peekW(a); if (!next || next <= a || next > end) break;
      let s = this.peekW(a + 2) + ' ', quote = false;
      for (let p = a + 4; p < next - 1; p++) {
        const c = this.ram[p]; if (!c) break;
        if (c === 0x22) quote = !quote;
        if (c >= 0x80 && !quote) s += PET_TOKENS[c - 0x80] || '{' + c.toString(16).toUpperCase() + '}';
        else if (c === 0xFF) s += 'π';
        else s += c >= 32 && c < 96 ? String.fromCharCode(c) : '{' + c.toString(16).toUpperCase().padStart(2, '0') + '}';
      }
      out.push(s); a = next;
    }
    return out;
  }
  // the BASIC program as a .prg file (load address 0401h), or null if there is none
  savePrg() {
    const start = this.peekW(0x28), end = this.peekW(0x2A); if (start !== 0x0401 || end <= start + 2 || end > this.ramSize) return null;
    const out = new Uint8Array(end - start + 2); out[0] = 0x01; out[1] = 0x04; out.set(this.ram.subarray(start, end), 2); return out;
  }
  report() {
    const h2 = v => v.toString(16).toUpperCase().padStart(2, '0'), h4 = v => v.toString(16).toUpperCase().padStart(4, '0'), out = [], c = this.cpu;
    out.push(`Commodore PET (Dynamic PET board 320351) listing: ${this.ramSize / 1024}K RAM`);
    out.push(`CPU  PC ${h4(c.pc)}  A ${h2(c.a)}  X ${h2(c.x)}  Y ${h2(c.y)}  SP 01${h2(c.s)}  P ${h2(c.p)}`, '');
    out.push('BASIC pointers');
    for (const [a, n, w] of [[0x28, 'TXTTAB', 'start of the BASIC program'], [0x2A, 'VARTAB', 'start of variables (end of program)'], [0x2C, 'ARYTAB', 'start of arrays'], [0x2E, 'STREND', 'end of arrays (start of free memory)'], [0x30, 'FRETOP', 'bottom of string space'], [0x34, 'MEMSIZ', 'top of BASIC memory']])
      out.push(`  ${h4(a)}  ${n.padEnd(7)} ${h4(this.peekW(a))}   ${w}`);
    const reg = (n, p) => `  ${n}  port A ${h2(p.pa())} (direction ${h2(p.ddra)})  port B ${h2(p.pb())} (direction ${h2(p.ddrb)})`;
    out.push('', 'Interface chips', reg('PIA 1 (E810h)', this.pia1) + `  CRA ${h2(this.pia1.cra)}  CRB ${h2(this.pia1.crb)}`, reg('PIA 2 (E820h)', this.pia2) + `  CRA ${h2(this.pia2.cra)}  CRB ${h2(this.pia2.crb)}`,
      reg('VIA   (E840h)', this.via) + `  ACR ${h2(this.via.acr)}  PCR ${h2(this.via.pcr)}  IFR ${h2(this.via.ifr)}  IER ${h2(this.via.ier)}  T1 ${h4(this.via.t1 & 0xFFFF)}  T2 ${h4(this.via.t2 & 0xFFFF)}`);
    out.push('', 'BASIC program'); const prog = this.basicListing(); out.push(...(prog.length ? prog.map(l => '  ' + l) : ['  (none)']));
    out.push('', 'Screen', ...this.screenText().map(l => '  |' + l));
    out.push('', 'RAM (rows of zeros left out)');
    for (let a = 0; a < this.ramSize; a += 16) {
      let hx = '', as = '', zero = true; for (let i = 0; i < 16; i++) { const v = this.ram[a + i]; if (v) zero = false; hx += h2(v) + ' '; as += v >= 32 && v < 127 ? String.fromCharCode(v) : '.'; }
      if (!zero) out.push(`  ${h4(a)}  ${hx} ${as}`);
    }
    out.push('', 'Screen RAM 8000h-83E7h (screen codes)');
    for (let a = 0; a < 1000; a += 40) { let hx = ''; for (let i = 0; i < 40; i++) hx += h2(this.vram[a + i]); out.push(`  ${h4(0x8000 + a)}  ${hx}`); }
    return out.join('\n') + '\n';
  }
  // ---- programs ----
  // a .prg file: two bytes of load address, then the bytes. A BASIC program (load address 0401h) also needs
  // BASIC's end-of-program pointers set, as LOAD would have done.
  loadPrg(bytes) {
    const addr = bytes[0] | bytes[1] << 8, end = addr + bytes.length - 2;
    if (end > this.ramSize) return { ok: false, addr, end };
    this.ram.set(bytes.subarray(2), addr);
    if (addr === 0x0401) for (const p of [0x2A, 0x2C, 0x2E]) { this.ram[p] = end & 0xFF; this.ram[p + 1] = end >> 8; }   // VARTAB, ARYTAB, STREND
    return { ok: true, addr, end, basic: addr === 0x0401 };
  }
}
Object.assign(PETMachine.prototype, BOARD_FAULTS, PET_TAPE_MIX);
if (typeof module !== 'undefined') module.exports = { PETMachine, PET, PET_KEYS, PET_SOCKETS, PET_TOKENS };
