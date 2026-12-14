// Results of the last simulation.
//  * on the circuit: every part gets a tag with its name, voltage and current (an arrow shows which way
//    the current flows), every net gets its voltage, and wires are colored by voltage (red +, blue -)
//  * hovering a part shows a card with all of its values
//  * a panel docked at the bottom: a table for DC circuits, or a parts list and a two-trace scope
//    (voltage and current) with a time cursor for time based circuits. Everything on the circuit shows
//    the values at the cursor time, so dragging the cursor (or pressing Space to play) animates it.
//
// Each part shows the voltage and current its readout in Parts.js names. For example:
//  * resistors, capacitors and inductors: voltage is from the part's first node to its second, and
//    positive current flows through the part from its first node to its second (power = absorbed)
//  * sources: voltage is + side minus - side, and positive current flows out of the + side
//    (power = delivered)
//
// You can also measure the voltage between any two nodes (M, or "+ Measure" in the panel's header).
// Each one is a "probe" row in the list (C−A: node C minus node A) with a voltage and no current, and
// is kept, by node names, for the next simulation.
const TRACE_COLORS = ["#1f6fd1", "#e8590c", "#2b8a3e", "#c2255c", "#7048e8", "#0b7285", "#a07d00", "#5c3d2e"];
const CURRENT_COLOR = "#0b7285";
const RESULTS_HEADER_H = 30;
const RESULTS_ROW_H = 24;
const PLAY_SECONDS = 6; // playing goes through the visible time span in this many seconds

// true if values over time aren't all the same (allowing for rounding)
function changes(values) {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return hi - lo > 1e-6 * Math.max(Math.abs(lo), Math.abs(hi)) + 1e-12;
}

// ----- number helpers -----

// engineering notation with a unit, e.g. eng(0.0025, "A") -> "2.50 mA"
function eng(v, unit, sig) {
  sig = sig || 3;
  unit = unit || "";
  if (!isFinite(v)) return "-";
  const a = Math.abs(v);
  if (a < 1e-15) return "0 " + unit;
  const prefixes = ["f", "p", "n", "µ", "m", "", "k", "M", "G"];
  let e = Math.max(-5, Math.min(3, Math.floor(Math.log10(a) / 3)));
  let scaled = v / Math.pow(1000, e);
  let digits = Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(scaled))));
  let s = scaled.toFixed(digits);
  if (Math.abs(parseFloat(s)) >= 1000 && e < 3) {
    e++;
    scaled = v / Math.pow(1000, e);
    digits = Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(scaled))));
    s = scaled.toFixed(digits);
  }
  return s + " " + prefixes[e + 5] + unit;
}

// like eng() but without trailing zeros, for axis labels: "2.50 mA" -> "2.5 mA"
function engShort(v, unit) {
  return eng(v, unit, 3).replace(/(\.\d*?)0+ /, "$1 ").replace(/\. /, " ").replace(/^-0 /, "0 ");
}

