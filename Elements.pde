//The parts of a circuit as the simulator sees them.
//
//The simulator solves A x = b (modified nodal analysis). The unknowns x are the voltages of the nets
//B, C, D... (net A is ground, 0 V, and is left out), then extra currents that some parts need
//(a voltage source's current, an inductor's current...).
//
//Every part becomes an Element. An element knows which nets its pins are on and writes ("stamps")
//its own entries into A and b, so the simulator never needs to know what kind of part it is.
//Rows of the nets: row = net index - 1, so ground is row -1, which every stamp skips.
//
//Each row of a net says: the currents leaving the net through every part add up to 0.

class Stamper {
  int n;
  double[][] A;
  double[] b;

  Stamper(int n) {
    this.n = n;
    A = new double[n][n];
    b = new double[n];
  }

  //add v to A[row][col], skipping ground
  void add(int row, int col, double v) {
    if (row >= 0 && col >= 0) A[row][col] += v;
  }

  //add v to b[row], skipping ground
  void rhs(int row, double v) {
    if (row >= 0) b[row] += v;
  }

  //conductance g between two nets
  void conductance(int r1, int r2, double g) {
    add(r1, r1, g);
    add(r2, r2, g);
    add(r1, r2, -g);
    add(r2, r1, -g);
  }

  //a fixed current i flowing out of net r1, through the part, into net r2
  void current(int r1, int r2, double i) {
    rhs(r1, -i);
    rhs(r2, i);
  }

  //an extra unknown current (row br) flowing out of net r1, through the part, into net r2
  void branchCurrent(int r1, int r2, int br) {
    add(r1, br, 1);
    add(r2, br, -1);
  }

  //a part whose pin currents depend on its pin voltages in some curved way (diodes, transistors...),
  //replaced by its tangent at the guess: pin voltages V give currents I (flowing into the part at each
  //pin) and G[j][k] = how fast the current into pin j changes with the voltage of pin k. Near the guess
  //the current into pin j is I[j] + sum over k of G[j][k] (v_k - V[k]).
  void linearized(int[] rows, double[] I, double[][] G, double[] V) {
    for (int j = 0; j < rows.length; j++) {
      double c = I[j];
      for (int k = 0; k < rows.length; k++) {
        add(rows[j], rows[k], G[j][k]);
        c -= G[j][k] * V[k];
      }
      rhs(rows[j], -c);
    }
  }
}

//the time step being solved, given to every element's stamp
class Step {
  double t;//time at the end of the step
  double dt;//length of the step (0 for a DC solve)
  //"dc"; "trap" (trapezoidal) for a time step; or "be" (backward Euler), used for the first step
  //and for steps with a sudden jump in them, where trapezoidal would ring
  String method;
  double[] x;//the solution of the previous step (null for the first)
  //the solution being improved on, for parts that curve (nonlinear), which are solved by guessing,
  //writing their tangent at the guess, solving, and repeating until it settles
  double[] guess;
  double scale = 1;//how much of their value the sources give (1; less while easing into a hard circuit)

  Step(double t, double dt, String method, double[] x) {
    this.t = t;
    this.dt = dt;
    this.method = method;
    this.x = x;
  }

  //the same step with the sources turned to scale
  Step scaled(double scale) {
    Step s = new Step(t, dt, method, x);
    s.scale = scale;
    return s;
  }

  boolean dc() {
    return method.equals("dc");
  }

