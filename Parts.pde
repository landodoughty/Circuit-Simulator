//Everything about each kind of part in one place: its pins, size, symbol, names, the settings its
//dialog asks for, the element it becomes in the simulation (Elements.pde) and which of its values
//the results show.
//
//Positions are in circuit units around the part's center, for a part that isn't rotated
//(the grid is 10 units; pins must land on grid points). Pin 0 is the part's "first node".

class PartDef {
  String name;//shown on cards and dialogs
  String shortName;//shown on its add button
  String noun;
  String sub;//what the add button's tooltip says under the name
  String prefix;//designator letter(s): R1, C2, V1... (null: not listed in the results)
  String unit;//unit of its value
  int[][] pins;//x, y of each pin
  int[] box;//half width and half height of the area that picks it up
  int[] labelAt = {30, 30};//where its value label goes (in its rotated frame)
  int tagGap = 30;//how far from its center the results tag goes
  //the voltage (from pin readV[0] to pin readV[1]; pin -1 is ground) and current (into pin readI, flowing
  //on to pin readITo, or into the part for -1) that the results show for it
  int[] readV = {0, 1};
  int readI = 0;
  int readITo = 1;
  //more values for its hover card: {a, b} is the voltage from pin a to pin b, {k} the current into pin k
  String[] extraLabels = {};
  int[][] extraPins = {};
  String note = null;//what its voltage and current mean, under its hover card (null: the default)
  boolean delivers = false;//sources: their power is delivered, not absorbed
  boolean noValues = false;//nothing to type in when adding it
  boolean wave = false;//has a waveform (DC, sine...)
  boolean reactive = false;//capacitors and inductors: shown in the scope first

  PartDef(String name, String shortName, String noun, String sub, String prefix, String unit, int[][] pins, int[] box) {
    this.name = name;
    this.shortName = shortName;
    this.noun = noun;
    this.sub = sub;
    this.prefix = prefix;
    this.unit = unit;
    this.pins = pins;
    this.box = box;
  }
}

//the parts that get an add button, in order (keys 1 to 9 for the first nine)
String[] PART_TYPES = {"Source", "Resistor", "Capacitor", "Inductor", "Ground", "CurrentSource", "Switch", "Potentiometer", "Diode", "LED", "OpAmp", "Transformer", "BJT", "MOSFET"};

String[] SWITCH_MODES = {"Closed", "Open", "Closes", "Opens"};
String[] SWITCH_MODE_NAMES = {"Closed", "Open", "Closes at...", "Opens at..."};

//diodes: forward voltage at 10 mA and ideality factor of each kind (Elements.pde DiodeElement)
String[] DIODE_KINDS = {"Standard", "Schottky", "Zener"};
double[][] DIODE_MODELS = {{0.7, 1.8}, {0.3, 1.05}, {0.7, 1.8}};
String[] BJT_KINDS = {"NPN", "PNP"};
String[] MOS_KINDS = {"N-channel", "P-channel"};
String[] LED_COLORS = {"Red", "Yellow", "Green", "Blue", "White"};
double[] LED_VF = {1.8, 2.0, 2.1, 3.0, 3.0};
int[][] LED_RGB = {{235, 40, 30}, {245, 200, 20}, {40, 200, 60}, {40, 110, 255}, {255, 250, 225}};

int indexOf(String[] list, String s) {
  for (int i = 0; i < list.length; i++) if (list[i].equals(s)) return i;
  return 0;
}

HashMap<String, PartDef> PARTS = makeParts();

