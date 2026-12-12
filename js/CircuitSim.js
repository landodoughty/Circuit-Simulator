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
  else hand = sidebar.overClickable(mouseX, mouseY) || results.overClickable(mouseX, mouseY);
  cursor(hand ? HAND : ARROW);
}

// simulate button or S: anything half done (a wire being drawn, a part being placed) is finished first
function requestSimulation() {
  if (activePopup) return;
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
  const freqs = placed.filter((c) => c.type === "Source" && c.waveform !== "DC" && c.frequency > 0).map((c) => c.frequency);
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
  if (!solution || solution.length === 0) {
    setStatus("Unable to simulate circuit");
    return;
  }

  const placed = circuit.components.filter((comp) => !comp.beingPlaced);

  if (sim.staticCircuit) {
    // set voltage and current of each resistor and source
    const g = sim.g;
    for (const comp of placed) {
      if (comp.type !== "Resistor" && comp.type !== "Source") continue;
      const node1 = comp.node1.labelIndex - 1;
      const node2 = comp.node2.labelIndex - 1;
      let voltage = 0;
      if (node1 >= 0) voltage += solution[node1];
      if (node2 >= 0) voltage -= solution[node2];
      comp.voltage = voltage;
      // source currents are unknowns in the simulation itself
      comp.current = comp.type === "Source" ? solution[g.size + comp.id - 1] : voltage / comp.value;
      comp.simulated = true;
    }
    results.build(sim, circuit, solution);
    results.hidden = false;
    setStatus("");
    return;
  }

  // time based circuit
  const g = sim.g;
  const n = sim.stride;
  const N = sim.numPoints;
  const flat = sim.flat;
  for (const comp of placed) {
    if (UNVALUED_TYPES.includes(comp.type)) continue;
    const node1 = comp.node1.labelIndex - 1;
    const node2 = comp.node2.labelIndex - 1;
    const voltages = new Float64Array(N);
    const currents = new Float64Array(N);
    const times = new Float64Array(N);

    // loop through time in simulation
    for (let k = 0; k < N; k++) {
      const base = k * n;
      // voltage of component is the difference between its two nodes
      let voltage = 0;
      if (node1 >= 0) voltage += flat[base + node1];
      if (node2 >= 0) voltage -= flat[base + node2];
      voltages[k] = voltage;

      if (comp.type === "Capacitor") {
        // derivative of voltage * capacitance
        currents[k] = k >= 1 ? (comp.value * (voltage - voltages[k - 1])) / sim.dts[k] : 0;
      } else if (comp.type === "Resistor") {
        // ohms law
        currents[k] = voltage / comp.value;
      } else if (comp.type === "Inductor") {
        // inductor currents are unknowns in the simulation itself
        currents[k] = flat[base + comp.id + g.size + g.numSources - 1];
      } else if (comp.type === "Source") {
        // source currents are unknowns too
        currents[k] = flat[base + comp.id + g.size - 1];
      }
      times[k] = sim.timeList[k];
    }

    comp.voltages = voltages;
    comp.currents = currents;
    comp.times = times;
    comp.simulatedTransient = true;
    comp.simulated = false;
  }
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

  // 1-4 add a part, like the buttons in the side column
  const part = "1234".indexOf(key);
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
  if (k === "r") {
    circuit.rotatePlacing();
    return false;
  }
}
