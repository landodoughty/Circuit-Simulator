// Live simulation: the circuit runs as you watch it, a few steps every frame, and keeps running while
// you change it. Clicking a switch flips it, scrolling over a pot turns it, and editing a part (E)
// changes it, all without starting again: the solver is rebuilt for the changed circuit, and the
// capacitors, inductors and transformers carry on from where they were.

const LIVE_STEPS_PER_SECOND = 1000; // simulation steps per second of real time
const LIVE_VIEW_SECONDS = 5; // the scope shows the last this many seconds of real time
const LIVE_KEEP = 12000; // points kept; older ones are dropped
const LIVE_BUDGET_MS = 15; // most time spent simulating in one frame

let live = null; // the live run, while there is one

// speeds offered: 1, 2, 5 times a power of ten (seconds of circuit time per second of real time)
function liveSpeedAt(index) {
  const decade = Math.floor(index / 3);
  return [1, 2, 5][((index % 3) + 3) % 3] * Math.pow(10, decade);
}

// index of the offered speed nearest to s
function liveSpeedIndex(s) {
  let best = 0;
  let bestErr = Infinity;
  for (let k = -45; k <= 15; k++) {
    const err = Math.abs(Math.log(liveSpeedAt(k) / s));
    if (err < bestErr) {
      bestErr = err;
      best = k;
    }
  }
  return best;
}

// a speed that shows what the circuit does: about one cycle of its fastest source a second, or else
// its slowest time constant (capacitance or inductance against a typical resistance) a second
function liveGuessSpeed(elements) {
  const freqs = elements.filter((el) => el.wave && el.wave.waveform !== "DC" && el.wave.frequency > 0).map((el) => el.wave.frequency);
  if (freqs.length) return 1 / Math.max(...freqs);
  const ohms = [];
  for (const el of elements) {
    if (!el.comp) continue;
    if (el instanceof ResistorElement) ohms.push(el.ohms);
    if (el instanceof PotentiometerElement) ohms.push(el.r0 + el.r1);
  }
  const r = ohms.length ? Math.exp(ohms.reduce((s, o) => s + Math.log(o), 0) / ohms.length) : 1000;
  const taus = [];
  for (const el of elements) {
    if (el instanceof CapacitorElement) taus.push(el.farads * r);
    if (el instanceof InductorElement) taus.push(el.henries / r);
    if (el instanceof TransformerElement) taus.push(Math.max(el.l1, el.l2) / r);
  }
  return taus.length ? Math.max(...taus) : 1;
}

class LiveRun {
  constructor() {
    this.sim = null;
    this.nets = []; // the nets (lists of nodes) of the circuit being run
    this.t = 0; // circuit time reached
    this.x = null; // last answer (the start of the next step's guesses)
    this.speedIndex = 0;
    this.paused = false;
    this.dirty = false; // the circuit changed: rebuild before the next step
    this.slow = false; // the last frame couldn't keep up
    this.fresh = true; // the next step comes after a start or a rebuild (backward Euler)
    this.lastJump = false;
    this.lastMillis = 0;
    this.resetHistory();
  }

  get speed() {
    return liveSpeedAt(this.speedIndex);
  }

  get dt() {
    return this.speed / LIVE_STEPS_PER_SECOND;
  }

  resetHistory() {
    this.times = [];
    this.tracks = new Map(); // component -> { v, i, p, extras: [{ label, unit, values }] }
    this.netV = []; // voltage of each net over time
    this.maxAbs = 0; // biggest net voltage seen, for the wire colors
  }

  // build the solver for the circuit as it is; returns false if it can't be solved
  start() {
    if (!this.build()) return false;
    this.speedIndex = liveSpeedIndex(liveGuessSpeed(this.sim.elements));
    for (const el of this.sim.elements) el.reset();
    // a very short first step finds every voltage and current at t = 0 from the parts' starting values
    if (!this.advance(this.dt * 1e-6, "be", 0)) return false;
    this.t = 0;
    this.lastMillis = millis();
    return true;
  }

  // solver for the circuit as drawn now, carrying on the state of the parts that were already running
  build() {
    const old = new Map();
    for (const comp of circuit.components) if (comp.element) old.set(comp, comp.element);
    const conv = new Converter(circuit);
    const graph = conv.convert();
    const s = new Simulator(graph);
    for (const el of s.elements) {
      const before = el.comp && old.get(el.comp);
      if (before && before.constructor === el.constructor) el.carry(before);
    }
    this.sim = s;
    this.x = null; // the unknowns may be in a different order now
    this.fresh = true;
    const key = this.structureKey(conv.connections);
    const same = key === this.key;
    this.key = key;
    this.nets = conv.connections;
    if (!same) this.resetHistory();
    for (const comp of circuit.components) {
      if (comp.beingPlaced || !comp.element) continue;
      comp.simulatedTransient = true;
      if (!this.tracks.has(comp)) {
        const ro = comp.def.readout;
        this.tracks.set(comp, {
          v: [], i: [], p: [],
          extras: (ro.extras || []).map((ex) => ({ label: ex.label, unit: ex.v ? "V" : "A", values: [] })),
        });
      }
    }
    while (this.netV.length < this.nets.length) this.netV.push([]);
    return true;
  }

  // the nets and parts of the circuit: when these stay the same, the history carries on
  structureKey(nets) {
    const netKeys = nets.map((net) => net.map((n) => `${n.x},${n.y}`).sort().join(";"));
    const parts = circuit.components.filter((c) => !c.beingPlaced && c.element).map((c) => circuit.components.indexOf(c) + c.type);
    return netKeys.join("|") + "#" + parts.join(",");
  }