HashMap<String, PartDef> makeParts() {
  HashMap<String, PartDef> m = new HashMap<String, PartDef>();
  int[][] twoPins = {{50, 0}, {-50, 0}};
  int[] twoBox = {40, 25};

  PartDef d = new PartDef("Source", "Source", "source", "Voltage: DC, sine, square and more", "V", "V", twoPins, twoBox);
  //voltage is + side minus - side, and positive current flows out of the + side
  d.readV = new int[] {1, 0};
  d.delivers = true;
  d.wave = true;
  m.put("Source", d);

  m.put("Resistor", new PartDef("Resistor", "Resistor", "resistor", "Resistance in ohms", "R", "Ω", twoPins, twoBox));

  d = new PartDef("Capacitor", "Capacitor", "capacitor", "Capacitance in F, starting voltage", "C", "F", twoPins, twoBox);
  d.reactive = true;
  m.put("Capacitor", d);

  d = new PartDef("Inductor", "Inductor", "inductor", "Inductance in H, starting current", "L", "H", twoPins, twoBox);
  d.reactive = true;
  m.put("Inductor", d);

  d = new PartDef("Ground", "Ground", "ground", "Sets which net is 0 V", null, "", new int[][] {{0, -20}}, new int[] {16, 22});
  d.noValues = true;
  m.put("Ground", d);

  d = new PartDef("Current source", "Current src", "current source", "Current: DC, sine, square and more", "I", "A", twoPins, new int[] {40, 28});
  //voltage is the out side (pin 1) minus the in side, current flows out at pin 1 (where the arrow points)
  d.readV = new int[] {1, 0};
  d.note = "arrow end minus the other end; current out of the arrow end";
  d.delivers = true;
  d.wave = true;
  m.put("CurrentSource", d);

  m.put("Switch", new PartDef("Switch", "Switch", "switch", "Open or closed, or flips at a time", "S", "", twoPins, twoBox));

  d = new PartDef("Potentiometer", "Pot", "potentiometer", "Resistor with a wiper (3 pins)", "RV", "Ω", new int[][] {{50, 0}, {-50, 0}, {0, 40}}, new int[] {40, 35});
  d.labelAt = new int[] {0, -30};//above it: the wiper is below
  d.tagGap = 60;
  d.extraLabels = new String[] {"Wiper voltage", "Wiper current"};
  d.extraPins = new int[][] {{2, 1}, {2}};
  m.put("Potentiometer", d);

  //anode (pin 0) on the left, cathode on the right, so it points right
  int[][] diodePins = {{-50, 0}, {50, 0}};
  d = new PartDef("Diode", "Diode", "diode", "Standard, Schottky or Zener", "D", "V", diodePins, new int[] {40, 20});
  d.note = "anode minus cathode; current from anode to cathode";
  m.put("Diode", d);
  d = new PartDef("LED", "LED", "LED", "Lights up with its current", "D", "V", diodePins, new int[] {40, 24});
  d.note = "anode minus cathode; current from anode to cathode";
  m.put("LED", d);

  d = new PartDef("Op-amp", "Op-amp", "op-amp", "Amplifier with - and + inputs", "U", "V", new int[][] {{-50, -20}, {-50, 20}, {50, 0}}, new int[] {40, 36});
  //output voltage (from ground) and the current the output pushes out
  d.readV = new int[] {2, -1};
  d.readI = 2;
  d.readITo = -1;
  d.labelAt = new int[] {0, -48};
  d.tagGap = 60;
  d.extraLabels = new String[] {"Input difference"};
  d.note = "output from ground; current into the output (< 0 flows out)";
  d.extraPins = new int[][] {{1, 0}};
  d.delivers = true;//its power comes from its supplies
  m.put("OpAmp", d);

  //primary (dot first), secondary (dot first)
  d = new PartDef("Transformer", "Transformer", "transformer", "Two coils on one core (4 pins)", "T", "H", new int[][] {{-50, -30}, {-50, 30}, {50, -30}, {50, 30}}, new int[] {40, 40});
  d.labelAt = new int[] {0, -50};
  d.tagGap = 65;
  d.extraLabels = new String[] {"Secondary voltage", "Secondary current"};
  d.extraPins = new int[][] {{2, 3}, {2}};
  d.note = "primary, dot side minus the other; current in at the dot";
  d.reactive = true;
  m.put("Transformer", d);

  int[][] transistorPins = {{20, -50}, {-50, 0}, {20, 50}};//collector/drain, base/gate, emitter/source
  d = new PartDef("Transistor (BJT)", "BJT", "transistor", "NPN or PNP bipolar transistor", "Q", "", transistorPins, new int[] {40, 45});
  d.labelAt = new int[] {82, 0};
  d.tagGap = 70;
  d.readV = new int[] {0, 2};
  d.readITo = 2;
  d.extraLabels = new String[] {"Base-emitter voltage", "Base current"};
  d.extraPins = new int[][] {{1, 2}, {1}};
  d.note = "collector minus emitter; current in at the collector";
  m.put("BJT", d);

  d = new PartDef("Transistor (MOSFET)", "MOSFET", "MOSFET", "N or P channel field effect transistor", "Q", "", transistorPins, new int[] {40, 45});
  d.labelAt = new int[] {82, 0};
  d.tagGap = 70;
  d.readV = new int[] {0, 2};
  d.readITo = 2;
  d.extraLabels = new String[] {"Gate-source voltage"};
  d.extraPins = new int[][] {{1, 2}};
  d.note = "drain minus source; current in at the drain";
  m.put("MOSFET", d);
  return m;
}

