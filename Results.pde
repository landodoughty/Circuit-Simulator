//results of the last simulation
// * on the circuit: every part gets a tag with its name, voltage and current (an arrow shows which way
//   the current flows), every net gets its voltage, and wires are colored by voltage (red +, blue -)
// * hovering a part shows a card with all of its values
// * a panel docked at the bottom: a table for DC circuits, or a parts list and a two-trace scope
//   (voltage and current) with a time cursor for time based circuits. Everything on the circuit shows
//   the values at the cursor time, so dragging the cursor (or pressing Space to play) animates it.
//
//sign conventions used in the panel and the scope:
// * resistors, capacitors and inductors: voltage is from the part's first node to its second, and
//   positive current flows through the part from its first node to its second (power = absorbed)
// * sources: voltage is + side minus - side, and positive current flows out of the + side (power = delivered)

int[] TRACE_COLORS = {0xff1f6fd1, 0xffe8590c, 0xff2b8a3e, 0xffc2255c, 0xff7048e8, 0xff0b7285, 0xffa07d00, 0xff5c3d2e};
int CURRENT_COLOR = 0xff0b7285;
int RESULTS_HEADER_H = 30;
int RESULTS_ROW_H = 24;
float PLAY_SECONDS = 6;//playing goes through the visible time span in this many seconds

Results results = new Results();
ArrayList<ArrayList<CircuitNode>> simNets;//nets of the last simulated circuit (net 0 is ground)

//short message at the top of the screen
String statusMessage = "";
int statusTime = -100000;

void setStatus(String msg) {
  statusMessage = msg;
  statusTime = millis();
}

//in a small red box at the top of the drawing area, gone after 4 seconds
void drawStatus() {
  if (statusMessage.length() > 0 && millis() - statusTime < 4000) {
    textSize(13);
    float w = textWidth(statusMessage) + 28;
    float cx = canvasMidX();
    stroke(230, 160, 160);
    strokeWeight(1);
    fill(255, 240, 240);
    rect(cx - w / 2, 12, w, 28, 6);
    noStroke();
    fill(170, 20, 20);
    textAlign(CENTER, CENTER);
    text(statusMessage, cx, 25);
    strokeWeight(2);
    noFill();
  }
}

//----- number helpers -----

//engineering notation with a unit, e.g. eng(0.0025, "A") -> "2.50 mA"
String eng(double v, String unit) {
  return eng(v, unit, 3);
}

String eng(double v, String unit, int sig) {
  if (Double.isNaN(v) || Double.isInfinite(v)) return "-";
  double a = Math.abs(v);
  if (a < 1e-15) return "0 " + unit;
  String[] prefixes = {"f", "p", "n", "u", "m", "", "k", "M", "G"};
  int e = (int) Math.max(-5, Math.min(3, Math.floor(Math.log10(a) / 3)));
  double scaled = v / Math.pow(1000, e);
  int digits = (int) Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(scaled))));
  String s = String.format(java.util.Locale.US, "%." + digits + "f", scaled);
  if (Math.abs(Double.parseDouble(s)) >= 1000 && e < 3) {
    e++;
    scaled = v / Math.pow(1000, e);
    digits = (int) Math.max(0, sig - 1 - Math.floor(Math.log10(Math.abs(scaled))));
    s = String.format(java.util.Locale.US, "%." + digits + "f", scaled);
  }
  return s + " " + prefixes[e + 5] + unit;
}

//like eng() but without trailing zeros, for axis labels: "2.50 mA" -> "2.5 mA"
String engShort(double v, String unit) {
  String s = eng(v, unit, 3);
  int sp = s.indexOf(' ');
  String num = s.substring(0, sp);
  if (num.indexOf('.') >= 0) {
    while (num.endsWith("0")) num = num.substring(0, num.length() - 1);
    if (num.endsWith(".")) num = num.substring(0, num.length() - 1);
  }
  if (num.equals("-0")) num = "0";
  return num + s.substring(sp);
}

