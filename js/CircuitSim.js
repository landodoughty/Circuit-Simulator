// main program (p5.js)

let circuit;
let sim = null;
let dragging = false;
let results; // results of the last simulation (Results.js)
let sidebar; // left side column (Ui.js)
let lastMaxTime = "";
let lastDt = "";

// panning offset (screen pixels) and zoom of the circuit: screen = circuit * zoom + accum
let accumX = 0;
let accumY = 0;
let offsetX = 0;
let offsetY = 0;
let zoom = 1;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;

// zoom by factor, keeping the circuit point under screen position (sx, sy) where it is
function zoomAt(sx, sy, factor) {
  const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
  accumX = sx - ((sx - accumX) * newZoom) / zoom;
  accumY = sy - ((sy - accumY) * newZoom) / zoom;
  offsetX = accumX;
  offsetY = accumY;
  zoom = newZoom;
}

// back to no zoom and no panning
function resetView() {
  zoom = 1;
  accumX = accumY = offsetX = offsetY = 0;
}

// middle of the drawing area (right of the side column)
function canvasMidX() {
  return SIDEBAR_W + (width - SIDEBAR_W) / 2;
}

// short message shown at the top of the drawing area
let statusMessage = "";
let statusTime = 0;

function setStatus(msg) {
  statusMessage = msg;
  statusTime = millis();
}

