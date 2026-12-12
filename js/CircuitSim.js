// main program (p5.js)

let circuit;
let sim = null;
let dragging = false;
let results; // results of the last simulation (Results.js)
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

// short message shown at the top of the screen
let statusMessage = "";
let statusTime = 0;

const HELP_TEXT = [
  "S: simulate · R: rotate · Esc: cancel · Enter: end wire · Right-click: add node · Middle-drag: pan",
  "Click/drag part or wire: move · Hover + E: edit · Hover + Delete: delete part/wire/node · Backspace while drawing: undo corner",
  "Scroll or +/-: zoom · 0: reset zoom and pan",
];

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
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  circuit.layout();
}

function draw() {
  background(255);

  // update and show circuit
  circuit.update();
  results.update();
  circuit.showCircuit();
  results.drawPanel();
  results.drawCard();

  // input box goes on top of everything
  if (activePopup) {
    activePopup.show();
  } else {
    noStroke();
    fill(120);
    textSize(13);
    textAlign(CENTER, CENTER);
    text(HELP_TEXT[0], width / 2, 12);
    text(HELP_TEXT[1], width / 2, 28);
    text(`Zoom ${Math.round(zoom * 100)}% · ` + HELP_TEXT[2], width / 2, 44);
  }

  if (statusMessage && millis() - statusTime < 4000) {
    noStroke();
    fill(180, 0, 0);
    textSize(16);
    textAlign(CENTER, CENTER);
    text(statusMessage, width / 2, 85);
  }

  // drag screen around
  if (dragging) {
    offsetX += mouseX - pmouseX;
    offsetY += mouseY - pmouseY;
    accumX = offsetX;
    accumY = offsetY;
  }
}

// convert the drawn circuit and simulate it, asking for the length and time step if it is time based
function startSimulation() {
  const conv = new Converter(circuit);
  sim = new Simulator(conv.convert());
  sim.nets = conv.connections;
  if (sim.staticCircuit) {
    runSimulation(NaN, NaN);
  } else {
    // the boxes start with the last values used, so re-simulating is just Enter, Enter
    askNumber("How long should the simulation run", "s", (maxTime) => {
      lastMaxTime = String(maxTime);
      askNumber("How long should the time increment be", "s", (dt) => {
        lastDt = String(dt);
        runSimulation(maxTime, dt);
      }, undefined, lastDt);
    }, undefined, lastMaxTime);
  }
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
    if (activePopup.handleClick && mouseButton === LEFT) activePopup.handleClick(mouseX, mouseY);
    return;
  }
  // clicks on the results panel stay there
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

  // zoom around the middle of the screen, 0 resets the view
  if (key === "+" || key === "=") {
    zoomAt(width / 2, height / 2, 1.25);
    return false;
  }
  if (key === "-" || key === "_") {
    zoomAt(width / 2, height / 2, 1 / 1.25);
    return false;
  }
  if (key === "0") {
    resetView();
    return false;
  }

  const k = key.toLowerCase();
  if (k === "e") {
    return circuit.editHovered() ? false : undefined;
  }
  if (k === "s") {
    startSimulation();
    return false;
  }
  if (k === "r") {
    circuit.rotatePlacing();
    return false;
  }
}
