// The parts of a circuit as the simulator sees them.
//
// The simulator solves A x = b (modified nodal analysis). The unknowns x are the voltages of the nets
// B, C, D... (net A is ground, 0 V, and is left out), then extra currents that some parts need
// (a voltage source's current, an inductor's current...).
//
// Every part becomes an Element. An element knows which nets its pins are on and writes ("stamps")
// its own entries into A and b, so the simulator never needs to know what kind of part it is.
// Rows of the nets: row = net index - 1, so ground is row -1, which every stamp skips.
//
// Each row of a net says: the currents leaving the net through every part add up to 0.

class Stamper {
  constructor(n) {
    this.n = n;
    this.A = [];
    for (let i = 0; i < n; i++) this.A.push(new Float64Array(n));
    this.b = new Float64Array(n);
  }

  // add v to A[row][col], skipping ground
  add(row, col, v) {
    if (row >= 0 && col >= 0) this.A[row][col] += v;
  }

  // add v to b[row], skipping ground
  rhs(row, v) {
    if (row >= 0) this.b[row] += v;
  }

  // conductance g between two nets
  conductance(r1, r2, g) {
    this.add(r1, r1, g);
    this.add(r2, r2, g);
    this.add(r1, r2, -g);
    this.add(r2, r1, -g);
  }

  // a fixed current i flowing out of net r1, through the part, into net r2
  current(r1, r2, i) {
    this.rhs(r1, -i);
    this.rhs(r2, i);
  }

  // an extra unknown current (row br) flowing out of net r1, through the part, into net r2
  branchCurrent(r1, r2, br) {
    this.add(r1, br, 1);
    this.add(r2, br, -1);
  }
}

// the time step being solved, given to every element's stamp:
//   t      time at the end of the step
//   dt     length of the step (0 for a DC solve)
//   method "dc"; "trap" (trapezoidal) for a time step; or "be" (backward Euler), used for the
//          first step and for steps with a sudden jump in them, where trapezoidal would ring
//   x      the solution of the previous step (or of the last guess while iterating)

//----------------------------------------------------------------------------------------------------

class Element {
  // comp: the drawn component this came from; nets: the net index of each pin
  constructor(comp, nets) {
    this.comp = comp;
    this.nets = nets;
    this.rows = nets.map((n) => n - 1);
    this.branch = -1; // first extra unknown, set by the simulator
    this.out = -1; // where this element's pin currents go in each saved step, set by the simulator
  }

  // number of extra unknowns (currents) this element adds
  get extraRows() {
    return 0;
  }

  // true if the element changes over time (anything here makes the circuit time based)
  get dynamic() {
    return false;
  }

  // forget anything remembered from a previous run
  reset() {}

  // true if the element jumps suddenly somewhere in the time after t0 up to t1 (a square wave's edge...)
  jumpsBetween(t0, t1) {
    return false;
  }

  // write this element's entries for the step
  stamp(s, step) {}

  // the step was solved: remember whatever the next step needs
  accept(x, step) {}

  // voltage of pin k in solution x
  pinVoltage(x, k) {
    const r = this.rows[k];
    return r >= 0 ? x[r] : 0;
  }

  // voltage from pin 0 to pin 1
  voltageAcross(x) {
    return this.pinVoltage(x, 0) - this.pinVoltage(x, 1);
  }

  // current flowing into the part at each pin, for solution x of the step
  pinCurrents(x, step) {
    return this.rows.map(() => 0);
  }
}

//----------------------------------------------------------------------------------------------------

class ResistorElement extends Element {
  constructor(comp, nets, ohms) {
    super(comp, nets);
    this.ohms = ohms;
  }

  stamp(s) {
    s.conductance(this.rows[0], this.rows[1], 1 / this.ohms);
  }

  pinCurrents(x) {
    const i = this.voltageAcross(x) / this.ohms;
    return [i, -i];
  }
}

//----------------------------------------------------------------------------------------------------
// voltage source: the + side is pin 1 (node2). Its current is an extra unknown, flowing in at the
// + side and through the source to the - side.

class VoltageSourceElement extends Element {
  constructor(comp, nets, wave) {
    super(comp, nets);
    this.wave = wave; // { waveform, value, frequency, offset }
  }

  get extraRows() {
    return 1;
  }

  get dynamic() {
    return this.wave.waveform !== "DC";
  }

  valueAt(t) {
    const w = this.wave;
    return waveValue(w.waveform, w.value, w.frequency, w.offset, t);
  }

