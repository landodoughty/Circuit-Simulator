// Everything about each kind of part in one place: its pins, size, symbol, names, the settings its
// dialog asks for, the element it becomes in the simulation (Elements.js) and which of its values
// the results show.
//
// Positions are in circuit units around the part's center, for a part that isn't rotated
// (the grid is 10 units; pins must land on grid points). Pin 0 is the part's "first node".
//
//   name, noun      shown on buttons, cards and dialogs (short: a shorter name for the add button)
//   sub             what the add button's tooltip says under the name
//   prefix          designator letter(s): R1, C2, V1... (none: not listed in the results)
//   unit            unit of its value
//   pins            [x, y] of each pin
//   box             [half width, half height] of the area that picks it up
//   draw(c)         the symbol, drawn around (0, 0) in the part's rotated frame
//   fields(c)       the boxes and choices of its dialog (c is null for a new part)
//   apply(c, vals)  copy what was typed in the dialog onto the part
//   noValues        nothing to ask: it is placed straight away
//   label(c)        text drawn next to it; longLabel: put it under the part
//   valueText(c)    its settings in the results list
//   element(c, nets) its element for the simulation (null if it isn't simulated)
//   readout         the voltage (from pin v[0] to pin v[1]; pin -1 is ground) and current (into pin i,
//                   flowing on to pin iTo, or into the part for -1) that the results show for it, and
//                   extras: more rows for its hover card
//   note            what its voltage and current mean, under its hover card (has a default)
//   delivers        true for sources: their power is delivered, not absorbed

const positive = (v) => (v > 0 ? null : "Must be more than 0");

// ----- shared by the voltage and current sources -----

// type of wave, value (DC or peak), frequency and offset
function waveFields(comp, unit, what, examples) {
  const isWave = (d) => d.choice("wave") !== 0;
  const wasWave = comp && comp.waveform !== "DC";
  return [
    {
      key: "wave", kind: "choice", label: "Type",
      options: WAVEFORMS.map((w) => w.replace(" (AC)", "")),
      choice: comp ? Math.max(0, WAVEFORMS.indexOf(comp.waveform)) : 0,
      glyph: (k) => (k === 0 ? [[-14, -3], [14, -3]] : waveGlyph(WAVEFORMS[k])),
    },
    {
      key: "value", label: (d) => (isWave(d) ? `Amplitude (peak ${what})` : what[0].toUpperCase() + what.slice(1)), unit,
      value: comp ? siText(comp.value) : "", example: examples,
    },
    {
      key: "frequency", label: "Frequency", unit: "Hz", visible: isWave, check: positive,
      value: wasWave ? siText(comp.frequency) : "", example: "Examples: 60, 1k, 2.5M",
    },
    {
      key: "offset", label: "DC offset (added to the wave)", unit, visible: isWave,
      value: wasWave ? siText(comp.offset) : "0",
    },
  ];
}

function waveSummary(unit) {
  return (v) => {
    if (v.wave === 0 || !(v.frequency > 0) || !Number.isFinite(v.value) || !Number.isFinite(v.offset)) return null;
    const a = Math.abs(v.value);
    return `One cycle every ${engShort(1 / v.frequency, "s")} · goes from ${engTrim(v.offset - a, unit)} to ${engTrim(v.offset + a, unit)}`;
  };
}

function applyWave(comp, vals) {
  comp.waveform = WAVEFORMS[vals.wave];
  comp.value = vals.value;
  const dc = comp.waveform === "DC";
  comp.frequency = dc ? 0 : vals.frequency;
  comp.offset = dc ? 0 : vals.offset;
}

// label on the circuit: the DC value, or the peak and frequency (and offset) of a wave
function waveLabel(c, unit) {
  if (c.waveform === "DC") return formatValue(c.value, 1) + unit;
  let s = formatValue(c.value, 1) + unit + "pk " + formatValue(c.frequency, 1) + "Hz";
  if (c.offset !== 0) s += "\n" + (c.offset > 0 ? "+" : "") + formatValue(c.offset, 1) + unit + " offset";
  return s;
}

