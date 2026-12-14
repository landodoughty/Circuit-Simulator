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
//   readout         the voltage (from pin v[0] to pin v[1]) and current (into pin i, flowing on to pin
//                   iTo) that the results show for it, and extras: more rows for its hover card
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
};

// the parts that get an add button, in order (keys 1 to 9 for the first nine)
const COMPONENT_TYPES = ["Source", "Resistor", "Capacitor", "Inductor", "Ground", "CurrentSource", "Switch", "Potentiometer"];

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