//index of the last time <= t
int lowerIndex(double[] times, double t) {
  int lo = 0;
  int hi = times.length - 1;
  if (t <= times[0]) return 0;
  if (t >= times[hi]) return hi;
  while (hi - lo > 1) {
    int mid = (lo + hi) / 2;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

//value at time t, interpolated between data points (DC results have a single value)
float sampleAt(float[] vals, double[] times, double t) {
  if (times == null || vals.length == 1) return vals[0];
  int n = times.length;
  if (t <= times[0]) return vals[0];
  if (t >= times[n - 1]) return vals[n - 1];
  int i = lowerIndex(times, t);
  double t0 = times[i];
  double t1 = times[i + 1];
  double f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  return (float) (vals[i] + (vals[i + 1] - vals[i]) * f);
}

//evenly spaced round axis values (steps of 1, 2 or 5 times a power of ten) covering lo..hi
ArrayList<Double> niceTicks(double lo, double hi, int count) {
  double span = hi - lo;
  if (span == 0) span = 1;
  double raw = span / count;
  double mag = Math.pow(10, Math.floor(Math.log10(raw)));
  double norm = raw / mag;
  double step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  ArrayList<Double> ticks = new ArrayList<Double>();
  for (double v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) {
    ticks.add(Math.abs(v) < step * 1e-9 ? 0.0 : v);
  }
  return ticks;
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

class ResultItem {
  Component comp;//null for a measured voltage
  ProbeSpec spec;//a measured voltage between two nodes (its current is null)
  String name;
  float[] v;
  float[] i;
  boolean selected = false;
  int col = 0;
  boolean isSource;
  float[] p;//power delivered (sources) or absorbed, over time
  String[] extraLabels = {};//more values for the hover card (Parts.pde extras)
  float[][] extras = {};
  float[][] stats;//{min, max, avg, rms} for voltage and current
  boolean touched = false;//ticked or unticked by hand: a live run doesn't tick it when it starts changing
  int checked = 0;//points a live run already looked at for a change
  String cacheKey = "";
  double[] cacheV;
  double[] cacheI;
}

//a voltage to measure between two nodes (by name), kept from one simulation to the next
class ProbeSpec {
  String a, b;
  boolean selected = true;
  ProbeSpec(String a, String b) {
    this.a = a;
    this.b = b;
  }
}

class ResultNet {
  int index;
  String name;
  float[] v;
  CircuitNode at;//terminal the tag is drawn at
  Component part;//part that terminal belongs to
}

//clickable area of the panel
class Hit {
  float x, y, w, h;
  String action;
  ResultItem item;
  Hit(float x, float y, float w, float h, String action, ResultItem item) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.action = action;
    this.item = item;
  }
}

class Results {
  boolean hidden = false;//"Results panel" toggle in the side column
  boolean tagsHidden = false;//"Results on parts" toggle: the voltage/current tags on the circuit
  boolean collapsed = false;//panel folded down to its header
  String kind = null;//null, "dc" or "transient"
  LiveRun live;//the live run these results follow (Live.pde), while it runs
  ArrayList<ResultItem> items = new ArrayList<ResultItem>();
  //voltages measured between two nodes (M, or "+ Measure" in the header), and their rows
  ArrayList<ProbeSpec> probeSpecs = new ArrayList<ProbeSpec>();
  ArrayList<ResultItem> probes = new ArrayList<ResultItem>();
  String[] measureNames;//node names offered by the measure dialog
  ArrayList<ResultNet> nets = new ArrayList<ResultNet>();
  double[] times;
  double t = 0;//time cursor
  double view0 = 0, view1 = 1;//time span shown in the scope
  double endT = 0;
  boolean playing = false;
  float maxAbsV = 1;
  int listScroll = 0;
  ArrayList<Hit> hits = new ArrayList<Hit>();
  boolean scopeDrag = false;
  ResultItem hoverItem;//list row under the mouse
  ResultItem focusItem;//last part clicked in the list
  int lastMillis = 0;

  //part the V and C dialogs are about, and the last values searched for (so V, Enter finds the next time)
  ResultItem boxItem;
  float lastFindV = Float.NaN;
  float lastFindC = Float.NaN;

  void clear() {
    kind = null;
    live = null;
    items.clear();
    probes.clear();
    nets.clear();
    times = null;
    t = 0;
    view0 = 0;
    view1 = 1;
    playing = false;
    maxAbsV = 1;
    listScroll = 0;
    hits.clear();
    scopeDrag = false;
    hoverItem = null;
    focusItem = null;
    boxItem = null;
  }

  boolean active() {
    return kind != null;
  }

  boolean showing() {
    return active() && !hidden;
  }

  //the tags on the parts and nodes are showing (separate from the panel)
  boolean showTags() {
    return active() && !tagsHidden;
  }

  boolean isTransient() {
    return kind != null && kind.equals("transient");
  }

  ResultItem itemFor(Component comp) {
    for (ResultItem it : items) if (it.comp == comp) return it;
    return null;
  }

  //current a part's readout names at the time cursor (0 if there are no results for it)
  float currentOf(Component comp) {
    if (!active()) return 0;
    ResultItem it = itemFor(comp);
    return it == null ? 0 : valueAt(it.i);
  }

  //----- building -----

  //sim has been solved and every component has its voltage/current (or lists of them over time)
  void build(Simulator sim, Circuit circ, double[] solution) {
    clear();
    kind = sim.staticCircuit ? "dc" : "transient";
    int N = sim.staticCircuit ? 1 : sim.resultList.size();
    if (!sim.staticCircuit) {
      times = new double[N];
      for (int k = 0; k < N; k++) times[k] = sim.timeList.get(k);
      endT = times[N - 1];
      view0 = times[0];
      view1 = endT > times[0] ? endT : times[0] + 1;
      t = endT;//start at the end: the values the circuit settles to
    }

    //parts, named R1, R2, C1, V1... in the order they were placed
    HashMap<String, Integer> counts = new HashMap<String, Integer>();
    for (Component comp : circ.components) {
      if (comp.beingPlaced || !(comp.simulated || comp.simulatedTransient)) continue;
      String prefix = partDef(comp.type).prefix;
      if (prefix == null) continue;
      int n = counts.containsKey(prefix) ? counts.get(prefix) + 1 : 1;
      counts.put(prefix, n);
      ResultItem it = new ResultItem();
      it.comp = comp;
      it.name = prefix + n;
      comp.designator = it.name;
      PartDef def = partDef(comp.type);
      it.isSource = def.delivers;
      int steps = comp.voltages.size();
      it.v = new float[steps];
      it.i = new float[steps];
      it.p = new float[steps];
      for (int k = 0; k < steps; k++) {
        it.v[k] = comp.voltages.get(k);
        it.i[k] = comp.currents.get(k);
        it.p[k] = comp.powers.get(k);
      }
      it.extraLabels = def.extraLabels;
      it.extras = comp.extras.toArray(new float[0][]);
      items.add(it);
    }

    //nets: voltage of each over time
    float maxAbs = 0;
    if (simNets != null) {
      for (int j = 0; j < simNets.size(); j++) {
        ResultNet net = new ResultNet();
        net.index = j;
        net.name = str((char) ('A' + j));
        net.v = new float[N];
        if (j > 0) {
          if (sim.staticCircuit) net.v[0] = (float) solution[j - 1];
          else for (int k = 0; k < N; k++) net.v[k] = (float) sim.resultList.get(k)[j - 1];
        }
        for (float x : net.v) maxAbs = max(maxAbs, abs(x));
        placeNetTag(net, simNets.get(j), circ);
        nets.add(net);
      }
    }
    maxAbsV = maxAbs > 0 ? maxAbs : 1;

    //the scope starts with every part whose voltage or current changes over time in it
    //(or the first source, if nothing changes)
    if (isTransient()) {
      int picked = 0;
      for (ResultItem it : items) {
        if (changes(it.v) || changes(it.i)) {
          select(it, true);
          picked++;
        }
      }
      if (picked == 0) {
        for (ResultItem it : items) {
          if (it.isSource) {
            select(it, true);
            break;
          }
        }
      }
    }
    buildProbes();
  }

  //the tag goes on the top-left terminal of a part in the net
  void placeNetTag(ResultNet net, ArrayList<CircuitNode> nodes, Circuit circ) {
    for (CircuitNode node : nodes) {
      Component owner = null;
      for (Component comp : circ.components) {
        if (!comp.beingPlaced && comp.hasPin(node)) owner = comp;
      }
      if (owner == null) continue;
      if (net.at == null || node.y < net.at.y || (node.y == net.at.y && node.x < net.at.x)) {
        net.at = node;
        net.part = owner;
      }
    }
  }

  //----- live runs (Live.pde): the results grow every frame -----

  //results that follow a live run. keep: tick the same parts as before (the circuit was rebuilt)
  void buildLive(LiveRun lv, boolean keep) {
    ArrayList<Component> was = new ArrayList<Component>();
    ArrayList<Component> touched = new ArrayList<Component>();
    if (keep) {
      for (ResultItem it : items) {
        if (it.selected) was.add(it.comp);
        if (it.touched) touched.add(it.comp);
      }
    }
    clear();
    kind = "transient";
    live = lv;
    HashMap<String, Integer> counts = new HashMap<String, Integer>();
    for (Component comp : c.components) {
      if (comp.beingPlaced || !lv.tracks.containsKey(comp)) continue;
      PartDef def = partDef(comp.type);
      if (def.prefix == null) continue;
      int n = counts.containsKey(def.prefix) ? counts.get(def.prefix) + 1 : 1;
      counts.put(def.prefix, n);
      ResultItem it = new ResultItem();
      it.comp = comp;
      it.name = def.prefix + n;
      comp.designator = it.name;
      it.isSource = def.delivers;
      it.extraLabels = def.extraLabels;
      it.touched = touched.contains(comp);
      items.add(it);
    }
    simNets = lv.nets;
    for (int j = 0; j < lv.nets.size(); j++) {
      ResultNet net = new ResultNet();
      net.index = j;
      net.name = str((char) ('A' + j));
      placeNetTag(net, lv.nets.get(j), c);
      nets.add(net);
    }
    copyLive();
    for (ResultItem it : items) if (was.contains(it.comp)) select(it, true);
    buildProbes();
    refreshLive();
  }

  //the live run's values so far, into the arrays the panel draws from
  void copyLive() {
    LiveRun lv = live;
    times = lv.times.doubles();
    for (ResultItem it : items) {
      LiveTrack tr = lv.tracks.get(it.comp);
      it.v = tr.v.floats();
      it.i = tr.i.floats();
      it.p = tr.p.floats();
      it.extras = new float[tr.extras.length][];
      for (int e = 0; e < tr.extras.length; e++) it.extras[e] = tr.extras[e].floats();
    }
    for (ResultNet net : nets) net.v = lv.netV.get(net.index).floats();
    for (ResultItem p : probes) {
      float[] a = netNamed(p.spec.a).v, b = netNamed(p.spec.b).v;
      int n = min(a.length, b.length);
      p.v = new float[n];
      p.p = new float[n];
      for (int k = 0; k < n; k++) p.v[k] = a[k] - b[k];
    }
    for (ResultItem it : rows()) {
      it.stats = null;
      it.cacheKey = "";
    }
  }

  //new points came in: follow the end (unless paused), and tick every part as it starts changing
  void refreshLive() {
    LiveRun lv = live;
    if (lv == null || lv.times.size == 0) return;
    copyLive();
    endT = times[times.length - 1];
    if (!lv.paused) {
      double span = LIVE_VIEW_SECONDS * lv.speed();
      double t0 = Math.max(times[0], endT - span);
      view0 = t0;
      view1 = t0 + span;
      t = endT;
    } else if (t > endT || t < times[0]) {
      t = endT;
    }
    maxAbsV = lv.maxAbs > 0 ? (float) lv.maxAbs : 1;
    for (ResultItem it : items) {
      if (it.selected || it.touched) continue;
      //trimming drops points from the front, so look again from the start if needed
      if (it.checked > it.v.length) it.checked = 0;
      if (startsChanging(it.v, it.checked) || startsChanging(it.i, it.checked)) select(it, true);
      it.checked = it.v.length;
    }
  }

  //true if any value from index from on differs from the first
  boolean startsChanging(float[] vals, int from) {
    if (vals.length == 0) return false;
    float ref = vals[0];
    for (int k = max(1, from); k < vals.length; k++) {
      if (Math.abs(vals[k] - ref) > 1e-5 * Math.max(Math.abs(ref), Math.abs(vals[k])) + 1e-12) return true;
    }
    return false;
  }

  //the live run stopped: what it recorded stays, as a time-based result
  void endLive() {
    if (live == null) return;
    live = null;
    for (ResultItem it : rows()) it.cacheKey = "";
    if (times != null && times.length > 0) setView(view0, view1);
  }

  //----- measured voltages between two nodes -----

  ResultNet netNamed(String name) {
    for (ResultNet n : nets) if (n.name.equals(name) && (n.at != null || n.index == 0)) return n;
    return null;
  }

  //the probe rows for these results, from the ones asked for (dropping any whose nodes are gone)
  void buildProbes() {
    probes.clear();
    for (int k = probeSpecs.size() - 1; k >= 0; k--) {
      ProbeSpec sp = probeSpecs.get(k);
      if (netNamed(sp.a) == null || netNamed(sp.b) == null) probeSpecs.remove(k);
    }
    for (ProbeSpec sp : probeSpecs) {
      float[] a = netNamed(sp.a).v, b = netNamed(sp.b).v;
      ResultItem p = new ResultItem();
      p.spec = sp;
      p.touched = true;
      p.name = sp.a + "-" + sp.b;
      p.v = new float[a.length];
      for (int k = 0; k < a.length; k++) p.v[k] = a[k] - b[k];
      p.i = null;
      p.p = new float[a.length];
      probes.add(p);
      if (sp.selected) select(p, true);
    }
  }

  //tick (on) or untick every row of the list
  void selectAll(boolean on) {
    for (ResultItem it : rows()) it.touched = true;
    for (ResultItem it : rows()) if (it.selected != on) select(it, on);
    if (!on) focusItem = null;
  }

  //parts, then measured voltages: the rows of the list
  ArrayList<ResultItem> rows() {
    ArrayList<ResultItem> r = new ArrayList<ResultItem>(items);
    r.addAll(probes);
    return r;
  }

  void addProbe(String a, String b) {
    probeSpecs.add(new ProbeSpec(a, b));
    buildProbes();
    focusItem = probes.get(probes.size() - 1);
  }

  void removeProbe(ResultItem p) {
    probeSpecs.remove(p.spec);
    if (hoverItem == p) hoverItem = null;
    if (focusItem == p) focusItem = null;
    buildProbes();
  }

  //dialog to pick the two nodes
  void openMeasure() {
    ArrayList<String> names = new ArrayList<String>();
    for (ResultNet n : nets) if (n.at != null || n.index == 0) names.add(n.name);
    if (names.size() < 2) {
      setStatus("There is only one node to measure");
      return;
    }
    measureNames = names.toArray(new String[0]);
    Dialog d = new Dialog("measure", "Measure the voltage between two nodes", "Measure");
    d.hint = "A is ground";
    d.addChoice("a", "Voltage of node", measureNames, 1).minWidth = 40;
    DialogField b = d.addChoice("b", "Minus node", measureNames, 0);
    b.minWidth = 40;
    b.check = "differentFromA";
    openDialog(d);
  }

  //what the measure dialog's two picks read now
  String measureSummary(Dialog d) {
    int a = d.field("a").pick, b = d.field("b").pick;
    if (a == b || measureNames == null) return null;
    float v = valueAt(netNamed(measureNames[a]).v) - valueAt(netNamed(measureNames[b]).v);
    return measureNames[a] + "-" + measureNames[b] + " is " + eng(v, "V") + (isTransient() ? " at t = " + eng(t, "s") : "");
  }

  //true if values over time aren't all the same (allowing for rounding)
  boolean changes(float[] values) {
    float lo = Float.MAX_VALUE, hi = -Float.MAX_VALUE;
    for (float v : values) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return hi - lo > 1e-5 * Math.max(Math.abs(lo), Math.abs(hi)) + 1e-12;
  }

  void select(ResultItem item, boolean on) {
    item.selected = on;
    if (item.spec != null) item.spec.selected = on;
    if (on) {
      for (int c : TRACE_COLORS) {
        boolean used = false;
        for (ResultItem it : rows()) if (it != item && it.selected && it.col == c) used = true;
        if (!used) {
          item.col = c;
          break;
        }
      }
      focusItem = item;
    }
  }

  //----- values -----

  float valueAt(float[] vals) {
    return sampleAt(vals, times, t);
  }

  //min, max, average and RMS over the whole simulation (weighted by time)
  float[] calcStats(float[] vals) {
    float mn = Float.MAX_VALUE, mx = -Float.MAX_VALUE;
    for (float x : vals) {
      mn = min(mn, x);
      mx = max(mx, x);
    }
    if (times == null || times.length < 2) return new float[] {mn, mx, vals[0], abs(vals[0])};
    double s1 = 0, s2 = 0;
    for (int k = 1; k < times.length; k++) {
      double dt = times[k] - times[k - 1];
      s1 += (vals[k] + vals[k - 1]) / 2.0 * dt;
      s2 += ((double) vals[k] * vals[k] + (double) vals[k - 1] * vals[k - 1]) / 2.0 * dt;
    }
    double span = times[times.length - 1] - times[0];
    if (span == 0) span = 1;
    return new float[] {mn, mx, (float) (s1 / span), (float) Math.sqrt(s2 / span)};
  }

  float[][] statsOf(ResultItem it) {
    if (it.stats == null) it.stats = new float[][] {calcStats(it.v), it.i == null ? null : calcStats(it.i)};
    return it.stats;
  }

  //part under the mouse, in the list or on the circuit
  ResultItem itemUnderMouse() {
    if (hoverItem != null) return hoverItem;
    if (contains(mouseX, mouseY) || anyPopupActive() || mouseX < left()) return null;
    for (ResultItem it : items) if (it.comp.isHovered()) return it;
    return null;
  }

  //is this part drawn highlighted (its row or the part itself is under the mouse)
  boolean highlights(Component comp) {
    if (!active()) return false;
    ResultItem it = itemUnderMouse();
    return it != null && it.comp == comp;
  }

  //part whose values the V and C keys search: the one under the mouse, else the last one ticked
  ResultItem targetItem() {
    ResultItem hovered = itemUnderMouse();
    if (hovered != null) return hovered;
    if (focusItem != null && focusItem.selected) return focusItem;
    for (ResultItem it : rows()) if (it.selected) return it;
    return null;
  }

  //first time after the cursor (wrapping around) that the values cross target, NaN if never
  double findCrossing(float[] vals, float target, boolean magnitude) {
    int n = times.length;
    int from = lowerIndex(times, t) + 1;
    for (int pass = 0; pass < 2; pass++) {
      int a = pass == 0 ? from : 1;
      int b = pass == 0 ? n : min(from + 1, n);
      for (int k = a; k < b; k++) {
        double p = (magnitude ? abs(vals[k - 1]) : vals[k - 1]) - target;
        double q = (magnitude ? abs(vals[k]) : vals[k]) - target;
        double tc = Double.NaN;
        if (q == 0) tc = times[k];
        else if (p != 0 && (p < 0) != (q < 0)) tc = times[k - 1] + (times[k] - times[k - 1]) * p / (p - q);
        if (!Double.isNaN(tc) && (pass == 1 || tc > t + 1e-15)) return tc;
      }
    }
    return Double.NaN;
  }

  //move the cursor to when the part's voltage or current reaches target
  void findValue(ResultItem it, boolean voltage, float target) {
    String unit = voltage ? "V" : "A";
    String what = voltage ? "voltage" : "current";
    float[] vals = voltage ? it.v : it.i;
    double tc = findCrossing(vals, target, false);
    if (Double.isNaN(tc)) tc = findCrossing(vals, abs(target), true);//try the size of the value, ignoring its sign
    if (Double.isNaN(tc)) {
      setStatus(it.name + "'s " + what + " never reaches " + eng(target, unit));
      return;
    }
    setCursor(tc);
    setStatus(it.name + "'s " + what + " reaches " + eng(target, unit) + " at t = " + eng(tc, "s", 4));
  }

  void setCursor(double nt) {
    if (!isTransient()) return;
    t = Math.max(times[0], Math.min(endT, nt));
    double span = view1 - view0;
    if (t < view0) setView(t, t + span);
    if (t > view1) setView(t - span, t);
  }

  void setView(double t0, double t1) {
    double lo = times[0];
    double hi = endT;
    double full = hi - lo;
    if (full <= 0) full = 1;
    double minSpan = Math.max(full * 1e-6, 1e-15);
    double span = Math.max(minSpan, Math.min(full, t1 - t0));
    t0 = Math.max(lo, Math.min(hi - span, t0));
    view0 = t0;
    view1 = t0 + span;
  }

  boolean isZoomed() {
    return isTransient() && (view0 > times[0] || view1 < endT);
  }

  //----- per frame -----

  void update() {
    int now = millis();
    float dtMs = now - lastMillis;
    lastMillis = now;

    if (!isTransient() || !playing || live != null) return;
    double span = view1 - view0;
    double nt = t + span / PLAY_SECONDS * (min(dtMs, 100) / 1000.0);
    double stop = Math.min(view1, endT);
    if (nt >= stop) {
      nt = stop;
      playing = false;
    }
    t = nt;
  }

  //answer from the T, V or C dialog
  void applyBox(String purpose, float val) {
    playing = false;
    if (purpose.equals("time")) {
      setCursor(val);
    } else if (boxItem != null) {
      if (purpose.equals("findV")) lastFindV = val;
      else lastFindC = val;
      findValue(boxItem, purpose.equals("findV"), val);
    }
  }

  void togglePlay() {
    if (live != null) {
      live.togglePause();
      return;
    }
    if (!isTransient()) return;
    if (!playing && t >= Math.min(view1, endT)) t = view0;
    playing = !playing;
  }

  //----- on the circuit (drawn in circuit coordinates, inside the zoom transform) -----

  //color of a wire by its net's voltage: gray at 0 V, red for positive, blue for negative
  int wireColor(Curve curve, int normal) {
    if (!active() || curve.start == null || curve.start.netIndex < 0 || curve.start.netIndex >= nets.size()) return normal;
    return voltColor(valueAt(nets.get(curve.start.netIndex).v));
  }

  int voltColor(float v) {
    float f = constrain(v / maxAbsV, -1, 1);
    int base = color(70);
    return f >= 0 ? lerpColor(base, color(214, 40, 40), f) : lerpColor(base, color(25, 100, 210), -f);
  }

  void drawOverlay() {
    if (!showTags()) return;
    pushMatrix();
    translate(accumX, accumY);
    for (ResultItem it : items) drawPartTag(it);
    for (ResultNet net : nets) drawNetTag(net);
    popMatrix();
    strokeWeight(2);
  }

  //side of a part away from its value label (where its results tag goes): +1 below/right, -1 above/left
  int tagSide(Component c) {
    int rot = (c.rotation % 360 + 360) % 360;
    //which side the value label is on (a long label goes under, or right of, the part)
    int labelSide = 1;
    if (!longLabel(c)) {
      int[] at = partDef(c.type).labelAt;
      PVector p = rotatePin(at[0], at[1], 0, 0, rot);
      float side = Math.signum(rot % 180 == 0 ? p.y : p.x);
      labelSide = side == 0 ? 1 : (int) side;
    }
    return -labelSide;
  }

  //name, voltage and current next to a part
  void drawPartTag(ResultItem it) {
    Component c = it.comp;
    float V = valueAt(it.v);
    float I = valueAt(it.i);
    int rot = (c.rotation % 360 + 360) % 360;
    boolean horizontal = rot % 180 == 0;
    int out = tagSide(c);

    //the current the readout names flows into pin readI and on to pin readITo when I > 0
    PVector[] e = c.endPoints();
    PartDef def = partDef(c.type);
    PVector to = def.readITo >= 0 ? e[def.readITo] : new PVector(c.x, c.y);//-1: into the part
    float dx = Math.signum(to.x - e[def.readI].x);
    float dy = Math.signum(to.y - e[def.readI].y);
    if (I < 0) {
      dx = -dx;
      dy = -dy;
    }
    String line1 = it.name + "  " + eng(abs(V), "V");
    String line2 = eng(abs(I), "A");
    textSize(12);
    float w = max(textWidth(line1), textWidth(line2) + 18) + 8;
    float h = 32;
    float bx, by;
    if (horizontal) {
      bx = c.x - w / 2;
      by = out < 0 ? c.y - def.tagGap - h : c.y + def.tagGap;
    } else {
      bx = out > 0 ? c.x + def.tagGap : c.x - def.tagGap - w;
      by = c.y - h / 2;
    }
    fill(255, 235);
    if (it.selected) {
      stroke(it.col);
      strokeWeight(1.5);
    } else {
      stroke(210);
      strokeWeight(1);
    }
    rect(bx, by, w, h, 4);
    noStroke();
    fill(30);
    textAlign(LEFT, CENTER);
    text(line1, bx + 4, by + 8);
    fill(CURRENT_COLOR);
    text(line2, bx + 22, by + 23);
    //arrow showing the direction of the current
    if (abs(I) > 1e-12) {
      stroke(CURRENT_COLOR);
      strokeWeight(1.5);
      float ax = bx + 11;
      float ay = by + 24;
      float tx = ax + 6 * dx, ty = ay + 6 * dy;
      line(ax - 6 * dx, ay - 6 * dy, tx, ty);
      line(tx, ty, tx - 4 * dx + 3 * dy, ty - 4 * dy + 3 * dx);
      line(tx, ty, tx - 4 * dx - 3 * dy, ty - 4 * dy - 3 * dx);
    }
    noFill();
  }

  //voltage of a net, just past the end of a part in it, on the side away from the part's value label
  void drawNetTag(ResultNet net) {
    if (net.at == null) return;
    float V = valueAt(net.v);
    String label = net.index == 0 ? net.name + "  0 V ground" : net.name + "  " + eng(V, "V");
    textSize(11);
    float w = textWidth(label) + 8;
    float x = net.at.x - w - 6;
    float y = net.at.y - 26;
    if (net.part != null) {
      Component c = net.part;
      int out = tagSide(c);
      boolean horizontal = (c.rotation % 360 + 360) % 180 == 0;
      float away = horizontal ? Math.signum(net.at.x - c.x) : Math.signum(net.at.y - c.y);
      if (horizontal) {
        x = away > 0 ? net.at.x + 6 : net.at.x - 6 - w;
        y = out < 0 ? net.at.y - 22 : net.at.y + 6;
      } else {
        x = out > 0 ? net.at.x + 8 : net.at.x - 8 - w;
        y = away > 0 ? net.at.y + 4 : net.at.y - 20;
      }
    }
    int col = voltColor(V);
    fill(255, 235);
    stroke(col);
    strokeWeight(1.5);
    rect(x, y, w, 16, 8);
    noStroke();
    fill(col);
    textAlign(LEFT, CENTER);
    text(label, x + 4, y + 7);
    noFill();
  }

  //----- panel -----

  int panelHeight() {
    if (collapsed) return RESULTS_HEADER_H;
    if (isTransient()) return round(min(340, max(220, height * 0.4)));
    int rows = max(items.size() + probes.size() + 2, nets.size() + 1);
    return round(min(height * 0.45, RESULTS_HEADER_H + 34 + rows * 22 + 12));
  }

  float panelTop() {
    return height - panelHeight();
  }

  //the panel sits right of the side column; it is drawn shifted by left(),
  //so everything inside uses panel coordinates: 0 to pw() across, and lmx() for the mouse
  float left() {
    return SIDEBAR_W;
  }

  float pw() {
    return width - left();
  }

  float lmx() {
    return mouseX - left();
  }

  boolean contains(float mx, float my) {
    return showing() && my >= panelTop() && my <= height && mx >= left() && mx <= width;
  }

  //something under the mouse (screen coordinates) that can be clicked
  boolean overClickable(float mx, float my) {
    if (!contains(mx, my)) return false;
    float x = mx - left();
    for (Hit h : hits) {
      if (!h.action.equals("scope") && x >= h.x && x <= h.x + h.w && my >= h.y && my <= h.y + h.h) return true;
    }
    return false;
  }

  float listWidth() {
    return round(min(380, max(300, pw() * 0.32)));
  }

  //scope area: {x, w, voltage plot top, current plot top, plot height}
  float[] scopeRect() {
    float top = panelTop() + RESULTS_HEADER_H;
    float x = listWidth() + 70;
    float w = pw() - x - 18;
    float bodyH = height - top;
    float h = (bodyH - 10 - 26 - 12) / 2;
    return new float[] {x, w, top + 10, top + 10 + h + 12, h};
  }

  float timeToX(double tt, float[] s) {
    return (float) (s[0] + (tt - view0) / (view1 - view0) * s[1]);
  }

  double xToTime(float x, float[] s) {
    return view0 + (x - s[0]) / s[1] * (view1 - view0);
  }

  void drawPanel() {
    hits.clear();
    hoverItem = null;
    if (!showing()) return;
    float top = panelTop();
    pushMatrix();
    translate(left(), 0);
    noStroke();
    fill(250);
    rect(0, top, pw(), height - top);
    stroke(180);
    strokeWeight(1);
    line(0, top, pw(), top);
    drawHeader(top);
    if (!collapsed) {
      if (isTransient()) drawTransientBody(top + RESULTS_HEADER_H);
      else drawDcBody(top + RESULTS_HEADER_H);
    }
    popMatrix();
    strokeWeight(2);
    noFill();
  }

  //small text button in the header, returns its width
  float headerButton(String label, float xRight, float y, String action) {
    textSize(13);
    float w = textWidth(label) + 18;
    float x = xRight - w;
    boolean over = lmx() > x && lmx() < x + w && mouseY > y && mouseY < y + 22;
    stroke(160);
    strokeWeight(1);
    fill(over ? 225 : 240);
    rect(x, y, w, 22, 5);
    noStroke();
    fill(30);
    textAlign(CENTER, CENTER);
    text(label, x + w / 2, y + 10);
    hits.add(new Hit(x, y, w, 22, action, null));
    return w;
  }

  void drawHeader(float top) {
    noStroke();
    fill(238);
    rect(0, top + 1, pw(), RESULTS_HEADER_H - 1);
    fill(20);
    textSize(14);
    textAlign(LEFT, CENTER);
    String title = live != null ? "Results - live" : isTransient() ? "Results - time based" : "Results - DC";
    text(title, 12, top + RESULTS_HEADER_H / 2 - 1);
    float titleW = textWidth(title);
    textSize(12);
    fill(90);
    String info;
    if (live != null) {
      info = "t = " + eng(t, "s", 4) + "    " + engShort(live.speed(), "s") + " per second" + (live.slow ? " (running slower)" : "") +
        (live.paused ? "    paused" : "");
    } else if (isTransient()) {
      info = "t = " + eng(t, "s", 4) + "    0 to " + eng(endT, "s") + ", " + times.length + " points    " +
        "click the plot to move the time, scroll it to zoom";
    } else {
      info = "Hover a part for its values. Node voltages are relative to ground (A).";
    }
    text(info, 24 + titleW, top + RESULTS_HEADER_H / 2 - 1);

    float xr = pw() - 8;
    float by = top + 4;
    xr -= headerButton("X", xr, by, "close") + 6;
    xr -= headerButton(collapsed ? "Show" : "Hide", xr, by, "collapse") + 6;
    if (!collapsed) xr -= headerButton("+ Measure", xr, by, "measure") + 6;
    if (live != null) {
      xr -= headerButton("Stop", xr, by, "stop") + 6;
      xr -= headerButton(live.paused ? "Run" : "Pause", xr, by, "play") + 6;
      xr -= headerButton("Faster", xr, by, "faster") + 6;
      xr -= headerButton("Slower", xr, by, "slower") + 6;
      if (live.paused && isZoomed()) xr -= headerButton("Fit", xr, by, "fit") + 6;
    } else if (isTransient() && !collapsed) {
      if (isZoomed()) xr -= headerButton("Fit", xr, by, "fit") + 6;
      xr -= headerButton(playing ? "Pause" : "Play", xr, by, "play") + 6;
    }
  }

  //a measured voltage's row: name, which nodes, its voltage (with its sign), and an X to remove it
  void drawProbeRow(ResultItem p, float y, float xName, float xText, float xV, float xClose, boolean inList) {
    noStroke();
    fill(20);
    textSize(12);
    textAlign(LEFT, CENTER);
    text(p.name, xName, y);
    fill(110);
    text(p.spec.a + " minus " + p.spec.b, xText, y);
    fill(20);
    textAlign(RIGHT, CENTER);
    text(eng(inList ? valueAt(p.v) : p.v[0], "V"), xV, y);
    //remove button (its hit goes before the row's, so it wins)
    float bx = xClose - 16, by = y - 9;
    boolean over = lmx() >= bx && lmx() <= bx + 18 && mouseY >= by && mouseY <= by + 18;
    if (over) {
      fill(235, 200, 200);
      rect(bx, by, 18, 18, 4);
    }
    fill(over ? color(160, 30, 30) : color(140));
    textAlign(CENTER, CENTER);
    text("x", bx + 9, y - 1);
    hits.add(new Hit(bx, by, 18, 18, "removeProbe", p));
  }

  String valueText(Component comp) {
    return partValueText(comp);
  }

  //----- DC: a table of parts and a list of node voltages -----

  void drawDcBody(float top) {
    float cPart = 16, cValue = 64, cV = 290, cI = 400, cP = 510;
    float y = top + 18;
    textSize(12);
    fill(110);
    noStroke();
    textAlign(LEFT, CENTER);
    text("Part", cPart, y);
    text("Value", cValue, y);
    textAlign(RIGHT, CENTER);
    text("Voltage", cV, y);
    text("Current", cI, y);
    text("Power", cP, y);
    stroke(220);
    line(10, y + 10, cP + 110, y + 10);
    y += 22;

    int maxRows = max(1, floor((height - y - 26) / 22));
    ArrayList<ResultItem> all = rows();
    listScroll = max(0, min(listScroll, all.size() - maxRows));
    float delivered = 0, absorbed = 0;
    for (ResultItem it : items) {
      float p = it.p[0];
      if (it.isSource) delivered += p;
      else absorbed += p;
    }
    ResultItem hoverPart = itemUnderMouse();
    for (int r = listScroll; r < min(all.size(), listScroll + maxRows); r++) {
      ResultItem it = all.get(r);
      float rowTop = y - 11;
      boolean over = mouseY > rowTop && mouseY < rowTop + 22 && lmx() >= 0 && lmx() < cP + 120;
      if (over) hoverItem = it;
      if (over || hoverPart == it) {
        noStroke();
        fill(228, 238, 252);
        rect(6, rowTop, cP + 114, 22, 4);
      }
      if (it.spec != null) {
        drawProbeRow(it, y, cPart, cValue, cV, cP + 100, false);
        y += 22;
        continue;
      }
      float V = it.v[0];
      float I = it.i[0];
      float P = it.p[0];
      noStroke();
      fill(20);
      textAlign(LEFT, CENTER);
      text(it.name, cPart, y);
      fill(90);
      text(valueText(it.comp), cValue, y);
      fill(20);
      textAlign(RIGHT, CENTER);
      text(eng(abs(V), "V"), cV, y);
      fill(CURRENT_COLOR);
      text(eng(abs(I), "A"), cI, y);
      fill(20);
      text(eng(abs(P), "W"), cP, y);
      fill(120);
      textAlign(LEFT, CENTER);
      textSize(11);
      text(it.isSource ? (P >= 0 ? "delivered" : "absorbed") : "absorbed", cP + 6, y);
      textSize(12);
      y += 22;
    }
    if (all.size() > maxRows) {
      fill(120);
      textAlign(LEFT, CENTER);
      text("scroll for more (" + (all.size() - maxRows) + " hidden)", cPart, y);
      y += 22;
    }
    //power balance
    fill(60);
    textAlign(LEFT, CENTER);
    text("Sources deliver " + eng(delivered, "W") + "  -  parts absorb " + eng(absorbed, "W"), cPart, min(y + 4, height - 12));

    //node voltages
    float nx = cP + 160;
    if (pw() - nx > 160) {
      float ny = top + 18;
      fill(110);
      text("Node voltages", nx, ny);
      stroke(220);
      line(nx - 6, ny + 10, nx + 170, ny + 10);
      ny += 22;
      for (ResultNet net : nets) {
        if (ny > height - 10) break;
        if (net.at == null) continue;
        float V = net.v[0];
        noStroke();
        fill(voltColor(V));
        circle(nx + 4, ny, 9);
        fill(20);
        textAlign(LEFT, CENTER);
        text(net.name, nx + 16, ny);
        textAlign(RIGHT, CENTER);
        text(net.index == 0 ? "0 V (ground)" : eng(V, "V"), nx + 170, ny);
        ny += 22;
      }
    }
  }

  //----- time based: parts list and scope -----

  void drawTransientBody(float top) {
    float lw = listWidth();
    float colV = lw - 100;
    float colI = lw - 14;
    float y = top + 16;
    //tick box for all of them: shows every row on the plots, or hides them all if they all are
    ArrayList<ResultItem> all = rows();
    int ticked = 0;
    for (ResultItem it : all) if (it.selected) ticked++;
    boolean boxOver = lmx() >= 6 && lmx() <= 30 && mouseY >= y - 9 && mouseY <= y + 9;
    strokeWeight(1.5);
    stroke(ticked > 0 ? highlightColor : (boxOver ? color(90) : color(150)));
    if (ticked > 0) fill(highlightColor);
    else noFill();
    rect(12, y - 6, 12, 12, 3);
    stroke(255);
    if (ticked == all.size() && ticked > 0) {
      line(15, y, 17.5, y + 3);
      line(17.5, y + 3, 21.5, y - 3);
    } else if (ticked > 0) {
      line(15, y, 21, y);//some
    }
    hits.add(new Hit(6, y - 9, 24, 18, ticked < all.size() ? "showAll" : "hideAll", null));
    noStroke();
    fill(110);
    textSize(12);
    textAlign(LEFT, CENTER);
    text("In scope - part", 32, y);
    textAlign(RIGHT, CENTER);
    text("Voltage", colV, y);
    text("Current", colI, y);
    stroke(220);
    line(8, y + 10, lw - 8, y + 10);
    y += 22;

    int maxRows = max(1, floor((height - y + 8) / RESULTS_ROW_H));
    listScroll = max(0, min(listScroll, all.size() - maxRows));
    ResultItem hoverPart = contains(mouseX, mouseY) ? null : itemUnderMouse();
    for (int r = listScroll; r < min(all.size(), listScroll + maxRows); r++) {
      ResultItem it = all.get(r);
      float rowTop = y - RESULTS_ROW_H / 2;
      boolean over = lmx() >= 0 && lmx() < lw && mouseY > rowTop && mouseY < rowTop + RESULTS_ROW_H;
      if (over) hoverItem = it;
      if (over || hoverPart == it) {
        noStroke();
        fill(228, 238, 252);
        rect(4, rowTop + 1, lw - 8, RESULTS_ROW_H - 2, 4);
      }
      //checkbox in the trace color
      strokeWeight(1.5);
      if (it.selected) {
        stroke(it.col);
        fill(it.col);
      } else {
        stroke(150);
        noFill();
      }
      rect(12, y - 6, 12, 12, 3);
      if (it.selected) {
        stroke(255);
        line(15, y, 17.5, y + 3);
        line(17.5, y + 3, 21.5, y - 3);
      }
      if (it.spec != null) {
        drawProbeRow(it, y, 32, 72, colV, colI + 2, true);
        hits.add(new Hit(0, rowTop, lw, RESULTS_ROW_H, "row", it));
        y += RESULTS_ROW_H;
        continue;
      }
      noStroke();
      fill(20);
      textAlign(LEFT, CENTER);
      text(it.name, 32, y);
      fill(110);
      text(valueText(it.comp), 62, y);
      fill(20);
      textAlign(RIGHT, CENTER);
      text(eng(valueAt(it.v), "V"), colV, y);
      fill(CURRENT_COLOR);
      text(eng(valueAt(it.i), "A"), colI, y);
      hits.add(new Hit(0, rowTop, lw, RESULTS_ROW_H, "row", it));
      y += RESULTS_ROW_H;
    }
    if (all.size() > maxRows) {
      noStroke();
      fill(130);
      textSize(11);
      textAlign(LEFT, CENTER);
      text("scroll the list for more parts", 12, height - 8);
    }
    stroke(215);
    strokeWeight(1);
    line(lw, top, lw, height);
    drawScope(hoverPart);
  }

  //decimated points (time, value pairs) of a part's voltage and current over the visible span: keeps the
  //lowest and highest value in each pixel column so huge simulations still draw quickly and spikes stay visible
  void tracePoints(ResultItem it, float w) {
    String k = view0 + "," + view1 + "," + round(w);
    if (k.equals(it.cacheKey)) return;
    int a = max(0, lowerIndex(times, view0));
    int b = min(times.length - 1, lowerIndex(times, view1) + 1);
    it.cacheV = decimate(it.v, a, b, w);
    it.cacheI = it.i == null ? null : decimate(it.i, a, b, w);//a measured voltage has no current
    it.cacheKey = k;
  }

  double[] decimate(float[] vals, int a, int b, float w) {
    ArrayList<Double> pts = new ArrayList<Double>();
    if (b - a <= 2 * w) {
      for (int k = a; k <= b; k++) {
        pts.add(times[k]);
        pts.add((double) vals[k]);
      }
    } else {
      int col = -1, loK = 0, hiK = 0;
      float lo = 0, hi = 0;
      double span = view1 - view0;
      for (int k = a; k <= b + 1; k++) {
        int cc = k <= b ? (int) Math.round((times[k] - view0) / span * w) : -2;
        if (cc != col) {
          if (col != -1) {
            int f = min(loK, hiK), g = max(loK, hiK);
            pts.add(times[f]);
            pts.add((double) vals[f]);
            pts.add(times[g]);
            pts.add((double) vals[g]);
          }
          if (k > b) break;
          col = cc;
          lo = hi = vals[k];
          loK = hiK = k;
        } else {
          if (vals[k] < lo) {
            lo = vals[k];
            loK = k;
          }
          if (vals[k] > hi) {
            hi = vals[k];
            hiK = k;
          }
        }
      }
    }
    double[] out = new double[pts.size()];
    for (int k = 0; k < out.length; k++) out[k] = pts.get(k);
    return out;
  }

  void drawScope(ResultItem hoverPart) {
    float[] s = scopeRect();
    if (s[1] < 60 || s[4] < 30) return;
    //traces: the ones ticked, plus the part under the mouse (thin gray) if it isn't ticked
    ArrayList<ResultItem> traces = new ArrayList<ResultItem>();
    for (ResultItem it : rows()) if (it.selected) traces.add(it);
    ResultItem preview = hoverItem != null ? hoverItem : hoverPart;
    if (preview != null && !preview.selected) traces.add(preview);
    for (ResultItem it : traces) tracePoints(it, s[1]);

    drawPlot(s, s[2], true, "V", "Voltage", traces);
    drawPlot(s, s[3], false, "A", "Current", traces);

    //time axis under the current plot
    noStroke();
    fill(80);
    textSize(11);
    textAlign(CENTER, TOP);
    for (double tt : niceTicks(view0, view1, max(2, floor(s[1] / 90)))) {
      float x = timeToX(tt, s);
      if (x < s[0] - 1 || x > s[0] + s[1] + 1) continue;
      text(engShort(tt, "s"), x, s[3] + s[4] + 4);
    }

    //time cursor
    if (t >= view0 && t <= view1) {
      float x = timeToX(t, s);
      stroke(20);
      strokeWeight(1);
      line(x, s[2] - 4, x, s[3] + s[4]);
      noStroke();
      fill(20);
      triangle(x - 5, s[2] - 8, x + 5, s[2] - 8, x, s[2] - 2);
    }

    if (traces.size() == 0) {
      noStroke();
      fill(120);
      textSize(13);
      textAlign(CENTER, CENTER);
      text("Tick a part on the left (or hover one) to plot it", s[0] + s[1] / 2, s[2] + s[4] / 2);
    }

    //clicking or dragging in the plots moves the cursor
    hits.add(new Hit(s[0], s[2] - 10, s[1], s[3] + s[4] - s[2] + 22, "scope", null));
  }

  void drawPlot(float[] s, float top, boolean voltage, String unit, String title, ArrayList<ResultItem> allTraces) {
    ArrayList<ResultItem> traces = new ArrayList<ResultItem>();
    for (ResultItem it : allTraces) if (voltage || it.i != null) traces.add(it);//a measured voltage has no current
    float sx = s[0], sw = s[1], sh = s[4];
    //y range of what is visible
    double lo = Double.MAX_VALUE, hi = -Double.MAX_VALUE;
    for (ResultItem it : traces) {
      double[] pts = voltage ? it.cacheV : it.cacheI;
      for (int k = 1; k < pts.length; k += 2) {
        lo = Math.min(lo, pts[k]);
        hi = Math.max(hi, pts[k]);
      }
    }
    if (lo > hi) {
      lo = -1;
      hi = 1;
    }
    if (hi - lo < 1e-12 * Math.max(1, Math.abs(hi))) {
      double pad = Math.abs(hi) * 0.1;
      if (pad == 0) pad = 1;
      lo -= pad;
      hi += pad;
    }
    double pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;

    noStroke();
    fill(255);
    rect(sx, top, sw, sh);
    //grid
    textSize(11);
    for (double v : niceTicks(lo, hi, max(2, floor(sh / 28)))) {
      float y = (float) (top + sh - (v - lo) / (hi - lo) * sh);
      stroke(v == 0 ? 170 : 232);
      strokeWeight(1);
      line(sx, y, sx + sw, y);
      noStroke();
      fill(90);
      textAlign(RIGHT, CENTER);
      text(engShort(v, unit), sx - 6, y);
    }
    for (double tt : niceTicks(view0, view1, max(2, floor(sw / 90)))) {
      float x = timeToX(tt, s);
      if (x < sx || x > sx + sw) continue;
      stroke(240);
      line(x, top, x, top + sh);
    }
    noFill();
    stroke(200);
    rect(sx, top, sw, sh);

    //traces, clipped to the plot
    clip(sx, top, sw, sh);
    for (ResultItem it : traces) {
      double[] pts = voltage ? it.cacheV : it.cacheI;
      boolean prev = !it.selected;
      stroke(prev ? color(90, 90, 90, 160) : it.col);
      strokeWeight(prev ? 1 : 1.75);
      noFill();
      beginShape();
      for (int k = 0; k < pts.length; k += 2) {
        vertex(timeToX(pts[k], s), (float) (top + sh - (pts[k + 1] - lo) / (hi - lo) * sh));
      }
      endShape();
      //dot where the cursor crosses the trace
      if (t >= view0 && t <= view1) {
        noStroke();
        fill(prev ? color(90) : it.col);
        float val = valueAt(voltage ? it.v : it.i);
        circle(timeToX(t, s), (float) (top + sh - (val - lo) / (hi - lo) * sh), 6);
      }
    }
    noClip();

    //title and the values at the cursor
    noStroke();
    textAlign(LEFT, TOP);
    textSize(12);
    fill(60);
    text(title, sx + 6, top + 3);
    float x = sx + 12 + textWidth(title);
    for (ResultItem it : traces) {
      String label = it.name + " " + eng(valueAt(voltage ? it.v : it.i), unit);
      fill(255, 220);
      rect(x - 3, top + 3, textWidth(label) + 6, 15, 3);
      fill(it.selected ? it.col : color(90));
      text(label, x, top + 3);
      x += textWidth(label) + 12;
    }
  }

  //----- hover card -----

  void drawCard() {
    if (!active() || scopeDrag) return;
    ResultItem it = itemUnderMouse();
    if (it == null || it.spec != null) return;
    Component c = it.comp;
    float V = valueAt(it.v);
    float I = valueAt(it.i);
    float P = valueAt(it.p);
    String powerWord = it.isSource ? (P >= 0 ? "delivered" : "absorbed") : "absorbed";
    boolean tr = isTransient();
    int rowsN = 3 + it.extras.length;//voltage, current, power, then the part's other values
    textSize(12);
    String title = it.name + " - " + partDef(c.type).name + " " + valueText(c);
    String sub = tr ? "at t = " + eng(t, "s", 4) : "DC operating point";
    float[] colW = {64, 96, 76, 76, 76};
    float w = tr ? 408 : max(220, textWidth(title) + 24);
    float h = 48 + rowsN * 18 + (tr ? 38 : 0);
    float x = mouseX + 18;
    float y = mouseY + 18;
    if (x + w > width - 4) x = mouseX - w - 18;
    if (y + h > height - 4) y = mouseY - h - 18;
    x = max(4, x);
    y = max(4, y);
    fill(255);
    stroke(190);
    strokeWeight(1);
    rect(x, y, w, h, 6);
    noStroke();
    fill(20);
    textAlign(LEFT, TOP);
    text(title, x + 10, y + 8);
    fill(110);
    text(sub, x + 10, y + 26);
    float ry = y + 48;
    float[][] st = tr ? statsOf(it) : null;
    if (tr) {
      fill(140);
      textSize(11);
      String[] heads = {"", "now", "min", "max", "RMS"};
      float cx = x + 10;
      for (int k = 0; k < heads.length; k++) {
        textAlign(k == 0 ? LEFT : RIGHT, TOP);
        text(heads[k], k == 0 ? cx : cx + colW[k], ry);
        cx += colW[k];
      }
      ry += 18;
      textSize(12);
    }
    for (int r = 0; r < rowsN; r++) {
      //row r: 0 voltage, 1 current, 2 power, 3... extras
      String label = r == 0 ? "Voltage" : r == 1 ? "Current" : r == 2 ? "Power" : it.extraLabels[r - 3];
      float[] vals = r == 0 ? it.v : r == 1 ? it.i : r == 2 ? null : it.extras[r - 3];
      String u = r == 0 ? "V" : r == 1 ? "A" : r == 2 ? "W" : (partDef(c.type).extraPins[r - 3].length == 2 ? "V" : "A");
      String value = r == 2 ? eng(abs(P), "W") + " " + powerWord : eng(valueAt(vals), u);
      fill(110);
      textAlign(LEFT, TOP);
      text(label, x + 10, ry);
      fill(u.equals("A") ? CURRENT_COLOR : color(20));
      textAlign(RIGHT, TOP);
      if (tr) {
        float cx = x + 10 + colW[0];
        text(r == 2 ? eng(P, "W") : value, cx + colW[1], ry);
        cx += colW[1];
        if (vals != null) {
          float[] sv = r == 0 ? st[0] : r == 1 ? st[1] : calcStats(vals);
          fill(90);
          text(eng(sv[0], u), cx + colW[2], ry);
          text(eng(sv[1], u), cx + colW[2] + colW[3], ry);
          text(eng(sv[3], u), cx + colW[2] + colW[3] + colW[4], ry);
        }
      } else {
        text(value, x + w - 10, ry);
      }
      ry += 18;
    }
    if (tr) {
      fill(140);
      textSize(11);
      textAlign(LEFT, TOP);
      String note = partDef(it.comp.type).note;
      if (note == null) note = it.isSource ? "+ side minus - side; current out of the + side" : "current through the part from its first node to its second";
      text(note, x + 10, ry + 2);
    }
    noFill();
  }

  //box for the T, V and C keys, drawn on top of everything
  //----- input -----

  //returns true if the press was on the panel (so the circuit should ignore it)
  boolean handleMousePressed(float mx, float my) {
    if (!contains(mx, my)) return false;
    if (mouseButton != LEFT) return true;
    mx -= left();
    for (Hit hit : hits) {
      if (mx >= hit.x && mx <= hit.x + hit.w && my >= hit.y && my <= hit.y + hit.h) {
        if (hit.action.equals("scope")) {
          if (live != null && !live.paused) live.togglePause();
          scopeDrag = true;
          playing = false;
          setCursor(xToTime(mx, scopeRect()));
        } else if (hit.action.equals("removeProbe")) {
          removeProbe(hit.item);
        } else if (hit.action.equals("showAll") || hit.action.equals("hideAll")) {
          selectAll(hit.action.equals("showAll"));
        } else if (hit.action.equals("measure")) {
          openMeasure();
        } else if (hit.action.equals("row")) {
          hit.item.touched = true;
          select(hit.item, !hit.item.selected);
        } else if (hit.action.equals("stop")) {
          stopLive();
        } else if (hit.action.equals("faster") || hit.action.equals("slower")) {
          if (live != null) live.faster(hit.action.equals("faster") ? 1 : -1);
        } else if (hit.action.equals("close")) {
          hidden = true;
        } else if (hit.action.equals("collapse")) {
          collapsed = !collapsed;
        } else if (hit.action.equals("fit")) {
          setView(times[0], endT);
        } else if (hit.action.equals("play")) {
          togglePlay();
        }
        return true;
      }
    }
    return true;
  }

  boolean handleMouseDragged(float mx) {
    if (!scopeDrag) return false;
    mx -= left();
    float[] s = scopeRect();
    t = Math.max(times[0], Math.min(endT, xToTime(constrain(mx, s[0], s[0] + s[1]), s)));
    return true;
  }

  boolean handleMouseReleased() {
    boolean was = scopeDrag;
    scopeDrag = false;
    return was;
  }

  //mouse wheel over the panel: zoom the scope's time axis, or scroll the list
  boolean handleWheel(float mx, float my, float count) {
    if (!contains(mx, my)) return false;
    mx -= left();
    if (isTransient() && !collapsed) {
      float[] s = scopeRect();
      if (mx >= s[0] && mx <= s[0] + s[1]) {
        if (live != null && !live.paused) live.togglePause();//zooming looks back in time
        double tm = xToTime(mx, s);
        double f = count > 0 ? 1.25 : 0.8;
        setView(tm - (tm - view0) * f, tm + (view1 - tm) * f);
        return true;
      }
    }
    listScroll = max(0, listScroll + (count > 0 ? 1 : -1));
    return true;
  }

  //keys for the time cursor, returns true if the key was used
  boolean handleKey(char k, int code) {
    if (active() && (k == 'm' || k == 'M')) {
      openMeasure();
      return true;
    }
    if (!active() || !isTransient()) return false;
    if (live != null) {
      if (k == '[' || k == ']') {
        live.faster(k == ']' ? 1 : -1);
        return true;
      }
      //looking around in time pauses the run first
      char lk = Character.toLowerCase(k);
      boolean looks = (k == CODED && (code == LEFT || code == RIGHT || code == UP || code == DOWN || code == 36 || code == 35)) ||
        lk == 't' || lk == 'v' || lk == 'c' || lk == 'f';
      if (looks && !live.paused) live.togglePause();
    }
    double span = view1 - view0;
    if (k == ' ') {
      togglePlay();
      return true;
    }
    if (k == CODED) {
      if (code == LEFT || code == RIGHT || code == UP || code == DOWN) {
        playing = false;
        double step = span / (code == UP || code == DOWN ? 20 : 200);
        setCursor(t + (code == RIGHT || code == UP ? step : -step));
        return true;
      }
      if (code == 36) {//Home
        setCursor(view0);
        return true;
      }
      if (code == 35) {//End
        setCursor(view1);
        return true;
      }
      return false;
    }
    char lower = Character.toLowerCase(k);
    if (lower == 'f') {
      setView(times[0], endT);
      return true;
    }
    if (lower == 't') {
      Dialog d = new Dialog("time", "Move the time cursor", "Go");
      d.addNumber("t", "Time (the run is 0 to " + eng(endT, "s") + ")", "s", siText(t), "time");
      openDialog(d);
      return true;
    }
    if (lower == 'v' || lower == 'c') {
      ResultItem it = targetItem();
      if (it == null) {
        setStatus("Hover a part (or tick one in the results list) first");
        return true;
      }
      boolean v = lower == 'v';
      if (!v && it.i == null) {
        setStatus(it.name + " is a measured voltage: it has no current");
        return true;
      }
      String what = v ? "voltage" : "current";
      String unit = v ? "V" : "A";
      float[] st = statsOf(it)[v ? 0 : 1];
      Dialog d = new Dialog(v ? "findV" : "findC", "When does " + it.name + "'s " + what + " reach...", "Find");
      d.hint = "Looks forward from the cursor";
      float last = v ? lastFindV : lastFindC;
      d.addNumber("x", (v ? "Voltage" : "Current") + " (it goes from " + eng(st[0], unit) + " to " + eng(st[1], unit) + ")", unit, Float.isNaN(last) ? "" : siText(last), null);
      boxItem = it;
      openDialog(d);
      return true;
    }
    return false;
  }
}