PartDef partDef(String type) {
  return PARTS.get(type);
}

//unit of a part's value
String unitOf(String type) {
  PartDef d = PARTS.get(type);
  return d == null ? "" : d.unit;
}

//the element for a drawn component whose pins are on the given nets (null if it isn't simulated)
Element makeElement(Component comp, int[] nets) {
  String t = comp.type;
  if (t.equals("Resistor")) return new ResistorElement(comp, nets, comp.value);
  if (t.equals("Source")) return new VoltageSourceElement(comp, nets, comp.waveform, comp.value, comp.frequency, comp.offset);
  if (t.equals("Capacitor")) return new CapacitorElement(comp, nets, comp.value, comp.startingValue);
  if (t.equals("Inductor")) return new InductorElement(comp, nets, comp.value, comp.startingValue);
  if (t.equals("CurrentSource")) return new CurrentSourceElement(comp, nets, comp.waveform, comp.value, comp.frequency, comp.offset);
  if (t.equals("Switch")) return new SwitchElement(comp, nets, comp.switchMode, comp.switchTime);
  if (t.equals("Potentiometer")) return new PotentiometerElement(comp, nets, comp.value, comp.position);
  if (t.equals("Diode")) {
    int k = indexOf(DIODE_KINDS, comp.diodeKind);
    return new DiodeElement(comp, nets, DIODE_MODELS[k][0], DIODE_MODELS[k][1], comp.diodeKind.equals("Zener") ? comp.breakdown : 0);
  }
  if (t.equals("LED")) return new DiodeElement(comp, nets, LED_VF[indexOf(LED_COLORS, comp.ledColor)], 2, 0);
  if (t.equals("OpAmp")) return new OpAmpElement(comp, nets, comp.gain, comp.supplyHigh, comp.supplyLow);
  if (t.equals("BJT")) return new BjtElement(comp, nets, comp.bjtKind.equals("PNP"), comp.beta);
  if (t.equals("MOSFET")) return new MosfetElement(comp, nets, comp.mosKind.equals("P-channel"), comp.vth, comp.mosK);
  if (t.equals("Transformer")) return new TransformerElement(comp, nets, comp.value, comp.ratio, comp.coupling);
  return null;
}

