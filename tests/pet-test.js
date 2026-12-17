// PET model checks with a synthetic ROM (no Commodore code): node tests/pet-test.js
const fs = require('fs'), path = require('path');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8').replace(/if \(typeof module[^\n]*/, '');
const T = {}; eval(['m6502core.js', 'm6502asm.js', 'm6821.js', 'm6522.js', 'memchips.js', 'pettape.js', 'pet.js'].map(src).join('\n') + '\nT.assemble=assemble;T.PETMachine=PETMachine;T.PET=PET;T.M6522=M6522;');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
// A stand-in kernal: enables the retrace interrupt on PIA 1 CB1, puts "A" on the screen, then scans keyboard row 6.
const r = T.assemble(`
  .org $F000
reset:  ldx #$FF
        txs
        lda #$0F        ; PIA 1 port A: PA0-3 outputs (keyboard row)
        sta $E810       ; control register is clear after reset, so this is the data direction register
        lda #$04
        sta $E811       ; now address the port itself
        lda #$05        ; CRB: port selected, CB1 interrupt on the falling edge, enabled
        sta $E813
        lda #$01        ; screen code for A
        sta $8000
        sta $8400       ; the screen RAM repeats every 1K
        lda #$06
        sta $E810       ; keyboard row 6
        cli
loop:   lda $E812       ; read the columns
        sta $10
        jmp loop
irq:    pha
        lda $E812       ; reading port B clears the retrace flag
        inc $11
        pla
        rti
  .org $FFFA
  .word reset, reset, irq
`);
ok(!r.errors || !r.errors.length, 'test ROM assembles' + (r.errors && r.errors.length ? ': ' + JSON.stringify(r.errors[0]) : ''));
const m = new T.PETMachine();
for (const c of r.chunks) m.rom.set(c.bytes, c.addr); for (const s of ['UD6', 'UD7', 'UD8', 'UD9']) m.fitted[s] = true;
for (let i = 0; i < 8; i++) m.chargen[8 + i] = m.chargen[1024 + 8 + i] = 0x81;      // character 1: left and right columns lit
m.hasChargen = true; m.reset();
m.run(T.PET.LINE_T * T.PET.LINES * 10 + 2000);
ok(m.vram[0] === 1 && m.read(0x8400) === 1, 'screen RAM at 8000h, repeated at 8400h');
ok(m.ram[0x11] === 10, 'ten retrace interrupts in ten frames (got ' + m.ram[0x11] + ')');
const B = T.PET.BORDER, px = (x, y) => m.fb[(y + B) * T.PET.FW + B + x];
ok(px(0, 0) === 1 && px(7, 3) === 1 && px(3, 3) === 0 && px(8, 0) === 0, 'character drawn from the character generator');
m.vram[0] = 0x81; m.draw(); ok(px(0, 0) === 0 && px(3, 3) === 1, 'bit 7 of the screen code shows the character reversed');
ok(m.ram[0x10] === 0xFF, 'no key: row reads FFh');
m.key('Return', true); m.run(200); ok(m.ram[0x10] === 0xDF, 'RETURN is row 6 bit 5, active low (got ' + m.ram[0x10].toString(16) + ')');
m.key('Return', false); m.key('A', true); m.run(200); ok(m.ram[0x10] === 0xFF, 'a key in another row is not seen');
ok(m.read(0x9000) === 0x90 && m.read(0x7FFF) === 0, 'empty ROM socket reads the address high byte; RAM reads back');
m.setRam(8); ok(m.read(0x2000) === 0x20, '8K machine: no RAM at 2000h');
const v = new T.M6522(); v.write(14, 0xC0); v.write(4, 10); v.write(5, 0); v.tick(11); ok(!v.irq(), 'VIA timer 1 not yet timed out'); v.tick(1); ok(v.irq(), 'VIA timer 1 interrupts after N+1.5 cycles');
v.read(4); ok(!v.irq(), 'reading the timer clears the interrupt');
v.write(12, 0x0E); ok(v.ca2() === 1, 'VIA CA2 manual output high (lower-case character set)'); v.write(12, 0x0C); ok(v.ca2() === 0, 'VIA CA2 manual output low');
v.write(8, 20); v.write(11, 0x10); v.write(10, 0x0F); let flips = 0, last = v.cb2(); for (let i = 0; i < 2000; i++) { v.tick(1); if (v.cb2() !== last) { flips++; last = v.cb2(); } }
ok(flips >= 10 && flips <= 14, 'shift register free-runs on CB2 (sound): ' + flips + ' edges in 2000 cycles');
const prg = new Uint8Array([0x01, 0x04, 0x07, 0x04, 0x0A, 0x00, 0x80, 0x00, 0x00, 0x00]); m.setRam(32); const res = m.loadPrg(prg);
ok(res.ok && res.basic && m.ram[0x0401] === 0x07 && (m.ram[0x2A] | m.ram[0x2B] << 8) === 0x0409, '.prg loads at 0401h and sets the end-of-program pointers');
// lines and the two kinds of fault (a line held, a pin disconnected)
{ const z = new T.PETMachine(); for (const c of r.chunks) z.loadRom(c.addr, new Uint8Array(c.bytes)); z.reset();
  const N = z.nets();
  ok(N.D3.pins.length === 11 && N.BA0.pins.length === 10 && N.BA4.pins.length === 8 && N.BA11.pins.length === 6 && N.BA10.pins.length === 7 && N.FA0.pins.length === 16 && N.RD3.pins.join() === 'UI6,DIN,UI6,DOUT,UJ6,DIN,UJ6,DOUT', 'PET lines: D3 joins the 6502, the seven ROM sockets and the three interface chips; BA0 also their RS0, BA4 the CS1 of PIA 1; BA11 the six 4K ROMs; FA0 all sixteen RAMs; RD3 the two chips of bit 3');
  z.ram[0x10] = 0x5A; const r0 = z.read(0xF000);
  z.setNetFault('RD3', 1); ok(z.read(0x10) === 0x5A && z.read(0x11) === (z.ram[0x11] | 8) && z.read(0xF000) === r0, 'RD3 held high: RAM reads have bit 3 set, ROM reads do not');
  z.clearFaults(); z.setNetFault('D3', 0); ok(z.read(0x10) === 0x52 && z.read(0xF000) === (r0 & 0xF7), "D3 held low: every byte the 6502 reads loses bit 3");
  ok(z.chipById.UD9.f.D3 === 0 && z.cpuC.f.D3 === 0, 'the held line shows on every pin on it');
  z.clearFaults(); z.setPinFault('UJ6', 'DOUT', 0); z.ram[0x4010] = 0xFF; ok(z.read(0x4010) === 0xF7 && z.read(0x10) === 0x5A, 'one RAM chip\'s DOUT disconnected at low: only its bank loses bit 3');
  z.clearFaults(); ok(z.read(0x10) === 0x5A && !z.fx, 'clearing the faults restores the machine');
  z.setPinFault('UC4', 'A15', 0); ok(z.read(0x8010) === 0x5A && z.busA(0x8010) === 0x10, '6502 A15 stuck low: 8010h reads RAM at 0010h');
  z.clearFaults(); z.setPinFault('UC4', 'RW', 'z'); z.write(0x20, 0x77); z.clearFaults(); ok(z.read(0x20) !== 0x77, '6502 R/W disconnected (floats high): writes are lost');
  z.setNetFault('CAS0', 1); ok(z.read(0x10) === 0xFF, 'CAS0 held high: the lower bank is out of circuit'); z.clearFaults();
  z.setPinFault('UC4', 'PHI0', 0); ok(/clock/.test(z.held()) && z.cpu.step()[0].held, '6502 PHI0 stuck: the processor is held'); z.clearFaults(); ok(z.held() === null, 'and runs again once cleared');
  z.setPinFault('UC4', 'IRQ', 0); z.syncIrq(); ok(z.cpu.irqLine, '6502 IRQ stuck low: the interrupt line is on'); z.clearFaults(); z.syncIrq(); ok(!z.cpu.irqLine, 'and off again');
  z.setNetFault('FA2', 0); z.setPinFault('UD9', 'CS', 1); ok(z.faultList().length === 2 && z.chipFaults('UI9').join() === 'A2: line held low', 'faults are listed as lines and as pins');
  z.clearChip('UI9'); ok(z.faultList().length === 1, "clearing a chip's faults releases the lines its pins are on"); }