function waveValueText(c, unit) {
  if (c.waveform === "DC") return eng(c.value, unit) + " DC";
  return `${c.waveform.replace(" (AC)", "")} ${eng(c.value, unit)} ${eng(c.frequency, "Hz")}`;
}

// the wave drawn inside a source's circle, kept upright
function drawWave(c, s) {
  push();
  rotate(radians(-c.rotation));
  scale(s || 1);
  beginShape();
  for (const [px, py] of waveGlyph(c.waveform)) vertex(px, py);
  endShape();
  pop();
}

// ----- shared by parts with one value (and maybe a starting value) -----

function valueFields(comp, quantity, unit, examples, start) {
  const fields = [{ key: "value", label: quantity, unit, value: comp ? siText(comp.value) : "", check: positive, example: examples }];
  if (start) {
    fields.push({ key: "start", label: start.label, unit: start.unit, value: comp ? siText(comp.startingValue) : "0", example: "Usually 0" });
  }
  return fields;
}

function applyValue(comp, vals) {
  comp.value = vals.value;
  comp.startingValue = Number.isFinite(vals.start) ? vals.start : 0;
}

const TWO_PINS = [[50, 0], [-50, 0]];
const TWO_PIN_READOUT = { v: [0, 1], i: 0, iTo: 1 };

// ----- diodes -----

// anode (pin 0) on the left, cathode on the right, so it points right
const DIODE_PINS = [[-50, 0], [50, 0]];
const DIODE_KINDS = ["Standard", "Schottky", "Zener"];
const DIODE_NOTE = "anode minus cathode; current from anode to cathode";
// forward voltage at 10 mA and ideality factor of each kind (Elements.js DiodeElement)
const DIODE_MODELS = {
  Standard: { vf: 0.7, n: 1.8 },
  Schottky: { vf: 0.3, n: 1.05 },
  Zener: { vf: 0.7, n: 1.8 },
};
function diodeModel(p) {
  const m = { ...DIODE_MODELS[p.kind] };
  if (p.kind === "Zener") m.bv = p.breakdown;
  return m;
}
const LED_COLORS = ["Red", "Yellow", "Green", "Blue", "White"];
const LED_MODELS = {
  Red: { vf: 1.8, n: 2, rgb: [235, 40, 30] },
  Yellow: { vf: 2.0, n: 2, rgb: [245, 200, 20] },
  Green: { vf: 2.1, n: 2, rgb: [40, 200, 60] },
  Blue: { vf: 3.0, n: 2, rgb: [40, 110, 255] },
  White: { vf: 3.0, n: 2, rgb: [255, 250, 225] },
};

// triangle pointing right at the bar
function drawDiode() {
  line(-50, 0, -12, 0);
  line(12, 0, 50, 0);
  triangle(-12, -12, -12, 12, 12, 0);
  line(12, -12, 12, 12);
}

// is a switch closed at the time the circuit is showing (the results' time, or the start)
function switchShownClosed(c) {
  const t = results && results.active && results.transient ? results.t : 0;
  return switchClosedAt(c.params.mode, c.params.time, t);
}

const SWITCH_MODES = ["Closed", "Open", "Closes", "Opens"];
const SWITCH_MODE_NAMES = ["Closed", "Open", "Closes at…", "Opens at…"];

//----------------------------------------------------------------------------------------------------

