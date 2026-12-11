// main classes for creating a circuit

const gridSize = 10;

// display toggles
let showGrid = true;
let showJunction = true;
let showLabel = true;
let showCrosshair = false;

// components that can be drawn but not simulated (add them to COMPONENT_TYPES to get a button)
const UNVALUED_TYPES = ["Diode", "Switch", "Voltmeter", "Ammeter"];
const COMPONENT_TYPES = ["Battery", "Resistor", "Capacitor", "Inductor"];
const UNITS = { Battery: "V", Resistor: "Ω", Capacitor: "F", Inductor: "H" };
const START_UNITS = { Capacitor: "V", Inductor: "A" };

// snap a coordinate to the grid
function snap(v) {
  return Math.round(v / gridSize) * gridSize;
}

function nodeKey(x, y) {
  return x + "," + y;
}

// mouse position in circuit coordinates (accounts for panning)
function worldMouseX() {
  return mouseX - accumX;
}
function worldMouseY() {
  return mouseY - accumY;
}

// convert value to readable engineering notation
function formatValue(val, decimals) {
  const prefixes = ["p", "n", "u", "m", "", "k", "M", "G"];
  const scales = [1e-12, 1e-9, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9];
  for (let i = 0; i < scales.length; i++) {
    if (Math.abs(val) >= scales[i] && (i === scales.length - 1 || Math.abs(val) < scales[i + 1])) {
      return (val / scales[i]).toFixed(decimals) + prefixes[i];
    }
  }
  return Number(val).toFixed(decimals);
}

class Circuit {
  constructor() {
    this.curves = [];
    this.components = [];
    this.nodes = new Map(); // keyed by grid position
    this.currentCurve = null;
    this.placing = null; // component currently following the mouse

    this.buttons = COMPONENT_TYPES.map((label) => new Button(label));
    this.toggleButtons = [
      new Button("Show/Hide Grid", () => (showGrid = !showGrid)),
      new Button("Show/Hide Nodes", () => (showJunction = !showJunction)),
      new Button("Show/Hide Labels", () => (showLabel = !showLabel)),
      new Button("Show/Hide Crosshair", () => (showCrosshair = !showCrosshair)),
    ];
    this.layout();
  }

  // position buttons (called again when the window is resized)
  layout() {
    this.buttons.forEach((b, i) => b.setRect(55, 35 + 70 * i, 100, 60));
    this.toggleButtons.forEach((b, i) => b.setRect(width - 85, 35 + 70 * i, 160, 60));
  }

  update() {
    if (this.placing) this.placing.followMouse();
  }

  handleMousePressed() {
    // toggle buttons
    if (mouseButton === LEFT) {
      for (const b of this.toggleButtons) {
        if (b.contains(mouseX, mouseY)) {
          b.action();
          return;
        }
      }
    }

    // place the component being moved
    if (this.placing) {
      this.placing.place();
      this.placing = null;
      return;
    }

    // component buttons
    if (mouseButton === LEFT) {
      for (const b of this.buttons) {
        if (b.contains(mouseX, mouseY)) {
          this.startComponent(b.label);
          return;
        }
      }
    }

    const wx = worldMouseX();
    const wy = worldMouseY();

    if (mouseButton === LEFT) {
      const cc = this.currentCurve;
      if (cc && cc.active) {
        // currently drawing a connection
        const gridX = snap(wx);
        const gridY = snap(wy);

        // if current point hasn't been added then add
        if (!cc.points.some((p) => p.x === gridX && p.y === gridY)) {
          cc.addPoint(wx, wy);
        }

        // if you clicked on a node that isn't where you started, end the connection there
        const node = this.nodes.get(nodeKey(gridX, gridY));
        if (node && node !== cc.start) {
          cc.addPoint(wx, wy);
          cc.active = false;
          cc.end = node;
          node.numConnections += 1;
        }
      } else {
        // start a new connection
        const curve = new Curve(gridSize);
        this.curves.push(curve);
        this.currentCurve = curve;
        curve.start = this.addNode(wx, wy);
        curve.addPoint(wx, wy);
        curve.addPoint(wx, wy);
      }
    } else if (mouseButton === RIGHT) {
      // create a permanent node
      const n = this.addNode(wx, wy);
      n.permanent = true;
      n.numConnections -= 1;
    }
  }

