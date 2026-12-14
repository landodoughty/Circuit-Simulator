//Live simulation: the circuit runs as you watch it, a few steps every frame, and keeps running while
//you change it. Clicking a switch flips it, scrolling over a pot turns it, and editing a part (E)
//changes it, all without starting again: the solver is rebuilt for the changed circuit, and the
//capacitors, inductors and transformers carry on from where they were.

final int LIVE_STEPS_PER_SECOND = 1000;//simulation steps per second of real time
final int LIVE_VIEW_SECONDS = 5;//the scope shows the last this many seconds of real time
final int LIVE_KEEP = 12000;//points kept, older ones are dropped
final int LIVE_BUDGET_MS = 15;//most time spent simulating in one frame

LiveRun live = null;//the live run, while there is one

//speeds offered: 1, 2, 5 times a power of ten (seconds of circuit time per second of real time)
double liveSpeedAt(int index) {
  int decade = Math.floorDiv(index, 3);
  double[] m = {1, 2, 5};
  return m[Math.floorMod(index, 3)] * Math.pow(10, decade);
}

//index of the offered speed nearest to s
int liveSpeedIndex(double s) {
  int best = 0;
  double bestErr = Double.MAX_VALUE;
  for (int k = -45; k <= 15; k++) {
    double err = Math.abs(Math.log(liveSpeedAt(k) / s));
    if (err < bestErr) {
      bestErr = err;
      best = k;
    }
  }
  return best;
}

//a speed that shows what the circuit does: about one cycle of its fastest source a second, or else
//its slowest time constant (capacitance or inductance against a typical resistance) a second
double liveGuessSpeed(ArrayList<Element> elements) {
  double fastest = 0;
  for (Element el : elements) {
    if (el instanceof VoltageSourceElement) {
      VoltageSourceElement v = (VoltageSourceElement) el;
      if (!v.waveform.equals("DC") && v.frequency > 0) fastest = Math.max(fastest, v.frequency);
    }
    if (el instanceof CurrentSourceElement) {
      CurrentSourceElement v = (CurrentSourceElement) el;
      if (!v.waveform.equals("DC") && v.frequency > 0) fastest = Math.max(fastest, v.frequency);
    }
  }
  if (fastest > 0) return 1 / fastest;
  double logSum = 0;
  int count = 0;
  for (Element el : elements) {
    if (el.comp == null) continue;
    if (el instanceof ResistorElement) {
      logSum += Math.log(((ResistorElement) el).ohms);
      count++;
    }
    if (el instanceof PotentiometerElement) {
      logSum += Math.log(((PotentiometerElement) el).r0 + ((PotentiometerElement) el).r1);
      count++;
    }
  }
  double r = count > 0 ? Math.exp(logSum / count) : 1000;
  double tau = 0;
  for (Element el : elements) {
    if (el instanceof CapacitorElement) tau = Math.max(tau, ((CapacitorElement) el).farads * r);
    if (el instanceof InductorElement) tau = Math.max(tau, ((InductorElement) el).henries / r);
    if (el instanceof TransformerElement) tau = Math.max(tau, Math.max(((TransformerElement) el).l1, ((TransformerElement) el).l2) / r);
  }
  return tau > 0 ? tau : 1;
}

//a growing list of numbers that can drop its oldest ones
class LiveBuffer {
  double[] data = new double[1024];
  int size = 0;

  void add(double v) {
    if (size == data.length) data = java.util.Arrays.copyOf(data, size * 2);
    data[size++] = v;
  }

  void dropFront(int n) {
    n = Math.min(n, size);
    System.arraycopy(data, n, data, 0, size - n);
    size -= n;
  }

  float[] floats() {
    float[] f = new float[size];
    for (int k = 0; k < size; k++) f[k] = (float) data[k];
    return f;
  }

  double[] doubles() {
    return java.util.Arrays.copyOf(data, size);
  }
}

//one part's values over a live run
class LiveTrack {
  LiveBuffer v = new LiveBuffer(), i = new LiveBuffer(), p = new LiveBuffer();
  LiveBuffer[] extras;
}

class LiveRun {
  Simulator sim;
  ArrayList<ArrayList<CircuitNode>> nets;//the nets of the circuit being run
  double t = 0;//circuit time reached
  double[] x;//last answer (the start of the next step's guesses)
  int speedIndex = 0;
  boolean paused = false;
  boolean dirty = false;//the circuit changed: rebuild before the next step
  boolean slow = false;//the last frame couldn't keep up
  boolean fresh = true;//the next step comes after a start or a rebuild (backward Euler)
  boolean lastJump = false;
  int lastMillis = 0;
  String key = null;//nets and parts of the circuit: when these stay the same, the history carries on

