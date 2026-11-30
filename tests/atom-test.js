// Acorn Atom model checks with a stand-in ROM (no Acorn code): node tests/atom-test.js
// With ATOM_ROMS set to a folder holding abasic.ic20 (Atom BASIC and the operating system, 8K), it also runs the real
// ROMs: the start-up message, every key of the matrix, BASIC, a graphics mode, a cassette SAVE and LOAD (directly and
// through a WAV file), and the Program Power Toolbox if its ROM is there too.
const fs = require('fs'), path = require('path');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8').replace(/if \(typeof module[^\n]*/, '');
const T = {}; eval(['m6502core.js', 'm6502asm.js', 'memchips.js', 'm6522.js', 'm8255.js', 'atom.js'].map(src).join('\n') + '\nObject.assign(T, { assemble, AtomMachine, M8255, ATOM_KEYPOS, VDG_C, atomTapeFromSamples, atomWavFromTape });');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

// ---- the 8255 on its own ----
{
  const p = new T.M8255(); let c = -1; p.onC = v => { c = v; }; p.inB = () => 0x5A; p.inC = () => 0xA5;
  ok(p.read(0) === 0xFF && p.read(1) === 0x5A, '8255 after reset: every port an input');
  p.write(3, 0x8A); p.write(0, 0x37);
  ok(p.read(0) === 0x37 && p.read(1) === 0x5A, 'control 8Ah: port A an output, port B an input');
  p.write(2, 0x0F); ok((p.read(2) & 0x0F) === 0x0F && (p.read(2) & 0xF0) === 0xA0, 'port C: low half output, high half input');
  p.write(3, 0x04); ok(!(p.read(2) & 0x04), 'bit set/reset: clearing PC2');
  p.write(3, 0x05); ok(p.read(2) & 0x04, '...and setting it again');
  p.write(3, 0x8A); ok(p.read(0) === 0 && (p.read(2) & 0x0F) === 0, 'a mode write clears the output latches');
}

