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
}

//the time step being solved, given to every element's stamp
class Step {
  double t;//time at the end of the step
  double dt;//length of the step (0 for a DC solve)
  //"dc"; "trap" (trapezoidal) for a time step; or "be" (backward Euler), used for the first step
  //and for steps with a sudden jump in them, where trapezoidal would ring
  String method;
  double[] x;//the solution of the previous step (or of the last guess while iterating)

  Step(double t, double dt, String method, double[] x) {
    this.t = t;
    this.dt = dt;
    this.method = method;
    this.x = x;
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

  //forget anything remembered from a previous run
  void reset() {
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
    s.rhs(branch, valueAt(step.t));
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
    s.current(rows[0], rows[1], valueAt(step.t));
  }

  double[] pinCurrents(double[] x, Step step) {
    double i = valueAt(step.t);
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
