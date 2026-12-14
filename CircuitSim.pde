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
  if (count < 0) zoomAt(mouseX, mouseY, 1.1);
  if (count > 0) zoomAt(mouseX, mouseY, 1 / 1.1);
}

void draw() {
  background(255);

  //update and show circuit, then the panels on top of it and any dialog on top of everything
  results.update();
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
  else hand = sidebar.overClickable(mouseX, mouseY) || results.overClickable(mouseX, mouseY);
  cursor(hand ? HAND : ARROW);
}

//simulate button or S: anything half done (a wire being drawn, a part being placed) is finished first
void requestSimulation() {
  if (dialog != null) return;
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
    if (!comp.beingPlaced && comp.type.equals("Source") && !comp.waveform.equals("DC")) d.fastest = max(d.fastest, comp.frequency);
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
  }
}

//main simulation function
void runSimulation(float maxTime, float dt) {
  double[] solution = sim.solve(maxTime, dt);
  if (solution.length==0) {
    setStatus("Unable to simulate circuit");
    return;
  }

  if (sim.staticCircuit) {
    //voltage and current of each part
    for (Component comp : c.components) {
      Element el = comp.element;
      if (comp.beingPlaced || el == null) continue;
      comp.voltage = (float) el.voltageAcross(solution);
      comp.current = (float) sim.outputs[sim.elements.indexOf(el)][0];//through the part from node1 to node2
      comp.simulated = true;
    }
    results.build(sim, c, solution);
    results.hidden = false;
  } else {
    //if time based circuit
    for (Component comp : c.components) {
      //loop through components
      Element el = comp.element;
      if (comp.beingPlaced || el == null) continue;
      comp.voltages = new ArrayList<Float>();
      comp.currents = new ArrayList<Float>();
      comp.times = new ArrayList<Float>();
      int iter = 0;
      //loop through time in simulation
      for (double[] result : sim.resultList) {
        //voltage of the component is the difference between its two nodes
        comp.voltages.add((float) el.voltageAcross(result));
        //current through the part from node1 to node2, saved by the simulator
        comp.currents.add((float) result[sim.n + el.out]);
        comp.times.add((float)sim.timeList.get(iter).doubleValue());
        iter++;
      }

      //set values for component
      comp.simulatedTransient = true;
      comp.simulated = false;
    }
    results.build(sim, c, null);
    results.hidden = false;
    if (sim.hitLimit) setStatus("Data point limit reached: simulation stopped at " + eng(sim.timeList.get(sim.timeList.size() - 1), "s"));
  }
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
  } else if (key >= '1' && key < '1' + PART_TYPES.length) {
    //1-4 add a part, like the buttons in the side column
    c.requestAdd(PART_TYPES[key - '1']);
  } else if (key == 's' || key == 'S') {
    requestSimulation();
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