const PARTS = {
  Source: {
    name: "Source", short: "Source", noun: "source", sub: "Voltage: DC, sine, square and more", prefix: "V", unit: "V",
    pins: TWO_PINS,
    box: [40, 25],
    wave: true,
    // voltage is + side minus - side, and positive current flows out of the + side
    readout: { v: [1, 0], i: 0, iTo: 1 },
    delivers: true,
    fields: (c) => waveFields(c, "V", "voltage", "Examples: 5, 12, -3.3, 500m"),
    focus: (c) => (c ? 1 : 0), // a new source starts by picking its type
    summary: waveSummary("V"),
    apply: applyWave,
    label: (c) => waveLabel(c, "V"),
    longLabel: (c) => c.waveform !== "DC",
    valueText: (c) => waveValueText(c, "V"),
    element: (c, nets) => new VoltageSourceElement(c, nets, {
      waveform: c.waveform, value: c.value, frequency: c.frequency, offset: c.offset,
    }),
    draw(c) {
      if (c.waveform === "DC") {
        // battery symbol
        line(-50, 0, -5, 0);
        line(50, 0, 5, 0);
        line(-5, -30, -5, 30);
        line(5, -20, 5, 20);
      } else {
        // circle with the shape of the wave inside
        line(-50, 0, -25, 0);
        line(50, 0, 25, 0);
        circle(0, 0, 50);
        drawWave(c);
      }
      // plus sign on the node2 side
      line(-20, -25, -10, -25);
      line(-15, -20, -15, -30);
    },
  },

  Resistor: {
    name: "Resistor", short: "Resistor", noun: "resistor", sub: "Resistance in Ω", prefix: "R", unit: "Ω",
    pins: TWO_PINS,
    box: [40, 25],
    readout: TWO_PIN_READOUT,
    fields: (c) => valueFields(c, "Resistance", "Ω", "Examples: 100, 4.7k, 1M"),
    apply: applyValue,
    element: (c, nets) => new ResistorElement(c, nets, c.value),
    draw() {
      const h = 12;
      line(-50, 0, -24, 0);
      line(50, 0, 24, 0);
      for (let i = -24; i < 24; i += 12) {
        line(i, 0, i + 3, h);
        line(i + 9, -h, i + 3, h);
        line(i + 9, -h, i + 12, 0);
      }
    },
  },

  Capacitor: {
    name: "Capacitor", short: "Capacitor", noun: "capacitor", sub: "Capacitance in F, starting voltage", prefix: "C", unit: "F",
    pins: TWO_PINS,
    box: [40, 25],
    readout: TWO_PIN_READOUT,
    reactive: true,
    fields: (c) => valueFields(c, "Capacitance", "F", "Examples: 10u, 100n, 2.2m", { label: "Starting voltage", unit: "V" }),
    apply: applyValue,
    element: (c, nets) => new CapacitorElement(c, nets, c.value, c.startingValue),
    draw() {
      line(-50, 0, -5, 0);
      line(50, 0, 5, 0);
      line(-5, -20, -5, 20);
      line(5, -20, 5, 20);
    },
  },

  Inductor: {
    name: "Inductor", short: "Inductor", noun: "inductor", sub: "Inductance in H, starting current", prefix: "L", unit: "H",
    pins: TWO_PINS,
    box: [40, 25],
    readout: TWO_PIN_READOUT,
    reactive: true,
    fields: (c) => valueFields(c, "Inductance", "H", "Examples: 1m, 10u, 2.5", { label: "Starting current", unit: "A" }),
    apply: applyValue,
    element: (c, nets) => new InductorElement(c, nets, c.value, c.startingValue),
    draw() {
      line(-50, 0, -30, 0);
      line(50, 0, 30, 0);
      for (let i = -30; i < 30; i += 15) {
        arc(-i - 7.5, 0, 15, 30, 0, PI);
      }
    },
  },

  Ground: {
    name: "Ground", short: "Ground", noun: "ground", sub: "Sets which net is 0 V", unit: "",
    pins: [[0, -20]],
    box: [16, 22],
    noValues: true,
    draw() {
      line(0, -20, 0, 0);
      line(-15, 0, 15, 0);
      line(-9, 6, 9, 6);
      line(-3, 12, 3, 12);
    },
  },

  CurrentSource: {
    name: "Current source", short: "Current src", noun: "current source", sub: "Current: DC, sine, square and more",
    prefix: "I", unit: "A",
    pins: TWO_PINS,
    box: [40, 28],
    wave: true,
    // voltage is the out side (pin 1) minus the in side, current flows out at pin 1 (where the arrow points)
    readout: { v: [1, 0], i: 0, iTo: 1 },
    note: "arrow end minus the other end; current out of the arrow end",
    delivers: true,
    fields: (c) => waveFields(c, "A", "current", "Examples: 10m, 1, -500u"),
    focus: (c) => (c ? 1 : 0),
    summary: waveSummary("A"),
    apply: applyWave,
    label: (c) => waveLabel(c, "A"),
    longLabel: (c) => c.waveform !== "DC",
    valueText: (c) => waveValueText(c, "A"),
    element: (c, nets) => new CurrentSourceElement(c, nets, {
      waveform: c.waveform, value: c.value, frequency: c.frequency, offset: c.offset,
    }),
    draw(c) {
      line(-50, 0, -25, 0);
      line(50, 0, 25, 0);
      circle(0, 0, 50);
      // arrow toward pin 1 (the way the current goes)
      const y = c.waveform === "DC" ? 0 : 6;
      line(13, y, -13, y);
      line(-13, y, -5, y - 6);
      line(-13, y, -5, y + 6);
      if (c.waveform !== "DC") {
        push();
        translate(0, -9);
        drawWave(c, 0.5);
        pop();
      }
    },
  },

  Switch: {
    name: "Switch", short: "Switch", noun: "switch", sub: "Open or closed, or flips at a time", prefix: "S", unit: "",
    pins: TWO_PINS,
    box: [40, 25],
    readout: TWO_PIN_READOUT,
    defaults: { mode: "Closed", time: 0 },
    fields(c) {
      const timed = (d) => d.choice("mode") >= 2;
      const p = c ? c.params : this.defaults;
      return [
        { key: "mode", kind: "choice", label: "Switch", options: SWITCH_MODE_NAMES, choice: Math.max(0, SWITCH_MODES.indexOf(p.mode)) },
        {
          key: "time", label: "When", unit: "s", visible: timed, value: siText(p.time),
          check: (v) => (v >= 0 ? null : "Can't be before the start"), example: "Time from the start of the simulation, e.g. 1m",
        },
      ];
    },
    apply(c, vals) {
      c.params.mode = SWITCH_MODES[vals.mode];
      c.params.time = c.params.mode === "Closes" || c.params.mode === "Opens" ? vals.time : 0;
    },
    label(c) {
      const p = c.params;
      if (p.mode === "Closes" || p.mode === "Opens") return `${p.mode === "Closes" ? "closes" : "opens"} at ${formatValue(p.time, 1)}s`;
      return p.mode.toLowerCase();
    },
    valueText(c) {
      const p = c.params;
      if (p.mode === "Closes" || p.mode === "Opens") return `${p.mode.toLowerCase()} at ${eng(p.time, "s")}`;
      return p.mode.toLowerCase();
    },
    element: (c, nets) => new SwitchElement(c, nets, c.params.mode, c.params.time),
    draw(c) {
      line(-50, 0, -20, 0);
      line(50, 0, 20, 0);
      circle(-20, 0, 6);
      circle(20, 0, 6);
      if (switchShownClosed(c)) line(-18, -2, 20, -4);
      else line(-18, -2, 14, -20);
    },
  },

  Potentiometer: {
    name: "Potentiometer", short: "Pot", noun: "potentiometer", sub: "Resistor with a wiper (3 pins)", prefix: "RV", unit: "Ω",
    pins: [[50, 0], [-50, 0], [0, 40]],
    box: [40, 35],
    labelAt: [0, -30], // above it: the wiper is below
    tagGap: 60,
    readout: { v: [0, 1], i: 0, iTo: 1, extras: [{ label: "Wiper voltage", v: [2, 1] }, { label: "Wiper current", i: 2 }] },
    defaults: { position: 0.5 },
    fields(c) {
      return [
        ...valueFields(c, "Resistance (end to end)", "Ω", "Examples: 10k, 100k, 1M"),
        {
          key: "position", label: "Wiper position", unit: "%", value: String(Math.round((c ? c.params.position : 0.5) * 1000) / 10),
          check: (v) => (v >= 0 && v <= 100 ? null : "Between 0 and 100"), example: "The wiper's arrow on the symbol moves to show it",
        },
      ];
    },
    apply(c, vals) {
      c.value = vals.value;
      c.params.position = vals.position / 100;
    },
    label: (c) => `${formatValue(c.value, 1)}Ω ${Math.round(c.params.position * 100)}%`,
    valueText: (c) => `${eng(c.value, "Ω")} at ${Math.round(c.params.position * 100)}%`,
    element: (c, nets) => new PotentiometerElement(c, nets, c.value, c.params.position),
    draw(c) {
      PARTS.Resistor.draw();
      // wiper: from its pin up to an arrow touching the resistor where it is set
      const x = -24 + 48 * c.params.position;
      line(0, 40, 0, 30);
      line(0, 30, x, 30);
      line(x, 30, x, 15);
      line(x, 15, x - 4, 22);
      line(x, 15, x + 4, 22);
    },
  },

  Diode: {
    name: "Diode", short: "Diode", noun: "diode", sub: "Standard, Schottky or Zener", prefix: "D", unit: "V",
    pins: DIODE_PINS,
    box: [40, 20],
    // voltage from anode to cathode, current through it from anode to cathode
    readout: TWO_PIN_READOUT,
    note: DIODE_NOTE,
    defaults: { kind: "Standard", breakdown: 5.1 },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [
        { key: "kind", kind: "choice", label: "Kind", options: DIODE_KINDS, choice: Math.max(0, DIODE_KINDS.indexOf(p.kind)) },
        {
          key: "breakdown", label: "Zener voltage", unit: "V", visible: (d) => DIODE_KINDS[d.choice("kind")] === "Zener",
          value: siText(p.breakdown), check: positive, example: "Conducts backward past this, e.g. 3.3, 5.1, 12",
        },
      ];
    },
    apply(c, vals) {
      c.params.kind = DIODE_KINDS[vals.kind];
      if (c.params.kind === "Zener") c.params.breakdown = vals.breakdown;
    },
    label: (c) => (c.params.kind === "Zener" ? `${formatValue(c.params.breakdown, 1)}V zener` : c.params.kind.toLowerCase()),
    valueText: (c) => (c.params.kind === "Zener" ? `zener, ${eng(c.params.breakdown, "V")}` : c.params.kind.toLowerCase()),
    element: (c, nets) => new DiodeElement(c, nets, diodeModel(c.params)),
    draw(c) {
      drawDiode();
      if (c.params.kind === "Zener") {
        line(12, -12, 6, -16);
        line(12, 12, 18, 16);
      } else if (c.params.kind === "Schottky") {
        line(12, -12, 18, -12);
        line(18, -12, 18, -7);
        line(12, 12, 6, 12);
        line(6, 12, 6, 7);
      }
    },
  },

  LED: {
    name: "LED", short: "LED", noun: "LED", sub: "Lights up with its current", prefix: "D", unit: "V",
    pins: DIODE_PINS,
    box: [40, 24],
    readout: TWO_PIN_READOUT,
    note: DIODE_NOTE,
    defaults: { color: "Red" },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [{ key: "color", kind: "choice", label: "Colour", options: LED_COLORS, choice: Math.max(0, LED_COLORS.indexOf(p.color)) }];
    },
    apply(c, vals) {
      c.params.color = LED_COLORS[vals.color];
    },
    label: (c) => c.params.color.toLowerCase(),
    valueText: (c) => `${c.params.color.toLowerCase()}, about ${LED_MODELS[c.params.color].vf} V`,
    element: (c, nets) => new DiodeElement(c, nets, LED_MODELS[c.params.color]),
    // (draw below)
    draw(c) {
      // glows with its current at the results' time cursor (full at 20 mA)
      const i = typeof results !== "undefined" ? results.currentOf(c) : null;
      if (i !== null && i > 1e-5) {
        const [r, g, b] = LED_MODELS[c.params.color].rgb;
        const a = Math.min(1, i / 0.02);
        push();
        noStroke();
        fill(r, g, b, 70 * a);
        circle(0, 0, 50);
        fill(r, g, b, 60 + 195 * a);
        triangle(-12, -12, -12, 12, 12, 0);
        pop();
      }
      drawDiode();
      // two arrows pointing out
      for (const x of [-4, 6]) {
        line(x, -16, x + 8, -26);
        line(x + 8, -26, x + 2, -25);
        line(x + 8, -26, x + 7, -20);
      }
    },
  },

  Transformer: {
    name: "Transformer", short: "Transformer", noun: "transformer", sub: "Two coils on one core (4 pins)", prefix: "T", unit: "H",
    pins: [[-50, -30], [-50, 30], [50, -30], [50, 30]], // primary (dot first), secondary (dot first)
    box: [40, 40],
    labelAt: [0, -50],
    tagGap: 65,
    readout: {
      v: [0, 1], i: 0, iTo: 1,
      extras: [{ label: "Secondary voltage", v: [2, 3] }, { label: "Secondary current", i: 2 }],
    },
    note: "primary, dot side minus the other; current in at the dot",
    reactive: true,
    defaults: { ratio: 1, coupling: 0.99 },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [
        ...valueFields(c, "Primary inductance", "H", "Examples: 10m, 100m, 1"),
        {
          key: "ratio", label: "Turns ratio (secondary per primary)", unit: "", value: siText(p.ratio), check: positive,
          example: "2 doubles the voltage, 0.1 steps it down 10 times",
        },
        {
          key: "coupling", label: "Coupling", unit: "", value: siText(p.coupling),
          check: (v) => (v > 0 && v <= 1 ? null : "More than 0, up to 1"), example: "1 is perfect; real ones are about 0.95 to 0.999",
        },
      ];
    },
    apply(c, vals) {
      c.value = vals.value;
      c.params.ratio = vals.ratio;
      c.params.coupling = vals.coupling;
    },
    label: (c) => `1:${siText(c.params.ratio)} ${formatValue(c.value, 1)}H`,
    valueText: (c) => `1:${siText(c.params.ratio)}, ${eng(c.value, "H")}, k ${siText(c.params.coupling)}`,
    element: (c, nets) => new TransformerElement(c, nets, { inductance: c.value, ...c.params }),
    draw() {
      // leads, two coils facing each other, and the core between them
      line(-50, -30, -20, -30);
      line(-50, 30, -20, 30);
      line(50, -30, 20, -30);
      line(50, 30, 20, 30);
      for (let y = -30; y < 30; y += 15) {
        arc(-20, y + 7.5, 15, 15, -HALF_PI, HALF_PI);
        arc(20, y + 7.5, 15, 15, HALF_PI, PI + HALF_PI);
      }
      line(-4, -32, -4, 32);
      line(4, -32, 4, 32);
      // dots at the start of each coil
      push();
      fill(0);
      noStroke();
      circle(-20, -38, 5);
      circle(20, -38, 5);
      pop();
    },
  },

  BJT: {
    name: "Transistor (BJT)", short: "BJT", noun: "transistor", sub: "NPN or PNP bipolar transistor", prefix: "Q", unit: "",
    pins: [[20, -50], [-50, 0], [20, 50]], // collector, base, emitter
    box: [40, 45],
    labelAt: [82, 0],
    tagGap: 70,
    readout: { v: [0, 2], i: 0, iTo: 2, extras: [{ label: "Base-emitter voltage", v: [1, 2] }, { label: "Base current", i: 1 }] },
    note: "collector minus emitter; current in at the collector",
    defaults: { kind: "NPN", beta: 100 },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [
        { key: "kind", kind: "choice", label: "Kind", options: BJT_KINDS, choice: Math.max(0, BJT_KINDS.indexOf(p.kind)) },
        { key: "beta", label: "Current gain (beta)", unit: "", value: siText(p.beta), check: positive, example: "Collector current per base current, e.g. 100" },
      ];
    },
    apply(c, vals) {
      c.params.kind = BJT_KINDS[vals.kind];
      c.params.beta = vals.beta;
    },
    label: (c) => `${c.params.kind} β${siText(c.params.beta)}`,
    longLabel: () => false,
    valueText: (c) => `${c.params.kind}, beta ${siText(c.params.beta)}`,
    element: (c, nets) => new BjtElement(c, nets, { pnp: c.params.kind === "PNP", beta: c.params.beta }),
    draw(c) {
      circle(5, 0, 66);
      line(-50, 0, -10, 0);
      line(-10, -22, -10, 22);
      line(-10, -10, 20, -28);
      line(20, -28, 20, -50);
      line(-10, 10, 20, 28);
      line(20, 28, 20, 50);
      // arrow on the emitter: out for NPN, in for PNP
      if (c.params.kind === "PNP") arrowHead(20, 28, -4, 13.6);
      else arrowHead(-10, 10, 17, 26.2);
    },
  },

  MOSFET: {
    name: "Transistor (MOSFET)", short: "MOSFET", noun: "MOSFET", sub: "N or P channel field effect transistor", prefix: "Q", unit: "",
    pins: [[20, -50], [-50, 0], [20, 50]], // drain, gate, source
    box: [40, 45],
    labelAt: [82, 0],
    tagGap: 70,
    readout: { v: [0, 2], i: 0, iTo: 2, extras: [{ label: "Gate-source voltage", v: [1, 2] }] },
    note: "drain minus source; current in at the drain",
    defaults: { kind: "N-channel", vth: 2, k: 0.2 },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [
        { key: "kind", kind: "choice", label: "Kind", options: MOS_KINDS, choice: Math.max(0, MOS_KINDS.indexOf(p.kind)) },
        { key: "vth", label: "Threshold voltage (size)", unit: "V", value: siText(p.vth), check: positive, example: "Gate to source voltage where it starts to conduct" },
        { key: "k", label: "Gain k", unit: "A/V²", value: siText(p.k), check: positive, example: "Fully on, it carries k/2 (Vgs - threshold)²" },
      ];
    },
    apply(c, vals) {
      c.params.kind = MOS_KINDS[vals.kind];
      c.params.vth = vals.vth;
      c.params.k = vals.k;
    },
    label: (c) => `${c.params.kind === "P-channel" ? "P" : "N"} ${formatValue(c.params.vth, 1)}V`,
    valueText: (c) => `${c.params.kind}, ${eng(c.params.vth, "V")}, k ${siText(c.params.k)}`,
    element: (c, nets) => new MosfetElement(c, nets, { pChannel: c.params.kind === "P-channel", vth: c.params.vth, k: c.params.k }),
    draw(c) {
      line(-50, 0, -16, 0);
      line(-16, -20, -16, 20); // gate
      line(-8, -24, -8, -12); // channel, in three pieces (enhancement)
      line(-8, -6, -8, 6);
      line(-8, 12, -8, 24);
      line(-8, -18, 20, -18);
      line(20, -18, 20, -50);
      line(-8, 18, 20, 18);
      line(20, 18, 20, 50);
      line(-8, 0, 20, 0); // body, tied to the source
      line(20, 0, 20, 18);
      // arrow on the body: in for N, out for P
      if (c.params.kind === "P-channel") arrowHead(-4, 0, 14, 0);
      else arrowHead(14, 0, -6, 0);
    },
  },

  OpAmp: {
    name: "Op-amp", short: "Op-amp", noun: "op-amp", sub: "Amplifier with - and + inputs", prefix: "U", unit: "V",
    pins: [[-50, -20], [-50, 20], [50, 0]], // - input, + input, output
    box: [40, 36],
    labelAt: [0, -48],
    tagGap: 60,
    // output voltage (from ground) and the current the output pushes out
    readout: { v: [2, -1], i: 2, iTo: -1, extras: [{ label: "Input difference", v: [1, 0] }] },
    note: "output from ground; current into the output (< 0 flows out)",
    delivers: true, // its power comes from its supplies
    defaults: { high: 15, low: -15, gain: 1e5 },
    fields(c) {
      const p = c ? c.params : this.defaults;
      return [
        { key: "high", label: "Positive supply", unit: "V", value: siText(p.high), example: "The output can't go above this" },
        {
          key: "low", label: "Negative supply", unit: "V", value: siText(p.low), example: "0 for a single supply",
          check: (v, vals) => (v < vals.high ? null : "Must be below the positive supply"),
        },
        { key: "gain", label: "Open-loop gain", unit: "", value: siText(p.gain), check: positive, example: "Usually 100k or more" },
      ];
    },
    apply(c, vals) {
      c.params.high = vals.high;
      c.params.low = vals.low;
      c.params.gain = vals.gain;
    },
    label: (c) => supplyText(c.params),
    valueText: (c) => `${supplyText(c.params)}, gain ${siText(c.params.gain)}`,
    element: (c, nets) => new OpAmpElement(c, nets, c.params),
    draw() {
      triangle(-30, -36, -30, 36, 34, 0);
      line(-50, -20, -30, -20);
      line(-50, 20, -30, 20);
      line(34, 0, 50, 0);
      // - and + by the inputs
      line(-25, -20, -17, -20);
      line(-25, 20, -17, 20);
      line(-21, 16, -21, 24);
    },
  },
};