  jumpsBetween(t0, t1) {
    return waveJumps(this.wave.waveform, this.wave.frequency, t0, t1);
  }

  stamp(s, step) {
    const [r1, r2] = this.rows;
    const br = this.branch;
    // V(+) - V(-) = source voltage
    s.add(br, r2, 1);
    s.add(br, r1, -1);
    s.rhs(br, this.valueAt(step.t));
    // its current leaves the + side net and comes back at the - side
    s.branchCurrent(r2, r1, br);
  }

  pinCurrents(x) {
    const i = x[this.branch];
    return [-i, i];
  }
}

//----------------------------------------------------------------------------------------------------
// capacitor: for a time step it acts like a conductance plus a current source (a "companion model")
// built from its voltage and current at the end of the previous step.
//   trapezoidal:    i = (2C/dt) (v - vPrev) - iPrev
//   backward Euler: i = (C/dt) (v - vPrev)

class CapacitorElement extends Element {
  constructor(comp, nets, farads, startVolts) {
    super(comp, nets);
    this.farads = farads;
    this.startVolts = startVolts;
    this.reset();
  }

  get dynamic() {
    return true;
  }

  reset() {
    this.vPrev = this.startVolts; // voltage at the end of the previous step
    this.iPrev = 0; // current at the end of the previous step
  }

  // conductance and current source standing in for the capacitor over this step: i = g * v - iEq
  companion(step) {
    if (step.method === "trap") {
      const g = (2 * this.farads) / step.dt;
      return { g, iEq: g * this.vPrev + this.iPrev };
    }
    const g = this.farads / step.dt;
    return { g, iEq: g * this.vPrev };
  }

  stamp(s, step) {
    if (step.method === "dc") return; // open circuit
    const [r1, r2] = this.rows;
    const { g, iEq } = this.companion(step);
    s.conductance(r1, r2, g);
    s.current(r2, r1, iEq);
  }

  accept(x, step) {
    this.iPrev = this.pinCurrents(x, step)[0];
    this.vPrev = this.voltageAcross(x);
  }

  pinCurrents(x, step) {
    if (step.method === "dc") return [0, 0];
    const { g, iEq } = this.companion(step);
    const i = g * this.voltageAcross(x) - iEq;
    return [i, -i];
  }
}

//----------------------------------------------------------------------------------------------------
// inductor: its current is an extra unknown, flowing from pin 0 to pin 1 through the inductor.
//   trapezoidal:    v + vPrev = (2L/dt) (i - iPrev)
//   backward Euler: v = (L/dt) (i - iPrev)

class InductorElement extends Element {
  constructor(comp, nets, henries, startAmps) {
    super(comp, nets);
    this.henries = henries;
    this.startAmps = startAmps;
    this.reset();
  }

  get extraRows() {
    return 1;
  }

  get dynamic() {
    return true;
  }

  reset() {
    this.iPrev = this.startAmps; // current at the end of the previous step
    this.vPrev = 0; // voltage at the end of the previous step
  }

  stamp(s, step) {
    const [r1, r2] = this.rows;
    const br = this.branch;
    s.branchCurrent(r1, r2, br);
    if (step.method === "dc") {
      // a wire: V1 - V2 = 0
      s.add(br, r1, 1);
      s.add(br, r2, -1);
      return;
    }
    s.add(br, r1, 1);
    s.add(br, r2, -1);
    if (step.method === "trap") {
      // V1 - V2 - (2L/dt) i = -(2L/dt) iPrev - vPrev
      const z = (2 * this.henries) / step.dt;
      s.add(br, br, -z);
      s.rhs(br, -z * this.iPrev - this.vPrev);
    } else {
      // V1 - V2 - (L/dt) i = -(L/dt) iPrev
      const z = this.henries / step.dt;
      s.add(br, br, -z);
      s.rhs(br, -z * this.iPrev);
    }
  }

  accept(x) {
    this.iPrev = x[this.branch];
    this.vPrev = this.voltageAcross(x);
  }

  pinCurrents(x) {
    const i = x[this.branch];
    return [i, -i];
  }
}

//----------------------------------------------------------------------------------------------------
// current source: pushes its current through itself from pin 0 to pin 1, so it comes out at pin 1

class CurrentSourceElement extends Element {
  constructor(comp, nets, wave) {
    super(comp, nets);
    this.wave = wave; // { waveform, value, frequency, offset }
  }

  get dynamic() {
    return this.wave.waveform !== "DC";
  }

