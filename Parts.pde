//Everything about each kind of part in one place: its pins, size, symbol, names, the element it
//becomes in the simulation (Elements.pde) and which of its values the results show.
//
//Positions are in circuit units around the part's center, for a part that isn't rotated
//(the grid is 10 units; pins must land on grid points). Pin 0 is the part's "first node".

class PartDef {
  String name;//shown on buttons, cards and dialogs
  String noun;
  String sub;//what the add button says under the name
  String prefix;//designator letter(s): R1, C2, V1...
  String unit;//unit of its value
  int[][] pins;//x, y of each pin
  int[] box;//half width and half height of the area that picks it up
  //the voltage (from pin readV[0] to pin readV[1]) and current (into pin readI, flowing on to pin readITo)
  //that the results show for it
  int[] readV = {0, 1};
  int readI = 0;
  int readITo = 1;
  boolean delivers = false;//sources: their power is delivered, not absorbed
  boolean noValues = false;//nothing to type in when adding it

  PartDef(String name, String noun, String sub, String prefix, String unit, int[][] pins, int[] box) {
    this.name = name;
    this.noun = noun;
    this.sub = sub;
    this.prefix = prefix;
    this.unit = unit;
    this.pins = pins;
    this.box = box;
  }
}

//the parts that get an add button, in order (keys 1, 2, 3...)
String[] PART_TYPES = {"Source", "Resistor", "Capacitor", "Inductor"};

HashMap<String, PartDef> PARTS = makeParts();

HashMap<String, PartDef> makeParts() {
  HashMap<String, PartDef> m = new HashMap<String, PartDef>();
  int[][] twoPins = {{50, 0}, {-50, 0}};
  int[] twoBox = {40, 25};

  PartDef d = new PartDef("Source", "source", "DC, sine, square and more", "V", "V", twoPins, twoBox);
  //voltage is + side minus - side, and positive current flows out of the + side
  d.readV = new int[] {1, 0};
  d.delivers = true;
  m.put("Source", d);
  m.put("Resistor", new PartDef("Resistor", "resistor", "resistance in ohms", "R", "Ω", twoPins, twoBox));
  m.put("Capacitor", new PartDef("Capacitor", "capacitor", "capacitance in F, starting V", "C", "F", twoPins, twoBox));
  m.put("Inductor", new PartDef("Inductor", "inductor", "inductance in H, starting A", "L", "H", twoPins, twoBox));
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
    int h = 12;
    line(-50, 0, -24, 0);
    line(50, 0, 24, 0);
    for (int i = -24; i < 24; i += 12) {
      line(i, 0, i + 3, h);
      line(i + 9, -h, i + 3, h);
      line(i + 9, -h, i + 12, 0);
    }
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
