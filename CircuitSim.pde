//main program

Circuit c;
boolean escapePressed = false;
boolean dragging = false;
Simulator sim;
String lastMaxTime = "";//last simulation length and time step, typed into the boxes next time
String lastDt = "";
boolean pressConsumed = false;//true while the current mouse press was used by a button, dialog or to pick up/drop something



void setup() {
  size(1000, 800);
  //fullScreen();
  background(255);
  c = new Circuit();
}
int accumX = 0;
int accumY = 0;
int offsetX = 0;
int offsetY = 0;

//zoom: 1 is normal size, the circuit point at (x, y) is drawn at (x*zoom + accumX, y*zoom + accumY)
float zoom = 1;
final float MIN_ZOOM = 0.25;
final float MAX_ZOOM = 4;

//circuit position under the mouse
int wmx() {
  return round((mouseX - accumX) / zoom);
}

int wmy() {
  return round((mouseY - accumY) / zoom);
}

//zoom by factor, keeping the point at screen position (sx, sy) where it is
void zoomAt(float sx, float sy, float factor) {
  float newZoom = constrain(zoom * factor, MIN_ZOOM, MAX_ZOOM);
  float wx = (sx - accumX) / zoom;
  float wy = (sy - accumY) / zoom;
  zoom = newZoom;
  accumX = round(sx - wx * zoom);
  accumY = round(sy - wy * zoom);
  offsetX = accumX;
  offsetY = accumY;
}

//back to normal size with nothing panned
void resetView() {
  zoom = 1;
  accumX = accumY = offsetX = offsetY = 0;
}

//scroll wheel zooms around the mouse
void mouseWheel(MouseEvent event) {
  if (anyPopupActive()) return;
  float count = event.getCount();
  if (results.handleWheel(mouseX, mouseY, count)) return;
  if (sidebar.contains(mouseX, mouseY)) return;
  if (liveScroll(liveTarget(), count)) return;
  if (count < 0) zoomAt(mouseX, mouseY, 1.1);
  if (count > 0) zoomAt(mouseX, mouseY, 1 / 1.1);
}

void draw() {
  background(255);

  //update and show circuit, then the panels on top of it and any dialog on top of everything
  results.update();
  updateLive();
  c.update();
  c.showCircuit();
  results.drawPanel();
  sidebar.draw();
  results.drawCard();
  drawStatus();
  if (dialog != null) dialog.show();
  updateCursor();

  //drag screen around
  if (dragging) {
    int dx = mouseX - pmouseX;
    int dy = mouseY - pmouseY;
    offsetX += dx;
    offsetY += dy;
    accumX = offsetX;
    accumY = offsetY;
  }
}

//hand over things that can be clicked
void updateCursor() {
  boolean hand;
  if (dialog != null) hand = dialog.overClickable(mouseX, mouseY);
  else hand = sidebar.overClickable(mouseX, mouseY) || results.overClickable(mouseX, mouseY) || liveTarget() != null;
  cursor(hand ? HAND : ARROW);
}

//simulate button or S: anything half done (a wire being drawn, a part being placed) is finished first
void requestSimulation() {
  if (dialog != null) return;
  stopLive();
  c.finishEditing();
  startSimulation();
}

//convert the drawn circuit and simulate it, asking for the length and time step if it is time based
void startSimulation() {
  Converter conv = new Converter(c);//converts to graph and combines nodes
  sim = new Simulator(conv.convert());
  simNets = conv.connections;
  if (sim.staticCircuit) {
    runSimulation(Float.NaN, Float.NaN);
    return;
  }
  //the boxes start with the last values used, so re-simulating is just S, Enter
  Dialog d = new Dialog("sim", "Time-based simulation", "Run");
  d.hint = "Enter: run   Esc: cancel";
  d.addNumber("len", "How long to simulate", "s", lastMaxTime, "positive").example = "Examples: 5m, 0.02, 1";
  d.addNumber("dt", "Time step", "s", lastDt, "step").example = "Smaller steps are more accurate but slower";
  for (Component comp : c.components) {
    if (!comp.beingPlaced && partDef(comp.type).wave && !comp.waveform.equals("DC")) d.fastest = max(d.fastest, comp.frequency);
  }
  openDialog(d);
}

//a dialog's OK button (or Enter) was pressed and everything typed in it is valid
void dialogDone(Dialog d) {
  //ignore the rest of a click on the dialog's button so it doesn't land on whatever is under it
  if (mousePressed) pressConsumed = true;
  if (d.purpose.equals("add")) {
    Component comp = new Component(0, d.partType);
    c.applyValues(comp, d);
    c.components.add(comp);
  } else if (d.purpose.equals("edit")) {
    c.applyValues(d.target, d);
    c.invalidateResults();
  } else if (d.purpose.equals("sim")) {
    lastMaxTime = d.field("len").text.trim();
    lastDt = d.field("dt").text.trim();
    runSimulation(d.value("len"), d.value("dt"));
  } else if (d.purpose.equals("reset")) {
    c.clearAll();
  } else if (d.purpose.equals("time")) {
    results.applyBox("time", d.value("t"));
  } else if (d.purpose.equals("findV") || d.purpose.equals("findC")) {
    results.applyBox(d.purpose, d.value("x"));
  } else if (d.purpose.equals("measure")) {
    results.addProbe(results.measureNames[d.field("a").pick], results.measureNames[d.field("b").pick]);
  }
}

