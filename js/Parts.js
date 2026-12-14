// Everything about each kind of part in one place: its pins, size, symbol, names, the element it
// becomes in the simulation (Elements.js) and which of its values the results show.
//
// Positions are in circuit units around the part's center, for a part that isn't rotated
// (the grid is 10 units; pins must land on grid points). Pin 0 is the part's "first node".
//
//   name, noun      shown on buttons, cards and dialogs
//   sub             what the add button says under the name
//   prefix          designator letter(s): R1, C2, V1...
//   unit            unit of its value
//   pins            [x, y] of each pin
//   box             [half width, half height] of the area that picks it up
//   draw(c)         the symbol, drawn around (0, 0) in the part's rotated frame
//   element(c, nets) its element for the simulation (null if it isn't simulated)
//   readout         the voltage (from pin v[0] to pin v[1]) and current (into pin i, flowing on
//                   to pin iTo) that the results show for it
//   delivers        true for sources: their power is delivered, not absorbed

const PARTS = {
  Source: {
    name: "Source", noun: "source", sub: "DC, sine, square and more", prefix: "V", unit: "V",
    pins: [[50, 0], [-50, 0]],
    box: [40, 25],
    // voltage is + side minus - side, and positive current flows out of the + side
    readout: { v: [1, 0], i: 0, iTo: 1 },
    delivers: true,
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
        // circle with the shape of the wave inside (kept upright)
        line(-50, 0, -25, 0);
        line(50, 0, 25, 0);
        circle(0, 0, 50);
        push();
        rotate(radians(-c.rotation));
        beginShape();
        for (const [px, py] of waveGlyph(c.waveform)) vertex(px, py);
        endShape();
        pop();
      }
      // plus sign on the node2 side
      line(-20, -25, -10, -25);
      line(-15, -20, -15, -30);
    },
  },

  Resistor: {
    name: "Resistor", noun: "resistor", sub: "resistance in Ω", prefix: "R", unit: "Ω",
    pins: [[50, 0], [-50, 0]],
    box: [40, 25],
    readout: { v: [0, 1], i: 0, iTo: 1 },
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
    name: "Capacitor", noun: "capacitor", sub: "capacitance in F, starting V", prefix: "C", unit: "F",
    pins: [[50, 0], [-50, 0]],
    box: [40, 25],
    readout: { v: [0, 1], i: 0, iTo: 1 },
    element: (c, nets) => new CapacitorElement(c, nets, c.value, c.startingValue),
    draw() {
      line(-50, 0, -5, 0);
      line(50, 0, 5, 0);
      line(-5, -20, -5, 20);
      line(5, -20, 5, 20);
    },
  },

  Inductor: {
    name: "Inductor", noun: "inductor", sub: "inductance in H, starting A", prefix: "L", unit: "H",
    pins: [[50, 0], [-50, 0]],
    box: [40, 25],
    readout: { v: [0, 1], i: 0, iTo: 1 },
    element: (c, nets) => new InductorElement(c, nets, c.value, c.startingValue),
    draw() {
      line(-50, 0, -30, 0);
      line(50, 0, 30, 0);
      for (let i = -30; i < 30; i += 15) {
        arc(-i - 7.5, 0, 15, 30, 0, PI);
      }
    },
  },
};

// the parts that get an add button, in order (keys 1, 2, 3...)
const COMPONENT_TYPES = ["Source", "Resistor", "Capacitor", "Inductor"];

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