  LiveBuffer times;
  HashMap<Component, LiveTrack> tracks;
  ArrayList<LiveBuffer> netV;//voltage of each net over time
  double maxAbs;//biggest net voltage seen, for the wire colors

  LiveRun() {
    resetHistory();
  }

  double speed() {
    return liveSpeedAt(speedIndex);
  }

  double dt() {
    return speed() / LIVE_STEPS_PER_SECOND;
  }

  void resetHistory() {
    times = new LiveBuffer();
    tracks = new HashMap<Component, LiveTrack>();
    netV = new ArrayList<LiveBuffer>();
    maxAbs = 0;
  }

  //build the solver for the circuit as it is; returns false if it can't be solved
  boolean start() {
    build();
    speedIndex = liveSpeedIndex(liveGuessSpeed(sim.elements));
    for (Element el : sim.elements) el.reset();
    //a very short first step finds every voltage and current at t = 0 from the parts' starting values
    if (!advance(dt() * 1e-6, "be", 0)) return false;
    t = 0;
    lastMillis = millis();
    return true;
  }

  //solver for the circuit as drawn now, carrying on the state of the parts that were already running
  void build() {
    HashMap<Component, Element> old = new HashMap<Component, Element>();
    for (Component comp : c.components) if (comp.element != null) old.put(comp, comp.element);
    Converter conv = new Converter(c);
    Simulator s = new Simulator(conv.convert());
    for (Element el : s.elements) {
      Element before = el.comp == null ? null : old.get(el.comp);
      if (before != null && before.getClass() == el.getClass()) el.carry(before);
    }
    sim = s;
    x = null;//the unknowns may be in a different order now
    fresh = true;
    String k = structureKey(conv.connections);
    boolean same = k.equals(key);
    key = k;
    nets = conv.connections;
    if (!same) resetHistory();
    for (Component comp : c.components) {
      if (comp.beingPlaced || comp.element == null) continue;
      comp.simulatedTransient = true;
      if (!tracks.containsKey(comp)) {
        LiveTrack tr = new LiveTrack();
        PartDef def = partDef(comp.type);
        tr.extras = new LiveBuffer[def.extraPins.length];
        for (int e = 0; e < tr.extras.length; e++) tr.extras[e] = new LiveBuffer();
        tracks.put(comp, tr);
      }
    }
    while (netV.size() < nets.size()) netV.add(new LiveBuffer());
  }

  String structureKey(ArrayList<ArrayList<CircuitNode>> ns) {
    StringBuilder sb = new StringBuilder();
    for (ArrayList<CircuitNode> net : ns) {
      ArrayList<String> keys = new ArrayList<String>();
      for (CircuitNode n : net) keys.add(n.x + "," + n.y);
      java.util.Collections.sort(keys);
      sb.append(String.join(";", keys)).append("|");
    }
    sb.append("#");
    for (Component comp : c.components) {
      if (!comp.beingPlaced && comp.element != null) sb.append(c.components.indexOf(comp)).append(comp.type).append(",");
    }
    return sb.toString();
  }

  //solve the step ending at time t1 and keep it; returns false if it can't be solved
  boolean advance(double t1, String method, double from) {
    Step step = new Step(t1, t1 - from, method, x);
    double[] nx = sim.solveStep(step);
    if (nx == null) return false;
    record(nx, step);
    for (Element el : sim.elements) el.accept(nx, step);
    x = nx;
    t = t1;
    return true;
  }

  double pv(Element el, double[] xs, int k) {
    return k >= 0 ? el.pinVoltage(xs, k) : 0;
  }

  //every part's values and every net's voltage at the end of the step (before the parts move on)
  void record(double[] xs, Step step) {
    times.add(step.t);
    for (Component comp : tracks.keySet()) {
      Element el = comp.element;
      if (el == null) continue;
      LiveTrack tr = tracks.get(comp);
      PartDef def = partDef(comp.type);
      double[] cur = el.pinCurrents(xs, step);
      tr.v.add(pv(el, xs, def.readV[0]) - pv(el, xs, def.readV[1]));
      tr.i.add(cur[def.readI]);
      double p = 0;
      for (int pin = 0; pin < el.nets.length; pin++) p += pv(el, xs, pin) * cur[pin];
      tr.p.add(def.delivers ? -p : p);
      for (int e = 0; e < def.extraPins.length; e++) {
        int[] ep = def.extraPins[e];
        tr.extras[e].add(ep.length == 2 ? pv(el, xs, ep[0]) - pv(el, xs, ep[1]) : cur[ep[0]]);
      }
    }
    for (int j = 0; j < netV.size(); j++) {
      double v = j > 0 && j - 1 < xs.length ? xs[j - 1] : 0;
      netV.get(j).add(v);
      maxAbs = Math.max(maxAbs, Math.abs(v));
    }
  }