//main simulation function
void runSimulation(float maxTime, float dt) {
  double[] solution = sim.solve(maxTime, dt);
  if (solution == null) {
    setStatus("Unable to simulate circuit");
    return;
  }

  //every part's voltage and current over time (one value for a DC circuit): the ones its
  //readout in Parts.pde names
  int N = sim.resultList.size();
  for (Component comp : c.components) {
    Element el = comp.element;
    if (comp.beingPlaced || el == null) continue;
    PartDef def = partDef(comp.type);
    comp.voltages = new ArrayList<Float>();
    comp.currents = new ArrayList<Float>();
    comp.times = new ArrayList<Float>();
    //power: every pin's voltage times the current into it, added up (what the part absorbs;
    //sources show what they deliver)
    comp.powers = new ArrayList<Float>();
    comp.extras = new ArrayList<float[]>();
    for (int e = 0; e < def.extraPins.length; e++) comp.extras.add(new float[N]);
    for (int k = 0; k < N; k++) {
      comp.voltages.add((float) (sim.pinVoltage(el, def.readV[0], k) - sim.pinVoltage(el, def.readV[1], k)));
      comp.currents.add((float) sim.pinCurrent(el, def.readI, k));
      comp.times.add((float) sim.timeList.get(k).doubleValue());
      double p = 0;
      for (int pin = 0; pin < el.nets.length; pin++) p += sim.pinVoltage(el, pin, k) * sim.pinCurrent(el, pin, k);
      comp.powers.add((float) (def.delivers ? -p : p));
      //more values for the hover card (a voltage between two pins, or the current into a pin)
      for (int e = 0; e < def.extraPins.length; e++) {
        int[] ep = def.extraPins[e];
        comp.extras.get(e)[k] = (float) (ep.length == 2 ? sim.pinVoltage(el, ep[0], k) - sim.pinVoltage(el, ep[1], k) : sim.pinCurrent(el, ep[0], k));
      }
    }
    if (sim.staticCircuit) {
      comp.voltage = comp.voltages.get(0);
      comp.current = comp.currents.get(0);
      comp.simulated = true;
      comp.simulatedTransient = false;
    } else {
      comp.simulatedTransient = true;
      comp.simulated = false;
    }
  }
  results.build(sim, c, sim.staticCircuit ? solution : null);
  results.hidden = false;
  if (!sim.staticCircuit && sim.hitLimit) setStatus("Data point limit reached: simulation stopped at " + eng(sim.timeList.get(sim.timeList.size() - 1), "s"));
}

void mousePressed() {
  //while a dialog is open, clicks only go to it
  if (dialog != null) {
    if (mouseButton == LEFT) dialog.handleClick(mouseX, mouseY);
    pressConsumed = true;
    return;
  }
  //clicks on the side column or the results panel stay there
  if (sidebar.handleMousePressed(mouseX, mouseY) || results.handleMousePressed(mouseX, mouseY)) {
    pressConsumed = true;
    return;
  }
  if (mouseButton == CENTER) {
    dragging = true;
    return;
  }
  //pick up or drop a component/wire - if so the rest of the program ignores this press
  if (c.handleMoveClick()) {
    pressConsumed = true;
  }
}

void mouseDragged() {
  results.handleMouseDragged(mouseX);
}

void mouseReleased() {
  results.handleMouseReleased();
  if (mouseButton == CENTER) {
    dragging = false;
    accumX = round(offsetX/10)*10;
    accumY = round(offsetY/10)*10;
    //lock to grid when released
  }
  //drop a component/wire that was dragged with the mouse held down
  if (mouseButton == LEFT) {
    c.handleMoveRelease();
  }
  pressConsumed = false;
}

void keyPressed() {
  if (key == CODED && keyCode == SHIFT) shiftDown = true;
  char k = key;
  if (key == ESC) {
    key = 0;  // Prevents Processing from closing the sketch
  }
  //while a dialog is open, typing goes to it
  if (dialog != null) {
    dialog.handleKey(k, keyCode);
    key = 0;
    return;
  }
  if (k == ESC) {
    //put back a component/wire being moved, otherwise let the rest of the program handle escape
    if (c.cancelMove()) {
      return;
    }
    escapePressed=true;
  } else if (results.handleKey(key, keyCode)) {
    //time cursor keys (Space, arrows, Home/End, T, V, C, F) when there are time based results
  } else if (key == '+' || key == '=') {
    zoomAt(canvasMidX(), height / 2, 1.25);
  } else if (key == '-' || key == '_') {
    zoomAt(canvasMidX(), height / 2, 1 / 1.25);
  } else if (key == '0') {
    resetView();
  } else if (key >= '1' && key <= '9' && key < '1' + PART_TYPES.length) {
    //1-9 add a part, like the tiles in the side column
    c.requestAdd(PART_TYPES[key - '1']);
  } else if (key == 's' || key == 'S') {
    requestSimulation();
  } else if (key == 'l' || key == 'L') {
    toggleLive();
  } else if ((key == 'r' || key == 'R') && c.movingComp != null) {
    //rotate a component being moved
    c.movingComp.rotation += 90;
  } else if (key == 'e' || key == 'E') {
    //edit value of the component under the mouse
    c.editHovered();
  } else if (key == DELETE || key == BACKSPACE) {
    //delete the component or wire under the mouse
    c.deleteHovered();
  }
}

void keyReleased() {
  if (key == CODED && keyCode == SHIFT) shiftDown = false;
}

//true if a dialog is open
boolean anyPopupActive() {
  return dialog != null;
}