// ---- a stand-in ROM in IC20: memory map, keyboard, 6847 modes ----
const code = T.assemble(`
  .org $F000
reset:  ldx #$FF
        txs
        lda #$8A
        sta $B003
        lda #$00
        sta $0200
        sta $2800
        sta $9700
loop:   jmp loop
  .org $FFFC
        .word reset
`);
const img = new Uint8Array(0x2000).fill(0xFF);
if (code.errors && code.errors.length) console.log(code.errors);
for (const ch of code.chunks) ch.bytes.forEach((v, i) => { const a = ch.addr + i; if (a >= 0xF000) img[0x1000 + a - 0xF000] = v; });
const m = new T.AtomMachine(); m.fitRom('IC20', img, 'stand-in'); m.reset(true); m.run(1000);
ok(m.ram[0x0200] === 0 && m.peek(0x2800) === 0 && m.peek(0x9700) === 0, '12K: block zero, the lower text space and all 6K of video RAM answer');
m.setConfig({ text: 0, video: 1 }); m.dbus = 0x42; ok(m.read(0x2800) === 0x42 && m.read(0x8400) === 0x42, 'with them taken out, those addresses read the last value on the bus');
m.setConfig({ text: 5, video: 6 });
m.write(0xB000, 0x03); m.keyDown('N'); ok((m.read(0xB001) & 0x3F) === 0x2F, 'N is row 3, column PB4: low only while row 3 is selected');
m.write(0xB000, 0x02); ok((m.read(0xB001) & 0x3F) === 0x3F, '...and not on row 2'); m.keyUp('N');
m.keyDown('SHIFT'); m.keyDown('CTRL'); ok((m.read(0xB001) & 0xC0) === 0, 'SHIFT and CTRL on PB7 and PB6'); m.keyUp('SHIFT'); m.keyUp('CTRL');
m.keyDown('REPT'); ok(!(m.read(0xB002) & 0x40), 'REPT on PC6'); m.keyUp('REPT');
{ let lo = 0, n = 0; const at = m.ct; while (m.ct - at < 20000) { m.run(10); n++; if (!(m.peek(0xB002) & 0x80)) lo++; } ok(lo / n > 0.15 && lo / n < 0.35, `FS (PC7) low for about a sixth of each 20 ms frame (${(lo / n).toFixed(2)})`); }
m.setConfig({ hz50: false }); ok(Math.abs(m.frameLen() - 16652) < 2, '60 Hz without the 50 Hz converter: 262 lines of 63.6 us'); m.setConfig({ hz50: true });
{ let ch = 0, last = m.peek(0xB002) & 0x10; const at = m.ct; while (m.ct - at < 41600) { m.run(4); const v = m.peek(0xB002) & 0x10; if (v !== last) { ch++; last = v; } } ok(Math.abs(ch - 200) <= 2, `the 2.4 kHz on PC4: ${ch / 2} cycles in 41.6 ms`); }
// the 6847: a character, an inverted one, a semigraphics block, then the 256 x 192 mode
m.write(0xB000, 0x00); m.ram[0x8000] = 0x01; m.ram[0x8001] = 0x81; m.ram[0x8002] = 0x4F; m.renderFrame();
const px = (x, y) => m.frame[y * 256 + x];
ok(px(4, 3) === T.VDG_C.GREEN && px(2, 3) === T.VDG_C.DKGREEN, 'A: the top of its point lit in green, the cell around it dark green');
ok(px(12, 3) === T.VDG_C.DKGREEN && px(8, 0) === T.VDG_C.GREEN, 'bit 7: the same character inverted');
ok(px(16, 0) === T.VDG_C.BUFF && px(23, 11) === T.VDG_C.BUFF, 'bit 6: a semigraphics block, colour from bits 4-6 (buff)');
m.write(0xB002, 0x08); m.renderFrame(); ok(px(4, 3) === T.VDG_C.ORANGE, 'CSS (PC3): orange text');
m.write(0xB002, 0x00); m.write(0xB000, 0xF0); m.ram.fill(0, 0x8000, 0x9800); m.ram[0x8000] = 0x80; m.ram[0x97FF] = 0x01; m.renderFrame();
ok(px(0, 0) === T.VDG_C.GREEN && px(1, 0) === T.VDG_C.BLACK && px(255, 191) === T.VDG_C.GREEN && m.border === T.VDG_C.GREEN, 'PA4-PA7 = 1111: 256 x 192, one bit a pixel, 6K from 8000h; green border');
m.write(0xB000, 0x10); m.ram[0x8000] = 0x1B; m.renderFrame();
ok(px(0, 0) === T.VDG_C.GREEN && px(4, 0) === T.VDG_C.YELLOW && px(8, 0) === T.VDG_C.BLUE && px(12, 2) === T.VDG_C.RED && px(0, 3) === T.VDG_C.GREEN, 'PA4-PA7 = 1000: 64 x 64 in four colours, each pixel 4 dots by 3 lines');
// cassette output: high while PC0 is low, the 2.4 kHz while PC0 and PC1 are high
m.write(0xB002, 0x00); ok(m.casLevel() === 1, 'CAS OUT high while PC0 is low');
m.write(0xB002, 0x01); ok(m.casLevel() === 0, '...low with PC0 high and PC1 low');
m.write(0xB002, 0x03); { let ch = 0, last = m.casLevel(); const at = m.ct; while (m.ct - at < 4160) { m.run(4); const v = m.casLevel(); if (v !== last) { ch++; last = v; } } ok(Math.abs(ch - 20) <= 1, '...and the 2.4 kHz with PC1 high too'); }
// a WAV file and back
{ const e = []; for (let i = 1; i <= 40; i++) e.push(i * 208); const w = T.atomWavFromTape(e, 44100); const s = new Float32Array(w.length - 44); for (let i = 0; i < s.length; i++) s[i] = (w[44 + i] - 128) / 128; const b = T.atomTapeFromSamples(s, 44100); ok(Math.abs(b.length - 40) <= 1 && Math.abs(b[10] - e[10]) < 50, 'a tape through a WAV file and back keeps its edges'); }