// the interface chips: PIA 1 (UC7), PIA 2 (UC6) and the VIA (UC5)
{ const q = new T.PETMachine(); for (const c of r.chunks) q.loadRom(c.addr, new Uint8Array(c.bytes)); q.reset();
  q.write(0xE811, 0x00); q.write(0xE810, 0x0F); q.write(0xE811, 0x04); q.write(0xE810, 0x06); ok((q.pia1.pa() & 15) === 6, 'PIA 1 port A selects keyboard row 6');
  q.setPinFault('UC7', 'PA1', 0); ok((q.pia1.pa() & 15) === 4, 'PIA 1 PA1 stuck low: the keyboard decoder gets row 4'); q.clearFaults();
  q.setPinFault('UC7', 'PHI2', 0); ok(q.read(0xE811) === 0xE8, 'PIA 1 with no clock never answers (the bus floats)');
  q.write(0xE811, 0x05); q.clearFaults(); ok(q.pia1.cra === 0x04, 'and a write to it is lost');
  q.setPinFault('UC7', 'D2', 0); ok(q.read(0xE811) === 0x00, 'PIA 1 D2 cut off and low: bit 2 reads low'); q.clearFaults();
  q.setPinFault('UC7', 'R/W', 1); q.write(0xE811, 0x3C); ok(q.pia1.cra === 0x04, 'PIA 1 R/W stuck high: the write becomes a read'); q.clearFaults();
  q.setPinFault('UC7', 'RS1', 1); ok(q.read(0xE811) === q.pia1.crb, 'PIA 1 RS1 stuck high: E811h reads control register B'); q.clearFaults();
  q.setPinFault('UC7', 'CS2', 0); q.write(0x1811, 0x05); ok(q.pia1.cra === 0x05, 'PIA 1 CS2 stuck low: it answers at 1811h too (BA4 and X8XX agree there)'); q.clearFaults(); q.write(0xE811, 0x04);
  q.setNetFault('IO', 1); ok(q.read(0xE811) === 0xE8, 'the I/O line held high: none of the interface chips answer'); q.clearFaults();
  q.write(0xE813, 0x05); q.setVideoOn(1); q.setVideoOn(0); ok(q.irqLevel(), 'VIDEO ON falling on PIA 1 CB1 raises IRQ');
  q.setPinFault('UC7', 'IRQB', 'z'); ok(!q.irqLevel(), 'PIA 1 IRQB cut off from the IRQ line: no interrupt'); q.clearFaults(); q.read(0xE812);
  q.setNetFault('VIDEOON', 1); q.setVideoOn(1); q.setVideoOn(0); ok(!q.irqLevel() && (q.via.pb() & 0x20), 'VIDEO ON held high: no 60 Hz interrupt, and the VIA sees it high on PB5'); q.clearFaults();
  q.setNetFault('RES', 0); q.write(0xE811, 0x07); ok(q.pia1.cra === 0, 'RES held low: the interface chips stay in reset'); q.clearFaults();
  q.setPinFault('UC7', 'RESET', 'z'); q.write(0xE811, 0x34); q.reset(); ok(q.pia1.cra === 0x34, 'PIA 1 RESET cut off: the reset does not reach it'); q.clearFaults(); q.reset();
  q.write(0xE84C, 0x0E); ok(q.charSet() === 1, 'VIA CA2 high: the second character set');
  q.setPinFault('UC5', 'CA2', 0); ok(q.charSet() === 0, 'VIA CA2 stuck low: the first set, whatever the program says'); q.clearFaults();
  q.setPinFault('UC5', 'RS3', 0); q.write(0xE84E, 0xC0); ok(q.via.ier === 0 && (q.via.t1l & 0xFF) === 0xC0, 'VIA RS3 stuck low: a write to the IER (E84Eh) lands in the timer 1 latch (register 6)'); q.clearFaults();
  q.setPinFault('UC5', 'CB2', 0); q.via.write(11, 0x10); q.via.write(8, 2); q.via.write(10, 0x0F); q.via.tick(200); ok(q.via.cb2() === 0, 'VIA CB2 stuck low: no sound'); q.clearFaults();
  q.setPinFault('UC5', 'PHI2', 'z'); const t1 = q.via.t1; q.afterStep([1, 1, 1]); ok(q.via.t1 === t1, 'VIA with no clock: its timers stop'); q.clearFaults();
  ok(!q.ioF && q.faultList().length === 0, 'all cleared'); }
