// Intel 8255 PPI (the INS8255 in the Acorn Atom): three 8-bit ports in mode 0 (simple input and output).
// Registers: 0 port A, 1 port B, 2 port C, 3 control. A control write with bit 7 set chooses the mode and the
// direction of port A, port B and the two halves of port C, and clears every output latch; with bit 7 clear it sets
// or clears one bit of port C (bits 1-3 the bit number, bit 0 the value).
// Inputs come from inA/inB/inC (functions returning the levels on the pins); outputs call onA/onB/onC.
// Not modelled: modes 1 and 2 (strobed and bidirectional), which the Atom does not use.
class M8255 {
  constructor(name) {
    this.name = name || '8255';
    this.inA = () => 0xFF; this.inB = () => 0xFF; this.inC = () => 0xFF;
    this.onA = () => {}; this.onB = () => {}; this.onC = () => {};
    this.reset();
  }
  // RESET: every port an input, latches cleared (control word 9Bh)
  reset() { this.ctl = 0x9B; this.oa = this.ob = this.oc = 0; this.onA(this.pa()); this.onB(this.pb()); this.onC(this.pc()); }
  // the direction masks: a 1 bit is an output
  outA() { return this.ctl & 0x10 ? 0 : 0xFF; }
  outB() { return this.ctl & 0x02 ? 0 : 0xFF; }
  outC() { return (this.ctl & 0x08 ? 0 : 0xF0) | (this.ctl & 0x01 ? 0 : 0x0F); }
  // the levels on the pins: outputs from the latch, inputs from outside
  pa() { const m = this.outA(); return ((this.oa & m) | (this.inA() & ~m)) & 0xFF; }
  pb() { const m = this.outB(); return ((this.ob & m) | (this.inB() & ~m)) & 0xFF; }
  pc() { const m = this.outC(); return ((this.oc & m) | (this.inC() & ~m)) & 0xFF; }
  read(r) {
    switch (r & 3) {
      case 0: return this.pa();
      case 1: return this.pb();
      case 2: return this.pc();
      default: return 0xFF;                  // the control register cannot be read back
    }
  }
  write(r, v) {
    switch (r & 3) {
      case 0: this.oa = v; this.onA(this.pa()); break;
      case 1: this.ob = v; this.onB(this.pb()); break;
      case 2: this.oc = v; this.onC(this.pc()); break;
      default:
        if (v & 0x80) { this.ctl = v; this.oa = this.ob = this.oc = 0; this.onA(this.pa()); this.onB(this.pb()); this.onC(this.pc()); }
        else { const b = v >> 1 & 7; this.oc = v & 1 ? this.oc | 1 << b : this.oc & ~(1 << b); this.onC(this.pc()); }
    }
  }
}
if (typeof module !== 'undefined') module.exports = { M8255 };
