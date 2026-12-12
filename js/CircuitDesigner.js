// main classes for creating a circuit

const gridSize = 10;

// display toggles
let showGrid = true;
let showJunction = true;
let showLabel = true;
let showCrosshair = false;

// components that can be drawn but not simulated (add them to COMPONENT_TYPES to get a button)
const UNVALUED_TYPES = ["Diode", "Switch", "Voltmeter", "Ammeter"];
const COMPONENT_TYPES = ["Source", "Resistor", "Capacitor", "Inductor"];
const UNITS = { Source: "V", Resistor: "Ω", Capacitor: "F", Inductor: "H" };
const START_UNITS = { Capacitor: "V", Inductor: "A" };

// snap a coordinate to the grid
function snap(v) {
  return Math.round(v / gridSize) * gridSize;
}

function nodeKey(x, y) {
  return x + "," + y;
}

// points of the small wave drawn inside a source's circle
function waveGlyph(waveform) {
  switch (waveform) {
    case "Square":
      return [[-14, 0], [-14, -8], [0, -8], [0, 8], [14, 8], [14, 0]];
    case "Triangle":
      return [[-14, 0], [-7, -8], [7, 8], [14, 0]];
    case "Sawtooth":
      return [[-14, 8], [0, -8], [0, 8], [14, -8]];
    default: {
      const pts = [];
      for (let i = 0; i <= 20; i++) pts.push([-14 + (28 * i) / 20, -8 * Math.sin((2 * Math.PI * i) / 20)]);
      return pts;
    }
  }
}

// color of a component or wire that the mouse would pick up
const HIGHLIGHT = "#1f6fd1";

// ----- wire point helpers -----

function copyPoints(pts) {
  return pts.map((p) => ({ x: p.x, y: p.y }));
}

