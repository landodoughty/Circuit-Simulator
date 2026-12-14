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

  // a part whose pin currents depend on its pin voltages in some curved way (diodes, transistors...),
  // replaced by its tangent at the guess: pin voltages V give currents I (flowing into the part at each
  // pin) and G[j][k] = how fast the current into pin j changes with the voltage of pin k. Near the guess
  // the current into pin j is I[j] + sum over k of G[j][k] (v_k - V[k]).
  linearized(rows, I, G, V) {
    for (let j = 0; j < rows.length; j++) {
      let c = I[j];
      for (let k = 0; k < rows.length; k++) {
        this.add(rows[j], rows[k], G[j][k]);
        c -= G[j][k] * V[k];
      }
      this.rhs(rows[j], -c);
    }
  }
}

// the time step being solved, given to every element's stamp:
//   t      time at the end of the step
//   dt     length of the step (0 for a DC solve)
//   method "dc"; "trap" (trapezoidal) for a time step; or "be" (backward Euler), used for the
//          first step and for steps with a sudden jump in them, where trapezoidal would ring
//   x      the solution of the previous step (null for the first)
//   guess  the solution being improved on, for parts that curve (nonlinear), which are solved by
//          guessing, writing their tangent at the guess, solving, and repeating until it settles
//   scale  how much of their value the sources give (1; less while easing into a hard circuit)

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

  // true if its currents aren't simply proportional to its voltages (it needs the guess of the step).
  // Such an element sets this.limited when it held back a big jump in the guess, which means the
  // guesses haven't settled yet.
  get nonlinear() {
    return false;
  }

  // which of its pins a current can flow between through it: groups of pins (-1 is ground). Used to
  // find parts of the circuit with no path to ground (Graph.tieIslands).
  get pinGroups() {
    return [this.nets.map((n, k) => k)];
  }

  // forget anything remembered from a previous run
  reset() {}

  // carry on from old, the same part's element in the solver this one replaces (live runs)
  carry(old) {}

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
    s.rhs(br, this.valueAt(step.t) * (step.scale ?? 1));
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

  carry(old) {
    this.vPrev = old.vPrev;
    this.iPrev = old.iPrev;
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

  carry(old) {
    this.iPrev = old.iPrev;
    this.vPrev = old.vPrev;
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

  // its current is set whatever the voltage, so it doesn't fix the voltage of anything
  get pinGroups() {
    return [[0], [1]];
  }

  stamp(s, step) {
    s.current(this.rows[0], this.rows[1], this.valueAt(step.t) * (step.scale ?? 1));
  }

  pinCurrents(x, step) {
    const i = this.valueAt(step.t) * (step.scale ?? 1);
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

  // only a switch that is always closed is always a path
  get pinGroups() {
    return this.mode === "Closed" ? [[0, 1]] : [[0], [1]];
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
// transformer: two coils on one core. Primary from pin 0 to pin 1, secondary from pin 2 to pin 3; the
// dots are at pins 0 and 2. Each coil's current (flowing in at its dotted pin) is an extra unknown.
//   v1 = L1 di1/dt + M di2/dt,   v2 = M di1/dt + L2 di2/dt
// L2 = L1 ratio^2 (ratio: secondary turns per primary turn), M = k sqrt(L1 L2) (k: coupling, 0 to 1).
// Steps are written like the inductor's (trapezoidal or backward Euler).

class TransformerElement extends Element {
  constructor(comp, nets, { inductance, ratio, coupling }) {
    super(comp, nets);
    this.l1 = inductance;
    this.l2 = inductance * ratio * ratio;
    // perfect coupling (k = 1) is just short of it, so the coils' equations stay independent
    this.m = Math.min(coupling, 0.99999) * Math.sqrt(this.l1 * this.l2);
    this.reset();
  }

  get extraRows() {
    return 2;
  }

  get dynamic() {
    return true;
  }

  // the coils aren't connected to each other
  get pinGroups() {
    return [[0, 1], [2, 3]];
  }

  reset() {
    this.i1Prev = 0;
    this.i2Prev = 0;
    this.v1Prev = 0;
    this.v2Prev = 0;
  }

  carry(old) {
    this.i1Prev = old.i1Prev;
    this.i2Prev = old.i2Prev;
    this.v1Prev = old.v1Prev;
    this.v2Prev = old.v2Prev;
  }

  stamp(s, step) {
    const [p1, p2, s1, s2] = this.rows;
    const b1 = this.branch;
    const b2 = this.branch + 1;
    s.branchCurrent(p1, p2, b1);
    s.branchCurrent(s1, s2, b2);
    s.add(b1, p1, 1);
    s.add(b1, p2, -1);
    s.add(b2, s1, 1);
    s.add(b2, s2, -1);
    if (step.method === "dc") return; // both coils are wires
    // trapezoidal: v + vPrev = (2/dt) (L di + M di'); backward Euler: v = (1/dt) (L di + M di')
    const trap = step.method === "trap";
    const f = (trap ? 2 : 1) / step.dt;
    s.add(b1, b1, -f * this.l1);
    s.add(b1, b2, -f * this.m);
    s.rhs(b1, -f * (this.l1 * this.i1Prev + this.m * this.i2Prev) - (trap ? this.v1Prev : 0));
    s.add(b2, b1, -f * this.m);
    s.add(b2, b2, -f * this.l2);
    s.rhs(b2, -f * (this.m * this.i1Prev + this.l2 * this.i2Prev) - (trap ? this.v2Prev : 0));
  }

  accept(x) {
    this.i1Prev = x[this.branch];
    this.i2Prev = x[this.branch + 1];
    this.v1Prev = this.voltageAcross(x);
    this.v2Prev = this.pinVoltage(x, 2) - this.pinVoltage(x, 3);
  }

  pinCurrents(x) {
    const i1 = x[this.branch];
    const i2 = x[this.branch + 1];
    return [i1, -i1, i2, -i2];
  }
}

//----------------------------------------------------------------------------------------------------
// semiconductor junctions

const VT = 0.025852; // thermal voltage at room temperature (300 K)
const GMIN = 1e-12; // tiny conductance across every junction, so an off junction never leaves a net floating

// e^v, but growing in a straight line past e^80 so a wild guess can't overflow
function safeExp(v) {
  return v > 80 ? Math.exp(80) * (1 + v - 80) : Math.exp(v);
}

// SPICE's limit on how far a junction's voltage may move in one guess. The current grows so fast
// (10x every 60 mV) that a full jump would overshoot wildly; past vCrit, moves are cut to a log step.
function limitJunction(vNew, vOld, nVt, vCrit) {
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * nVt) {
    if (vOld > 0) {
      const arg = 1 + (vNew - vOld) / nVt;
      return arg > 0 ? vOld + nVt * Math.log(arg) : vCrit;
    }
    return nVt * Math.log(vNew / nVt);
  }
  return vNew;
}

// voltage where a junction's current starts growing quickly (where limiting starts)
function criticalVoltage(is, nVt) {
  return nVt * Math.log(nVt / (Math.SQRT2 * is));
}

//----------------------------------------------------------------------------------------------------
// diode: current flows from the anode (pin 0) to the cathode (pin 1)
//   i = Is (e^(v / n Vt) - 1)
// model: vf (forward voltage at 10 mA), n (ideality), bv (reverse breakdown voltage of a zener, or 0).
// A zener conducts backward past bv: 1 mA at exactly bv, growing 10x every 60 mV past it.

const ZENER_KNEE = 1e-3;

class DiodeElement extends Element {
  constructor(comp, nets, model) {
    super(comp, nets);
    this.nVt = model.n * VT;
    this.is = 0.01 / Math.exp(model.vf / this.nVt);
    this.bv = model.bv || 0;
    this.vCrit = criticalVoltage(this.is, this.nVt);
    this.vCritB = criticalVoltage(ZENER_KNEE, VT);
    this.reset();
  }

  get nonlinear() {
    return true;
  }

  reset() {
    this.vd = 0; // junction voltage the last guess used
    this.limited = false;
  }

  // current from anode to cathode at junction voltage v, and its slope
  iv(v) {
    const e = safeExp(v / this.nVt);
    let i = this.is * (e - 1) + GMIN * v;
    let g = (this.is / this.nVt) * e + GMIN;
    if (this.bv > 0) {
      const eb = safeExp((-v - this.bv) / VT);
      i -= ZENER_KNEE * eb;
      g += (ZENER_KNEE / VT) * eb;
    }
    return { i, g };
  }

  stamp(s, step) {
    const v = this.voltageAcross(step.guess);
    let vd;
    if (this.bv > 0 && v < 0) {
      // limit the breakdown side the same way, measured from the breakdown voltage
      vd = -this.bv - limitJunction(-v - this.bv, -this.vd - this.bv, VT, this.vCritB);
    } else {
      vd = limitJunction(v, this.vd, this.nVt, this.vCrit);
    }
    this.limited = Math.abs(vd - v) > 1e-12;
    this.vd = vd;
    const { i, g } = this.iv(vd);
    s.linearized(this.rows, [i, -i], [[g, -g], [-g, g]], [vd, 0]);
  }

  pinCurrents(x) {
    const i = this.iv(this.voltageAcross(x)).i;
    return [i, -i];
  }
}

//----------------------------------------------------------------------------------------------------
// bipolar transistor (Ebers-Moll): pins 0 = collector, 1 = base, 2 = emitter. pnp turns every voltage
// and current around. With vbe, vbc the base-emitter and base-collector junction voltages:
//   iF = Is (e^(vbe/Vt) - 1),  iR = Is (e^(vbc/Vt) - 1)
//   into the collector: iF - iR (1 + 1/betaR),  into the base: iF/betaF + iR/betaR
// so in the active region the collector carries beta times the base current.

const BJT_IS = 1e-14; // gives about 0.65 V base-emitter at 1 mA
const BJT_BETA_R = 1;

class BjtElement extends Element {
  constructor(comp, nets, { pnp, beta }) {
    super(comp, nets);
    this.p = pnp ? -1 : 1;
    this.betaF = beta;
    this.vCrit = criticalVoltage(BJT_IS, VT);
    this.reset();
  }

  get nonlinear() {
    return true;
  }

  reset() {
    this.vbe = 0; // junction voltages the last guess used
    this.vbc = 0;
    this.limited = false;
  }

  // currents into the collector, base and emitter, and how each changes with each pin's voltage,
  // at junction voltages vbe, vbc (pin voltages: emitter at 0)
  model(vbe, vbc) {
    const p = this.p;
    const ef = safeExp(vbe / VT);
    const er = safeExp(vbc / VT);
    const iF = BJT_IS * (ef - 1) + GMIN * vbe;
    const iR = BJT_IS * (er - 1) + GMIN * vbc;
    const gf = (BJT_IS / VT) * ef + GMIN;
    const gr = (BJT_IS / VT) * er + GMIN;
    const kr = 1 + 1 / BJT_BETA_R;
    const ic = iF - iR * kr;
    const ib = iF / this.betaF + iR / BJT_BETA_R;
    // columns: collector, base, emitter (vbe = vb - ve, vbc = vb - vc)
    const gc = [gr * kr, gf - gr * kr, -gf];
    const gb = [-gr / BJT_BETA_R, gf / this.betaF + gr / BJT_BETA_R, -gf / this.betaF];
    const ge = gc.map((g, k) => -g - gb[k]);
    return { I: [p * ic, p * ib, -p * (ic + ib)], G: [gc, gb, ge] };
  }

  stamp(s, step) {
    const p = this.p;
    const x = step.guess;
    const vbe = limitJunction(p * (this.pinVoltage(x, 1) - this.pinVoltage(x, 2)), this.vbe, VT, this.vCrit);
    const vbc = limitJunction(p * (this.pinVoltage(x, 1) - this.pinVoltage(x, 0)), this.vbc, VT, this.vCrit);
    this.limited = Math.abs(vbe - p * (this.pinVoltage(x, 1) - this.pinVoltage(x, 2))) > 1e-12 ||
      Math.abs(vbc - p * (this.pinVoltage(x, 1) - this.pinVoltage(x, 0))) > 1e-12;
    this.vbe = vbe;
    this.vbc = vbc;
    const { I, G } = this.model(vbe, vbc);
    // pin voltages that give those junction voltages (only differences matter)
    s.linearized(this.rows, I, G, [p * (vbe - vbc), p * vbe, 0]);
  }

  pinCurrents(x) {
    const p = this.p;
    const vb = this.pinVoltage(x, 1);
    return this.model(p * (vb - this.pinVoltage(x, 2)), p * (vb - this.pinVoltage(x, 0))).I;
  }
}

//----------------------------------------------------------------------------------------------------
// MOSFET (square law): pins 0 = drain, 1 = gate, 2 = source. No current flows into the gate.
// With vov = vgs - vth (how far the gate is past the threshold), the drain current is
//   off (vov <= 0): 0;  vds < vov: k (vov vds - vds^2/2)(1 + lambda vds);  else: k/2 vov^2 (1 + lambda vds)
// It works either way round: when the drain is below the source they swap. p-channel turns every
// voltage and current around (its threshold is given as a size, like the n-channel's).

const MOS_LAMBDA = 0.01;

class MosfetElement extends Element {
  constructor(comp, nets, { pChannel, vth, k }) {
    super(comp, nets);
    this.p = pChannel ? -1 : 1;
    this.vth = vth;
    this.k = k;
    this.reset();
  }

  get nonlinear() {
    return true;
  }

  // the gate takes no current
  get pinGroups() {
    return [[0, 2], [1]];
  }

  reset() {
    this.vgs = 0; // gate voltage (from whichever of drain and source acts as the source) of the last guess
    this.limited = false;
  }

  // drain current and its slopes for gate voltage vgs and drain voltage vds >= 0 (both from the source)
  square(vgs, vds) {
    const vov = vgs - this.vth;
    const k = this.k;
    const lam = MOS_LAMBDA;
    if (vov <= 0) return { id: GMIN * vds, gm: 0, gds: GMIN };
    if (vds < vov) {
      const a = vov * vds - (vds * vds) / 2;
      return {
        id: k * a * (1 + lam * vds) + GMIN * vds,
        gm: k * vds * (1 + lam * vds),
        gds: k * (vov - vds) * (1 + lam * vds) + lam * k * a + GMIN,
      };
    }
    return { id: (k / 2) * vov * vov * (1 + lam * vds) + GMIN * vds, gm: k * vov * (1 + lam * vds), gds: (lam * k / 2) * vov * vov + GMIN };
  }

  // currents into drain, gate, source and their slopes, for pin voltages v (gate voltage limited)
  model(v, limit) {
    const p = this.p;
    // which of drain (0) and source (2) acts as the source: the lower one (higher, for p-channel)
    const d = p * (v[0] - v[2]) >= 0 ? 0 : 2;
    const sr = 2 - d;
    let vgs = p * (v[1] - v[sr]);
    if (limit) {
      // the current grows with the square of the gate voltage, so big jumps in it overshoot: move at
      // most 1 V per guess once past the threshold
      const lim = this.vgs + Math.max(-1, Math.min(1, vgs - this.vgs));
      if (vgs > this.vth - 0.5 && Math.abs(vgs - this.vgs) > 1) {
        this.limited = true;
        vgs = lim;
      }
      this.vgs = vgs;
    }
    const vds = p * (v[d] - v[sr]);
    const { id, gm, gds } = this.square(vgs, vds);
    const I = [0, 0, 0];
    I[d] = p * id;
    I[sr] = -p * id;
    const G = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    G[d][d] = gds;
    G[d][1] = gm;
    G[d][sr] = -gm - gds;
    for (let c = 0; c < 3; c++) G[sr][c] = -G[d][c];
    // pin voltages matching the (limited) gate voltage
    const V = [...v];
    V[1] = v[sr] + p * vgs;
    return { I, G, V };
  }

  stamp(s, step) {
    const x = step.guess;
    this.limited = false;
    const { I, G, V } = this.model([0, 1, 2].map((k) => this.pinVoltage(x, k)), true);
    s.linearized(this.rows, I, G, V);
  }

  pinCurrents(x) {
    return this.model([0, 1, 2].map((k) => this.pinVoltage(x, k)), false).I;
  }
}

//----------------------------------------------------------------------------------------------------
// op-amp: pins 0 = - input, 1 = + input, 2 = output. No current flows into the inputs. The output is
// a voltage (from ground) that follows gain * (V+ - V-), leveling off smoothly at the supply rails:
//   Vout = mid + half * tanh(gain * (V+ - V-) / half)    (mid, half: middle of and half the rails' span)
// Its current is an extra unknown: the current the output pushes out into its net.
//
// With positive feedback (a Schmitt trigger...) there is also a balanced answer between the rails that
// a real op-amp can't stay at; the simulator checks for it (Simulator.settleLatches) using forced and
// kick below.

class OpAmpElement extends Element {
  constructor(comp, nets, { gain, high, low }) {
    super(comp, nets);
    this.gain = gain;
    this.mid = (high + low) / 2;
    this.half = (high - low) / 2;
    this.forced = null; // when set, the output is held at this voltage (to see what the circuit does)
    this.kick = null; // when set, the next guess starts as if far out on the tanh curve at this value
  }

  get mayLatch() {
    return true;
  }

  // the inputs take no current; the output is a voltage from ground
  get pinGroups() {
    return [[0], [1], [2, -1]];
  }

  // V+ - V- in solution x
  inputDiff(x) {
    return this.pinVoltage(x, 1) - this.pinVoltage(x, 0);
  }

  // true if the output in solution x is between the rails, not leveled off at one
  linearAt(x) {
    return Math.abs((this.gain * this.inputDiff(x)) / this.half) < 10;
  }

  get extraRows() {
    return 1;
  }

  get nonlinear() {
    return true;
  }

  stamp(s, step) {
    const [rm, rp, ro] = this.rows;
    const br = this.branch;
    // the output's current comes into its net from the op-amp (and its supplies, not drawn)
    s.add(ro, br, -1);
    if (this.forced !== null) {
      s.add(br, ro, 1);
      s.rhs(br, this.forced);
      return;
    }
    // where on the tanh curve the guess is; past 20 it is flat (tanh(20) = 1 to 17 places), so a wild
    // guess far out on it is pulled back, which changes nothing
    let u = (this.gain * this.inputDiff(step.guess)) / this.half;
    u = Math.max(-20, Math.min(20, u));
    if (this.kick !== null) {
      u = this.kick;
      this.kick = null;
    }
    const t = Math.tanh(u);
    const f = this.mid + this.half * t; // output voltage at the guess
    const slope = this.gain * (1 - t * t); // how fast it changes with V+ - V-
    const vd = (u * this.half) / this.gain;
    // Vout - slope (V+ - V-) = f - slope vd
    s.add(br, ro, 1);
    s.add(br, rp, -slope);
    s.add(br, rm, slope);
    s.rhs(br, f - slope * vd);
  }

  pinCurrents(x) {
    return [0, 0, -x[this.branch]];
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
