# 6502 Bench: PET branch (Commodore PET 2001-N / CBM 3000 series)

This branch turns 6502 Bench into a Commodore PET with the "Dynamic PET" main board (assembly 320351): the 6502 with its pinout, bus timing, disassembly and debug points, wired to the PET's interface chips.

- **Machine**: 8K, 16K or 32K of RAM, the 1K screen at 8000h, ROM sockets UD3 to UD9, two 6520 PIAs (E810h, E820h) and a 6522 VIA (E840h). BASIC 2 or BASIC 4, graphic keyboard.
- **Video**: functional. The 40 x 25 picture is drawn from the screen RAM through the character ROM once per frame; the VIDEO ON signal is timed from the line counter and drives the 60 Hz interrupt through PIA 1 CB1.
- **Keyboard**: the graphic keyboard matrix, from the PC keyboard by character or the on-screen keyboard.
- **Programs**: load a `.prg` file straight into memory, save the BASIC program as a `.prg`.
- **Cassette unit** (`src/pettape.js`): a C2N on cassette port 1, as a signal. SENSE is PIA 1 PA4, the motor PIA 1 CB2, READ PIA 1 CA1 and WRITE VIA PB3; the tape moves while a key is down and the motor has power. A `.prg` is laid out as the kernal's own train of short, medium and long pulses (header and program blocks, each written twice), or a `.tap` image is played as it is, and the kernal's `LOAD` reads it. `SAVE` is timed from the WRITE line and decoded back into a `.prg`. `tests/pet-test.js` covers the encoding and the decoder without a ROM.
- **Sound**: the VIA's shift register on CB2, as used by PET sound add-ons.
- **Memory and I/O chips, with faults**: every memory chip and the three interface chips (UC7 PIA 1, UC6 PIA 2, UC5 VIA) have live pins wired as on the 320349 logic diagram; click a pin to hold its line high or low or to disconnect it. Faults on the interface chips' clock, chip selects, R/W, register selects, data, RESET, IRQ and port lines act as on the board.
- **Debugging**: memory bitmap of RAM, screen, ROMs and the character ROM, tinted by BASIC's use of memory; a PET hardware panel (both PIAs, the VIA, video and interrupt state); a log of every access to the interface chips; a text listing with the BASIC program.
- **Not yet**: cassette port 2, data files on tape, IEEE-488 devices (disk drives), the business keyboard, circuit-level video.

**ROMs are not included.** Load your own with the Load ROM folder button, which takes the folder holding the files under their standard names; click a socket in the row under the screen to fit any other ROM there: `basic-2-c000`, `basic-2-d000`, `edit-2-n`, `kernal-2` and `characters-2` for BASIC 2; `basic-4-b000`, `basic-4-c000`, `basic-4-d000`, `edit-4-n` and `kernal-4` for BASIC 4. Open `6502-bench.html` from this folder. The chips are `src/m6821.js` and `src/m6522.js`, the machine is `src/pet.js`; `node tests/pet-test.js` checks them with a small synthetic ROM.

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
| `6502-bench.html` | The application: layout, pin model, cycle engine and panels; loads the two files in `src/` |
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