  // solve the step ending at time t1 and keep it; returns false if it can't be solved
  advance(t1, method, from) {
    const step = { t: t1, dt: t1 - from, method, x: this.x };
    const x = this.sim.solveStep(step);
    if (!x) return false;
    this.record(x, step);
    for (const el of this.sim.elements) el.accept(x, step);
    this.x = x;
    this.t = t1;
    return true;
  }

  // every part's values and every net's voltage at the end of the step (before the parts move on)
  record(x, step) {
    this.times.push(step.t);
    for (const [comp, tr] of this.tracks) {
      const el = comp.element;
      if (!el) continue;
      const ro = comp.def.readout;
      const pv = (k) => (k >= 0 ? el.pinVoltage(x, k) : 0);
      const cur = el.pinCurrents(x, step);
      tr.v.push(pv(ro.v[0]) - pv(ro.v[1]));
      tr.i.push(cur[ro.i]);
      let p = 0;
      for (let pin = 0; pin < el.nets.length; pin++) p += pv(pin) * cur[pin];
      tr.p.push(comp.def.delivers ? -p : p);
      (ro.extras || []).forEach((ex, k) => tr.extras[k].values.push(ex.v ? pv(ex.v[0]) - pv(ex.v[1]) : cur[ex.i]));
    }
    for (let j = 0; j < this.netV.length; j++) {
      const v = j > 0 && j - 1 < this.sim.g.size - 1 ? x[j - 1] : 0;
      this.netV[j].push(v);
      this.maxAbs = Math.max(this.maxAbs, Math.abs(v));
    }
  }

  // run as much circuit time as has passed in real time since the last frame
  frame() {
    const now = millis();
    const elapsed = Math.min(0.1, (now - this.lastMillis) / 1000);
    this.lastMillis = now;
    if (this.dirty && circuit.isIdle() && !activePopup) {
      this.dirty = false;
      const sameKey = this.key;
      this.build();
      if (this.key !== sameKey) results.buildLive(this, true);
    }
    if (this.paused) return true;
    const dt = this.dt;
    const target = this.t + elapsed * this.speed;
    const startMs = performance.now();
    this.slow = false;
    while (this.t + dt <= target + dt * 1e-6) {
      if (performance.now() - startMs > LIVE_BUDGET_MS) {
        this.slow = true; // can't keep up: let the circuit run slower than asked
        break;
      }
      const t0 = this.t;
      const t1 = t0 + dt;
      const jump = this.sim.elements.some((el) => el.jumpsBetween(t0, t1));
      const method = this.fresh || jump || this.lastJump ? "be" : "trap";
      this.fresh = false;
      this.lastJump = jump;
      if (!this.advance(t1, method, t0)) return false;
    }
    this.trim();
    return true;
  }

  // drop the oldest points once there are too many
  trim() {
    const extra = this.times.length - LIVE_KEEP;
    if (extra < 2000) return;
    this.times.splice(0, extra);
    for (const tr of this.tracks.values()) {
      for (const a of [tr.v, tr.i, tr.p]) a.splice(0, Math.min(extra, a.length));
      for (const ex of tr.extras) ex.values.splice(0, Math.min(extra, ex.values.length));
    }
    for (const a of this.netV) a.splice(0, Math.min(extra, a.length));
  }

  togglePause() {
    this.paused = !this.paused;
    this.lastMillis = millis();
  }

  faster(dir) {
    this.speedIndex += dir;
  }
}

// the Live button or L: start a live run, or stop the one going
function toggleLive() {
  if (activePopup) return;
  if (live) {
    stopLive();
    return;
  }
  circuit.finishEditing();
  if (!circuit.components.some((c) => !c.beingPlaced && c.def.prefix)) {
    setStatus("Add some parts first");
    return;
  }
  results.playing = false;
  const run = new LiveRun();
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

// stop the live run; what it recorded stays as a time-based result
function stopLive() {
  if (!live) return;
  const run = live;
  live = null;
  run.paused = true;
  results.endLive();
}

// called every frame
function updateLive() {
  if (!live) return;
  if (!live.frame()) {
    stopLive();
    setStatus("Unable to simulate circuit: the live run stopped");
    return;
  }
  results.refreshLive();
}

// switch or pot under the mouse that a live run lets you change (null if none)
function liveTarget() {
  if (!live || activePopup || !circuit.isIdle() || circuit.overUi()) return null;
  const comp = circuit.componentAtMouse();
  return comp && (comp.type === "Switch" || comp.type === "Potentiometer") ? comp : null;
}

// clicking a part while running live: a switch flips. Returns true if the click was used.
function liveClick(comp) {
  if (!live || !comp || comp.type !== "Switch") return false;
  comp.params.mode = switchShownClosed(comp) ? "Open" : "Closed";
  comp.params.time = 0;
  circuit.invalidateResults();
  return true;
}

// scrolling over a part while running live: a pot turns 5% a notch. Returns true if it was used.
function liveScroll(comp, delta) {
  if (!live || !comp || comp.type !== "Potentiometer") return false;
  const p = Math.round(comp.params.position * 20 + (delta > 0 ? -1 : 1)) / 20;
  comp.params.position = Math.max(0, Math.min(1, p));
  circuit.invalidateResults();
  return true;
}
