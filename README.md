# 6502 Bench: Atom branch (Acorn Atom)

This branch turns 6502 Bench into an Acorn Atom: the 6502 with its pinout, bus timing, disassembly and debug points, wired to the Atom's memory, 8255, keyboard, 6847 video chip and cassette. It was built from the *Atom Technical Manual* (Acorn, issue 2, October 1980), *Atomic Theory and Practice* (chapters 18-25: the 8255's ports, the cassette format, the operating system), the circuit diagram 202,000 issue 3 (14 January 1981), the *Atom Colour Board* manual (issue 1, March 1982) and Motorola's MC6847 data sheet (1983). It is set up like a fully expanded Atom with the colour board, the VIA and the Program Power Toolbox. It branches from the SYM-1 branch, whose files (`src/sym1.js`, `src/m6532.js`, `src/apple2.js`, `src/a2disk.js`, `src/pet.js`, `src/m6821.js` and their tests) are still here but not used by the page.

- **Machine**: a 6502 at 1 MHz; block zero (0000h-03FFh), up to 5K of lower text space (2800h-3BFFh) and 1K, 2K, 3K or 6K of video RAM (8000h-97FFh), all 2114 pairs; the 8K ROM IC20 (BASIC at C000h, the operating system at F000h), IC21 (floating point, D000h) and IC24 (the utility socket, A000h); the 8255 at B000h; the VIA at B800h (optional). Unfitted addresses read the last value on the data bus.
- **8255**: port A chooses the keyboard row (through the 7445) and the 6847's mode (PA4 A/G, PA5-PA7 GM0-GM2); port B reads the six keyboard columns, CTRL and SHIFT; port C drives the tape output, the 2.4 kHz gate, the loudspeaker and the 6847's CSS, and reads the 2.4 kHz tone, the cassette input, REPT and the 6847's field sync.
- **Keyboard**: the matrix read from the circuit diagram (10 rows by 6 columns), checked by typing every key through the real operating system; BREAK resets the 6502, the 8255 and the VIA. The PC keyboard types characters as the Atom's own keys (adding or removing SHIFT as the Atom needs), and pasted text is typed at the Atom's pace.
- **6847**: the alphanumeric mode (32 x 16, with the video RAM's bit 6 on A/S for semigraphics-4 blocks and bit 7 on INV) and all eight graphics modes (CLEAR 1-4 and 1a-4a), with CSS; field sync low for the bottom border and retrace. Its character generator is drawn from the data sheet's character list (the data sheet does not give the dots), so the letters may differ slightly from the real chip's.
- **Colour board**: the 50 Hz converter (a 312-line frame of 64 us instead of 262 lines of 63.6 us); the picture as the board's RGB output (buff as white, orange as red), as a colour TV, or in black and white without the board.
- **Cassette**: CAS OUT from IC48's gates (PC0, PC1 and the 2.4 kHz from IC47 and IC44, 4 MHz / 1664); the input plays a recording; recording the output gives a WAV file. Checked with SAVE and LOAD through a WAV file.
- **Memory chips, with faults**: the 2114s fitted and the ROMs, with live pins; click a pin to hold its line or disconnect it.
- **Hardware panel**: the 8255's ports bit by bit, the 6847's mode, the frame rate, the VIA.
- **Not yet**: the disc pack and its controller card (the DOS ROM is recognised but not fitted), the BBC BASIC conversion card, the Econet card, the printer itself.

**ROMs are not included.** Load your own with the Load ROM folder button: `abasic.ic20` (8K), `afloat.ic21` and the Program Power Toolbox are recognised by their contents; split 4K images are placed by their names (`kernel` or `F000` for the operating system, `basic` or `C000` for BASIC, `float` or `D000`, `A000` or `util`). Open `6502-bench.html` from this folder. The machine is `src/atom.js` and the 8255 `src/m8255.js`; `node tests/atom-test.js` checks them with a small stand-in ROM, and with `ATOM_ROMS` set to a folder holding `abasic.ic20` it also runs the real ROMs: the start-up message, every key, BASIC, the 256 x 192 mode, SAVE and LOAD through a WAV file, and the Toolbox if its ROM is there.

The rest of this file describes the 6502 Bench base.

---

# 6502 Bench

An NMOS 6502 emulator for debugging programs and designing hardware around the chip. It runs in a web browser and shows the state of all 40 pins on every clock cycle. It is a sister project of [Z80 Bench](https://github.com/fdimer/z80-bench), with the same layout.

**Try it online:** <https://fdimer.github.io/6502-bench/app/>

Open `6502-bench.html` in any web browser, from this folder on your computer (it loads the CPU core and assembler from `src/`). It needs no installation or internet connection; the web fonts fall back to system fonts offline.

To get a single self-contained file instead, run `python build.py`, which writes `6502-bench-standalone.html`.

## Features

- **Pinout**: 40-pin DIP view that updates every clock cycle (high, low, or floating). Click the input pins to drive them:
  - φ0 pulses one clock, which is one bus cycle
  - /IRQ is level-sensitive and masked by the I flag (with the real one-instruction delay after CLI, SEI and PLP)
  - /NMI triggers on a falling edge
  - /SO sets the V flag on a falling edge
  - RDY low stops the CPU on its next read cycle; writes still complete, as on the NMOS part
  - /RES held low keeps the CPU in reset; releasing it runs the 7-cycle reset sequence and loads PC from FFFCh
- **Cycle-accurate bus**: every cycle is a real memory access, including the dummy reads and writes the 6502 makes during indexed addressing, page crossings, branches and read-modify-write instructions. The bus timing panel shows φ2, SYNC, R/W, address and data for each cycle of the current instruction.
- **Program input**: switch between Assembly and Hex.
  - Assembly: standard 6502 syntax. Labels start in column 1 or end with `:`. Supports `.org` / `* =`, `=` / `EQU`, `.byte`, `.word`, `.res`, `.end`, expressions, `*` for the current address, and `<label` / `>label` for the low and high byte. Zero page is chosen automatically when the address is known to be below 0100h.
  - Hex: bytes with optional `ADDR:` jumps, or Intel HEX.
  - **Import file…** (or drop a file on the editor): `.asm`/`.s`/`.a65` go to Assembly; `.hex`/`.ihx` and plain hex text go to Hex; raw `.bin`/`.rom` images are converted to hex.
  - **Load at** sets where code goes in memory, for example the start of ROM. In Assembly it applies until the first `.org`; Intel HEX keeps its own addresses.
  - After loading, the CPU is reset through the reset vector at FFFCh if the program sets one; otherwise PC is set to the load address.
- **Memory map**: RAM size from 0000h, a write-protected ROM region at the top of memory (8000h, C000h, E000h or F000h to FFFFh), and a 16-byte memory-mapped I/O block. Unmapped reads return FFh or the last value on the data bus. The defaults (16 KB RAM, I/O at 6000h, ROM from 8000h) follow a common hobby layout.
- **Stepping**: one cycle, one instruction, or run at 5 Hz, 50 Hz, 1 kHz, 5 kHz, 10 kHz or full speed.
- **Breakpoints**: click a line in the disassembly to cycle between *break at* (filled dot: stops before the instruction runs), *break after* (ring: stops when the PC leaves that address, so a branch to itself keeps running until it falls through) and off.
- **Register stops**: click **stop** beside any register and give a hex value; the run halts at the end of the instruction that changes the register to that value, in every run mode.
- **Debug pane**: lists every breakpoint and stop, with a × to remove each and a click to jump to it. From it you can also add:
  - *memory stops*: halt after the instruction that changes the byte at an address, or changes it to a given value
  - *pin stops*: halt on the clock where a pin changes, goes high or goes low (while one is set, full speed runs clock by clock, so it is slower)
  - *bus stops*: halt on the clock where the address bus or data bus takes a given value (like pin stops, these slow full speed while set)
- **I/O**: writes to the I/O block are shown as 8-LED latches with a log of every access. You can set the value each register returns when read.

## Files

| Path | What it is |
|---|---|
| `6502-bench.html` | The application: layout, pin model, cycle engine and panels; loads the files in `src/` |
| `src/atom.js`, `src/m8255.js`, `src/m6522.js` | The Atom (with its 6847 and cassette), its 8255 and its 6522 VIA |
| `tests/atom-test.js` | The Atom checks (`ATOM_ROMS` set: with the Atom's ROMs) |
| `src/m6502core.js` | CPU core: all 151 documented NMOS opcodes, cycle-by-cycle bus log, IRQ/NMI/reset sequences, NMOS decimal mode; disassembler |
| `src/m6502asm.js` | Two-pass assembler |
| `build.py` | Writes `6502-bench-standalone.html`, one file with everything inlined (`python build.py`) |
| `tests/functional-test.js` | Runs Klaus Dormann's 6502 functional test |
| `tests/singlestep-test.js` | Checks every documented opcode, cycle by cycle, against Tom Harte's SingleStepTests |
| `tests/asm-test.js` | Round-trips all 151 documented opcodes through the disassembler and assembler |

## Verification

- **Klaus Dormann's functional test** passes, decimal mode included: the success trap at 3469h is reached after 96,241,364 cycles, the published figure for this test.
- **SingleStepTests**: all 1,510,000 cases for the 151 documented opcodes match the real chip, including the address, data and read/write of every bus cycle and the NMOS decimal-mode flags.
- **Assembler**: all 151 documented opcodes assemble to the expected bytes.

## Running the tests

The tests need [Node.js](https://nodejs.org/). The test programs themselves are not included; get them from their own repositories:

```
node tests/asm-test.js
node tests/functional-test.js path/to/6502_functional_test.bin
node tests/singlestep-test.js path/to/65x02/6502/v1
```

- [Klaus2m5/6502_65C02_functional_tests](https://github.com/Klaus2m5/6502_65C02_functional_tests) (`bin_files/6502_functional_test.bin`)
- [SingleStepTests/65x02](https://github.com/SingleStepTests/65x02) (`6502/v1`)

## Known limitations

- Undocumented (illegal) opcodes are not emulated: the CPU stops ("jammed") and the disassembly shows `???`. Reset to recover.
- During clock stepping, registers and memory update together at the end of each instruction, not partway through it. Bus activity on the pins is exact for every cycle.
- RDY holds the read cycle in place, but the value read is the one present when the instruction started.
- Interrupts are taken at instruction boundaries. The rare hardware quirks (an NMI hijacking a BRK, the extra delay after a taken branch that doesn't cross a page) are not modelled.
- The 65C02 (CMOS) is not modelled yet.

## Licence

6502 Bench is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). You may use, copy, modify and share it for any noncommercial purpose, including personal projects, education and research. Commercial use needs separate permission from the copyright holder. See [NOTICE](NOTICE).