  // ask for the component's value(s), then let the user place it
  startComponent(type) {
    const begin = (value, startingValue) => {
      const comp = new Component(type, value, startingValue);
      this.components.push(comp);
      this.placing = comp;
      comp.followMouse();
    };
    if (UNVALUED_TYPES.includes(type)) {
      begin(0, 0);
      return;
    }
    askNumber(`Type ${type} Value`, UNITS[type] || "", (value) => {
      if (type === "Capacitor" || type === "Inductor") {
        const prompt = type === "Capacitor" ? "Type Starting Voltage" : "Type Starting Current";
        askNumber(prompt, START_UNITS[type], (start) => begin(value, start));
      } else {
        begin(value, 0);
      }
    });
  }

  rotatePlacing() {
    if (this.placing) this.placing.rotation += 90;
  }

  handleEscape() {
    // delete component being placed
    if (this.placing) {
      this.components.splice(this.components.indexOf(this.placing), 1);
      this.placing = null;
      return;
    }
    // remove the connection being drawn
    if (this.currentCurve && this.currentCurve.active) {
      this.cancelCurrentCurve();
    }
  }

  // end the connection being drawn at its last point
  handleEnter() {
    const cc = this.currentCurve;
    if (!cc || !cc.active || cc.end) return;
    if (cc.points.length > 2) {
      cc.active = false;
      const last = cc.points[cc.points.length - 1];
      cc.end = this.addNode(last.x, last.y);
    } else {
      // curve is no points other than the start: delete it
      this.cancelCurrentCurve();
    }
  }

  cancelCurrentCurve() {
    const cc = this.currentCurve;
    cc.start.numConnections--;
    this.curves.splice(this.curves.indexOf(cc), 1);
    const k = nodeKey(cc.start.x, cc.start.y);
    const n = this.nodes.get(k);
    if (n && n.numConnections < 1 && !n.permanent) {
      this.nodes.delete(k);
    }
    this.currentCurve = null;
  }

  // the simulated component under the mouse, if any
  hoveredComponent(transientOnly) {
    for (const comp of this.components) {
      if ((comp.simulatedTransient || (!transientOnly && comp.simulated)) && comp.isHovered()) {
        return comp;
      }
    }
    return null;
  }

  // main function for adding a new node (or reusing the one already at that spot)
  addNode(X, Y) {
    const gridX = snap(X);
    const gridY = snap(Y);
    const k = nodeKey(gridX, gridY);
    const existing = this.nodes.get(k);
    if (existing) {
      existing.numConnections += 1;
      return existing;
    }
    const node = new CircuitNode(gridX, gridY);
    this.nodes.set(k, node);
    return node;
  }

  // main display function
  showCircuit() {
    strokeWeight(1);

    // grid
    if (showGrid) {
      stroke(200);
      for (let i = accumX % 20; i < width; i += 20) line(i, 0, i, height);
      for (let i = accumY % 20; i < height; i += 20) line(0, i, width, i);
    }

    if (showCrosshair) {
      stroke(100);
      const gx = snap(worldMouseX()) + accumX;
      const gy = snap(worldMouseY()) + accumY;
      line(0, gy, width, gy);
      line(gx, 0, gx, height);
    }

    strokeWeight(2);

    // connections
    stroke(50);
    for (const curve of this.curves) curve.drawCurve();

    // components
    for (const comp of this.components) {
      comp.drawComponent();
      if (showLabel) comp.drawValue();
    }

    // nodes
    if (showJunction) {
      for (const n of this.nodes.values()) n.drawNode();
    }

    // buttons
    for (const b of this.buttons) b.drawButton();
    for (const b of this.toggleButtons) b.drawButton();
  }

  // values / chart of the component under the mouse
  showHoverInfo() {
    for (const comp of this.components) comp.drawInfo();
  }
}

//----------------------------------------------------------------------------------------------------
// a node/junction of the circuit design

class CircuitNode {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.labelText = "";
    this.labelIndex = -1; // net index set by the Converter (0 = A = ground)
    this.numConnections = 1;
    this.permanent = false; // placed manually using right click (not removed by escape or enter)
    this.explored = false; // used by the Converter
  }

  drawNode() {
    stroke(0);
    strokeWeight(2);
    if (this.numConnections >= 2) fill(0);
    else noFill();
    circle(this.x + accumX, this.y + accumY, 10);
    if (this.labelText) {
      noStroke();
      fill(0);
      textSize(16);
      textAlign(CENTER, CENTER);
      text(this.labelText, this.x - 10 + accumX, this.y - 12 + accumY);
    }
  }

  // label by graph letter for checking purposes
  label(index) {
    this.labelIndex = index;
    this.labelText = String.fromCharCode(65 + index);
  }
}

//----------------------------------------------------------------------------------------------------
// a button that can be used to trigger events

