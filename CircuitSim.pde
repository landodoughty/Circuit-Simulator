//main program

Circuit c;
boolean escapePressed = false;
boolean dragging = false;
Simulator sim;
boolean simulate = false;
boolean simInput = false;
String lastMaxTime = "";//last simulation length and time increment, typed into the boxes next time
String lastDt = "";
boolean pressConsumed = false;//true while the current mouse press was used to pick up/drop something

PopupInputBox input = new PopupInputBox(1000/2, 35, 300, 60, "How long should the simulation run", "s");
PopupInputBox input2 = new PopupInputBox(1000/2, 35, 300, 60, "How long should the time increment be", "s");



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
  if (count < 0) zoomAt(mouseX, mouseY, 1.1);
  if (count > 0) zoomAt(mouseX, mouseY, 1 / 1.1);
}

void draw() {
  //surface.setResizable(true);
  background(255);
  //update simulation(only runs when correct button is hit)
  simulate();

  //update and show circuit (results first: its box gets escape before the circuit does)
  results.update();
  c.update();
  c.showCircuit();
  results.drawPanel();
  results.drawCard();
  results.drawBox();
  drawStatus();
  //show input box for length of simulation so that it is on top of the circuit.
  if (input.isActive) {
    input.show();
  }
  if (input2.isActive) {
    input2.show();
  }

  //text("accumX: " + accumX, 20, 20);
  //text("accumY: " + accumY, 20, 40);
  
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

//main simulation function
void simulate() {
  //runs if s is pressed
  if (simulate) {
    //if static circuit then you can just solve
    if (sim.staticCircuit) {
      simulate = false;
    } else {
      
      if(key==ESC){
        simInput = false;
        input.isActive= false;
        input2.isActive = false;
        simulate = false;
        return;
      }
      //get length of simulation
      if (!simInput) {
        if (input.isActive) {
          input.update();
          if (input.isActive) {
            return;
          }
          simInput = true;
          input2.popUp(lastDt);
          return;
        } else {
          input.popUp(lastMaxTime);
          return;
        }
        
      //get time increment size of simulation
      } else {
        if (input2.isActive) {
          input2.update();
          if (input2.isActive) {
            return;
          }
        } else {
          input2.popUp(lastDt);
          return;
        }
      }
    }
    // if neccesary variables have been gotten from the person it will get to here
    simInput =false;
    simulate = false;
    key = ' ';
    //simulate
    double[] solution = sim.solve(input.getValue(), input2.getValue());
    if (solution.length==0) {
      setStatus("Unable to simulate circuit");
      return;
    }
    if (!sim.staticCircuit) {
      lastMaxTime = input.inputText;
      lastDt = input2.inputText;
    }
    
    if (sim.staticCircuit) {
      //loop through components
      for (Component comp : c.components) {
        //if resistor or source
        if (comp.type=="Resistor" || comp.type=="Source") {
          //set voltage and current of resistor
          comp.voltage = 0;
          int node1 = comp.node1.label - 'B';
          int node2 = comp.node2.label - 'B';
          if (node1>=0) {
            comp.voltage+=solution[node1];
          }
          if (node2>=0) {
            comp.voltage-=solution[node2];
          }
          if (comp.type=="Source") {
            //source currents are already calculated in the simulation results
            comp.current = (float) solution[comp.id+sim.g.size-1];
          } else {
            comp.current = comp.voltage/comp.value;
          }
          comp.simulated = true;
        }
      }
      results.build(sim, c, solution);
      results.hidden = false;
    } else {
      //if time based circuit
      for (Component comp : c.components) {
        //loop through components
        if (!comp.beingPlaced) {

          int node1 = comp.node1.label - 'B';
          int node2 = comp.node2.label - 'B';
          comp.voltages = new ArrayList<Float>();
          comp.currents = new ArrayList<Float>();
          comp.times = new ArrayList<Float>();
          int iter = 0;
          //loop through time in simulation
          for (double[] result : sim.resultList) {
            float voltage = 0;
            //set voltage of components to be difference between two nodes
            if (node1>=0) {
              voltage+=result[node1];
            }
            if (node2>=0) {
              voltage-=result[node2];
            }

            comp.voltages.add(voltage);
            
            //different ways of adding currents
            if (comp.type=="Capacitor") {
              //if capacitor add derivative of voltage * value
              if (comp.voltages.size()>=2) {
                double dt = sim.dts.get(iter);
                float val = (float)(comp.value*((comp.voltages.get(comp.voltages.size()-1)-comp.voltages.get(comp.voltages.size()-2))/dt));
                comp.currents.add(val);
              } else {
                comp.currents.add(0.0);
              }
            } else if (comp.type == "Resistor") {
              //if resistor use ohms law for current
              comp.currents.add(voltage/comp.value);
              
            } else if (comp.type == "Inductor") {
              //if inductor use the current of that source(already calculated in the simulation results)
              comp.currents.add((float)result[comp.id+sim.g.size+sim.g.numSources-1]);
            } else if (comp.type == "Source") {
              //source currents are also calculated in the simulation results
              comp.currents.add((float)result[comp.id+sim.g.size-1]);
            }
            comp.times.add((float)sim.timeList.get(iter).doubleValue());
            iter++;
          }
          
          //comp.times.remove(comp.times.size()-1);
          //comp.voltages.remove(comp.voltages.size()-1);
          //comp.currents.remove(comp.currents.size()-1);
          //comp.times = sim.timeList;
          //set values for component
          comp.simulatedTransient = true;
          comp.simulated = false;
        }
      }
      results.build(sim, c, null);
      results.hidden = false;
    }
  }
}

void mousePressed() {
  //clicks on the results panel stay there
  if (!anyPopupActive() && results.handleMousePressed(mouseX, mouseY)) {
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
  if (key == ESC) {
    key = 0;  // Prevents Processing from closing the sketch
    //put back a component/wire being moved, otherwise let the rest of the program handle escape
    if (c.cancelMove()) {
      return;
    }
    escapePressed=true;
    //println(escapePressed);
  } else if (anyPopupActive()) {
    //typing goes to the input box
  } else if (results.handleKey(key, keyCode)) {
    //time cursor keys (Space, arrows, Home/End, T, V, C, F) when there are time based results
  } else if (key == '+' || key == '=') {
    zoomAt(width / 2, height / 2, 1.25);
  } else if (key == '-' || key == '_') {
    zoomAt(width / 2, height / 2, 1 / 1.25);
  } else if (key == '0') {
    resetView();
  } else if (key == 's') {
    Converter conv = new Converter(c);//converts to graph and combines nodes
    sim = new Simulator(conv.convert());
    simNets = conv.connections;
    simulate = true;//this tells the simulate function to actually run
    delay(100);
  } else if ((key == 'r' || key == 'R') && c.movingComp != null) {
    //rotate a component being moved
    c.movingComp.rotation += 90;
  } else if (key == 'e' || key == 'E') {
    //edit value of the component under the mouse
    c.editHovered();
    key = ' ';
  } else if (key == DELETE || key == BACKSPACE) {
    //delete the component or wire under the mouse
    c.deleteHovered();
  }
}

//true if any input box is open (or the simulation is asking for its settings)
boolean anyPopupActive() {
  if (simulate || input.isActive || input2.isActive) return true;
  if (c.input.isActive || c.input2.isActive || c.editBox.isActive || c.editBox2.isActive) return true;
  if (c.sourceDialogActive() || c.resetChoice.isActive) return true;
  if (results.box.isActive) return true;
  return false;
}