const BJT_KINDS = ["NPN", "PNP"];
const MOS_KINDS = ["N-channel", "P-channel"];

// filled arrow head at (x2, y2), pointing away from (x1, y1)
function arrowHead(x1, y1, x2, y2) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  push();
  fill(0);
  triangle(x2, y2, x2 - 9 * Math.cos(a - 0.4), y2 - 9 * Math.sin(a - 0.4), x2 - 9 * Math.cos(a + 0.4), y2 - 9 * Math.sin(a + 0.4));
  pop();
}

// "±15V", or "0V to 5V" for supplies that aren't balanced
function supplyText(p) {
  return p.high === -p.low ? `±${formatValue(p.high, 1)}V` : `${formatValue(p.low, 1)}V to ${formatValue(p.high, 1)}V`;
}

// the parts that get an add button, in order (keys 1 to 9 for the first nine)
const COMPONENT_TYPES = ["Source", "Resistor", "Capacitor", "Inductor", "Ground", "CurrentSource", "Switch", "Potentiometer", "Diode", "LED", "OpAmp", "Transformer", "BJT", "MOSFET"];

// units of the parts' values (for labels and dialogs)
const UNITS = {};
for (const type in PARTS) UNITS[type] = PARTS[type].unit;

// the element for a drawn component whose pins are on the given nets (null if it isn't simulated)
function makeElement(comp, nets) {
  const def = PARTS[comp.type];
  return def && def.element ? def.element(comp, nets) : null;
}

// position of pin offset [px, py] for a part at (x, y) turned by rotation degrees (a multiple of 90)
function rotatePin(px, py, x, y, rotation) {
  const r = ((rotation % 360) + 360) % 360;
  if (r === 90) return { x: x - py, y: y + px };
  if (r === 180) return { x: x - px, y: y - py };
  if (r === 270) return { x: x + py, y: y - px };
  return { x: x + px, y: y + py };
}