class Button {
  constructor(label, action) {
    this.label = label;
    this.action = action;
    this.btnColor = 150;
  }

  // x, y is the center of the button
  setRect(x, y, w, h) {
    this.x = x - w / 2;
    this.y = y - h / 2;
    this.w = w;
    this.h = h;
  }

  contains(mx, my) {
    return mx > this.x && mx < this.x + this.w && my > this.y && my < this.y + this.h;
  }

  drawButton() {
    const pressed = mouseIsPressed && mouseButton === LEFT && this.contains(mouseX, mouseY);
    fill(pressed ? this.btnColor - 50 : this.btnColor); // darken when pressed
    stroke(0);
    strokeWeight(2);
    rect(this.x, this.y, this.w, this.h, 10); // rounded corners

    noStroke();
    fill(0);
    textAlign(CENTER, CENTER);
    textSize(16);
    text(this.label, this.x + this.w / 2, this.y + this.h / 2);
  }
}

//----------------------------------------------------------------------------------------------------
// a wire connecting nodes, made of horizontal and vertical segments

class Curve {
  constructor(size) {
    this.points = [];
    this.active = true;
    this.gridSize = size;
    this.start = null;
    this.end = null;
  }

  // add point to the wire, enforcing 90 degree turns
  addPoint(x, y) {
    if (!this.active) return;
    let gridX = Math.round(x / this.gridSize) * this.gridSize;
    let gridY = Math.round(y / this.gridSize) * this.gridSize;
    if (this.points.length > 0) {
      const last = this.points[this.points.length - 1];
      if (Math.abs(gridX - last.x) < Math.abs(gridY - last.y)) gridX = last.x;
      else gridY = last.y;
    }
    this.points.push({ x: gridX, y: gridY });
  }

  drawCurve() {
    if (this.points.length < 2) return;

    // if active add two points to show what the wire would be if placed
    if (this.active) {
      this.addPoint(worldMouseX(), worldMouseY());
      this.addPoint(worldMouseX(), worldMouseY());
    }

    noFill();
    beginShape();
    for (const p of this.points) vertex(p.x + accumX, p.y + accumY);
    endShape();

    // remove the two preview points
    if (this.active) this.points.length -= 2;
  }
}

//----------------------------------------------------------------------------------------------------
// a component when drawing the circuit

class Component {
  constructor(type, value, startingValue) {
    this.type = type;
    this.value = value;
    this.startingValue = startingValue;
    this.x = -10000;
    this.y = -10000;
    this.rotation = 0;
    this.beingPlaced = true;
    this.id = -1;
    this.node1 = null;
    this.node2 = null;

    // simulation results
    this.simulated = false; // static result
    this.simulatedTransient = false; // time-based result
    this.voltage = 0;
    this.current = 0;
    this.voltages = null;
    this.currents = null;
    this.times = null;
    this.chart = null;
    this.time = 0;
    this.valFound = false;
  }

  // move to the grid point under the mouse (only while being placed)
  followMouse() {
    this.x = snap(worldMouseX());
    this.y = snap(worldMouseY());
  }

  // place and add nodes at both ends
  place() {
    this.beingPlaced = false;
    const r = ((this.rotation % 360) + 360) % 360;
    const { x, y } = this;
    if (r === 0) {
      this.node1 = circuit.addNode(x + 50, y);
      this.node2 = circuit.addNode(x - 50, y);
    } else if (r === 90) {
      this.node1 = circuit.addNode(x, y + 50);
      this.node2 = circuit.addNode(x, y - 50);
    } else if (r === 180) {
      this.node1 = circuit.addNode(x - 50, y);
      this.node2 = circuit.addNode(x + 50, y);
    } else {
      this.node1 = circuit.addNode(x, y - 50);
      this.node2 = circuit.addNode(x, y + 50);
    }
  }

  isHovered() {
    const dx = Math.abs(worldMouseX() - this.x);
    const dy = Math.abs(worldMouseY() - this.y);
    if (this.rotation % 180 === 0) return dx < 40 && dy < 25;
    return dx < 25 && dy < 40;
  }

  // ----- finding values in a time-based simulation -----

  // values at a given time
  findValueAtTime(T) {
    const times = this.times;
    const start = times[0] < T;
    let i = 0;
    while (i < times.length && start === times[i] < T) i++;
    if (i < times.length) {
      this.voltage = this.voltages[i];
      this.current = this.currents[i];
      this.time = T;
      this.valFound = true;
    } else {
      setStatus("That time is not in the simulation");
    }
  }