//position of pin offset (px, py) for a part at (x, y) turned by rotation degrees (a multiple of 90)
PVector rotatePin(float px, float py, float x, float y, int rotation) {
  int r = (rotation % 360 + 360) % 360;
  if (r == 90) return new PVector(x - py, y + px);
  if (r == 180) return new PVector(x - px, y - py);
  if (r == 270) return new PVector(x + py, y - px);
  return new PVector(x + px, y + py);
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//dialogs and labels

//one dialog with all of a part's settings; comp is the part being edited, or null for a new one
void openPartDialog(String type, Component comp) {
  PartDef def = partDef(type);
  String name = comp != null && comp.designator != null && comp.designator.length() > 0 ? comp.designator + " (" + def.noun + ")" : def.noun;
  Dialog d = new Dialog(comp == null ? "add" : "edit", comp == null ? "Add " + withArticle(def.noun) : "Edit " + name, comp == null ? "Add" : "Save");
  d.partType = type;
  d.target = comp;
  if (comp == null) d.hint = "Then click to place it   R rotates";
  if (def.wave) {
    boolean voltage = type.equals("Source");
    String unit = voltage ? "V" : "A";
    boolean wasWave = comp != null && !comp.waveform.equals("DC");
    int pick = 0;
    if (comp != null) {
      for (int i = 0; i < WAVEFORMS.length; i++) if (WAVEFORMS[i].equals(comp.waveform)) pick = i;
    }
    d.addChoice("wave", "Type", WAVE_NAMES, pick);
    DialogField v = d.addNumber("value", voltage ? "Voltage" : "Current", unit, comp == null ? "" : siText(comp.value), null);
    v.altLabel = voltage ? "Amplitude (peak voltage)" : "Amplitude (peak current)";
    v.example = voltage ? "Examples: 5, 12, -3.3, 500m" : "Examples: 10m, 1, -500u";
    DialogField fr = d.addNumber("frequency", "Frequency", "Hz", wasWave ? siText(comp.frequency) : "", "positive");
    fr.showWith("wave", 1);
    fr.example = "Examples: 60, 1k, 2.5M";
    DialogField off = d.addNumber("offset", "DC offset (added to the wave)", unit, wasWave ? siText(comp.offset) : "0", null);
    off.showWith("wave", 1);
    openDialog(d);
    if (comp != null) d.focus = 1;//editing starts on the value, a new source starts by picking its type
    return;
  }
  if (type.equals("Switch")) {
    int pick = 0;
    if (comp != null) {
      for (int i = 0; i < SWITCH_MODES.length; i++) if (SWITCH_MODES[i].equals(comp.switchMode)) pick = i;
    }
    d.addChoice("mode", "Switch", SWITCH_MODE_NAMES, pick);
    DialogField tf = d.addNumber("time", "When", "s", siText(comp == null ? 0 : comp.switchTime), "nonnegative");
    tf.showWith("mode", 2);
    tf.example = "Time from the start of the simulation, e.g. 1m";
    openDialog(d);
    return;
  }
  if (type.equals("Diode")) {
    d.addChoice("kind", "Kind", DIODE_KINDS, comp == null ? 0 : indexOf(DIODE_KINDS, comp.diodeKind));
    DialogField bf = d.addNumber("breakdown", "Zener voltage", "V", siText(comp == null ? 5.1 : comp.breakdown), "positive");
    bf.showWith("kind", 2);
    bf.example = "Conducts backward past this, e.g. 3.3, 5.1, 12";
    openDialog(d);
    return;
  }
  if (type.equals("BJT")) {
    d.addChoice("kind", "Kind", BJT_KINDS, comp == null ? 0 : indexOf(BJT_KINDS, comp.bjtKind));
    d.addNumber("beta", "Current gain (beta)", "", siText(comp == null ? 100 : comp.beta), "positive").example = "Collector current per base current, e.g. 100";
    openDialog(d);
    return;
  }
  if (type.equals("MOSFET")) {
    d.addChoice("kind", "Kind", MOS_KINDS, comp == null ? 0 : indexOf(MOS_KINDS, comp.mosKind));
    d.addNumber("vth", "Threshold voltage (size)", "V", siText(comp == null ? 2 : comp.vth), "positive").example = "Gate to source voltage where it starts to conduct";
    d.addNumber("k", "Gain k", "A/V²", siText(comp == null ? 0.2 : comp.mosK), "positive").example = "Fully on, it carries k/2 (Vgs - threshold)²";
    openDialog(d);
    return;
  }
  if (type.equals("Transformer")) {
    d.addNumber("value", "Primary inductance", "H", comp == null ? "" : siText(comp.value), "positive").example = "Examples: 10m, 100m, 1";
    d.addNumber("ratio", "Turns ratio (secondary per primary)", "", siText(comp == null ? 1 : comp.ratio), "positive").example = "2 doubles the voltage, 0.1 steps it down 10 times";
    d.addNumber("coupling", "Coupling", "", siText(comp == null ? 0.99 : comp.coupling), "coupling").example = "1 is perfect; real ones are about 0.95 to 0.999";
    openDialog(d);
    return;
  }
  if (type.equals("OpAmp")) {
    d.addNumber("high", "Positive supply", "V", siText(comp == null ? 15 : comp.supplyHigh), null).example = "The output can't go above this";
    d.addNumber("low", "Negative supply", "V", siText(comp == null ? -15 : comp.supplyLow), "belowHigh").example = "0 for a single supply";
    d.addNumber("gain", "Open-loop gain", "", siText(comp == null ? 1e5 : comp.gain), "positive").example = "Usually 100k or more";
    openDialog(d);
    return;
  }
  if (type.equals("LED")) {
    d.addChoice("color", "Colour", LED_COLORS, comp == null ? 0 : indexOf(LED_COLORS, comp.ledColor));
    openDialog(d);
    return;
  }
  if (type.equals("Potentiometer")) {
    d.addNumber("value", "Resistance (end to end)", "Ω", comp == null ? "" : siText(comp.value), "positive").example = "Examples: 10k, 100k, 1M";
    d.addNumber("position", "Wiper position", "%", siText((comp == null ? 0.5 : comp.position) * 100), "percent").example = "The wiper's arrow on the symbol moves to show it";
    openDialog(d);
    return;
  }
  String quantity = type.equals("Resistor") ? "Resistance" : type.equals("Capacitor") ? "Capacitance" : "Inductance";
  String example = type.equals("Resistor") ? "Examples: 100, 4.7k, 1M" : type.equals("Capacitor") ? "Examples: 10u, 100n, 2.2m" : "Examples: 1m, 10u, 2.5";
  d.addNumber("value", quantity, unitOf(type), comp == null ? "" : siText(comp.value), "positive").example = example;
  if (def.reactive) {
    boolean cap = type.equals("Capacitor");
    d.addNumber("start", cap ? "Starting voltage" : "Starting current", cap ? "V" : "A", comp == null ? "0" : siText(comp.startingValue), null).example = "Usually 0";
  }
  openDialog(d);
}

//copy what was typed in a part dialog onto a component
void applyPartValues(Component comp, Dialog d) {
  PartDef def = partDef(comp.type);
  if (def.wave) {
    comp.waveform = WAVEFORMS[d.field("wave").pick];
    comp.value = d.value("value");
    boolean dc = comp.waveform.equals("DC");
    comp.frequency = dc ? 0 : d.value("frequency");
    comp.offset = dc ? 0 : d.value("offset");
  } else if (comp.type.equals("Switch")) {
    comp.switchMode = SWITCH_MODES[d.field("mode").pick];
    boolean timed = comp.switchMode.equals("Closes") || comp.switchMode.equals("Opens");
    comp.switchTime = timed ? d.value("time") : 0;
  } else if (comp.type.equals("Potentiometer")) {
    comp.value = d.value("value");
    comp.position = d.value("position") / 100;
  } else if (comp.type.equals("Diode")) {
    comp.diodeKind = DIODE_KINDS[d.field("kind").pick];
    if (comp.diodeKind.equals("Zener")) comp.breakdown = d.value("breakdown");
  } else if (comp.type.equals("LED")) {
    comp.ledColor = LED_COLORS[d.field("color").pick];
  } else if (comp.type.equals("BJT")) {
    comp.bjtKind = BJT_KINDS[d.field("kind").pick];
    comp.beta = d.value("beta");
  } else if (comp.type.equals("MOSFET")) {
    comp.mosKind = MOS_KINDS[d.field("kind").pick];
    comp.vth = d.value("vth");
    comp.mosK = d.value("k");
  } else if (comp.type.equals("Transformer")) {
    comp.value = d.value("value");
    comp.ratio = d.value("ratio");
    comp.coupling = d.value("coupling");
  } else if (comp.type.equals("OpAmp")) {
    comp.supplyHigh = d.value("high");
    comp.supplyLow = d.value("low");
    comp.gain = d.value("gain");
  } else {
    comp.value = d.value("value");
    comp.startingValue = d.field("start") == null ? 0 : d.value("start");
  }
}

//text drawn next to a part on the circuit (null: none)
String partLabel(Component c) {
  String t = c.type;
  if (partDef(t).noValues) return null;
  if (partDef(t).wave) {
    String unit = unitOf(t);
    if (c.waveform.equals("DC")) return c.formatValue(c.value, 1) + unit;
    String s = c.formatValue(c.value, 1) + unit + "pk " + c.formatValue(c.frequency, 1) + "Hz";
    if (c.offset != 0) s += "\n" + (c.offset > 0 ? "+" : "") + c.formatValue(c.offset, 1) + unit + " offset";
    return s;
  }
  if (t.equals("Switch")) {
    if (c.switchMode.equals("Closes")) return "closes at " + c.formatValue(c.switchTime, 1) + "s";
    if (c.switchMode.equals("Opens")) return "opens at " + c.formatValue(c.switchTime, 1) + "s";
    return c.switchMode.toLowerCase();
  }
  if (t.equals("Potentiometer")) return c.formatValue(c.value, 1) + "Ω " + round(c.position * 100) + "%";
  if (t.equals("Diode")) return c.diodeKind.equals("Zener") ? c.formatValue(c.breakdown, 1) + "V zener" : c.diodeKind.toLowerCase();
  if (t.equals("LED")) return c.ledColor.toLowerCase();
  if (t.equals("OpAmp")) return supplyText(c);
  if (t.equals("Transformer")) return "1:" + siText(c.ratio) + " " + c.formatValue(c.value, 1) + "H";
  if (t.equals("BJT")) return c.bjtKind + " β" + siText(c.beta);
  if (t.equals("MOSFET")) return (c.mosKind.equals("P-channel") ? "P " : "N ") + c.formatValue(c.vth, 1) + "V";
  if (t.equals("Capacitor")) return c.formatValue(c.value, 1) + "f";
  return c.formatValue(c.value, 1) + unitOf(t);
}

//a long label goes under the part (or right of it when it is vertical)
boolean longLabel(Component c) {
  return partDef(c.type).wave && !c.waveform.equals("DC");
}

//a part's settings in the results list
String partValueText(Component c) {
  String t = c.type;
  if (partDef(t).wave) {
    String unit = unitOf(t);
    if (c.waveform.equals("DC")) return eng(c.value, unit) + " DC";
    return c.waveform.replace(" (AC)", "") + " " + eng(c.value, unit) + " " + eng(c.frequency, "Hz");
  }
  if (t.equals("Switch")) {
    if (c.switchMode.equals("Closes") || c.switchMode.equals("Opens")) return c.switchMode.toLowerCase() + " at " + eng(c.switchTime, "s");
    return c.switchMode.toLowerCase();
  }
  if (t.equals("Potentiometer")) return eng(c.value, "Ω") + " at " + round(c.position * 100) + "%";
  if (t.equals("Diode")) return c.diodeKind.equals("Zener") ? "zener, " + eng(c.breakdown, "V") : c.diodeKind.toLowerCase();
  if (t.equals("OpAmp")) return supplyText(c) + ", gain " + siText(c.gain);
  if (t.equals("BJT")) return c.bjtKind + ", beta " + siText(c.beta);
  if (t.equals("MOSFET")) return c.mosKind + ", " + eng(c.vth, "V") + ", k " + siText(c.mosK);
  if (t.equals("Transformer")) return "1:" + siText(c.ratio) + ", " + eng(c.value, "H") + ", k " + siText(c.coupling);
  if (t.equals("LED")) return c.ledColor.toLowerCase() + ", about " + (float) LED_VF[indexOf(LED_COLORS, c.ledColor)] + " V";
  return eng(c.value, unitOf(t));
}

//is a switch closed at the time the circuit is showing (the results' time, or the start)
boolean switchShownClosed(Component c) {
  double t = results != null && results.active() && results.isTransient() ? results.t : 0;
  return switchClosedAt(c.switchMode, c.switchTime, t);
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//symbols

//the symbol of a part, drawn around (0, 0) in the part's rotated frame
void drawSymbol(Component c) {
  noFill();
  String t = c.type;
  if (t.equals("Source")) {
    if (c.waveform.equals("DC")) {
      //battery symbol
      line(-50, 0, -5, 0);
      line(50, 0, 5, 0);
      line(-5, -30, -5, 30);
      line(5, -20, 5, 20);
    } else {
      //circle with the shape of the wave inside (kept upright)
      line(-50, 0, -25, 0);
      line(50, 0, 25, 0);
      circle(0, 0, 50);
      pushMatrix();
      rotate(radians(-c.rotation));
      drawWaveGlyph(c.waveform);
      popMatrix();
    }
    //plus sign on the node2 side
    line(-20, -25, -10, -25);
    line(-15, -20, -15, -30);
  } else if (t.equals("Resistor")) {
    drawZigzag();
  } else if (t.equals("Capacitor")) {
    line(-50, 0, -5, 0);
    line(50, 0, 5, 0);
    line(-5, -20, -5, 20);
    line(5, -20, 5, 20);
  } else if (t.equals("Inductor")) {
    line(-50, 0, -30, 0);
    line(50, 0, 30, 0);
    for (int i = -30; i < 30; i += 15) {
      arc(-i - 7.5, 0, 15, 30, 0, PI);
    }
  } else if (t.equals("Ground")) {
    line(0, -20, 0, 0);
    line(-15, 0, 15, 0);
    line(-9, 6, 9, 6);
    line(-3, 12, 3, 12);
  } else if (t.equals("CurrentSource")) {
    line(-50, 0, -25, 0);
    line(50, 0, 25, 0);
    circle(0, 0, 50);
    //arrow toward pin 1 (the way the current goes)
    int y = c.waveform.equals("DC") ? 0 : 6;
    line(13, y, -13, y);
    line(-13, y, -5, y - 6);
    line(-13, y, -5, y + 6);
    if (!c.waveform.equals("DC")) {
      pushMatrix();
      translate(0, -9);
      rotate(radians(-c.rotation));
      scale(0.5);
      drawWaveGlyph(c.waveform);
      popMatrix();
    }
  } else if (t.equals("Switch")) {
    line(-50, 0, -20, 0);
    line(50, 0, 20, 0);
    circle(-20, 0, 6);
    circle(20, 0, 6);
    if (switchShownClosed(c)) line(-18, -2, 20, -4);
    else line(-18, -2, 14, -20);
  } else if (t.equals("Potentiometer")) {
    drawZigzag();
    //wiper: from its pin up to an arrow touching the resistor where it is set
    float x = -24 + 48 * c.position;
    line(0, 40, 0, 30);
    line(0, 30, x, 30);
    line(x, 30, x, 15);
    line(x, 15, x - 4, 22);
    line(x, 15, x + 4, 22);
  } else if (t.equals("Diode")) {
    drawDiode();
    if (c.diodeKind.equals("Zener")) {
      line(12, -12, 6, -16);
      line(12, 12, 18, 16);
    } else if (c.diodeKind.equals("Schottky")) {
      line(12, -12, 18, -12);
      line(18, -12, 18, -7);
      line(12, 12, 6, 12);
      line(6, 12, 6, 7);
    }
  } else if (t.equals("LED")) {
    //glows with its current at the results' time cursor (full at 20 mA)
    float i = results != null ? results.currentOf(c) : 0;
    if (i > 1e-5) {
      int[] rgb = LED_RGB[indexOf(LED_COLORS, c.ledColor)];
      float a = min(1, i / 0.02);
      pushStyle();
      noStroke();
      fill(rgb[0], rgb[1], rgb[2], 70 * a);
      circle(0, 0, 50);
      fill(rgb[0], rgb[1], rgb[2], 60 + 195 * a);
      triangle(-12, -12, -12, 12, 12, 0);
      popStyle();
    }
    drawDiode();
    //two arrows pointing out (LED)
    for (int x = -4; x <= 6; x += 10) {
      line(x, -16, x + 8, -26);
      line(x + 8, -26, x + 2, -25);
      line(x + 8, -26, x + 7, -20);
    }
  } else if (t.equals("BJT")) {
    circle(5, 0, 66);
    line(-50, 0, -10, 0);
    line(-10, -22, -10, 22);
    line(-10, -10, 20, -28);
    line(20, -28, 20, -50);
    line(-10, 10, 20, 28);
    line(20, 28, 20, 50);
    //arrow on the emitter: out for NPN, in for PNP
    if (c.bjtKind.equals("PNP")) arrowHead(20, 28, -4, 13.6);
    else arrowHead(-10, 10, 17, 26.2);
  } else if (t.equals("MOSFET")) {
    line(-50, 0, -16, 0);
    line(-16, -20, -16, 20);//gate
    line(-8, -24, -8, -12);//channel, in three pieces (enhancement)
    line(-8, -6, -8, 6);
    line(-8, 12, -8, 24);
    line(-8, -18, 20, -18);
    line(20, -18, 20, -50);
    line(-8, 18, 20, 18);
    line(20, 18, 20, 50);
    line(-8, 0, 20, 0);//body, tied to the source
    line(20, 0, 20, 18);
    //arrow on the body: in for N, out for P
    if (c.mosKind.equals("P-channel")) arrowHead(-4, 0, 14, 0);
    else arrowHead(14, 0, -6, 0);
  } else if (t.equals("Transformer")) {
    //leads, two coils facing each other, and the core between them
    line(-50, -30, -20, -30);
    line(-50, 30, -20, 30);
    line(50, -30, 20, -30);
    line(50, 30, 20, 30);
    for (int y = -30; y < 30; y += 15) {
      arc(-20, y + 7.5, 15, 15, -HALF_PI, HALF_PI);
      arc(20, y + 7.5, 15, 15, HALF_PI, PI + HALF_PI);
    }
    line(-4, -32, -4, 32);
    line(4, -32, 4, 32);
    //dots at the start of each coil
    pushStyle();
    fill(0);
    noStroke();
    circle(-20, -38, 5);
    circle(20, -38, 5);
    popStyle();
  } else if (t.equals("OpAmp")) {
    triangle(-30, -36, -30, 36, 34, 0);
    line(-50, -20, -30, -20);
    line(-50, 20, -30, 20);
    line(34, 0, 50, 0);
    //- and + by the inputs
    line(-25, -20, -17, -20);
    line(-25, 20, -17, 20);
    line(-21, 16, -21, 24);
  }
}

//filled arrow head at (x2, y2), pointing away from (x1, y1)
void arrowHead(float x1, float y1, float x2, float y2) {
  float a = atan2(y2 - y1, x2 - x1);
  pushStyle();
  fill(0);
  triangle(x2, y2, x2 - 9 * cos(a - 0.4), y2 - 9 * sin(a - 0.4), x2 - 9 * cos(a + 0.4), y2 - 9 * sin(a + 0.4));
  popStyle();
}

//"±15V", or "0V to 5V" for supplies that aren't balanced
String supplyText(Component c) {
  if (c.supplyHigh == -c.supplyLow) return "±" + c.formatValue(c.supplyHigh, 1) + "V";
  return c.formatValue(c.supplyLow, 1) + "V to " + c.formatValue(c.supplyHigh, 1) + "V";
}

//triangle pointing right at the bar
void drawDiode() {
  noFill();
  line(-50, 0, -12, 0);
  line(12, 0, 50, 0);
  triangle(-12, -12, -12, 12, 12, 0);
  line(12, -12, 12, 12);
}

//resistor zigzag between two pins 100 apart
void drawZigzag() {
  int h = 12;
  line(-50, 0, -24, 0);
  line(50, 0, 24, 0);
  for (int i = -24; i < 24; i += 12) {
    line(i, 0, i + 3, h);
    line(i + 9, -h, i + 3, h);
    line(i + 9, -h, i + 12, 0);
  }
}

//small picture of a source's wave, drawn inside its circle
void drawWaveGlyph(String waveform) {
  noFill();
  beginShape();
  if (waveform.equals("Square")) {
    vertex(-14, 0); vertex(-14, -8); vertex(0, -8); vertex(0, 8); vertex(14, 8); vertex(14, 0);
  } else if (waveform.equals("Triangle")) {
    vertex(-14, 0); vertex(-7, -8); vertex(7, 8); vertex(14, 0);
  } else if (waveform.equals("Sawtooth")) {
    vertex(-14, 8); vertex(0, -8); vertex(0, 8); vertex(14, -8);
  } else {
    for (int i = 0; i <= 20; i++) {
      vertex(-14 + 28 * i / 20.0, -8 * sin(TWO_PI * i / 20.0));
    }
  }
  endShape();
}