function setup() {
  const cnv = createCanvas(windowWidth, windowHeight);
  // right click places nodes and middle click pans, so turn off the browser's own actions for them
  cnv.elt.addEventListener("contextmenu", (e) => e.preventDefault());
  cnv.elt.addEventListener("mousedown", (e) => {
    if (e.button === 1) e.preventDefault();
  });
  results = new Results();
  circuit = new Circuit();
  sidebar = new Sidebar();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

function draw() {
  background(255);

  // update and show circuit
  circuit.update();
  results.update();
  updateLive();
  circuit.showCircuit();
  results.drawPanel();
  sidebar.draw();
  results.drawCard();
  drawStatus();

  // dialogs go on top of everything
  if (activePopup) activePopup.show();
  updateCursor();

  // drag screen around
  if (dragging) {
    offsetX += mouseX - pmouseX;
    offsetY += mouseY - pmouseY;
    accumX = offsetX;
    accumY = offsetY;
  }
}

// message in a small red box at the top of the drawing area, gone after 4 seconds
function drawStatus() {
  if (!statusMessage || millis() - statusTime > 4000) return;
  push();
  textSize(13);
  const w = textWidth(statusMessage) + 28;
  const x = canvasMidX() - w / 2;
  stroke(230, 160, 160);
  strokeWeight(1);
  fill(255, 240, 240);
  rect(x, 12, w, 28, 6);
  noStroke();
  fill(170, 20, 20);
  textAlign(CENTER, CENTER);
  text(statusMessage, canvasMidX(), 26);
  pop();
}

// hand over things that can be clicked
function updateCursor() {
  let hand;
  if (activePopup) hand = activePopup.overClickable && activePopup.overClickable(mouseX, mouseY);
  else hand = sidebar.overClickable(mouseX, mouseY) || results.overClickable(mouseX, mouseY) || liveTarget() !== null;
  cursor(hand ? HAND : ARROW);
}

// simulate button or S: anything half done (a wire being drawn, a part being placed) is finished first
function requestSimulation() {
  if (activePopup) return;
  stopLive();
  circuit.finishEditing();
  startSimulation();
}

// convert the drawn circuit and simulate it, asking for the length and time step if it is time based
function startSimulation() {
  const conv = new Converter(circuit);
  sim = new Simulator(conv.convert());
  sim.nets = conv.connections;
  if (sim.staticCircuit) {
    runSimulation(NaN, NaN);
    return;
  }
  // the boxes start with the last values used, so re-simulating is just S, Enter
  const placed = circuit.components.filter((c) => !c.beingPlaced);
  const freqs = placed.filter((c) => c.def.wave && c.waveform !== "DC" && c.frequency > 0).map((c) => c.frequency);
  const fastest = freqs.length ? Math.max(...freqs) : 0;
  const limit = sim.maxIterations;
  openDialog({
    title: "Time-based simulation",
    submitLabel: "Run",
    hint: "Enter: run · Esc: cancel",
    fields: [
      { key: "len", label: "How long to simulate", unit: "s", value: lastMaxTime, example: "Examples: 5m, 0.02, 1",
        check: (v) => (v > 0 ? null : "Must be more than 0") },
      { key: "dt", label: "Time step", unit: "s", value: lastDt, example: "Smaller steps are more accurate but slower",
        check: (v, vals) => (!(v > 0) ? "Must be more than 0" : vals.len > 0 && v >= vals.len ? "Must be shorter than the whole run" : null) },
    ],
    summary: (v) => {
      const lines = [];
      if (v.len > 0 && v.dt > 0 && v.dt < v.len) {
        const steps = Math.ceil((v.len / v.dt) * (1 - 1e-9)); // (shrinking it a tiny bit stops rounding adding a step)
        lines.push(steps > limit
          ? `${steps.toLocaleString("en-US")} steps: more than the ${limit.toLocaleString("en-US")} limit, so it stops early`
          : `${steps.toLocaleString("en-US")} steps`);
      }
      if (fastest > 0) {
        lines.push(`Fastest source: ${engTrim(fastest, "Hz")}. A step of ${engShort(1 / (fastest * 100), "s")} or less follows it well`);
      }
      return lines.length ? lines.join("\n") : null;
    },
    onSubmit: (vals, dialog) => {
      lastMaxTime = dialog.text("len").trim();
      lastDt = dialog.text("dt").trim();
      runSimulation(vals.len, vals.dt);
    },
  });
}

function runSimulation(maxTime, dt) {
  if (!sim.staticCircuit && !(maxTime > 0 && dt > 0)) {
    setStatus("Simulation length and time increment must be greater than 0");
    return;
  }

  const solution = sim.solve(maxTime, dt);
  if (!solution) {
    setStatus("Unable to simulate circuit");
    return;
  }

  // every part's voltage and current over time (one value for a DC circuit): the ones its
  // readout in Parts.js names
  const N = sim.numPoints;
  for (const comp of circuit.components) {
    const el = comp.element;
    if (comp.beingPlaced || !el) continue;
    const ro = comp.def.readout;
    const voltages = new Float64Array(N);
    const currents = new Float64Array(N);
    const times = new Float64Array(N);
    // power: every pin's voltage times the current into it, added up (what the part absorbs;
    // sources show what they deliver)
    const powers = new Float64Array(N);
    const sign = comp.def.delivers ? -1 : 1;
    for (let k = 0; k < N; k++) {
      voltages[k] = sim.pinVoltage(el, ro.v[0], k) - sim.pinVoltage(el, ro.v[1], k);
      currents[k] = sim.pinCurrent(el, ro.i, k);
      times[k] = sim.timeList[k];
      let p = 0;
      for (let pin = 0; pin < el.nets.length; pin++) p += sim.pinVoltage(el, pin, k) * sim.pinCurrent(el, pin, k);
      powers[k] = sign * p;
    }
    comp.powers = powers;
    // more values for the hover card (a voltage between two pins, or the current into a pin)
    comp.extras = (ro.extras || []).map((ex) => {
      const values = new Float64Array(N);
      for (let k = 0; k < N; k++) {
        values[k] = ex.v ? sim.pinVoltage(el, ex.v[0], k) - sim.pinVoltage(el, ex.v[1], k) : sim.pinCurrent(el, ex.i, k);
      }
      return { label: ex.label, unit: ex.v ? "V" : "A", values };
    });
    if (sim.staticCircuit) {
      comp.voltage = voltages[0];
      comp.current = currents[0];
      comp.simulated = true;
      comp.simulatedTransient = false;
    } else {
      comp.voltages = voltages;
      comp.currents = currents;
      comp.times = times;
      comp.simulatedTransient = true;
      comp.simulated = false;
    }
  }
  if (sim.staticCircuit) {
    results.build(sim, circuit, solution);
    results.hidden = false;
    setStatus("");
    return;
  }

  // time based circuit
  results.build(sim, circuit);
  results.hidden = false;

  if (sim.hitLimit) {
    setStatus(`Data point limit reached: simulation stopped at ${formatValue(sim.timeList[N - 1], 3)}s`);
  } else {
    setStatus("");
  }
}

function mousePressed() {
  if (activePopup) {
    if (mouseButton === LEFT) activePopup.handleClick(mouseX, mouseY);
    return false;
  }
  // clicks on the side column or the results panel stay there
  if (sidebar.handleMousePressed(mouseX, mouseY)) return false;
  if (results.handleMousePressed(mouseX, mouseY)) return false;
  if (mouseButton === CENTER) {
    dragging = true;
    return false;
  }
  circuit.handleMousePressed();
}

function mouseDragged() {
  if (results.handleMouseDragged(mouseX)) return false;
}

function mouseReleased() {
  if (results.handleMouseReleased()) return;
  if (mouseButton === LEFT) circuit.handleMouseReleased();
  if (mouseButton === CENTER && dragging) {
    // lock to whole pixels when released
    dragging = false;
    accumX = Math.round(offsetX);
    accumY = Math.round(offsetY);
    offsetX = accumX;
    offsetY = accumY;
  }
}

// mouse wheel zooms around the mouse
function mouseWheel(event) {
  if (activePopup) return;
  if (results.handleWheel(mouseX, mouseY, event.delta)) return false;
  if (sidebar.contains(mouseX, mouseY)) return false;
  if (liveScroll(liveTarget(), event.delta)) return false;
  zoomAt(mouseX, mouseY, event.delta > 0 ? 1 / 1.1 : 1.1);
  return false;
}

// returning false stops the browser's default action for keys this program uses
function keyPressed() {
  if (activePopup) {
    return activePopup.handleKey(key, keyCode) ? false : undefined;
  }
  if (keyCode === ESCAPE) {
    circuit.handleEscape();
    return false;
  }
  if (keyCode === ENTER) {
    circuit.handleEnter();
    return false;
  }
  if (keyIsDown(CONTROL) || keyIsDown(91) || keyIsDown(93)) return; // leave browser shortcuts alone

  // time cursor keys (Space, arrows, T, V, C, F) when there are time based results
  if (results.handleKey(key, keyCode)) return false;

  if (keyCode === DELETE || keyCode === BACKSPACE) {
    return circuit.deleteHovered() ? false : undefined;
  }

  // zoom around the middle of the drawing area, 0 resets the view
  if (key === "+" || key === "=") {
    zoomAt(canvasMidX(), height / 2, 1.25);
    return false;
  }
  if (key === "-" || key === "_") {
    zoomAt(canvasMidX(), height / 2, 1 / 1.25);
    return false;
  }
  if (key === "0") {
    resetView();
    return false;
  }

  // 1-9 add a part, like the tiles in the side column
  const part = "123456789".indexOf(key);
  if (key.length === 1 && part >= 0 && part < COMPONENT_TYPES.length) {
    circuit.requestAdd(COMPONENT_TYPES[part]);
    return false;
  }

  const k = key.toLowerCase();
  if (k === "e") {
    return circuit.editHovered() ? false : undefined;
  }
  if (k === "s") {
    requestSimulation();
    return false;
  }
  if (k === "l") {
    toggleLive();
    return false;
  }
  if (k === "r") {
    circuit.rotatePlacing();
    return false;
  }
}