// remove repeated points and corners that are not really corners
function simplifyPoints(pts) {
  const dedup = [];
  for (const p of pts) {
    const last = dedup[dedup.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    dedup.push({ x: p.x, y: p.y });
  }
  if (dedup.length < 2) return dedup.length ? [dedup[0], { ...dedup[0] }] : copyPoints(pts);
  const out = [dedup[0]];
  for (let i = 1; i < dedup.length - 1; i++) {
    const a = out[out.length - 1];
    const b = dedup[i];
    const n = dedup[i + 1];
    if ((a.x === b.x && b.x === n.x) || (a.y === b.y && b.y === n.y)) continue;
    out.push(b);
  }
  out.push(dedup[dedup.length - 1]);
  return out;
}

// move one end of a wire to p, adding a corner so every segment stays horizontal or vertical
function reroute(pts, atStart, p) {
  const a = copyPoints(pts);
  if (atStart) a.reverse();
  const n = a.length;
  if (n >= 2) {
    const prev = a[n - 2];
    const last = a[n - 1];
    const wasHorizontal = prev.y === last.y && prev.x !== last.x;
    a[n - 1] = { x: p.x, y: p.y };
    if (prev.x !== p.x && prev.y !== p.y) {
      a.splice(n - 1, 0, wasHorizontal ? { x: p.x, y: prev.y } : { x: prev.x, y: p.y });
    }
  } else if (n === 1) {
    a[0] = { x: p.x, y: p.y };
  }
  const out = simplifyPoints(a);
  if (atStart) out.reverse();
  return out;
}

// mouse position in circuit coordinates (accounts for panning)
function worldMouseX() {
  return (mouseX - accumX) / zoom;
}
function worldMouseY() {
  return (mouseY - accumY) / zoom;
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
    this.placing = null; // new component currently following the mouse
    this.moveState = null; // existing component being moved
    this.segDrag = null; // wire segment being moved

    this.buttons = COMPONENT_TYPES.map((label) => new Button(label));
    this.toggleButtons = [
      new Button("Show/Hide Grid", () => (showGrid = !showGrid)),
      new Button("Show/Hide Nodes", () => (showJunction = !showJunction)),
      new Button("Show/Hide Labels", () => (showLabel = !showLabel)),
      new Button("Show/Hide Crosshair", () => (showCrosshair = !showCrosshair)),
      new Button("Reset", () => this.confirmReset()),
    ];
    this.layout();
  }

  // position buttons (called again when the window is resized)
  layout() {
    this.buttons.forEach((b, i) => b.setRect(55, 35 + 70 * i, 100, 60));
    this.toggleButtons.forEach((b, i) => b.setRect(width - 85, 35 + 70 * i, 160, 60));
  }

  // ask before clearing everything (Cancel is highlighted so Enter doesn't clear by accident)
  confirmReset() {
    chooseOption("Clear the whole circuit?", ["Yes, clear", "Cancel"], 1, (i) => {
      if (i === 0) this.reset();
    });
  }

  // remove every component, wire and node, and go back to the starting view
  reset() {
    this.curves = [];
    this.components = [];
    this.nodes.clear();
    this.currentCurve = null;
    this.placing = null;
    this.moveState = null;
    this.segDrag = null;
    sim = null;
    resetView();
  }

  update() {
    if (this.placing) this.placing.followMouse();
    if (this.moveState || this.segDrag) this.updateMove();
  }

  handleMousePressed() {
    // drop whatever is being moved
    if (this.moveState) {
      this.dropComponent();
      return;
    }
    if (this.segDrag) {
      this.dropSegment();
      return;
    }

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

    // pick up the component or wire under the mouse (clicking a node still starts a wire)
    if (mouseButton === LEFT && this.isIdle() && !this.nodeAtMouse()) {
      const comp = this.componentAtMouse();
      if (comp) {
        this.pickUp(comp);
        return;
      }
      if (this.grabSegment()) return;
    }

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
    if (type === "Source") {
      this.sourceDialog(null, (wave) => {
        begin(wave.value, 0);
        Object.assign(this.placing, wave);
      });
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
    if (this.moveState) this.moveState.comp.rotation += 90;
  }

  handleEscape() {
    // put back whatever is being moved
    if (this.cancelMove()) return;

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

  // ----- moving, editing and deleting existing components and wires -----

  // true when nothing else is in progress, so the mouse can pick things up
  isIdle() {
    return (
      !activePopup && !this.placing && !this.moveState && !this.segDrag &&
      !(this.currentCurve && this.currentCurve.active)
    );
  }

  nodeAtMouse() {
    return this.nodes.get(nodeKey(snap(worldMouseX()), snap(worldMouseY())));
  }

  componentAtMouse() {
    for (const comp of this.components) {
      if (!comp.beingPlaced && comp.isHovered()) return comp;
    }
    return null;
  }

  // the finished wire under the mouse and the index of the segment hit
  wireAtMouse() {
    const wx = worldMouseX();
    const wy = worldMouseY();
    for (const curve of this.curves) {
      if (curve.active) continue;
      const i = curve.segmentAt(wx, wy);
      if (i >= 0) return { curve, i };
    }
    return null;
  }

  // what a click would pick up right now (for highlighting)
  hoverTarget() {
    if (!this.isIdle() || this.nodeAtMouse()) return null;
    const comp = this.componentAtMouse();
    if (comp) return comp;
    const wire = this.wireAtMouse();
    return wire ? wire.curve : null;
  }

  // start moving a component; wires attached only to it follow along
  pickUp(comp) {
    const gx = snap(worldMouseX());
    const gy = snap(worldMouseY());
    const wires = [];
    [comp.node1, comp.node2].forEach((node, endIndex) => {
      const shared = this.components.some(
        (other) => other !== comp && !other.beingPlaced && (other.node1 === node || other.node2 === node)
      );
      if (shared) return; // stays connected to the other component instead
      for (const curve of this.curves) {
        if (curve.active) continue;
        if (curve.start === node) wires.push({ curve, atStart: true, endIndex, saved: copyPoints(curve.points) });
        if (curve.end === node) wires.push({ curve, atStart: false, endIndex, saved: copyPoints(curve.points) });
      }
    });
    this.moveState = {
      comp, wires,
      origX: comp.x, origY: comp.y, origRotation: comp.rotation,
      offX: comp.x - gx, offY: comp.y - gy,
      pressX: gx, pressY: gy, moved: false,
    };
  }

  // start moving the wire segment under the mouse
  grabSegment() {
    const hit = this.wireAtMouse();
    if (!hit) return false;
    const curve = hit.curve;
    const saved = copyPoints(curve.points);
    curve.points = simplifyPoints(curve.points);
    let i = curve.segmentAt(worldMouseX(), worldMouseY());
    if (i < 0) {
      curve.points = saved;
      return false;
    }
    const pts = curve.points;
    const horizontal = pts[i].y === pts[i + 1].y;
    // keep the wire's ends on their nodes by adding a new corner when an end segment moves
    if (i === 0) {
      pts.unshift({ ...pts[0] });
      i++;
    }
    if (i + 1 === pts.length - 1) pts.push({ ...pts[pts.length - 1] });
    const gx = snap(worldMouseX());
    const gy = snap(worldMouseY());
    this.segDrag = { curve, i, horizontal, saved, pressX: gx, pressY: gy, moved: false };
    return true;
  }

  // follow the mouse while moving
  updateMove() {
    const gx = snap(worldMouseX());
    const gy = snap(worldMouseY());
    const state = this.moveState || this.segDrag;
    if (gx !== state.pressX || gy !== state.pressY) state.moved = true;

    if (this.moveState) {
      const { comp, wires } = this.moveState;
      comp.x = gx + this.moveState.offX;
      comp.y = gy + this.moveState.offY;
      const ends = comp.endPoints();
      for (const w of wires) w.curve.points = copyPoints(w.saved);
      for (const w of wires) w.curve.points = reroute(w.curve.points, w.atStart, ends[w.endIndex]);
    } else {
      const { curve, i, horizontal } = this.segDrag;
      const pts = curve.points;
      if (horizontal) pts[i].y = pts[i + 1].y = gy;
      else pts[i].x = pts[i + 1].x = gx;
    }
  }

  // dropping after a drag (mouse held down while moving)
  handleMouseReleased() {
    if (this.moveState && this.moveState.moved) this.dropComponent();
    else if (this.segDrag && this.segDrag.moved) this.dropSegment();
  }

  dropComponent() {
    const { comp, wires } = this.moveState;
    this.moveState = null;
    const oldNodes = [comp.node1, comp.node2];
    const newNodes = comp.endPoints().map((p) => this.addNode(p.x, p.y));
    comp.node1 = newNodes[0];
    comp.node2 = newNodes[1];
    // move attached wires over to the new nodes
    for (const w of wires) {
      const newNode = newNodes[w.endIndex];
      if (w.atStart) w.curve.start = newNode;
      else w.curve.end = newNode;
      newNode.numConnections++;
      oldNodes[w.endIndex].numConnections--;
    }
    for (const node of oldNodes) node.numConnections--;
    for (const node of oldNodes) this.removeIfOrphan(node);
    this.invalidateResults();
  }

  dropSegment() {
    this.segDrag.curve.points = simplifyPoints(this.segDrag.curve.points);
    this.segDrag = null;
  }

  // put back whatever is being moved; returns true if something was
  cancelMove() {
    if (this.moveState) {
      const s = this.moveState;
      s.comp.x = s.origX;
      s.comp.y = s.origY;
      s.comp.rotation = s.origRotation;
      for (const w of s.wires) w.curve.points = copyPoints(w.saved);
      this.moveState = null;
      return true;
    }
    if (this.segDrag) {
      this.segDrag.curve.points = this.segDrag.saved;
      this.segDrag = null;
      return true;
    }
    return false;
  }

  // ask for a source's waveform and its settings, then call done({ waveform, value, frequency, offset }).
  // comp is the source being edited (its settings start in the boxes), or null for a new one.
  sourceDialog(comp, done) {
    const selected = comp ? WAVEFORMS.indexOf(comp.waveform) : 0;
    chooseOption("Choose the source type (click, or press 1-5)", WAVEFORMS, selected, (i) => {
      const waveform = WAVEFORMS[i];
      const editingWave = comp && comp.waveform !== "DC";
      if (waveform === "DC") {
        askNumber("Type Source Voltage", "V", (value) => {
          done({ waveform, value, frequency: 0, offset: 0 });
        }, null, comp ? String(comp.value) : "");
        return;
      }
      askNumber("Type Amplitude (peak voltage)", "V", (value) => {
        askNumber("Type Frequency", "Hz", (frequency) => {
          askNumber("Type DC Offset", "V", (offset) => {
            done({ waveform, value, frequency, offset });
          }, null, editingWave ? String(comp.offset) : "0");
        }, null, editingWave ? String(comp.frequency) : "");
      }, null, comp ? String(comp.value) : "");
    });
  }

  // change the value of the component under the mouse
  editHovered() {
    if (!this.isIdle()) return false;
    const comp = this.componentAtMouse();
    if (!comp || UNVALUED_TYPES.includes(comp.type)) return false;
    if (comp.type === "Source") {
      this.sourceDialog(comp, (wave) => {
        Object.assign(comp, wave);
        this.invalidateResults();
      });
      return true;
    }
    askNumber(`Type New ${comp.type} Value`, UNITS[comp.type] || "", (value) => {
      comp.value = value;
      this.invalidateResults();
      if (comp.type === "Capacitor" || comp.type === "Inductor") {
        const prompt = comp.type === "Capacitor" ? "Type New Starting Voltage" : "Type New Starting Current";
        askNumber(prompt, START_UNITS[comp.type], (start) => {
          comp.startingValue = start;
          this.invalidateResults();
        }, null, String(comp.startingValue));
      }
    }, null, String(comp.value));
    return true;
  }

  // delete the node, component or wire under the mouse,
  // or while drawing a wire, take back its last corner
  deleteHovered() {
    if (this.currentCurve && this.currentCurve.active && !activePopup) {
      this.removeLastWirePoint();
      return true;
    }
    const node = this.hoverNode();
    if (node) {
      this.deleteNode(node);
      return true;
    }
    const target = this.hoverTarget();
    if (target instanceof Component) this.deleteComponent(target);
    else if (target instanceof Curve) this.deleteWire(target);
    return target !== null;
  }

  // node under the mouse that Delete would remove (highlighted)
  hoverNode() {
    return this.isIdle() ? this.nodeAtMouse() || null : null;
  }

  // remove the last corner of the wire being drawn; with none left the wire is cancelled
  removeLastWirePoint() {
    const cc = this.currentCurve;
    // a new wire starts with two copies of its start point
    if (cc.points.length > 2) cc.points.pop();
    else this.cancelCurrentCurve();
  }

  // remove a node and every wire connected to it.
  // A component's end can't be removed, so the node stays if a component uses it.
  deleteNode(node) {
    for (const curve of this.curves.slice()) {
      if (curve.start === node || curve.end === node) this.deleteWire(curve);
    }
    node.permanent = false;
    this.removeIfOrphan(node);
    this.invalidateResults();
  }

  deleteComponent(comp) {
    this.components.splice(this.components.indexOf(comp), 1);
    for (const node of [comp.node1, comp.node2]) {
      node.numConnections--;
      this.removeIfOrphan(node);
    }
    this.invalidateResults();
  }

  deleteWire(curve) {
    this.curves.splice(this.curves.indexOf(curve), 1);
    if (this.currentCurve === curve) this.currentCurve = null;
    for (const node of [curve.start, curve.end]) {
      if (!node) continue;
      node.numConnections--;
      this.removeIfOrphan(node);
    }
    this.invalidateResults();
  }

  removeIfOrphan(node) {
    const k = nodeKey(node.x, node.y);
    if (node.numConnections < 1 && !node.permanent && this.nodes.get(k) === node) {
      this.nodes.delete(k);
    }
  }

  // the circuit changed, so old simulation results no longer apply
  invalidateResults() {
    for (const comp of this.components) {
      comp.simulated = false;
      comp.simulatedTransient = false;
      comp.valFound = false;
    }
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

    // grid (a line every 20 circuit units, skipped when zoomed so far out it would be solid)
    const spacing = 20 * zoom;
    if (showGrid && spacing >= 5) {
      stroke(200);
      for (let i = ((accumX % spacing) + spacing) % spacing; i < width; i += spacing) line(i, 0, i, height);
      for (let i = ((accumY % spacing) + spacing) % spacing; i < height; i += spacing) line(0, i, width, i);
    }

    if (showCrosshair) {
      stroke(100);
      const gx = snap(worldMouseX()) * zoom + accumX;
      const gy = snap(worldMouseY()) * zoom + accumY;
      line(0, gy, width, gy);
      line(gx, 0, gx, height);
    }

    // everything below is drawn in circuit coordinates, panned and zoomed
    push();
    translate(accumX, accumY);
    scale(zoom);
    strokeWeight(2);

    // whatever would be picked up, or is being moved, is drawn highlighted
    const hover = this.hoverTarget();
    const movingComp = this.moveState ? this.moveState.comp : null;
    const movingCurve = this.segDrag ? this.segDrag.curve : null;

    // connections
    for (const curve of this.curves) {
      stroke(curve === hover || curve === movingCurve ? HIGHLIGHT : 50);
      curve.drawCurve();
    }

    // components
    for (const comp of this.components) {
      comp.drawComponent(comp === hover || comp === movingComp);
      if (showLabel) comp.drawValue();
    }

    // nodes
    if (showJunction) {
      const hoverNode = this.hoverNode();
      for (const n of this.nodes.values()) n.drawNode(n === hoverNode);
    }
    pop();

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

  drawNode(highlight) {
    stroke(highlight ? HIGHLIGHT : 0);
    strokeWeight(2);
    if (this.numConnections >= 2) fill(highlight ? HIGHLIGHT : 0);
    else noFill();
    circle(this.x, this.y, highlight ? 14 : 10);
    if (this.labelText) {
      noStroke();
      fill(0);
      textSize(16);
      textAlign(CENTER, CENTER);
      text(this.labelText, this.x - 10, this.y - 12);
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
    for (const p of this.points) vertex(p.x, p.y);
    endShape();

    // remove the two preview points
    if (this.active) this.points.length -= 2;
  }

  // index of the segment within 5 screen pixels of (x, y), or -1
  segmentAt(x, y) {
    const pts = this.points;
    const tol = 5 / zoom;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a.x === b.x && a.y === b.y) continue;
      if (a.y === b.y) {
        if (Math.abs(y - a.y) <= tol && x >= Math.min(a.x, b.x) - tol && x <= Math.max(a.x, b.x) + tol) return i;
      } else if (a.x === b.x) {
        if (Math.abs(x - a.x) <= tol && y >= Math.min(a.y, b.y) - tol && y <= Math.max(a.y, b.y) + tol) return i;
      }
    }
    return -1;
  }
}

//----------------------------------------------------------------------------------------------------
// a component when drawing the circuit

class Component {
  constructor(type, value, startingValue) {
    this.type = type;
    this.value = value;
    this.startingValue = startingValue;
    // source settings: waveform is one of WAVEFORMS, value is the DC or peak voltage
    this.waveform = "DC";
    this.frequency = 0;
    this.offset = 0;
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

  // positions of node1 and node2 for the current position and rotation
  endPoints() {
    const r = ((this.rotation % 360) + 360) % 360;
    const { x, y } = this;
    if (r === 0) return [{ x: x + 50, y }, { x: x - 50, y }];
    if (r === 90) return [{ x, y: y + 50 }, { x, y: y - 50 }];
    if (r === 180) return [{ x: x - 50, y }, { x: x + 50, y }];
    return [{ x, y: y - 50 }, { x, y: y + 50 }];
  }

  // place and add nodes at both ends
  place() {
    this.beingPlaced = false;
    const [p1, p2] = this.endPoints();
    this.node1 = circuit.addNode(p1.x, p1.y);
    this.node2 = circuit.addNode(p2.x, p2.y);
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
    let display = formatValue(this.value, 1) + unit;
    if (this.type === "Source" && this.waveform !== "DC") {
      // peak voltage and frequency, plus the offset if there is one
      display = formatValue(this.value, 1) + "Vpk " + formatValue(this.frequency, 1) + "Hz";
      if (this.offset !== 0) display += "\n" + (this.offset > 0 ? "+" : "") + formatValue(this.offset, 1) + "V offset";
    }

    push();
    translate(this.x, this.y);
    noStroke();
    fill(0);
    textSize(16);
    if (this.type === "Source" && this.waveform !== "DC") {
      // longer label: under the source, or beside it when it is vertical
      if (this.rotation % 180 === 0) {
        textAlign(CENTER, TOP);
        text(display, 0, 30);
      } else {
        textAlign(LEFT, CENTER);
        text(display, 32, 0);
      }
    } else {
      rotate(radians(this.rotation));
      translate(30, 30);
      rotate(radians(-this.rotation));
      textAlign(CENTER, CENTER);
      text(display, 0, 0);
    }
    pop();
  }

  // draw the component symbol, rotated around its center
  drawComponent(highlight) {
    push();
    translate(this.x, this.y);
    rotate(radians(this.rotation));
    stroke(highlight ? HIGHLIGHT : 0);
    strokeWeight(2);
    noFill();

    switch (this.type) {
      case "Source":
        if (this.waveform === "DC") {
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
          rotate(radians(-this.rotation));
          beginShape();
          for (const [px, py] of waveGlyph(this.waveform)) vertex(px, py);
          endShape();
          pop();
        }
        // plus sign on the node2 side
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