  //run as much circuit time as has passed in real time since the last frame; false if it can't
  boolean frame() {
    int now = millis();
    double elapsed = Math.min(0.1, (now - lastMillis) / 1000.0);
    lastMillis = now;
    if (dirty && c.isIdle()) {
      dirty = false;
      String before = key;
      build();
      if (!key.equals(before)) results.buildLive(this, true);
    }
    if (paused) return true;
    double h = dt();
    double target = t + elapsed * speed();
    long startNs = System.nanoTime();
    slow = false;
    while (t + h <= target + h * 1e-6) {
      if ((System.nanoTime() - startNs) / 1e6 > LIVE_BUDGET_MS) {
        slow = true;//can't keep up: let the circuit run slower than asked
        break;
      }
      double t0 = t;
      double t1 = t0 + h;
      boolean jump = false;
      for (Element el : sim.elements) if (el.jumpsBetween(t0, t1)) jump = true;
      String method = fresh || jump || lastJump ? "be" : "trap";
      fresh = false;
      lastJump = jump;
      if (!advance(t1, method, t0)) return false;
    }
    trim();
    return true;
  }

  //drop the oldest points once there are too many
  void trim() {
    int extra = times.size - LIVE_KEEP;
    if (extra < 2000) return;
    times.dropFront(extra);
    for (LiveTrack tr : tracks.values()) {
      tr.v.dropFront(extra);
      tr.i.dropFront(extra);
      tr.p.dropFront(extra);
      for (LiveBuffer b : tr.extras) b.dropFront(extra);
    }
    for (LiveBuffer b : netV) b.dropFront(extra);
  }

  void togglePause() {
    paused = !paused;
    lastMillis = millis();
  }

  void faster(int dir) {
    speedIndex += dir;
  }
}

//the Live button or L: start a live run, or stop the one going
void toggleLive() {
  if (dialog != null) return;
  if (live != null) {
    stopLive();
    return;
  }
  c.finishEditing();
  boolean any = false;
  for (Component comp : c.components) if (!comp.beingPlaced && partDef(comp.type).prefix != null) any = true;
  if (!any) {
    setStatus("Add some parts first");
    return;
  }
  results.playing = false;
  LiveRun run = new LiveRun();
  if (!run.start()) {
    setStatus("Unable to simulate circuit");
    return;
  }
  live = run;
  sim = run.sim;
  results.buildLive(run, false);
  results.hidden = false;
  setStatus("");
}

//stop the live run; what it recorded stays as a time-based result
void stopLive() {
  if (live == null) return;
  live.paused = true;
  live = null;
  results.endLive();
}

//called every frame
void updateLive() {
  if (live == null) return;
  if (!live.frame()) {
    stopLive();
    setStatus("Unable to simulate circuit: the live run stopped");
    return;
  }
  results.refreshLive();
}

//switch or pot under the mouse that a live run lets you change (null if none)
Component liveTarget() {
  if (live == null || dialog != null || !c.isIdle() || c.overAnyButton() || results.contains(mouseX, mouseY)) return null;
  Component comp = c.componentAtMouse();
  return comp != null && (comp.type.equals("Switch") || comp.type.equals("Potentiometer")) ? comp : null;
}

//clicking a part while running live: a switch flips. Returns true if the click was used.
boolean liveClick(Component comp) {
  if (live == null || comp == null || !comp.type.equals("Switch")) return false;
  comp.switchMode = switchShownClosed(comp) ? "Open" : "Closed";
  comp.switchTime = 0;
  c.invalidateResults();
  return true;
}

//scrolling over a part while running live: a pot turns 5% a notch. Returns true if it was used.
boolean liveScroll(Component comp, float count) {
  if (live == null || comp == null || !comp.type.equals("Potentiometer")) return false;
  float p = round(comp.position * 20 + (count > 0 ? -1 : 1)) / 20.0;
  comp.position = constrain(p, 0, 1);
  c.invalidateResults();
  return true;
}