  valueAt(t) {
    const w = this.wave;
    return waveValue(w.waveform, w.value, w.frequency, w.offset, t);
  }

  jumpsBetween(t0, t1) {
    return waveJumps(this.wave.waveform, this.wave.frequency, t0, t1);
  }

  stamp(s, step) {
    s.current(this.rows[0], this.rows[1], this.valueAt(step.t));
  }

  pinCurrents(x, step) {
    const i = this.valueAt(step.t);
    return [i, -i];
  }
}

//----------------------------------------------------------------------------------------------------
// switch: its current is an extra unknown. Closed, the row says V1 - V2 = 0 (a perfect wire);
// open, it says the current is 0. mode is "Closed", "Open", "Closes" or "Opens" (at time).

class SwitchElement extends Element {
  constructor(comp, nets, mode, time) {
    super(comp, nets);
    this.mode = mode;
    this.time = time;
  }

  get extraRows() {
    return 1;
  }

  get dynamic() {
    return this.mode === "Closes" || this.mode === "Opens";
  }

  closedAt(t) {
    return switchClosedAt(this.mode, this.time, t);
  }

  jumpsBetween(t0, t1) {
    return this.dynamic && t0 < this.time && this.time <= t1;
  }

  stamp(s, step) {
    const [r1, r2] = this.rows;
    const br = this.branch;
    s.branchCurrent(r1, r2, br);
    if (this.closedAt(step.t)) {
      s.add(br, r1, 1);
      s.add(br, r2, -1);
    } else {
      s.add(br, br, 1);
    }
  }

  pinCurrents(x) {
    const i = x[this.branch];
    return [i, -i];
  }
}

// is a switch closed at time t (a switch that changes does so at time "at")
function switchClosedAt(mode, at, t) {
  if (mode === "Closes") return t >= at;
  if (mode === "Opens") return t < at;
  return mode === "Closed";
}

//----------------------------------------------------------------------------------------------------
// potentiometer: a resistor with a wiper (pin 2). position 0..1 is how far the wiper is from pin 1
// toward pin 0, so the resistance from pin 1 to the wiper is position * R

class PotentiometerElement extends Element {
  constructor(comp, nets, ohms, position) {
    super(comp, nets);
    // never exactly 0 ohms (that would be an infinite conductance)
    this.r0 = Math.max(ohms * (1 - position), 1e-3); // pin 0 to wiper
    this.r1 = Math.max(ohms * position, 1e-3); // wiper to pin 1
  }

  stamp(s) {
    s.conductance(this.rows[0], this.rows[2], 1 / this.r0);
    s.conductance(this.rows[2], this.rows[1], 1 / this.r1);
  }

  pinCurrents(x) {
    const vw = this.pinVoltage(x, 2);
    const i0 = (this.pinVoltage(x, 0) - vw) / this.r0;
    const i1 = (this.pinVoltage(x, 1) - vw) / this.r1;
    return [i0, i1, -i0 - i1];
  }
}

//----------------------------------------------------------------------------------------------------
// source waveforms

const WAVEFORMS = ["DC", "Sine (AC)", "Square", "Triangle", "Sawtooth"];

// voltage of a source at time t. amp is the DC voltage or the peak of the wave.
// Every wave starts at its offset (or its peak, for square) at t = 0.
function waveValue(waveform, amp, freq, offset, t) {
  if (waveform === "DC") return amp;
  const cycles = freq * t;
  const frac = cycles - Math.floor(cycles);
  switch (waveform) {
    case "Sine (AC)":
      return offset + amp * Math.sin(2 * Math.PI * cycles);
    case "Square":
      return offset + (frac < 0.5 ? amp : -amp);
    case "Triangle": {
      const f = (frac + 0.25) % 1; // starts at 0, rising
      return offset + amp * (1 - 4 * Math.abs(f - 0.5));
    }
    case "Sawtooth": {
      const f = (frac + 0.5) % 1; // starts at 0, rising
      return offset + amp * (2 * f - 1);
    }
  }
  return amp;
}

// true if a wave jumps suddenly somewhere after t0 up to t1: square waves at every half cycle,
// sawtooths once a cycle (half way through, as they start at 0)
function waveJumps(waveform, freq, t0, t1) {
  if (waveform === "Square") return Math.floor(2 * freq * t1) !== Math.floor(2 * freq * t0);
  if (waveform === "Sawtooth") return Math.floor(freq * t1 + 0.5) !== Math.floor(freq * t0 + 0.5);
  return false;
}