// the cassette unit: a program out as pulses and back through the recorder's decoder (no ROM needed)
{ const q = new T.PETMachine(); q.reset(); const prg = Uint8Array.from([0x01, 0x04, ...Array.from({ length: 300 }, (_, i) => (i * 7 + 3) & 0xFF)]);
  const P = q.prgPulses(prg, 'test');
  ok(P.length === 0x6A00 + 0x1A00 + 2 * 2 + 2 * 79 + 20 * (2 * (9 + 192 + 1) + 2 * (9 + 300 + 1)), 'a 300-byte program is ' + P.length + ' pulses: two leaders, each block twice, twenty pulses a byte');
  ok(P[0] === 352 && P[0x6A00] === 672 && P[0x6A00 + 1] === 512, 'a leader of short pulses, then the first byte marker: long, medium');
  // 89h = 10001001: bits least significant first 1,0,0,1,0,0,0,1, then parity 0 (three 1s already odd)
  ok(Array.from(P.subarray(0x6A00 + 2, 0x6A00 + 20)).map(v => v === 512 ? 'M' : 'S').join('') === 'MSSMSMMSSMSMSMMSSM', 'the first countdown byte, 89h, with its parity bit');
  const B = q.recDecode(P); ok(B.length === 2 && B[0].length === 192 && B[0][0] === 1 && B[0][1] === 0x01 && B[0][2] === 0x04 && B[0][3] === 0x2D && B[0][4] === 0x05 && String.fromCharCode(...B[0].slice(5, 9)) === 'TEST', 'decoded: a 192-byte header with the start, the end plus one and the name');
  ok(B[1].length === 300 && B[1].every((v, i) => v === prg[i + 2]), 'and the 300 bytes of the program');
  const bad = Uint16Array.from(P); bad[0x6A00 + 20 * 12 + 4] = 512; bad[0x6A00 + 20 * 12 + 5] = 352;      // one bit turned over in the first copy of the header
  const B2 = q.recDecode(bad); ok(B2.length === 2 && B2[0].length === 192, 'a damaged first copy: the second copy is used');
  // the unit: SENSE on PA4, and the tape moves only with a key down and the motor on
  ok((q.pia1.inA & 0x10) === 0x10, 'no key down: SENSE is high'); q.insertTape(P, 't'); q.tapeKey('play'); ok((q.pia1.inA & 0x10) === 0 && !q.deck.moving, 'PLAY down: SENSE low, but the tape waits for the motor');
  q.pia1.write(3, 0x34); ok(q.deck.moving, 'CB2 low: the motor runs and the tape moves'); q.pia1.write(3, 0x3C); ok(!q.deck.moving, 'CB2 high: it stops');
  q.pia1.write(3, 0x34); q.pia1.write(1, 0x00); let falls = 0; const c0 = q.pia1.ca1; q.t += 2000 + 352 * 10 + 10; q.tapeRun(); ok(q.deck.pos === 10, 'after ten short pulses the tape is ten pulses on'); 
  q.tapeKey(null); ok((q.pia1.inA & 0x10) === 0x10 && !q.deck.moving, 'STOP: SENSE high, tape still');
  // a .tap file
  const tap = Uint8Array.from([...'C64-TAPE-RAW'].map(c => c.charCodeAt(0)).concat([1, 0, 0, 0, 5, 0, 0, 0, 44, 64, 84, 0, 0x10, 0x27, 0]));
  ok(Array.from(q.tapPulses(tap)).join() === '352,512,672,10000' && q.tapPulses(prg) === null, 'a .tap file: bytes are pulse lengths in eights of a cycle, 0 starts a three-byte length'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