// ---- the real ROMs ----
const R = process.env.ATOM_ROMS;
const find = (re) => { if (!R) return null; for (const f of fs.readdirSync(R, { recursive: true })) if (re.test(path.basename(f))) return fs.readFileSync(path.join(R, f)); return null; };
const basic = find(/^abasic/i);
if (basic) {
  const a = new T.AtomMachine(); a.fitRom('IC20', basic, 'Atom BASIC and OS');
  const tb = find(/toolbox.*\.rom$/i); if (tb) a.fitRom('IC24', tb, 'Toolbox');
  a.reset(true);
  const sec = s => a.run(s * 1e6), scr = () => a.screenText().join('\n');
  const SH = { '!': '1', '"': '2', '#': '3', '$': '4', '%': '5', '&': '6', "'": '7', '(': '8', ')': '9', '=': '-', '*': ':', '+': ';', '<': ',', '>': '.', '?': '/' };
  const press = (k, sh) => { if (sh) a.keyDown('SHIFT'); a.keyDown(k); sec(0.08); a.keyUp(k); if (sh) a.keyUp('SHIFT'); sec(0.12); };
  const type = s => { for (const ch of s) { if (ch === '\r') press('RETURN'); else if (ch === ' ') press('SPACE'); else if (SH[ch]) press(SH[ch], true); else press(ch); } };
  sec(1.5);
  ok(a.screenText()[0] === 'ACORN ATOM' && a.screenText()[2] === '>', 'switched on: ACORN ATOM and the > prompt');
  type('REM ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-:;,./@\\[]\r'); type('REM !"#$%&\'()=*+<>?\r');
  ok(scr().includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ0\n123456789-:;,./@\\[]') && scr().includes('!"#$%&\'()=*+<>?'), 'every key of the matrix, with and without SHIFT, types its character');
  type('PRINT 2+3*4\r'); ok(scr().includes('      14>'), 'BASIC: PRINT 2+3*4 gives 14');
  if (tb) { type('LINK #AF00\r'); sec(0.5); ok(scr().includes("PROGRAMMER'S TOOLBOX"), 'LINK #AF00 starts the Toolbox in IC24'); }
  type('CLEAR 4\r'); type('MOVE 0,0;DRAW 255,191\r'); sec(0.3); a.renderFrame();
  let d = 0; for (let i = 0; i < 192; i++) if (a.frame[(191 - i) * 256 + Math.round(i * 255 / 191)] === T.VDG_C.GREEN) d++;
  ok(a.vdgModeName() === 'RG6' && d === 192, 'CLEAR 4 and DRAW: the 256 x 192 mode, a diagonal from corner to corner');
  type('CLEAR 0\r');
  type('NEW\r10 PRINT "TAPE"\r20 END\r'); type('SAVE "T"\r'); sec(0.3);
  ok(scr().includes('RECORD TAPE'), 'SAVE asks for the tape to be recorded');
  a.startRec(); press('SPACE'); for (let i = 0; i < 30 && !/>$/.test(a.screenText().filter(x => x).pop()); i++) sec(0.5);
  const tape = a.stopRec();
  ok(tape.length > 10000, `...and records it (${(tape[tape.length - 1] / 1e6).toFixed(1)} s)`);
  // through a WAV file
  const w = T.atomWavFromTape(tape, 44100), s = new Float32Array(w.length - 44); for (let i = 0; i < s.length; i++) s[i] = (w[44 + i] - 128) / 128;
  const back = T.atomTapeFromSamples(s, 44100);
  type('NEW\r'); type('LOAD "T"\r'); sec(0.3); ok(scr().includes('PLAY TAPE'), 'LOAD asks for the tape to be played');
  press('SPACE'); a.playTape(back, 'wav'); for (let i = 0; i < 40 && !a.tapeDone(); i++) sec(0.5); sec(1);
  type('RUN\r'); sec(0.3); ok(/RUN\nTAPE>/.test(scr()), 'LOAD from the WAV recording brings the program back: RUN prints TAPE');
} else console.log('(ATOM_ROMS not set, or no abasic.ic20 there: the checks with the Atom ROMs were skipped)');
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