  // first time a voltage is reached
  findTimeAtVoltage(V) {
    const voltages = this.voltages;
    const start = Math.abs(voltages[0]) < V;
    let i = 0;
    while (i < voltages.length && start === Math.abs(voltages[i]) < V) i++;
    if (i < voltages.length) {
      this.voltage = V;
      this.current = this.currents[i];
      this.time = this.times[i];
      this.valFound = true;
    } else {
      setStatus("That voltage is never reached");
    }
  }

  // first time a current is reached (skips the first few points)
  findTimeAtCurrent(I) {
    const currents = this.currents;
    const first = Math.min(5, currents.length - 1);
    const start = currents[first] < I;
    let i = first;
    while (i < currents.length && start === currents[i] < I) i++;
    if (i < currents.length) {
      this.current = I;
      this.voltage = this.voltages[i];
      this.time = this.times[i];
      this.valFound = true;
    } else {
      setStatus("That current is never reached");
    }
  }

  // ----- drawing -----

  // draw formatted value and unit next to the component
  drawValue() {
    const unit = UNITS[this.type];
    if (unit === undefined) return;
    const display = formatValue(this.value, 1) + unit;

    push();
    translate(this.x + accumX, this.y + accumY);
    rotate(radians(this.rotation));
    translate(30, 30);
    rotate(radians(-this.rotation));
    noStroke();
    fill(0);
    textSize(16);
    textAlign(CENTER, CENTER);
    text(display, 0, 0);
    pop();
  }

  // draw the component symbol, rotated around its center
  drawComponent() {
    push();
    translate(this.x + accumX, this.y + accumY);
    rotate(radians(this.rotation));
    stroke(0);
    strokeWeight(2);
    noFill();

    switch (this.type) {
      case "Battery":
        line(-50, 0, -5, 0);
        line(50, 0, 5, 0);
        line(-5, -30, -5, 30);
        line(5, -20, 5, 20);
        // plus sign
        line(-20, -25, -10, -25);
        line(-15, -20, -15, -30);
        break;

      case "Resistor": {
        const h = 12;
        line(-50, 0, -24, 0);
        line(50, 0, 24, 0);
        for (let i = -24; i < 24; i += 12) {
          line(i, 0, i + 3, h);
          line(i + 9, -h, i + 3, h);
          line(i + 9, -h, i + 12, 0);
        }
        break;
      }

      case "Capacitor":
        line(-50, 0, -5, 0);
        line(50, 0, 5, 0);
        line(-5, -20, -5, 20);
        line(5, -20, 5, 20);
        break;

      case "Inductor":
        line(-50, 0, -30, 0);
        line(50, 0, 30, 0);
        for (let i = -30; i < 30; i += 15) {
          arc(-i - 7.5, 0, 15, 30, 0, PI);
        }
        break;

      case "Diode":
        line(-50, 0, -15, 0);
        line(50, 0, 15, 0);
        line(-15, -15, -15, 15);
        line(15, -15, 15, 15);
        line(15, -15, -15, 0);
        line(15, 15, -15, 0);
        break;

      case "Switch":
        line(-50, 0, -15, 0);
        line(50, 0, 15, 0);
        line(15, -15, -15, 0);
        break;

      case "Voltmeter":
      case "Ammeter":
        circle(0, 0, 50);
        line(-50, 0, -25, 0);
        line(50, 0, 25, 0);
        noStroke();
        fill(0);
        textAlign(CENTER, CENTER);
        textSize(40);
        text(this.type === "Voltmeter" ? "V" : "A", 0, 0);
        break;
    }
    pop();
  }

  // show values (and chart for time-based results) while the mouse is over the component
  drawInfo() {
    if (!(this.simulated || this.simulatedTransient) || !this.isHovered()) return;
    noStroke();
    fill(0);
    textSize(16);
    textAlign(RIGHT, CENTER);
    const x = 100;
    if (this.simulated) {
      text(formatValue(Math.abs(this.voltage), 3) + "V", x, height - 60);
      text(formatValue(Math.abs(this.current), 3) + "A", x, height - 40);
      text(formatValue(Math.abs(this.voltage * this.current), 2) + "W", x, height - 20);
    } else {
      if (this.valFound) {
        text(formatValue(Math.abs(this.time), 2) + "s", x, height - 80);
        text(formatValue(Math.abs(this.voltage), 2) + "V", x, height - 60);
        text(formatValue(Math.abs(this.current), 2) + "A", x, height - 40);
        text(formatValue(Math.abs(this.voltage * this.current), 2) + "W", x, height - 20);
      }
      this.chart.display();
    }
  }
}