  boolean trap() {
    return method.equals("trap");
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

class Element {
  Component comp;//the drawn component this came from
  int[] nets;//net index of each pin
  int[] rows;//row of each pin's net (-1 for ground)
  int branch = -1;//first extra unknown, set by the simulator
  int out = -1;//where this element's pin currents go in each saved step, set by the simulator

  Element(Component comp, int[] nets) {
    this.comp = comp;
    this.nets = nets;
    rows = new int[nets.length];
    for (int k = 0; k < nets.length; k++) rows[k] = nets[k] - 1;
  }

  //number of extra unknowns (currents) this element adds
  int extraRows() {
    return 0;
  }

  //true if the element changes over time (anything here makes the circuit time based)
  boolean dynamic() {
    return false;
  }

  //true if its currents aren't simply proportional to its voltages (it needs the guess of the step).
  //Such an element sets limited when it held back a big jump in the guess, which means the guesses
  //haven't settled yet.
  boolean nonlinear() {
    return false;
  }
  boolean limited = false;

  //which of its pins a current can flow between through it: groups of pins (-1 is ground). Used to
  //find parts of the circuit with no path to ground (Graph.tieIslands).
  int[][] pinGroups() {
    int[] all = new int[nets.length];
    for (int k = 0; k < nets.length; k++) all[k] = k;
    return new int[][] {all};
  }

  //forget anything remembered from a previous run
  void reset() {
  }

  //carry on from old, the same part's element in the solver this one replaces (live runs)
  void carry(Element old) {
  }

  //true if the element jumps suddenly somewhere in the time after t0 up to t1 (a square wave's edge...)
  boolean jumpsBetween(double t0, double t1) {
    return false;
  }

  //write this element's entries for the step
  void stamp(Stamper s, Step step) {
  }

  //the step was solved: remember whatever the next step needs
  void accept(double[] x, Step step) {
  }

  //voltage of pin k in solution x
  double pinVoltage(double[] x, int k) {
    return rows[k] >= 0 ? x[rows[k]] : 0;
  }

  //voltage from pin 0 to pin 1
  double voltageAcross(double[] x) {
    return pinVoltage(x, 0) - pinVoltage(x, 1);
  }

  //current flowing into the part at each pin, for solution x of the step
  double[] pinCurrents(double[] x, Step step) {
    return new double[rows.length];
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

class ResistorElement extends Element {
  double ohms;

  ResistorElement(Component comp, int[] nets, double ohms) {
    super(comp, nets);
    this.ohms = ohms;
  }

  void stamp(Stamper s, Step step) {
    s.conductance(rows[0], rows[1], 1 / ohms);
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = voltageAcross(x) / ohms;
    return new double[] {i, -i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//voltage source: the + side is pin 1 (node2). Its current is an extra unknown, flowing in at the
//+ side and through the source to the - side.

class VoltageSourceElement extends Element {
  String waveform;
  double value, frequency, offset;

  VoltageSourceElement(Component comp, int[] nets, String waveform, double value, double frequency, double offset) {
    super(comp, nets);
    this.waveform = waveform;
    this.value = value;
    this.frequency = frequency;
    this.offset = offset;
  }

  int extraRows() {
    return 1;
  }

  boolean dynamic() {
    return !waveform.equals("DC");
  }

  double valueAt(double t) {
    return waveValue(waveform, value, frequency, offset, t);
  }

  boolean jumpsBetween(double t0, double t1) {
    return waveJumps(waveform, frequency, t0, t1);
  }

  void stamp(Stamper s, Step step) {
    int r1 = rows[0], r2 = rows[1];
    //V(+) - V(-) = source voltage
    s.add(branch, r2, 1);
    s.add(branch, r1, -1);
    s.rhs(branch, valueAt(step.t) * step.scale);
    //its current leaves the + side net and comes back at the - side
    s.branchCurrent(r2, r1, branch);
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = x[branch];
    return new double[] {-i, i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//capacitor: for a time step it acts like a conductance plus a current source (a "companion model")
//built from its voltage and current at the end of the previous step.
//  trapezoidal:    i = (2C/dt) (v - vPrev) - iPrev
//  backward Euler: i = (C/dt) (v - vPrev)

class CapacitorElement extends Element {
  double farads, startVolts;
  double vPrev;//voltage at the end of the previous step
  double iPrev;//current at the end of the previous step

  CapacitorElement(Component comp, int[] nets, double farads, double startVolts) {
    super(comp, nets);
    this.farads = farads;
    this.startVolts = startVolts;
    reset();
  }

  boolean dynamic() {
    return true;
  }

  void reset() {
    vPrev = startVolts;
    iPrev = 0;
  }

  void carry(Element old) {
    vPrev = ((CapacitorElement) old).vPrev;
    iPrev = ((CapacitorElement) old).iPrev;
  }

  //conductance and current source standing in for the capacitor over this step: i = g * v - iEq
  double g(Step step) {
    return (step.trap() ? 2 : 1) * farads / step.dt;
  }

  double iEq(Step step) {
    return step.trap() ? g(step) * vPrev + iPrev : g(step) * vPrev;
  }

  void stamp(Stamper s, Step step) {
    if (step.dc()) return;//open circuit
    s.conductance(rows[0], rows[1], g(step));
    s.current(rows[1], rows[0], iEq(step));
  }

  void accept(double[] x, Step step) {
    iPrev = pinCurrents(x, step)[0];
    vPrev = voltageAcross(x);
  }

  double[] pinCurrents(double[] x, Step step) {
    if (step.dc()) return new double[2];
    double i = g(step) * voltageAcross(x) - iEq(step);
    return new double[] {i, -i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//inductor: its current is an extra unknown, flowing from pin 0 to pin 1 through the inductor.
//  trapezoidal:    v + vPrev = (2L/dt) (i - iPrev)
//  backward Euler: v = (L/dt) (i - iPrev)

class InductorElement extends Element {
  double henries, startAmps;
  double iPrev;//current at the end of the previous step
  double vPrev;//voltage at the end of the previous step

  InductorElement(Component comp, int[] nets, double henries, double startAmps) {
    super(comp, nets);
    this.henries = henries;
    this.startAmps = startAmps;
    reset();
  }

  int extraRows() {
    return 1;
  }

  boolean dynamic() {
    return true;
  }

  void reset() {
    iPrev = startAmps;
    vPrev = 0;
  }

  void carry(Element old) {
    iPrev = ((InductorElement) old).iPrev;
    vPrev = ((InductorElement) old).vPrev;
  }

  void stamp(Stamper s, Step step) {
    int r1 = rows[0], r2 = rows[1];
    s.branchCurrent(r1, r2, branch);
    s.add(branch, r1, 1);
    s.add(branch, r2, -1);
    if (step.dc()) return;//a wire: V1 - V2 = 0
    if (step.trap()) {
      //V1 - V2 - (2L/dt) i = -(2L/dt) iPrev - vPrev
      double z = 2 * henries / step.dt;
      s.add(branch, branch, -z);
      s.rhs(branch, -z * iPrev - vPrev);
    } else {
      //V1 - V2 - (L/dt) i = -(L/dt) iPrev
      double z = henries / step.dt;
      s.add(branch, branch, -z);
      s.rhs(branch, -z * iPrev);
    }
  }

  void accept(double[] x, Step step) {
    iPrev = x[branch];
    vPrev = voltageAcross(x);
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = x[branch];
    return new double[] {i, -i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//current source: pushes its current through itself from pin 0 to pin 1, so it comes out at pin 1

class CurrentSourceElement extends Element {
  String waveform;
  double value, frequency, offset;

  //its current is set whatever the voltage, so it doesn't fix the voltage of anything
  int[][] pinGroups() {
    return new int[][] {{0}, {1}};
  }

  CurrentSourceElement(Component comp, int[] nets, String waveform, double value, double frequency, double offset) {
    super(comp, nets);
    this.waveform = waveform;
    this.value = value;
    this.frequency = frequency;
    this.offset = offset;
  }

  boolean dynamic() {
    return !waveform.equals("DC");
  }

  double valueAt(double t) {
    return waveValue(waveform, value, frequency, offset, t);
  }

  boolean jumpsBetween(double t0, double t1) {
    return waveJumps(waveform, frequency, t0, t1);
  }

  void stamp(Stamper s, Step step) {
    s.current(rows[0], rows[1], valueAt(step.t) * step.scale);
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = valueAt(step.t) * step.scale;
    return new double[] {i, -i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//switch: its current is an extra unknown. Closed, the row says V1 - V2 = 0 (a perfect wire);
//open, it says the current is 0. mode is "Closed", "Open", "Closes" or "Opens" (at time).

class SwitchElement extends Element {
  String mode;
  double time;

  SwitchElement(Component comp, int[] nets, String mode, double time) {
    super(comp, nets);
    this.mode = mode;
    this.time = time;
  }

  //only a switch that is always closed is always a path
  int[][] pinGroups() {
    return mode.equals("Closed") ? new int[][] {{0, 1}} : new int[][] {{0}, {1}};
  }

  int extraRows() {
    return 1;
  }

  boolean dynamic() {
    return mode.equals("Closes") || mode.equals("Opens");
  }

  boolean jumpsBetween(double t0, double t1) {
    return dynamic() && t0 < time && time <= t1;
  }

  void stamp(Stamper s, Step step) {
    int r1 = rows[0], r2 = rows[1];
    s.branchCurrent(r1, r2, branch);
    if (switchClosedAt(mode, time, step.t)) {
      s.add(branch, r1, 1);
      s.add(branch, r2, -1);
    } else {
      s.add(branch, branch, 1);
    }
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = x[branch];
    return new double[] {i, -i};
  }
}

//is a switch closed at time t (a switch that changes does so at time "at")
boolean switchClosedAt(String mode, double at, double t) {
  if (mode.equals("Closes")) return t >= at;
  if (mode.equals("Opens")) return t < at;
  return mode.equals("Closed");
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//potentiometer: a resistor with a wiper (pin 2). position 0..1 is how far the wiper is from pin 1
//toward pin 0, so the resistance from pin 1 to the wiper is position * R

class PotentiometerElement extends Element {
  double r0, r1;

  PotentiometerElement(Component comp, int[] nets, double ohms, double position) {
    super(comp, nets);
    //never exactly 0 ohms (that would be an infinite conductance)
    r0 = Math.max(ohms * (1 - position), 1e-3);//pin 0 to wiper
    r1 = Math.max(ohms * position, 1e-3);//wiper to pin 1
  }

  void stamp(Stamper s, Step step) {
    s.conductance(rows[0], rows[2], 1 / r0);
    s.conductance(rows[2], rows[1], 1 / r1);
  }

  double[] pinCurrents(double[] x, Step step) {
    double vw = pinVoltage(x, 2);
    double i0 = (pinVoltage(x, 0) - vw) / r0;
    double i1 = (pinVoltage(x, 1) - vw) / r1;
    return new double[] {i0, i1, -i0 - i1};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//transformer: two coils on one core. Primary from pin 0 to pin 1, secondary from pin 2 to pin 3; the
//dots are at pins 0 and 2. Each coil's current (flowing in at its dotted pin) is an extra unknown.
//  v1 = L1 di1/dt + M di2/dt,   v2 = M di1/dt + L2 di2/dt
//L2 = L1 ratio^2 (ratio: secondary turns per primary turn), M = k sqrt(L1 L2) (k: coupling, 0 to 1).
//Steps are written like the inductor's (trapezoidal or backward Euler).

class TransformerElement extends Element {
  double l1, l2, m;
  double i1Prev, i2Prev, v1Prev, v2Prev;

  TransformerElement(Component comp, int[] nets, double inductance, double ratio, double coupling) {
    super(comp, nets);
    l1 = inductance;
    l2 = inductance * ratio * ratio;
    //perfect coupling (k = 1) is just short of it, so the coils' equations stay independent
    m = Math.min(coupling, 0.99999) * Math.sqrt(l1 * l2);
    reset();
  }

  int extraRows() {
    return 2;
  }

  boolean dynamic() {
    return true;
  }

  //the coils aren't connected to each other
  int[][] pinGroups() {
    return new int[][] {{0, 1}, {2, 3}};
  }

  void reset() {
    i1Prev = 0;
    i2Prev = 0;
    v1Prev = 0;
    v2Prev = 0;
  }

  void carry(Element old) {
    TransformerElement o = (TransformerElement) old;
    i1Prev = o.i1Prev;
    i2Prev = o.i2Prev;
    v1Prev = o.v1Prev;
    v2Prev = o.v2Prev;
  }

  void stamp(Stamper s, Step step) {
    int p1 = rows[0], p2 = rows[1], s1 = rows[2], s2 = rows[3];
    int b1 = branch, b2 = branch + 1;
    s.branchCurrent(p1, p2, b1);
    s.branchCurrent(s1, s2, b2);
    s.add(b1, p1, 1);
    s.add(b1, p2, -1);
    s.add(b2, s1, 1);
    s.add(b2, s2, -1);
    if (step.dc()) return;//both coils are wires
    //trapezoidal: v + vPrev = (2/dt) (L di + M di'); backward Euler: v = (1/dt) (L di + M di')
    boolean trap = step.trap();
    double f = (trap ? 2 : 1) / step.dt;
    s.add(b1, b1, -f * l1);
    s.add(b1, b2, -f * m);
    s.rhs(b1, -f * (l1 * i1Prev + m * i2Prev) - (trap ? v1Prev : 0));
    s.add(b2, b1, -f * m);
    s.add(b2, b2, -f * l2);
    s.rhs(b2, -f * (m * i1Prev + l2 * i2Prev) - (trap ? v2Prev : 0));
  }

  void accept(double[] x, Step step) {
    i1Prev = x[branch];
    i2Prev = x[branch + 1];
    v1Prev = voltageAcross(x);
    v2Prev = pinVoltage(x, 2) - pinVoltage(x, 3);
  }

  double[] pinCurrents(double[] x, Step step) {
    double i1 = x[branch], i2 = x[branch + 1];
    return new double[] {i1, -i1, i2, -i2};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//semiconductor junctions

final double VT = 0.025852;//thermal voltage at room temperature (300 K)
final double GMIN = 1e-12;//tiny conductance across every junction, so an off junction never leaves a net floating

//e^v, but growing in a straight line past e^80 so a wild guess can't overflow
double safeExp(double v) {
  return v > 80 ? Math.exp(80) * (1 + v - 80) : Math.exp(v);
}

//SPICE's limit on how far a junction's voltage may move in one guess. The current grows so fast
//(10x every 60 mV) that a full jump would overshoot wildly; past vCrit, moves are cut to a log step.
double limitJunction(double vNew, double vOld, double nVt, double vCrit) {
  if (vNew > vCrit && Math.abs(vNew - vOld) > 2 * nVt) {
    if (vOld > 0) {
      double arg = 1 + (vNew - vOld) / nVt;
      return arg > 0 ? vOld + nVt * Math.log(arg) : vCrit;
    }
    return nVt * Math.log(vNew / nVt);
  }
  return vNew;
}

//voltage where a junction's current starts growing quickly (where limiting starts)
double criticalVoltage(double is, double nVt) {
  return nVt * Math.log(nVt / (Math.sqrt(2) * is));
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//diode: current flows from the anode (pin 0) to the cathode (pin 1)
//  i = Is (e^(v / n Vt) - 1)
//vf: forward voltage at 10 mA, n: ideality, bv: reverse breakdown voltage of a zener (0 for none).
//A zener conducts backward past bv: 1 mA at exactly bv, growing 10x every 60 mV past it.

final double ZENER_KNEE = 1e-3;

class DiodeElement extends Element {
  double nVt, is, bv, vCrit, vCritB;
  double vd;//junction voltage the last guess used

  DiodeElement(Component comp, int[] nets, double vf, double n, double bv) {
    super(comp, nets);
    nVt = n * VT;
    is = 0.01 / Math.exp(vf / nVt);
    this.bv = bv;
    vCrit = criticalVoltage(is, nVt);
    vCritB = criticalVoltage(ZENER_KNEE, VT);
    reset();
  }

  boolean nonlinear() {
    return true;
  }

  void reset() {
    vd = 0;
    limited = false;
  }

  //current from anode to cathode at junction voltage v ([0]), and its slope ([1])
  double[] iv(double v) {
    double e = safeExp(v / nVt);
    double i = is * (e - 1) + GMIN * v;
    double g = is / nVt * e + GMIN;
    if (bv > 0) {
      double eb = safeExp((-v - bv) / VT);
      i -= ZENER_KNEE * eb;
      g += ZENER_KNEE / VT * eb;
    }
    return new double[] {i, g};
  }

  void stamp(Stamper s, Step step) {
    double v = voltageAcross(step.guess);
    double lim;
    if (bv > 0 && v < 0) {
      //limit the breakdown side the same way, measured from the breakdown voltage
      lim = -bv - limitJunction(-v - bv, -vd - bv, VT, vCritB);
    } else {
      lim = limitJunction(v, vd, nVt, vCrit);
    }
    limited = Math.abs(lim - v) > 1e-12;
    vd = lim;
    double[] r = iv(vd);
    double i = r[0], g = r[1];
    s.linearized(rows, new double[] {i, -i}, new double[][] {{g, -g}, {-g, g}}, new double[] {vd, 0});
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = iv(voltageAcross(x))[0];
    return new double[] {i, -i};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//bipolar transistor (Ebers-Moll): pins 0 = collector, 1 = base, 2 = emitter. pnp turns every voltage
//and current around. With vbe, vbc the base-emitter and base-collector junction voltages:
//  iF = Is (e^(vbe/Vt) - 1),  iR = Is (e^(vbc/Vt) - 1)
//  into the collector: iF - iR (1 + 1/betaR),  into the base: iF/betaF + iR/betaR
//so in the active region the collector carries beta times the base current.

final double BJT_IS = 1e-14;//gives about 0.65 V base-emitter at 1 mA
final double BJT_BETA_R = 1;

class BjtElement extends Element {
  double p, betaF, vCrit;
  double vbe, vbc;//junction voltages the last guess used

  BjtElement(Component comp, int[] nets, boolean pnp, double beta) {
    super(comp, nets);
    p = pnp ? -1 : 1;
    betaF = beta;
    vCrit = criticalVoltage(BJT_IS, VT);
    reset();
  }

  boolean nonlinear() {
    return true;
  }

  void reset() {
    vbe = 0;
    vbc = 0;
    limited = false;
  }

  //currents into the collector, base and emitter at junction voltages vbe, vbc
  double[] currents(double vbe, double vbc) {
    double iF = BJT_IS * (safeExp(vbe / VT) - 1) + GMIN * vbe;
    double iR = BJT_IS * (safeExp(vbc / VT) - 1) + GMIN * vbc;
    double ic = iF - iR * (1 + 1 / BJT_BETA_R);
    double ib = iF / betaF + iR / BJT_BETA_R;
    return new double[] {p * ic, p * ib, -p * (ic + ib)};
  }

  //how each pin's current changes with each pin's voltage (columns: collector, base, emitter)
  double[][] slopes(double vbe, double vbc) {
    double gf = BJT_IS / VT * safeExp(vbe / VT) + GMIN;
    double gr = BJT_IS / VT * safeExp(vbc / VT) + GMIN;
    double kr = 1 + 1 / BJT_BETA_R;
    double[] gc = {gr * kr, gf - gr * kr, -gf};
    double[] gb = {-gr / BJT_BETA_R, gf / betaF + gr / BJT_BETA_R, -gf / betaF};
    double[] ge = new double[3];
    for (int k = 0; k < 3; k++) ge[k] = -gc[k] - gb[k];
    return new double[][] {gc, gb, ge};
  }

  void stamp(Stamper s, Step step) {
    double[] x = step.guess;
    double rawBe = p * (pinVoltage(x, 1) - pinVoltage(x, 2));
    double rawBc = p * (pinVoltage(x, 1) - pinVoltage(x, 0));
    double be = limitJunction(rawBe, vbe, VT, vCrit);
    double bc = limitJunction(rawBc, vbc, VT, vCrit);
    limited = Math.abs(be - rawBe) > 1e-12 || Math.abs(bc - rawBc) > 1e-12;
    vbe = be;
    vbc = bc;
    //pin voltages that give those junction voltages (only differences matter)
    s.linearized(rows, currents(be, bc), slopes(be, bc), new double[] {p * (be - bc), p * be, 0});
  }

  double[] pinCurrents(double[] x, Step step) {
    double vb = pinVoltage(x, 1);
    return currents(p * (vb - pinVoltage(x, 2)), p * (vb - pinVoltage(x, 0)));
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//MOSFET (square law): pins 0 = drain, 1 = gate, 2 = source. No current flows into the gate.
//With vov = vgs - vth (how far the gate is past the threshold), the drain current is
//  off (vov <= 0): 0;  vds < vov: k (vov vds - vds^2/2)(1 + lambda vds);  else: k/2 vov^2 (1 + lambda vds)
//It works either way round: when the drain is below the source they swap. p-channel turns every
//voltage and current around (its threshold is given as a size, like the n-channel's).

final double MOS_LAMBDA = 0.01;

class MosfetElement extends Element {
  double p, vth, k;
  double vgs;//gate voltage (from whichever of drain and source acts as the source) of the last guess
  //results of model()
  double[] I = new double[3];
  double[][] G = new double[3][3];
  double[] V = new double[3];

  MosfetElement(Component comp, int[] nets, boolean pChannel, double vth, double k) {
    super(comp, nets);
    p = pChannel ? -1 : 1;
    this.vth = vth;
    this.k = k;
    reset();
  }

  boolean nonlinear() {
    return true;
  }

  //the gate takes no current
  int[][] pinGroups() {
    return new int[][] {{0, 2}, {1}};
  }

  void reset() {
    vgs = 0;
    limited = false;
  }

  //drain current and its slopes {id, gm, gds} for gate voltage vg and drain voltage vds >= 0 (from the source)
  double[] square(double vg, double vds) {
    double vov = vg - vth;
    double lam = MOS_LAMBDA;
    if (vov <= 0) return new double[] {GMIN * vds, 0, GMIN};
    if (vds < vov) {
      double a = vov * vds - vds * vds / 2;
      return new double[] {k * a * (1 + lam * vds) + GMIN * vds, k * vds * (1 + lam * vds), k * (vov - vds) * (1 + lam * vds) + lam * k * a + GMIN};
    }
    return new double[] {k / 2 * vov * vov * (1 + lam * vds) + GMIN * vds, k * vov * (1 + lam * vds), lam * k / 2 * vov * vov + GMIN};
  }

  //currents into drain, gate, source (I) and their slopes (G) for pin voltages v, and the pin voltages
  //they are for (V, with the gate limited)
  void model(double[] v, boolean limit) {
    //which of drain (0) and source (2) acts as the source: the lower one (higher, for p-channel)
    int d = p * (v[0] - v[2]) >= 0 ? 0 : 2;
    int sr = 2 - d;
    double vg = p * (v[1] - v[sr]);
    if (limit) {
      //the current grows with the square of the gate voltage, so big jumps in it overshoot: move at
      //most 1 V per guess once past the threshold
      if (vg > vth - 0.5 && Math.abs(vg - vgs) > 1) {
        limited = true;
        vg = vgs + Math.max(-1, Math.min(1, vg - vgs));
      }
      vgs = vg;
    }
    double vds = p * (v[d] - v[sr]);
    double[] r = square(vg, vds);
    I = new double[3];
    I[d] = p * r[0];
    I[sr] = -p * r[0];
    G = new double[3][3];
    G[d][d] = r[2];
    G[d][1] = r[1];
    G[d][sr] = -r[1] - r[2];
    for (int c = 0; c < 3; c++) G[sr][c] = -G[d][c];
    V = v.clone();
    V[1] = v[sr] + p * vg;
  }

  void stamp(Stamper s, Step step) {
    double[] x = step.guess;
    limited = false;
    model(new double[] {pinVoltage(x, 0), pinVoltage(x, 1), pinVoltage(x, 2)}, true);
    s.linearized(rows, I, G, V);
  }

  double[] pinCurrents(double[] x, Step step) {
    model(new double[] {pinVoltage(x, 0), pinVoltage(x, 1), pinVoltage(x, 2)}, false);
    return I;
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//op-amp: pins 0 = - input, 1 = + input, 2 = output. No current flows into the inputs. The output is
//a voltage (from ground) that follows gain * (V+ - V-), leveling off smoothly at the supply rails:
//  Vout = mid + half * tanh(gain * (V+ - V-) / half)    (mid, half: middle of and half the rails' span)
//Its current is an extra unknown: the current the output pushes out into its net.
//
//With positive feedback (a Schmitt trigger...) there is also a balanced answer between the rails that
//a real op-amp can't stay at; the simulator checks for it (Simulator.settleLatches) using forced and
//kick below.

class OpAmpElement extends Element {
  double gain, mid, half;
  boolean forcing = false;//when set, the output is held at forced (to see what the circuit does)
  double forced;
  boolean kicking = false;//when set, the next guess starts as if far out on the tanh curve at kick
  double kick;

  OpAmpElement(Component comp, int[] nets, double gain, double high, double low) {
    super(comp, nets);
    this.gain = gain;
    mid = (high + low) / 2;
    half = (high - low) / 2;
  }

  //the inputs take no current; the output is a voltage from ground
  int[][] pinGroups() {
    return new int[][] {{0}, {1}, {2, -1}};
  }

  //V+ - V- in solution x
  double inputDiff(double[] x) {
    return pinVoltage(x, 1) - pinVoltage(x, 0);
  }

  //true if the output in solution x is between the rails, not leveled off at one
  boolean linearAt(double[] x) {
    return Math.abs(gain * inputDiff(x) / half) < 10;
  }

  int extraRows() {
    return 1;
  }

  boolean nonlinear() {
    return true;
  }

  void stamp(Stamper s, Step step) {
    int rm = rows[0], rp = rows[1], ro = rows[2];
    //the output's current comes into its net from the op-amp (and its supplies, not drawn)
    s.add(ro, branch, -1);
    if (forcing) {
      s.add(branch, ro, 1);
      s.rhs(branch, forced);
      return;
    }
    //where on the tanh curve the guess is; past 20 it is flat (tanh(20) = 1 to 17 places), so a wild
    //guess far out on it is pulled back, which changes nothing
    double u = gain * inputDiff(step.guess) / half;
    u = Math.max(-20, Math.min(20, u));
    if (kicking) {
      u = kick;
      kicking = false;
    }
    double t = Math.tanh(u);
    double f = mid + half * t;//output voltage at the guess
    double slope = gain * (1 - t * t);//how fast it changes with V+ - V-
    double vd = u * half / gain;
    //Vout - slope (V+ - V-) = f - slope vd
    s.add(branch, ro, 1);
    s.add(branch, rp, -slope);
    s.add(branch, rm, slope);
    s.rhs(branch, f - slope * vd);
  }

  double[] pinCurrents(double[] x, Step step) {
    return new double[] {0, 0, -x[branch]};
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//source waveforms

String[] WAVEFORMS = {"DC", "Sine (AC)", "Square", "Triangle", "Sawtooth"};

//voltage of a source at time t. amp is the DC voltage or the peak of the wave.
//every wave starts at its offset (or its peak, for square) at t = 0
double waveValue(String waveform, double amp, double freq, double offset, double t) {
  if (waveform.equals("DC")) return amp;
  double cycles = freq * t;
  double frac = cycles - Math.floor(cycles);
  if (waveform.equals("Sine (AC)")) {
    return offset + amp * Math.sin(2 * Math.PI * cycles);
  } else if (waveform.equals("Square")) {
    return offset + (frac < 0.5 ? amp : -amp);
  } else if (waveform.equals("Triangle")) {
    double f = (frac + 0.25) % 1;//starts at 0, rising
    return offset + amp * (1 - 4 * Math.abs(f - 0.5));
  } else if (waveform.equals("Sawtooth")) {
    double f = (frac + 0.5) % 1;//starts at 0, rising
    return offset + amp * (2 * f - 1);
  }
  return amp;
}

//true if a wave jumps suddenly somewhere after t0 up to t1: square waves at every half cycle,
//sawtooths once a cycle (half way through, as they start at 0)
boolean waveJumps(String waveform, double freq, double t0, double t1) {
  if (waveform.equals("Square")) return Math.floor(2 * freq * t1) != Math.floor(2 * freq * t0);
  if (waveform.equals("Sawtooth")) return Math.floor(freq * t1 + 0.5) != Math.floor(freq * t0 + 0.5);
  return false;
}