// index of the last time <= t (times sorted, t inside the range)
function lowerIndex(times, t) {
  let lo = 0;
  let hi = times.length - 1;
  if (t <= times[0]) return 0;
  if (t >= times[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

// value at time t, interpolated between data points (DC results have a single value)
function sampleAt(values, times, t) {
  if (!times || values.length === 1) return values[0];
  const n = times.length;
  if (t <= times[0]) return values[0];
  if (t >= times[n - 1]) return values[n - 1];
  const i = lowerIndex(times, t);
  const t0 = times[i];
  const t1 = times[i + 1];
  const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  return values[i] + (values[i + 1] - values[i]) * f;
}

// evenly spaced round axis values (steps of 1, 2 or 5 times a power of ten) covering lo..hi
function niceTicks(lo, hi, count) {
  const span = hi - lo || 1;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const ticks = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
    ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  }
  return ticks;
}

//----------------------------------------------------------------------------------------------------

class Results {
  constructor() {
    this.lastFind = {}; // last value searched for with V and C
    this.hidden = false; // "Results panel" toggle in the side column
    this.tagsHidden = false; // "Results on parts" toggle: the voltage/current tags on the circuit
    this.collapsed = false; // panel folded down to its header
    this.probeSpecs = []; // voltages measured between two nodes: { a, b, selected } (node names)
    this.clear();
  }

  clear() {
    this.kind = null; // null, "dc" or "transient"
    this.live = null; // the live run these results follow (Live.js), while it runs
    this.items = []; // one per simulated part
    this.probes = []; // one per measured voltage that has both its nodes in these results
    this.byComp = new Map();
    this.nets = [];
    this.times = null;
    this.t = 0; // time cursor
    this.view = { t0: 0, t1: 1 }; // time span shown in the scope
    this.playing = false;
    this.maxAbsV = 1;
    this.listScroll = 0;
    this.hits = []; // clickable areas of the panel, filled in while drawing
    this.scopeDrag = false;
    this.hoverItem = null; // part list row under the mouse
    this.focusItem = null; // last part clicked in the list
    this.endT = 0;
  }

  get active() {
    return this.kind !== null;
  }

  // the panel is showing
  get showing() {
    return this.active && !this.hidden;
  }

  // the tags on the parts and nodes are showing (separate from the panel)
  get showTags() {
    return this.active && !this.tagsHidden;
  }

  get transient() {
    return this.kind === "transient";
  }

  // ----- building -----

  // sim has been solved and every component has its voltage/current (or arrays of them over time)
  build(sim, circuit, solution) {
    this.clear();
    this.kind = sim.staticCircuit ? "dc" : "transient";
    const N = sim.staticCircuit ? 1 : sim.numPoints;
    if (!sim.staticCircuit) {
      this.times = Float64Array.from(sim.timeList.slice(0, N));
      this.endT = this.times[N - 1];
      this.view = { t0: this.times[0], t1: this.endT > this.times[0] ? this.endT : this.times[0] + 1 };
      this.t = this.endT; // start at the end: the values the circuit settles to
    }

    // parts, named R1, R2, C1, V1... in the order they were placed
    const counts = {};
    for (const comp of circuit.components) {
      if (comp.beingPlaced || !(comp.simulated || comp.simulatedTransient)) continue;
      const prefix = comp.def.prefix;
      if (!prefix) continue;
      counts[prefix] = (counts[prefix] || 0) + 1;
      comp.designator = prefix + counts[prefix];
      const v = sim.staticCircuit ? Float64Array.of(comp.voltage) : Float64Array.from(comp.voltages);
      const i = sim.staticCircuit ? Float64Array.of(comp.current) : Float64Array.from(comp.currents);
      const item = {
        comp, name: comp.designator, v, i, selected: false, color: null, stats: null, cache: null,
        isSource: !!comp.def.delivers,
        extras: comp.extras || [],
        p: Float64Array.from(comp.powers || []), // power delivered (sources) or absorbed
      };
      this.items.push(item);
      this.byComp.set(comp, item);
    }

    // nets: voltage of each over time (net 0 is ground)
    const nets = sim.nets || [];
    let maxAbs = 0;
    nets.forEach((nodes, j) => {
      let v;
      if (j === 0) v = new Float64Array(N);
      else if (sim.staticCircuit) v = Float64Array.of(solution[j - 1]);
      else {
        v = new Float64Array(N);
        for (let k = 0; k < N; k++) v[k] = sim.flat[k * sim.stride + j - 1];
      }
      for (const x of v) maxAbs = Math.max(maxAbs, Math.abs(x));
      this.addNet(nodes, j, v, circuit);
    });
    this.maxAbsV = maxAbs || 1;

    // the scope starts with every part whose voltage or current changes over time in it
    // (or the first source, if nothing changes)
    if (this.transient) {
      const changing = this.items.filter((it) => changes(it.v) || changes(it.i));
      const start = changing.length ? changing : this.items.filter((it) => it.isSource).slice(0, 1);
      for (const it of start) this.select(it, true);
    }
    this.buildProbes();
  }

  // a net's row: its voltage over time, and where its tag goes (the top-left terminal of a part in it)
  addNet(nodes, j, v, circuit) {
    const terminals = nodes.filter((n) => circuit.components.some((c) => !c.beingPlaced && c.pins.includes(n)));
    let at = null;
    for (const n of terminals) if (!at || n.y < at.y || (n.y === at.y && n.x < at.x)) at = n;
    const part = at ? circuit.components.find((c) => !c.beingPlaced && c.pins.includes(at)) : null;
    this.nets.push({ index: j, name: String.fromCharCode(65 + j), v, at, part });
  }

  // ----- live runs (Live.js): the results grow every frame -----

  // results that follow a live run. keep: tick the same parts as before (the circuit was rebuilt)
  buildLive(lv, keep) {
    const was = keep ? new Set(this.items.filter((it) => it.selected).map((it) => it.comp)) : null;
    const touched = keep ? new Set(this.items.filter((it) => it.touched).map((it) => it.comp)) : new Set();
    this.clear();
    this.kind = "transient";
    this.live = lv;
    this.times = lv.times;
    const counts = {};
    for (const comp of circuit.components) {
      const tr = lv.tracks.get(comp);
      if (comp.beingPlaced || !tr) continue;
      const prefix = comp.def.prefix;
      if (!prefix) continue;
      counts[prefix] = (counts[prefix] || 0) + 1;
      comp.designator = prefix + counts[prefix];
      const item = {
        comp, name: comp.designator, v: tr.v, i: tr.i, p: tr.p, extras: tr.extras,
        selected: false, color: null, stats: null, cache: null, isSource: !!comp.def.delivers,
        touched: touched.has(comp), // ticked or unticked by hand: not ticked when it starts changing
        checked: 0, // points already looked at for a change
      };
      this.items.push(item);
      this.byComp.set(comp, item);
      if (was && was.has(comp)) this.select(item, true);
    }
    lv.nets.forEach((nodes, j) => this.addNet(nodes, j, lv.netV[j], circuit));
    this.buildProbes();
    this.refreshLive();
  }

  // new points came in: follow the end (unless paused), and tick every part as it starts changing
  refreshLive() {
    const lv = this.live;
    if (!lv) return;
    const ts = this.times;
    if (!ts.length) return;
    this.endT = ts[ts.length - 1];
    if (!lv.paused) {
      const span = LIVE_VIEW_SECONDS * lv.speed;
      const t0 = Math.max(ts[0], this.endT - span);
      this.view = { t0, t1: t0 + span };
      this.t = this.endT;
    } else if (this.t > this.endT || this.t < ts[0]) {
      this.t = this.endT;
    }
    this.maxAbsV = lv.maxAbs || 1;
    for (const p of this.probes) {
      const a = this.netNamed(p.spec.a).v;
      const b = this.netNamed(p.spec.b).v;
      const n = Math.min(a.length, b.length);
      const v = new Float64Array(n);
      for (let k = 0; k < n; k++) v[k] = a[k] - b[k];
      p.v = v;
    }
    for (const it of this.rows) {
      it.cache = null;
      it.stats = null;
      it.statsCache = null;
    }
    for (const it of this.items) {
      if (it.selected || it.touched) continue;
      // trimming drops points from the front, so look again from the start if needed
      if (it.checked > it.v.length) it.checked = 0;
      const lo = Math.max(1, it.checked);
      const changed = (vals) => {
        const ref = vals[0];
        for (let k = lo; k < vals.length; k++) {
          if (Math.abs(vals[k] - ref) > 1e-6 * Math.max(Math.abs(ref), Math.abs(vals[k])) + 1e-12) return true;
        }
        return false;
      };
      if (changed(it.v) || changed(it.i)) this.select(it, true);
      it.checked = it.v.length;
    }
  }

  // the live run stopped: what it recorded stays, as a time-based result
  endLive() {
    if (!this.live) return;
    this.live = null;
    for (const it of this.rows) it.cache = null;
    if (this.times && this.times.length) this.setView(this.view.t0, this.view.t1);
  }

  // tick or untick a row by hand
  toggleRow(row) {
    row.touched = true;
    this.select(row, !row.selected);
  }

  // ----- measured voltages between two nodes -----

  netNamed(name) {
    return this.nets.find((n) => n.name === name && (n.at || n.index === 0)) || null;
  }

  // the probe rows for these results, from the ones asked for (dropping any whose nodes are gone)
  buildProbes() {
    this.probes = [];
    this.probeSpecs = this.probeSpecs.filter((sp) => this.netNamed(sp.a) && this.netNamed(sp.b));
    for (const sp of this.probeSpecs) {
      const a = this.netNamed(sp.a).v;
      const b = this.netNamed(sp.b).v;
      const v = new Float64Array(a.length);
      for (let k = 0; k < v.length; k++) v[k] = a[k] - b[k];
      const p = { spec: sp, isProbe: true, touched: true, name: `${sp.a}−${sp.b}`, v, i: null, selected: false, color: null, cache: null, stats: null };
      this.probes.push(p);
      if (sp.selected) this.select(p, true);
    }
  }

  // tick (on) or untick every row of the list
  selectAll(on) {
    for (const it of this.rows) it.touched = true;
    for (const it of this.rows) if (it.selected !== on) this.select(it, on);
    if (!on) this.focusItem = null;
  }

  // parts, then measured voltages: the rows of the list
  get rows() {
    return this.items.concat(this.probes);
  }

  addProbe(a, b) {
    const sp = { a, b, selected: true };
    this.probeSpecs.push(sp);
    this.buildProbes();
    this.focusItem = this.probes[this.probes.length - 1];
  }

  removeProbe(p) {
    this.probeSpecs = this.probeSpecs.filter((sp) => sp !== p.spec);
    if (this.hoverItem === p) this.hoverItem = null;
    if (this.focusItem === p) this.focusItem = null;
    this.buildProbes();
  }

  // dialog to pick the two nodes
  openMeasure() {
    const nets = this.nets.filter((n) => n.at || n.index === 0);
    if (nets.length < 2) {
      setStatus("There is only one node to measure");
      return;
    }
    const names = nets.map((n) => n.name);
    const valueNow = (vals) => {
      const a = nets[vals.a];
      const b = nets[vals.b];
      return this.valueAt(a.v) - this.valueAt(b.v);
    };
    openDialog({
      title: "Measure the voltage between two nodes",
      submitLabel: "Measure",
      hint: "A is ground",
      fields: [
        { key: "a", kind: "choice", label: "Voltage of node", options: names, choice: Math.min(1, names.length - 1), minWidth: 40 },
        {
          key: "b", kind: "choice", label: "Minus node", options: names, choice: 0, minWidth: 40,
          check: (v, vals) => (v === vals.a ? "Pick a different node from the first" : null),
        },
      ],
      summary: (vals) => (vals.a === vals.b ? null :
        `${names[vals.a]}−${names[vals.b]} is ${eng(valueNow(vals), "V")}${this.transient ? ` at t = ${eng(this.t, "s")}` : ""}`),
      onSubmit: (vals) => this.addProbe(names[vals.a], names[vals.b]),
    });
  }

  select(item, on) {
    item.selected = on;
    if (item.spec) item.spec.selected = on;
    if (on) {
      const used = new Set(this.rows.filter((it) => it.selected && it !== item).map((it) => it.color));
      item.color = TRACE_COLORS.find((c) => !used.has(c)) || TRACE_COLORS[0];
      this.focusItem = item;
    }
  }

  // ----- values -----

  valueAt(values) {
    return sampleAt(values, this.times, this.t);
  }

  // min, max, average and RMS over the whole simulation (weighted by time)
  // (or of one of its values over time, when values is given)
  statsOf(item, values) {
    if (values) {
      if (!item.statsCache) item.statsCache = new Map();
      if (!item.statsCache.has(values)) item.statsCache.set(values, this.calcStats(values));
      return item.statsCache.get(values);
    }
    if (!item.stats) item.stats = { v: this.calcStats(item.v), i: item.i ? this.calcStats(item.i) : null };
    return item.stats;
  }

  // min, max, average and RMS of values over the whole simulation (weighted by time)
  calcStats(vals) {
    let min = Infinity, max = -Infinity;
    for (const x of vals) { if (x < min) min = x; if (x > max) max = x; }
    const ts = this.times;
    if (!ts || ts.length < 2) return { min, max, avg: vals[0], rms: Math.abs(vals[0]) };
    let s1 = 0, s2 = 0;
    for (let k = 1; k < ts.length; k++) {
      const dt = ts[k] - ts[k - 1];
      s1 += ((vals[k] + vals[k - 1]) / 2) * dt;
      s2 += ((vals[k] * vals[k] + vals[k - 1] * vals[k - 1]) / 2) * dt;
    }
    const span = ts[ts.length - 1] - ts[0] || 1;
    return { min, max, avg: s1 / span, rms: Math.sqrt(s2 / span) };
  }

  // part whose values the V and C keys search: the one under the mouse, else the last one clicked
  targetItem() {
    const hovered = this.itemUnderMouse();
    if (hovered) return hovered;
    if (this.focusItem && this.focusItem.selected) return this.focusItem;
    return this.rows.find((it) => it.selected) || null;
  }

  // part under the mouse, on the circuit or in the list
  itemUnderMouse() {
    if (this.hoverItem) return this.hoverItem;
    if (this.contains(mouseX, mouseY) || activePopup || mouseX < this.left()) return null;
    for (const it of this.items) if (it.comp.isHovered()) return it;
    return null;
  }

  // first time after the cursor (wrapping around) that values cross target; null if never
  findCrossing(values, target) {
    const ts = this.times;
    const n = ts.length;
    const check = (k) => {
      const a = values[k - 1] - target;
      const b = values[k] - target;
      if (b === 0) return ts[k];
      if (a !== 0 && (a < 0) !== (b < 0)) return ts[k - 1] + ((ts[k] - ts[k - 1]) * a) / (a - b);
      return null;
    };
    const from = lowerIndex(ts, this.t) + 1;
    for (let k = from; k < n; k++) {
      const t = check(k);
      if (t !== null && t > this.t + 1e-15) return t;
    }
    for (let k = 1; k < Math.min(from + 1, n); k++) {
      const t = check(k);
      if (t !== null) return t;
    }
    return null;
  }

  // move the cursor to when the part's voltage ("v") or current ("i") reaches target
  findValue(item, which, target) {
    const unit = which === "v" ? "V" : "A";
    const what = which === "v" ? "voltage" : "current";
    let t = this.findCrossing(item[which], target);
    if (t === null) {
      // try the size of the value, ignoring its sign
      const mags = item[which].map(Math.abs);
      t = this.findCrossing(mags, Math.abs(target));
    }
    if (t === null) {
      setStatus(`${item.name}'s ${what} never reaches ${eng(target, unit)}`);
      return;
    }
    this.setCursor(t);
    setStatus(`${item.name}'s ${what} reaches ${eng(target, unit)} at t = ${eng(t, "s", 4)}`);
  }

  setCursor(t) {
    if (!this.transient) return;
    this.t = Math.max(this.times[0], Math.min(this.endT, t));
    // keep the cursor in view
    const span = this.view.t1 - this.view.t0;
    if (this.t < this.view.t0) this.setView(this.t, this.t + span);
    if (this.t > this.view.t1) this.setView(this.t - span, this.t);
  }

  setView(t0, t1) {
    const lo = this.times[0];
    const hi = this.endT;
    const minSpan = Math.max((hi - lo) * 1e-6, 1e-15);
    let span = Math.max(minSpan, Math.min(hi - lo || 1, t1 - t0));
    t0 = Math.max(lo, Math.min(hi - span, t0));
    this.view = { t0, t1: t0 + span };
  }

  isZoomed() {
    return this.transient && (this.view.t0 > this.times[0] || this.view.t1 < this.endT);
  }

  // ----- per frame -----

  update() {
    if (!this.transient || !this.playing || this.live) return;
    const span = this.view.t1 - this.view.t0;
    let t = this.t + (span / PLAY_SECONDS) * (deltaTime / 1000);
    if (t >= Math.min(this.view.t1, this.endT)) {
      t = Math.min(this.view.t1, this.endT);
      this.playing = false;
    }
    this.t = t;
  }

  togglePlay() {
    if (this.live) {
      this.live.togglePause();
      return;
    }
    if (!this.transient) return;
    if (!this.playing && this.t >= Math.min(this.view.t1, this.endT)) this.t = this.view.t0;
    this.playing = !this.playing;
  }

  // ----- on the circuit (drawn in circuit coordinates) -----

  // color of a wire by its net's voltage: gray at 0 V, red for positive, blue for negative
  wireColor(curve) {
    if (!this.active || !curve.start || curve.start.netIndex === undefined || curve.start.netIndex < 0) return null;
    const net = this.nets[curve.start.netIndex];
    if (!net) return null;
    return this.voltColor(this.valueAt(net.v));
  }

  voltColor(v) {
    const f = Math.max(-1, Math.min(1, v / this.maxAbsV));
    const base = color(70);
    return f >= 0 ? lerpColor(base, color(214, 40, 40), f) : lerpColor(base, color(25, 100, 210), -f);
  }

  // current a part's readout names at the time cursor (null if there are no results for it)
  currentOf(comp) {
    if (!this.active) return null;
    const it = this.byComp.get(comp);
    return it ? this.valueAt(it.i) : null;
  }

  drawOverlay() {
    if (!this.showTags) return;
    for (const it of this.items) this.drawPartTag(it);
    for (const net of this.nets) this.drawNetTag(net);
  }

  // name, voltage and current next to a part, on the side away from its value label
  drawPartTag(it) {
    const c = it.comp;
    const V = this.valueAt(it.v);
    const I = this.valueAt(it.i);
    const rot = ((c.rotation % 360) + 360) % 360;
    const horizontal = rot % 180 === 0;
    const out = this.tagSide(c);
    const gap = c.def.tagGap || 30;

    // the current the readout names flows into pin i and on to pin iTo when I > 0
    const ends = c.endPoints();
    const p1 = ends[c.def.readout.i];
    const p2 = c.def.readout.iTo >= 0 ? ends[c.def.readout.iTo] : { x: c.x, y: c.y }; // -1: into the part
    let dx = Math.sign(p2.x - p1.x);
    let dy = Math.sign(p2.y - p1.y);
    const flows = Math.abs(I) > 1e-12;
    if (I < 0) { dx = -dx; dy = -dy; }

    const line1 = `${it.name}  ${eng(Math.abs(V), "V")}`;
    const line2 = eng(Math.abs(I), "A");
    push();
    textSize(12);
    const w = Math.max(textWidth(line1), textWidth(line2) + 18) + 8;
    const h = 32;
    let bx, by;
    if (horizontal) {
      bx = c.x - w / 2;
      by = out < 0 ? c.y - gap - h : c.y + gap;
    } else {
      bx = out > 0 ? c.x + gap : c.x - gap - w;
      by = c.y - h / 2;
    }
    const sel = this.byComp.get(c) && this.byComp.get(c).selected ? this.byComp.get(c).color : null;
    fill(255, 235);
    stroke(sel || 210);
    strokeWeight(sel ? 1.5 : 1);
    rect(bx, by, w, h, 4);
    noStroke();
    fill(30);
    textAlign(LEFT, CENTER);
    text(line1, bx + 4, by + 9);
    fill(CURRENT_COLOR);
    text(line2, bx + 22, by + 24);
    // arrow showing the direction of the current
    if (flows) {
      stroke(CURRENT_COLOR);
      strokeWeight(1.5);
      const ax = bx + 11;
      const ay = by + 24;
      line(ax - 6 * dx, ay - 6 * dy, ax + 6 * dx, ay + 6 * dy);
      line(ax + 6 * dx, ay + 6 * dy, ax + 6 * dx - 4 * dx + 3 * dy, ay + 6 * dy - 4 * dy + 3 * dx);
      line(ax + 6 * dx, ay + 6 * dy, ax + 6 * dx - 4 * dx - 3 * dy, ay + 6 * dy - 4 * dy - 3 * dx);
    }
    pop();
  }

  // side of a part away from its value label (where its results tag goes): +1 below/right, -1 above/left
  tagSide(c) {
    const rot = ((c.rotation % 360) + 360) % 360;
    // which side the value label is on (a long label goes under, or right of, the part)
    let labelSide = 1;
    if (!(c.def.longLabel && c.def.longLabel(c))) {
      const [lx, ly] = c.def.labelAt || [30, 30];
      const p = rotatePin(lx, ly, 0, 0, rot);
      labelSide = Math.sign(rot % 180 === 0 ? p.y : p.x) || 1;
    }
    return -labelSide;
  }

  // voltage of a net, just past the end of a part in it, on the side away from the part's value label
  drawNetTag(net) {
    if (!net.at) return;
    const V = this.valueAt(net.v);
    const label = net.index === 0 ? `${net.name}  0 V ground` : `${net.name}  ${eng(V, "V")}`;
    push();
    textSize(11);
    const w = textWidth(label) + 8;
    let x = net.at.x - w - 6;
    let y = net.at.y - 26;
    if (net.part) {
      const c = net.part;
      const out = this.tagSide(c);
      const away = (c.rotation % 180 === 0) ? Math.sign(net.at.x - c.x) : Math.sign(net.at.y - c.y);
      if (c.rotation % 180 === 0) {
        x = away > 0 ? net.at.x + 6 : net.at.x - 6 - w;
        y = out < 0 ? net.at.y - 22 : net.at.y + 6;
      } else {
        x = out > 0 ? net.at.x + 8 : net.at.x - 8 - w;
        y = away > 0 ? net.at.y + 4 : net.at.y - 20;
      }
    }
    fill(255, 235);
    stroke(this.voltColor(V));
    strokeWeight(1.5);
    rect(x, y, w, 16, 8);
    noStroke();
    fill(this.voltColor(V));
    textAlign(LEFT, CENTER);
    text(label, x + 4, y + 8);
    pop();
  }

  // ----- panel -----

  panelHeight() {
    if (this.collapsed) return RESULTS_HEADER_H;
    if (this.transient) return Math.round(Math.min(340, Math.max(220, height * 0.4)));
    const rows = Math.max(this.rows.length + 2, this.nets.length + 1);
    return Math.round(Math.min(height * 0.45, RESULTS_HEADER_H + 34 + rows * 22 + 12));
  }

  panelTop() {
    return height - this.panelHeight();
  }

  // the panel sits right of the side column; it is drawn shifted by left(),
  // so everything inside uses panel coordinates: 0 to pw() across, and lmx() for the mouse
  left() {
    return typeof SIDEBAR_W === "number" ? SIDEBAR_W : 0;
  }

  pw() {
    return width - this.left();
  }

  lmx() {
    return mouseX - this.left();
  }

  contains(mx, my) {
    return this.showing && my >= this.panelTop() && my <= height && mx >= this.left() && mx <= width;
  }

  // something under the mouse (in screen coordinates) that can be clicked
  overClickable(mx, my) {
    if (!this.contains(mx, my)) return false;
    const x = mx - this.left();
    return this.hits.some((h) => !h.scope && x >= h.x && x <= h.x + h.w && my >= h.y && my <= h.y + h.h);
  }

  listWidth() {
    return Math.round(Math.min(380, Math.max(300, this.pw() * 0.32)));
  }

  // scope area in screen coordinates: { x, w, vTop, iTop, h } (each plot is h tall)
  scopeRect() {
    const top = this.panelTop() + RESULTS_HEADER_H;
    const x = this.listWidth() + 70;
    const w = this.pw() - x - 18;
    const bodyH = height - top;
    const h = (bodyH - 10 - 26 - 12) / 2;
    return { x, w, vTop: top + 10, iTop: top + 10 + h + 12, h };
  }

  timeToX(t, s) {
    return s.x + ((t - this.view.t0) / (this.view.t1 - this.view.t0)) * s.w;
  }

  xToTime(x, s) {
    return this.view.t0 + ((x - s.x) / s.w) * (this.view.t1 - this.view.t0);
  }

  drawPanel() {
    this.hits = [];
    this.hoverItem = null;
    if (!this.showing) return;
    const top = this.panelTop();
    push();
    translate(this.left(), 0);
    // panel background
    noStroke();
    fill(250);
    rect(0, top, this.pw(), height - top);
    stroke(180);
    strokeWeight(1);
    line(0, top, this.pw(), top);
    this.drawHeader(top);
    if (!this.collapsed) {
      if (this.transient) this.drawTransientBody(top + RESULTS_HEADER_H);
      else this.drawDcBody(top + RESULTS_HEADER_H);
    }
    pop();
  }

  // small text button in the header; returns its width
  headerButton(label, xRight, y, action) {
    textSize(13);
    const w = textWidth(label) + 18;
    const x = xRight - w;
    const over = this.lmx() > x && this.lmx() < x + w && mouseY > y && mouseY < y + 22;
    stroke(160);
    strokeWeight(1);
    fill(over ? 225 : 240);
    rect(x, y, w, 22, 5);
    noStroke();
    fill(30);
    textAlign(CENTER, CENTER);
    text(label, x + w / 2, y + 11);
    this.hits.push({ x, y, w, h: 22, action });
    return w;
  }

  drawHeader(top) {
    noStroke();
    fill(238);
    rect(0, top + 1, this.pw(), RESULTS_HEADER_H - 1);
    fill(20);
    textSize(14);
    textAlign(LEFT, CENTER);
    textStyle(BOLD);
    const lv = this.live;
    const title = lv ? "Results · live" : this.transient ? "Results · time based" : "Results · DC";
    text(title, 12, top + RESULTS_HEADER_H / 2);
    const titleW = textWidth(title);
    textStyle(NORMAL);
    textSize(12);
    fill(90);
    let info;
    if (lv) {
      info = `t = ${eng(this.t, "s", 4)}   ·   ${engShort(lv.speed, "s")} per second${lv.slow ? " (running slower: the circuit takes too long)" : ""}   ·   ` +
        (lv.paused ? "paused: click the plot to move the time" : "click a switch to flip it, scroll over a pot to turn it");
    } else if (this.transient) {
      info = `t = ${eng(this.t, "s", 4)}   ·   0 to ${eng(this.endT, "s")}, ${this.times.length.toLocaleString("en-US")} points   ·   ` +
        "click the plot to move the time, scroll it to zoom";
    } else {
      info = "Hover a part for its values · node voltages are relative to ground (A)";
    }
    text(info, 24 + titleW, top + RESULTS_HEADER_H / 2);

    // buttons on the right
    let xr = this.pw() - 8;
    const by = top + 4;
    xr -= this.headerButton("✕", xr, by, () => { this.hidden = true; }) + 6;
    xr -= this.headerButton(this.collapsed ? "▴ Show" : "▾ Hide", xr, by, () => { this.collapsed = !this.collapsed; }) + 6;
    if (!this.collapsed) xr -= this.headerButton("+ Measure", xr, by, () => this.openMeasure()) + 6;
    if (lv) {
      xr -= this.headerButton("■ Stop", xr, by, () => stopLive()) + 6;
      xr -= this.headerButton(lv.paused ? "▶ Run" : "❚❚ Pause", xr, by, () => this.togglePlay()) + 6;
      xr -= this.headerButton("Faster", xr, by, () => lv.faster(1)) + 6;
      xr -= this.headerButton("Slower", xr, by, () => lv.faster(-1)) + 6;
      if (lv.paused && this.isZoomed()) xr -= this.headerButton("Fit", xr, by, () => this.setView(this.times[0], this.endT)) + 6;
    } else if (this.transient && !this.collapsed) {
      if (this.isZoomed()) xr -= this.headerButton("Fit", xr, by, () => this.setView(this.times[0], this.endT)) + 6;
      xr -= this.headerButton(this.playing ? "❚❚ Pause" : "▶ Play", xr, by, () => this.togglePlay()) + 6;
    }
  }

  // ----- DC: a table of parts and a list of node voltages -----

  drawDcBody(top) {
    const cols = { part: 16, value: 64, v: 290, i: 400, p: 510 };
    let y = top + 18;
    textSize(12);
    fill(110);
    noStroke();
    textAlign(LEFT, CENTER);
    text("Part", cols.part, y);
    text("Value", cols.value, y);
    textAlign(RIGHT, CENTER);
    text("Voltage", cols.v, y);
    text("Current", cols.i, y);
    text("Power", cols.p, y);
    stroke(220);
    line(10, y + 10, cols.p + 110, y + 10);
    y += 22;

    const maxRows = Math.floor((height - y - 26) / 22);
    const all = this.rows;
    this.listScroll = Math.max(0, Math.min(this.listScroll, all.length - maxRows));
    const shown = all.slice(this.listScroll, this.listScroll + maxRows);
    let delivered = 0;
    let absorbed = 0;
    for (const it of this.items) {
      const p = it.p[0];
      if (it.isSource) delivered += p;
      else absorbed += p;
    }
    const hoverComp = this.itemUnderMouse();
    for (const it of shown) {
      const rowTop = y - 11;
      const over = mouseY > rowTop && mouseY < rowTop + 22 && this.lmx() >= 0 && this.lmx() < cols.p + 120;
      if (over) this.hoverItem = it;
      if (over || (hoverComp && hoverComp === it)) {
        noStroke();
        fill(228, 238, 252);
        rect(6, rowTop, cols.p + 114, 22, 4);
      }
      if (it.isProbe) {
        this.drawProbeRow(it, y, cols.part, cols.value, cols.v, cols.p + 100, false);
        y += 22;
        continue;
      }
      const V = it.v[0];
      const I = it.i[0];
      const P = it.p[0];
      noStroke();
      fill(20);
      textAlign(LEFT, CENTER);
      textStyle(BOLD);
      text(it.name, cols.part, y);
      textStyle(NORMAL);
      fill(90);
      text(this.valueText(it.comp), cols.value, y);
      fill(20);
      textAlign(RIGHT, CENTER);
      text(eng(Math.abs(V), "V"), cols.v, y);
      fill(CURRENT_COLOR);
      text(eng(Math.abs(I), "A"), cols.i, y);
      fill(20);
      text(eng(Math.abs(P), "W"), cols.p, y);
      fill(120);
      textAlign(LEFT, CENTER);
      textSize(11);
      text(it.isSource ? (P >= 0 ? "delivered" : "absorbed") : "absorbed", cols.p + 6, y);
      textSize(12);
      y += 22;
    }
    if (all.length > maxRows) {
      fill(120);
      textAlign(LEFT, CENTER);
      text(`scroll for more (${all.length - maxRows} hidden)`, cols.part, y);
      y += 22;
    }
    // power balance
    fill(60);
    textAlign(LEFT, CENTER);
    text(`Sources deliver ${eng(delivered, "W")} · parts absorb ${eng(absorbed, "W")}`, cols.part, Math.min(y + 4, height - 12));

    // node voltages
    const nx = cols.p + 160;
    if (this.pw() - nx > 160) {
      let ny = top + 18;
      fill(110);
      textAlign(LEFT, CENTER);
      text("Node voltages", nx, ny);
      stroke(220);
      line(nx - 6, ny + 10, nx + 170, ny + 10);
      ny += 22;
      for (const net of this.nets) {
        if (ny > height - 10) break;
        if (!net.at) continue;
        const V = net.v[0];
        noStroke();
        fill(this.voltColor(V));
        circle(nx + 4, ny, 9);
        fill(20);
        textStyle(BOLD);
        text(net.name, nx + 16, ny);
        textStyle(NORMAL);
        textAlign(RIGHT, CENTER);
        text(net.index === 0 ? "0 V (ground)" : eng(V, "V"), nx + 170, ny);
        textAlign(LEFT, CENTER);
        ny += 22;
      }
    }
  }

  // a measured voltage's row: name, which nodes, its voltage (with its sign), and an ✕ to remove it
  drawProbeRow(p, y, xName, xText, xV, xClose, inList) {
    noStroke();
    fill(20);
    textAlign(LEFT, CENTER);
    textStyle(BOLD);
    textSize(12);
    text(p.name, xName, y);
    textStyle(NORMAL);
    fill(110);
    text(`${p.spec.a} minus ${p.spec.b}`, xText, y);
    fill(20);
    textAlign(RIGHT, CENTER);
    text(eng(inList ? this.valueAt(p.v) : p.v[0], "V"), xV, y);
    // remove button (its hit goes before the row's, so it wins)
    const b = { x: xClose - 16, y: y - 9, w: 18, h: 18 };
    const over = this.lmx() >= b.x && this.lmx() <= b.x + b.w && mouseY >= b.y && mouseY <= b.y + b.h;
    if (over) {
      fill(235, 200, 200);
      rect(b.x, b.y, b.w, b.h, 4);
    }
    fill(over ? 160 : 140, over ? 30 : 140, over ? 30 : 140);
    textAlign(CENTER, CENTER);
    text("✕", b.x + b.w / 2, y);
    this.hits.push({ ...b, action: () => this.removeProbe(p) });
  }

  valueText(comp) {
    if (comp.def.valueText) return comp.def.valueText(comp);
    return eng(comp.value, comp.def.unit);
  }

  // ----- time based: parts list and scope -----

  drawTransientBody(top) {
    const lw = this.listWidth();
    const colV = lw - 100;
    const colI = lw - 14;
    let y = top + 16;
    // tick box for all of them: shows every row on the plots, or hides them all if they all are
    const all = this.rows;
    const ticked = all.filter((it) => it.selected).length;
    const boxOver = this.lmx() >= 6 && this.lmx() <= 30 && mouseY >= y - 9 && mouseY <= y + 9;
    strokeWeight(1.5);
    stroke(ticked ? HIGHLIGHT : boxOver ? 90 : 150);
    if (ticked) fill(HIGHLIGHT);
    else noFill();
    rect(12, y - 6, 12, 12, 3);
    stroke(255);
    if (ticked === all.length && ticked > 0) {
      line(15, y, 17.5, y + 3);
      line(17.5, y + 3, 21.5, y - 3);
    } else if (ticked > 0) {
      line(15, y, 21, y); // some
    }
    this.hits.push({ x: 6, y: y - 9, w: 24, h: 18, action: () => this.selectAll(ticked < all.length) });
    noStroke();
    fill(110);
    textSize(12);
    textAlign(LEFT, CENTER);
    text("In scope · part", 32, y);
    textAlign(RIGHT, CENTER);
    text("Voltage", colV, y);
    text("Current", colI, y);
    stroke(220);
    line(8, y + 10, lw - 8, y + 10);
    y += 22;

    const maxRows = Math.max(1, Math.floor((height - y + 8) / RESULTS_ROW_H));
    this.listScroll = Math.max(0, Math.min(this.listScroll, all.length - maxRows));
    const hoverComp = this.contains(mouseX, mouseY) ? null : this.itemUnderMouse();
    for (const it of all.slice(this.listScroll, this.listScroll + maxRows)) {
      const rowTop = y - RESULTS_ROW_H / 2;
      const over = this.lmx() >= 0 && this.lmx() < lw && mouseY > rowTop && mouseY < rowTop + RESULTS_ROW_H;
      if (over) this.hoverItem = it;
      if (over || hoverComp === it) {
        noStroke();
        fill(228, 238, 252);
        rect(4, rowTop + 1, lw - 8, RESULTS_ROW_H - 2, 4);
      }
      // checkbox in the trace color
      strokeWeight(1.5);
      stroke(it.selected ? it.color : 150);
      if (it.selected) fill(it.color);
      else noFill();
      rect(12, y - 6, 12, 12, 3);
      if (it.selected) {
        stroke(255);
        line(15, y, 17.5, y + 3);
        line(17.5, y + 3, 21.5, y - 3);
      }
      if (it.isProbe) {
        this.drawProbeRow(it, y, 32, 72, colV, colI + 2, true);
        const row = it;
        this.hits.push({ x: 0, y: rowTop, w: lw, h: RESULTS_ROW_H, action: () => this.toggleRow(row) });
        y += RESULTS_ROW_H;
        continue;
      }
      noStroke();
      fill(20);
      textAlign(LEFT, CENTER);
      textStyle(BOLD);
      text(it.name, 32, y);
      textStyle(NORMAL);
      fill(110);
      text(this.valueText(it.comp), 62, y);
      fill(20);
      textAlign(RIGHT, CENTER);
      text(eng(this.valueAt(it.v), "V"), colV, y);
      fill(CURRENT_COLOR);
      text(eng(this.valueAt(it.i), "A"), colI, y);
      const row = it;
      this.hits.push({ x: 0, y: rowTop, w: lw, h: RESULTS_ROW_H, action: () => this.toggleRow(row) });
      y += RESULTS_ROW_H;
    }
    if (all.length > maxRows) {
      noStroke();
      fill(130);
      textSize(11);
      textAlign(LEFT, CENTER);
      text("scroll the list for more parts", 12, height - 8);
    }
    stroke(215);
    line(lw, top, lw, height);
    this.drawScope(hoverComp);
  }

  // decimated points of a part's voltage and current over the visible span: keeps the lowest and
  // highest value in each pixel column so huge simulations still draw quickly and spikes stay visible
  tracePoints(it, w) {
    const key = `${this.view.t0},${this.view.t1},${Math.round(w)}`;
    if (it.cache && it.cache.key === key) return it.cache;
    const ts = this.times;
    const a = Math.max(0, lowerIndex(ts, this.view.t0));
    const b = Math.min(ts.length - 1, lowerIndex(ts, this.view.t1) + 1);
    const out = { key, v: [], i: [] };
    for (const which of ["v", "i"]) {
      const vals = it[which];
      const pts = out[which];
      if (!vals) continue; // a measured voltage has no current
      if (b - a <= 2 * w) {
        for (let k = a; k <= b; k++) pts.push(ts[k], vals[k]);
        continue;
      }
      let col = -1, lo = 0, hi = 0, loK = 0, hiK = 0;
      const flush = () => {
        if (col < 0) return;
        if (loK <= hiK) pts.push(ts[loK], lo, ts[hiK], hi);
        else pts.push(ts[hiK], hi, ts[loK], lo);
      };
      const span = this.view.t1 - this.view.t0;
      for (let k = a; k <= b; k++) {
        const c = Math.round(((ts[k] - this.view.t0) / span) * w);
        const x = vals[k];
        if (c !== col) {
          flush();
          col = c;
          lo = hi = x;
          loK = hiK = k;
        } else {
          if (x < lo) { lo = x; loK = k; }
          if (x > hi) { hi = x; hiK = k; }
        }
      }
      flush();
    }
    it.cache = out;
    return out;
  }

  drawScope(hoverComp) {
    const s = this.scopeRect();
    if (s.w < 60 || s.h < 30) return;
    // traces: the ones ticked, plus the part under the mouse (dashed) if it isn't ticked
    const traces = this.rows.filter((it) => it.selected).map((it) => ({ it, color: it.color, preview: false }));
    const preview = this.hoverItem || hoverComp;
    if (preview && !preview.selected) traces.push({ it: preview, color: "#555", preview: true });
    for (const tr of traces) tr.pts = this.tracePoints(tr.it, s.w);

    this.drawPlot(s, s.vTop, "v", "V", "Voltage", traces);
    this.drawPlot(s, s.iTop, "i", "A", "Current", traces);

    // time axis under the current plot
    const ticks = niceTicks(this.view.t0, this.view.t1, Math.max(2, Math.floor(s.w / 90)));
    noStroke();
    fill(80);
    textSize(11);
    textAlign(CENTER, TOP);
    for (const t of ticks) {
      const x = this.timeToX(t, s);
      if (x < s.x - 1 || x > s.x + s.w + 1) continue;
      text(engShort(t, "s"), x, s.iTop + s.h + 4);
    }

    // time cursor
    if (this.t >= this.view.t0 && this.t <= this.view.t1) {
      const x = this.timeToX(this.t, s);
      stroke(20);
      strokeWeight(1);
      line(x, s.vTop - 4, x, s.iTop + s.h);
      noStroke();
      fill(20);
      triangle(x - 5, s.vTop - 8, x + 5, s.vTop - 8, x, s.vTop - 2);
    }

    if (traces.length === 0) {
      noStroke();
      fill(120);
      textSize(13);
      textAlign(CENTER, CENTER);
      text("Tick a part on the left (or hover one) to plot it", s.x + s.w / 2, s.vTop + s.h / 2);
    }

    // clicking or dragging in the plots moves the cursor
    this.hits.push({ x: s.x, y: s.vTop - 10, w: s.w, h: s.iTop + s.h - s.vTop + 22, scope: true });
  }

  drawPlot(s, top, which, unit, title, allTraces) {
    const traces = allTraces.filter((tr) => tr.it[which]); // a measured voltage has no current
    // y range of what is visible
    let lo = Infinity;
    let hi = -Infinity;
    for (const tr of traces) {
      const pts = tr.pts[which];
      for (let k = 1; k < pts.length; k += 2) {
        if (pts[k] < lo) lo = pts[k];
        if (pts[k] > hi) hi = pts[k];
      }
    }
    if (!isFinite(lo)) { lo = -1; hi = 1; }
    if (hi - lo < 1e-12 * Math.max(1, Math.abs(hi))) {
      const pad = Math.abs(hi) * 0.1 || 1;
      lo -= pad;
      hi += pad;
    }
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const yOf = (v) => top + s.h - ((v - lo) / (hi - lo)) * s.h;

    noStroke();
    fill(255);
    rect(s.x, top, s.w, s.h);
    // grid
    const ticks = niceTicks(lo, hi, Math.max(2, Math.floor(s.h / 28)));
    textSize(11);
    for (const v of ticks) {
      const y = yOf(v);
      stroke(v === 0 ? 170 : 232);
      strokeWeight(1);
      line(s.x, y, s.x + s.w, y);
      noStroke();
      fill(90);
      textAlign(RIGHT, CENTER);
      text(engShort(v, unit), s.x - 6, y);
    }
    for (const t of niceTicks(this.view.t0, this.view.t1, Math.max(2, Math.floor(s.w / 90)))) {
      const x = this.timeToX(t, s);
      if (x < s.x || x > s.x + s.w) continue;
      stroke(240);
      line(x, top, x, top + s.h);
    }
    noFill();
    stroke(200);
    rect(s.x, top, s.w, s.h);

    // traces, clipped to the plot
    drawingContext.save();
    drawingContext.beginPath();
    drawingContext.rect(s.x, top, s.w, s.h);
    drawingContext.clip();
    for (const tr of traces) {
      const pts = tr.pts[which];
      stroke(tr.color);
      strokeWeight(tr.preview ? 1.25 : 1.75);
      if (tr.preview) drawingContext.setLineDash([5, 4]);
      noFill();
      beginShape();
      for (let k = 0; k < pts.length; k += 2) vertex(this.timeToX(pts[k], s), yOf(pts[k + 1]));
      endShape();
      drawingContext.setLineDash([]);
      // dot where the cursor crosses the trace
      if (this.t >= this.view.t0 && this.t <= this.view.t1) {
        noStroke();
        fill(tr.color);
        circle(this.timeToX(this.t, s), yOf(this.valueAt(tr.it[which])), 6);
      }
    }
    drawingContext.restore();

    // title and the values at the cursor
    noStroke();
    textAlign(LEFT, TOP);
    textSize(12);
    fill(60);
    textStyle(BOLD);
    text(title, s.x + 6, top + 4);
    let x = s.x + 12 + textWidth(title);
    textStyle(NORMAL);
    for (const tr of traces) {
      const label = `${tr.it.name} ${eng(this.valueAt(tr.it[which]), unit)}`;
      fill(255, 220);
      rect(x - 3, top + 3, textWidth(label) + 6, 15, 3);
      fill(tr.color);
      text(label, x, top + 4);
      x += textWidth(label) + 12;
    }
  }

  // ----- hover card -----

  drawCard() {
    if (!this.active || this.scopeDrag) return;
    const it = this.itemUnderMouse();
    if (!it || it.isProbe) return;
    const c = it.comp;
    const V = this.valueAt(it.v);
    const I = this.valueAt(it.i);
    const P = this.valueAt(it.p);
    const powerWord = it.isSource ? (P >= 0 ? "delivered" : "absorbed") : "absorbed";
    // voltage, current and power, then any other values the part has (Parts.js readout extras)
    const rows = [
      { label: "Voltage", values: it.v, unit: "V" },
      { label: "Current", values: it.i, unit: "A", current: true },
      { label: "Power", power: true },
      ...it.extras.map((ex) => ({ label: ex.label, values: ex.values, unit: ex.unit, current: ex.unit === "A" })),
    ];
    push();
    textSize(12);
    const title = `${it.name} · ${c.def.name} ${this.valueText(c)}`;
    const sub = this.transient ? `at t = ${eng(this.t, "s", 4)}` : "DC operating point";
    const colW = [64, 96, 76, 76, 76];
    const w = this.transient ? colW.reduce((a, b) => a + b) + 20 : Math.max(220, textWidth(title) + 24);
    const h = 48 + rows.length * 18 + (this.transient ? 20 : 0) + (this.transient ? 18 : 0);
    let x = mouseX + 18;
    let y = mouseY + 18;
    if (x + w > width - 4) x = mouseX - w - 18;
    if (y + h > height - 4) y = mouseY - h - 18;
    x = Math.max(4, x);
    y = Math.max(4, y);
    drawingContext.shadowColor = "rgba(0,0,0,0.18)";
    drawingContext.shadowBlur = 10;
    fill(255);
    stroke(190);
    strokeWeight(1);
    rect(x, y, w, h, 6);
    drawingContext.shadowBlur = 0;
    noStroke();
    fill(20);
    textStyle(BOLD);
    textAlign(LEFT, TOP);
    text(title, x + 10, y + 8);
    textStyle(NORMAL);
    fill(110);
    text(sub, x + 10, y + 26);
    let ry = y + 48;
    if (this.transient) {
      // column headings for the statistics
      fill(140);
      textSize(11);
      const heads = ["", "now", "min", "max", "RMS"];
      let cx = x + 10;
      heads.forEach((hd, k) => {
        textAlign(k === 0 ? LEFT : RIGHT, TOP);
        text(hd, k === 0 ? cx : cx + colW[k], ry);
        cx += colW[k];
      });
      ry += 18;
      textSize(12);
    }
    for (const row of rows) {
      fill(110);
      textAlign(LEFT, TOP);
      text(row.label, x + 10, ry);
      fill(row.current ? CURRENT_COLOR : 20);
      textAlign(RIGHT, TOP);
      const now = row.power ? (this.transient ? eng(P, "W") : `${eng(Math.abs(P), "W")} ${powerWord}`) : eng(this.valueAt(row.values), row.unit);
      if (this.transient) {
        let cx = x + 10 + colW[0];
        text(now, cx + colW[1], ry);
        cx += colW[1];
        if (!row.power) {
          const sv = this.statsOf(it, row.values);
          fill(90);
          text(eng(sv.min, row.unit), cx + colW[2], ry);
          text(eng(sv.max, row.unit), cx + colW[2] + colW[3], ry);
          text(eng(sv.rms, row.unit), cx + colW[2] + colW[3] + colW[4], ry);
        }
      } else {
        text(now, x + w - 10, ry);
      }
      ry += 18;
    }
    if (this.transient) {
      fill(140);
      textSize(11);
      textAlign(LEFT, TOP);
      text(it.comp.def.note || (it.isSource ? "+ side minus - side; current out of the + side" : "current through the part from its first node to its second"), x + 10, ry + 2);
    }
    pop();
  }

  // ----- input -----

  // returns true if the press was on the panel (so the circuit should ignore it)
  handleMousePressed(mx, my) {
    if (!this.contains(mx, my)) return false;
    if (mouseButton !== LEFT) return true;
    mx -= this.left();
    for (const h of this.hits) {
      if (mx >= h.x && mx <= h.x + h.w && my >= h.y && my <= h.y + h.h) {
        if (h.scope) {
          if (this.live && !this.live.paused) this.live.togglePause();
          this.scopeDrag = true;
          this.playing = false;
          this.setCursor(this.xToTime(mx, this.scopeRect()));
        } else {
          h.action();
        }
        return true;
      }
    }
    return true;
  }

  handleMouseDragged(mx) {
    if (!this.scopeDrag) return false;
    mx -= this.left();
    const s = this.scopeRect();
    this.t = Math.max(this.times[0], Math.min(this.endT, this.xToTime(Math.max(s.x, Math.min(s.x + s.w, mx)), s)));
    return true;
  }

  handleMouseReleased() {
    const was = this.scopeDrag;
    this.scopeDrag = false;
    return was;
  }

  // mouse wheel over the panel: zoom the scope's time axis, or scroll the list
  handleWheel(mx, my, delta) {
    if (!this.contains(mx, my)) return false;
    mx -= this.left();
    if (this.transient && !this.collapsed) {
      const s = this.scopeRect();
      if (mx >= s.x && mx <= s.x + s.w) {
        if (this.live && !this.live.paused) this.live.togglePause(); // zooming looks back in time
        const t = this.xToTime(mx, s);
        const f = delta > 0 ? 1.25 : 0.8;
        this.setView(t - (t - this.view.t0) * f, t + (this.view.t1 - t) * f);
        return true;
      }
    }
    this.listScroll = Math.max(0, this.listScroll + (delta > 0 ? 1 : -1));
    return true;
  }

  // keys for the time cursor; returns true if the key was used
  handleKey(k, code) {
    if (this.active && k.toLowerCase() === "m") {
      this.openMeasure();
      return true;
    }
    if (!this.active || !this.transient) return false;
    if (this.live) {
      if (k === "[" || k === "]") {
        this.live.faster(k === "]" ? 1 : -1);
        return true;
      }
      // looking around in time pauses the run first
      const looks = [LEFT_ARROW, RIGHT_ARROW, 38, 40, 36, 35].includes(code) || ["t", "v", "c", "f"].includes(k.toLowerCase());
      if (looks && !this.live.paused) this.live.togglePause();
    }
    const span = this.view.t1 - this.view.t0;
    if (code === 32 || k === " ") {
      this.togglePlay();
      return true;
    }
    // Left/Right: small steps (Shift: big ones); Up/Down: big steps
    if (code === LEFT_ARROW || code === RIGHT_ARROW || code === 38 || code === 40) {
      this.playing = false;
      const big = code === 38 || code === 40 || keyIsDown(SHIFT);
      const step = span / (big ? 20 : 200);
      this.setCursor(this.t + (code === RIGHT_ARROW || code === 38 ? step : -step));
      return true;
    }
    if (code === 36) { this.setCursor(this.view.t0); return true; } // Home
    if (code === 35) { this.setCursor(this.view.t1); return true; } // End
    const lower = k.toLowerCase();
    if (lower === "f") {
      this.setView(this.times[0], this.endT);
      return true;
    }
    if (lower === "t") {
      openDialog({
        title: "Move the time cursor",
        submitLabel: "Go",
        fields: [{
          key: "t", label: `Time (the run is 0 to ${eng(this.endT, "s")})`, unit: "s", value: siText(this.t),
          check: (v) => (v < this.times[0] || v > this.endT ? `Must be between 0 and ${eng(this.endT, "s")}` : null),
        }],
        onSubmit: (v) => {
          this.playing = false;
          this.setCursor(v.t);
        },
      });
      return true;
    }
    if (lower === "v" || lower === "c") {
      const it = this.targetItem();
      if (!it) {
        setStatus("Hover a part (or tick one in the results list) first");
        return true;
      }
      const which = lower === "v" ? "v" : "i";
      if (!it[which]) {
        setStatus(`${it.name} is a measured voltage: it has no current`);
        return true;
      }
      const what = which === "v" ? "voltage" : "current";
      const unit = which === "v" ? "V" : "A";
      const st = this.statsOf(it)[which];
      openDialog({
        title: `When does ${it.name}'s ${what} reach…`,
        submitLabel: "Find",
        hint: "Looks forward from the cursor",
        fields: [{ key: "x", label: `${what[0].toUpperCase() + what.slice(1)} (it goes from ${eng(st.min, unit)} to ${eng(st.max, unit)})`, unit,
          value: this.lastFind[which] !== undefined ? siText(this.lastFind[which]) : "" }],
        onSubmit: (v) => {
          this.playing = false;
          this.lastFind[which] = v.x; // so V, Enter finds the next time it gets there
          this.findValue(it, which, v.x);
        },
      });
      return true;
    }
    return false;
  }
}
