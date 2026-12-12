//main class for creating a circuit

import java.util.Map;
int gridSize = 10;
int lastCircuitFinishedTime = 0;

//buttons and booleans
boolean showGrid = true;
boolean showJunction = true;
boolean showLabel = true;
boolean showCrosshair = false;
Button showGridButton;
Button showJunctionButton;
Button showLabelButton;
Button showCrosshairButton;
Button resetButton;
color highlightColor = 0xff1F6FD1;//color of a component/wire the mouse would pick up


class Circuit {
  //arrays for main objects
  ArrayList<Curve> curves;
  ArrayList<Button> buttons;
  ArrayList<Component> components;
  HashMap<Integer, CircuitNode> nodes = new HashMap<Integer, CircuitNode>();

  
  //current objects
  Curve currentCurve;
  String currentComponent;

  //moving an existing component (wires attached to it follow along)
  Component movingComp;
  int moveOrigX, moveOrigY, moveOrigRot;
  int moveOffX, moveOffY;
  ArrayList<WireEnd> movingWires = new ArrayList<WireEnd>();

  //moving one segment of an existing wire
  Curve dragCurve;
  int dragIndex;
  boolean dragHorizontal;
  ArrayList<PVector> dragSaved;

  //where the mouse was when something was picked up, used to tell a drag from a click
  int movePressX, movePressY;
  boolean moveDidMove = false;

  //editing the value of an existing component
  Component editingComp;



  public Circuit() {
    //arrays
    curves = new ArrayList<Curve>();
    buttons = new ArrayList<Button>();
    components = new ArrayList<Component>();
    
    //create buttons
    showGridButton = new Button(width-65, 35, 120, 60, color(150, 150, 150), "Show/Hide Grid");
    showJunctionButton = new Button(width-65, 105, 120, 60, color(150, 150, 150), "Show/Hide Nodes");
    showLabelButton = new Button(width-65, 175, 120, 60, color(150, 150, 150), "Show/Hide Labels");
    showCrosshairButton = new Button(width-65, 245, 120, 60, color(150, 150, 150), "Show/Hide Crosshair");
    resetButton = new Button(width-65, 315, 120, 60, color(150, 150, 150), "Reset");


    //setup of all the buttons for the circuit
    buttons.add(new Button(55, 35, 100, 60, color(150, 150, 150), "Source"));
    buttons.add(new Button(55, 105, 100, 60, color(150, 150, 150), "Resistor"));
    buttons.add(new Button(55, 175, 100, 60, color(150, 150, 150), "Capacitor"));
    buttons.add(new Button(55, 245, 100, 60, color(150, 150, 150), "Inductor"));

    //these can be reneabled to draw circuits with them but they are unable to be simulated
    //buttons.add(new Button(55, 315, 100, 60, color(150, 150, 150), "Diode"));
    //buttons.add(new Button(55, 385, 100, 60, color(150, 150, 150), "Switch"));
    //buttons.add(new Button(55, 455, 100, 60, color(150, 150, 150), "Voltmeter"));
    //buttons.add(new Button(55, 525, 100, 60, color(150, 150, 150), "Ammeter"));
  }

  //input box
  PopupInputBox input = new PopupInputBox(width/2, 35, 200, 60, "Type Component Value", "");
  PopupInputBox input2 = new PopupInputBox(width/2, 35, 200, 60, "Type Starting Voltage/Current", "");
  PopupInputBox editBox = new PopupInputBox(width/2, 35, 300, 60, "Type New Component Value", "");
  PopupInputBox editBox2 = new PopupInputBox(width/2, 35, 300, 60, "Type New Starting Voltage/Current", "");

  //popups for a source's type and settings (used for new sources and for editing one)
  ChoicePopup sourceChoice = new ChoicePopup("Choose the source type (click, or press 1-5)", WAVEFORMS);
  PopupInputBox sourceValueBox = new PopupInputBox(width/2, 35, 300, 60, "Type Source Voltage", "V");
  PopupInputBox freqBox = new PopupInputBox(width/2, 35, 300, 60, "Type Frequency", "Hz");
  PopupInputBox offsetBox = new PopupInputBox(width/2, 35, 300, 60, "Type DC Offset", "V");
  Component sourceTarget;//source the popups are for
  boolean sourceIsNew;//new sources are removed if escape is pressed
  String origWaveform;//an edited source's settings, put back if escape is pressed
  float origValue, origFrequency, origOffset;

  //asks before clearing the whole circuit
  ChoicePopup resetChoice = new ChoicePopup("Clear the whole circuit?", new String[] {"Yes, clear", "Cancel"});

  //remove everything and put the view back to normal
  void clearAll() {
    curves.clear();
    components.clear();
    nodes.clear();
    currentCurve = null;
    movingComp = null;
    movingWires.clear();
    dragCurve = null;
    editingComp = null;
    sourceTarget = null;
    sim = null;
    simulate = false;
    resetView();
  }

  boolean sourceDialogActive() {
    return sourceChoice.isActive || sourceValueBox.isActive || freqBox.isActive || offsetBox.isActive;
  }

  //ask for a source's type and settings, new sources are placed afterwards
  void startSourceDialog(Component source, boolean isNew) {
    sourceTarget = source;
    sourceIsNew = isNew;
    origWaveform = source.waveform;
    origValue = source.value;
    origFrequency = source.frequency;
    origOffset = source.offset;
    int current = 0;
    for (int i = 0; i < WAVEFORMS.length; i++) {
      if (WAVEFORMS[i].equals(source.waveform)) current = i;
    }
    sourceChoice.popUp(current);
  }

  void updateSourceDialog() {
    if (escapePressed) {
      escapePressed = false;
      sourceChoice.isActive = false;
      sourceValueBox.isActive = false;
      freqBox.isActive = false;
      offsetBox.isActive = false;
      if (sourceIsNew) {
        components.remove(sourceTarget);
      } else {
        sourceTarget.waveform = origWaveform;
        sourceTarget.value = origValue;
        sourceTarget.frequency = origFrequency;
        sourceTarget.offset = origOffset;
      }
      sourceTarget = null;
      return;
    }
    //editing keeps the current settings in the boxes, but a newly picked wave type starts fresh
    boolean wasWave = !sourceIsNew && !sourceTarget.waveform.equals("DC");

    if (sourceChoice.isActive) {
      sourceChoice.update();
      if (!sourceChoice.isActive) {
        boolean keepWave = wasWave;
        sourceTarget.waveform = WAVEFORMS[sourceChoice.chosen];
        if (sourceTarget.waveform.equals("DC")) {
          sourceValueBox.prompt = "Type Source Voltage";
        } else {
          sourceValueBox.prompt = "Type Amplitude (peak voltage)";
          if (!keepWave) {
            sourceTarget.frequency = 0;
            sourceTarget.offset = 0;
          }
        }
        sourceValueBox.popUp(sourceIsNew ? "" : str(sourceTarget.value));
      }
      return;
    }
    if (sourceValueBox.isActive) {
      sourceValueBox.update();
      if (!sourceValueBox.isActive) {
        sourceTarget.value = sourceValueBox.getValue();
        if (sourceTarget.waveform.equals("DC")) {
          sourceTarget.frequency = 0;
          sourceTarget.offset = 0;
          finishSourceDialog();
        } else {
          freqBox.popUp(sourceTarget.frequency > 0 ? str(sourceTarget.frequency) : "");
        }
      }
      return;
    }
    if (freqBox.isActive) {
      freqBox.update();
      if (!freqBox.isActive) {
        sourceTarget.frequency = freqBox.getValue();
        offsetBox.popUp(str(sourceTarget.offset));
      }
      return;
    }
    if (offsetBox.isActive) {
      offsetBox.update();
      if (!offsetBox.isActive) {
        sourceTarget.offset = offsetBox.getValue();
        finishSourceDialog();
      }
    }
  }

  void finishSourceDialog() {
    if (!sourceIsNew) invalidateResults();
    sourceTarget = null;
  }
  void update() {

    //if input box is active then only update that
    if (input !=null && input.isActive) {
      if (escapePressed) {
        input.isActive=false;
        components.remove(components.size()-1);
        return;
      }
      input.update();
      if (!input.isActive&&(currentComponent == "Capacitor" || currentComponent == "Inductor")) {
        input2.popUp();
      }
      return;
    }
    
    //second input box for if capacitor and inductor starting value is needed to be set
    if (input2.isActive) {
      if (escapePressed) {
        input2.isActive=false;
        components.remove(components.size()-1);
        return;
      }
      input2.update();
      return;
    }

    //asking whether to clear the whole circuit
    if (resetChoice.isActive) {
      if (escapePressed) {
        escapePressed = false;
        resetChoice.isActive = false;
        return;
      }
      resetChoice.update();
      if (!resetChoice.isActive) {
        //ignore the rest of this press so it doesn't land on whatever is under the popup
        if (mousePressed) pressConsumed = true;
        if (resetChoice.chosen == 0) clearAll();
      }
      return;
    }

    //popups asking for a source's type and settings
    if (sourceDialogActive()) {
      updateSourceDialog();
      return;
    }

    //input boxes for changing the value of an existing component
    if (editBox.isActive) {
      if (escapePressed) {
        escapePressed = false;
        editBox.isActive = false;
        editingComp = null;
        return;
      }
      editBox.update();
      if (!editBox.isActive) {
        editingComp.value = editBox.getValue();
        invalidateResults();
        if (editingComp.type == "Capacitor" || editingComp.type == "Inductor") {
          editBox2.popUp(str(editingComp.startingValue));
        } else {
          editingComp = null;
        }
      }
      return;
    }
    if (editBox2.isActive) {
      if (escapePressed) {
        escapePressed = false;
        editBox2.isActive = false;
        editingComp = null;
        return;
      }
      editBox2.update();
      if (!editBox2.isActive) {
        editingComp.startingValue = editBox2.getValue();
        invalidateResults();
        editingComp = null;
      }
      return;
    }

    //a component or wire being moved follows the mouse
    if (movingComp != null || dragCurve != null) {
      updateMove();
      return;
    }

    //this mouse press was used to pick up or drop something, so ignore it until released
    if (pressConsumed) {
      return;
    }

    //update status buttons, if one of them is pressed then do that and return so that nothing is accidentally placed there
    showGridButton.update();
    if (showGridButton.isPressed) {
      showGrid = !showGrid;
      delay(100);
      return;
    }

    //see above
    showJunctionButton.update();
    if (showJunctionButton.isPressed) {
      showJunction = !showJunction;
      delay(100);
      return;
    }

    //see above
    showLabelButton.update();
    if (showLabelButton.isPressed) {
      showLabel = !showLabel;
      delay(100);
      return;
    }

    //see above
    showCrosshairButton.update();
    if (showCrosshairButton.isPressed) {
      showCrosshair = !showCrosshair;
      delay(100);
      return;
    }

    //clear the whole circuit (asks first, Cancel is highlighted)
    resetButton.update();
    if (resetButton.isPressed) {
      resetChoice.popUp(1);
      pressConsumed = true;
      return;
    }

    //update component if one is being placed, then either place it or get rid of it
    for (Component c : components) {
      if (c.beingPlaced) {
        c.update();
        if (escapePressed) {
          //delete component
          components.remove(components.size()-1);
          escapePressed=false;
          return;
        }
        //update value from input box
        //(sources get their values from the source dialog instead)
        if (c.type != "Switch" && c.type != "Voltmeter" && c.type != "Ammeter"&& c.type != "Diode" && c.type != "Source") {
          c.value = input.getValue();
          c.startingValue = input2.getValue();
        }
        return;
      }
    }

    //check for component button presses
    for (Button b : buttons) {
      b.update();
      if (b.isPressed) {
        currentComponent = b.label;
        if (millis()>100+lastCircuitFinishedTime) {
          lastCircuitFinishedTime = millis();

          //sources ask for their type (DC, AC, ...) and settings first
          if (b.label == "Source") {
            Component source = new Component(0, b.label);
            components.add(source);
            startSourceDialog(source, true);
            return;
          }

          //open input box
          if (b.label != "Switch" && b.label != "Voltmeter" && b.label != "Ammeter"&& b.label != "Diode") {
            input.popUp();
          }

          //place new component
          components.add(new Component(0, b.label));
          return;
        }
      }
    }



    //if none of the aboce things are happening and left mouse hit
    if (mousePressed&&mouseButton==LEFT) {
      //if there is currently a connection being drawn
      if (currentCurve!=null&&currentCurve.active) {
        if (millis()>100+lastCircuitFinishedTime) {
          //currently drawing a line


          int gridX = round((wmx()) / (float) gridSize) * gridSize;
          int gridY = round((wmy()) / (float) gridSize) * gridSize;
          float k = gridX + gridY * pow(10, (round(log((float) width) / log(10.0)) ) ) * 10;

          //if current point hasn't been added then add
          if (!currentCurve.points.contains(new PVector(gridX, gridY))) {
            currentCurve.addPoint(wmx(), wmy());
          }

          //if you clicked on a node that isnt where you started
          if (nodes.containsKey((int) k)) {
            if (nodes.get((int) k)!= currentCurve.start) {

              //end the connectiion at the current point
              currentCurve.addPoint(wmx(), wmy());
              currentCurve.active=false;
              currentCurve.end = nodes.get((int) k);
              currentCurve.end.numConnections+=1;

              //println("This curve goes from " + currentCurve.start.net + " to " + currentCurve.end.net);
              lastCircuitFinishedTime = millis();
            }
          }
        }
        //if theres not a connection currently being drawn
      } else {
        //need to create a new line
        if (millis()>100+lastCircuitFinishedTime) {
          lastCircuitFinishedTime = millis();
          //create new curve
          currentCurve = new Curve(10);
          curves.add(currentCurve);
          currentCurve.start= addNode(wmx(), wmy());
          currentCurve.addPoint(wmx(), wmy());
          currentCurve.addPoint(wmx(), wmy());
        }
      }

      //if the right mouse button is pressed
    } else if (mousePressed&&mouseButton==RIGHT) {
      //create a new node
      if (millis()>100+lastCircuitFinishedTime) {
        CircuitNode n = addNode(wmx(), wmy());
        n.permanent = true;
        n.numConnections-=1;
        lastCircuitFinishedTime = millis();
      }
    }
    if (keyPressed) {
      //if escape is pressed
      if (escapePressed) {
        escapePressed = false;

        //if drawing connection currently then remove it
        if (currentCurve!=null && currentCurve.active) {
          currentCurve.start.numConnections--;
          curves.remove(curves.size()-1);
          float k = currentCurve.start.x + currentCurve.start.y * pow(10, (round(log((float) width) / log(10.0)) ) ) * 10;
          if (nodes.get((int) k ).numConnections <1 && !nodes.get((int) k ).permanent) {
            nodes.remove((int)k);
          }
          currentCurve = null;
          return;
        }

        //if enter is hit
      } else if (currentCurve!=null&&key == ENTER || key == RETURN) {
        // end curve at last point

        //println(currentCurve.points.size());

        //safety check
        if (currentCurve.active&&currentCurve.end==null) {
          //if curve has more than just an end point end at last point
          if (currentCurve.points.size()>2) {
            currentCurve.active = false;
            int x = (int) currentCurve.points.get(currentCurve.points.size()-1).x;
            int y = (int) currentCurve.points.get(currentCurve.points.size()-1).y;
            currentCurve.end= addNode(x, y);

            //if curve is no points other than the start delete curve
          } else {
            currentCurve.start.numConnections--;
            curves.remove(curves.size()-1);

            float k = currentCurve.start.x + currentCurve.start.y * pow(10, (round(log((float) width) / log(10.0)) ) ) * 10;
            if (nodes.get((int) k ).numConnections <1 && !nodes.get((int) k ).permanent) {
              nodes.remove((int)k);
            }
            currentCurve = null;
          }
        }
      }
    }
  }

  //main function for adding a new node
  CircuitNode addNode(int X, int Y) {

    //new circuit node(junction)
    int gridX = round((X) / (float) gridSize) * gridSize;
    int gridY = round((Y) / (float) gridSize) * gridSize;
    float k = gridX + gridY * pow(10, (round(log((float) width) / log(10.0)) ) ) * 10;

    //check for preexisting node
    if (nodes.containsKey((int) k)) {
      nodes.get((int) k).numConnections+=1;
      return(nodes.get((int) k));
    }
    //add new node
    CircuitNode node = new CircuitNode(gridX, gridY, str(k));
    nodes.put((int) k, node);
    return node;
  }

  //main display function
  void showCircuit () {

    //show grid
    if (showGrid) {
      //grid lines are 20 apart in the circuit, so they spread out when zoomed in
      stroke(200);
      float s = 20 * zoom;
      if (s >= 5) {
        for (float i = ((accumX % s) + s) % s; i < width; i += s) {
          line(i, 0, i, height);
        }
        for (float i = ((accumY % s) + s) % s; i < height; i += s) {
          line(0, i, width, i);
        }
      }
    }

    stroke(100);
    if (showCrosshair) {
      //through the grid point the mouse snaps to
      float gridX = round(wmx() / (float) gridSize) * gridSize * zoom + accumX;
      float gridY = round(wmy() / (float) gridSize) * gridSize * zoom + accumY;
      line(0, gridY, width, gridY);
      line(gridX, 0, gridX, height);
    }

    stroke(0);

    //whatever the mouse would pick up, or is moving, is drawn highlighted
    Component hoverComp = hoverComponent();
    Curve hoverWire = hoverCurve();

    //the circuit itself is drawn zoomed (everything already adds accumX/accumY, so zoom around that point)
    pushMatrix();
    translate(accumX, accumY);
    scale(zoom);
    translate(-accumX, -accumY);

    //draw connections
    for (Curve curve : curves) {
      if (curve == hoverWire || curve == dragCurve) {
        stroke(highlightColor);
      } else {
        stroke(50);
      }
      curve.drawCurve();
    }
    stroke(0);

    //draw components
    for (Component comp : components) {
      if (comp == hoverComp || comp == movingComp) {
        stroke(highlightColor);
      } else {
        stroke(0);
      }
      comp.drawComponent();
      stroke(0);
      if (showLabel) {
        comp.drawValue();
      }
    }

    //draw nodes
    if (showJunction) {
      CircuitNode hoverN = hoverNode();//node that Delete would remove is highlighted
      for (Map.Entry entry : nodes.entrySet()) {
        CircuitNode n = (CircuitNode) entry.getValue();
        if (n == hoverN) {
          n.drawHighlighted();
        } else {
          n.drawNode();
        }
      }
    }
    popMatrix();

    //values of the component under the mouse, and the find value/time popups, are drawn unzoomed
    for (int i = 0; i < components.size(); i++) {
      Component comp = components.get(i);
      comp.drawInfo();
      comp.findValues();
    }
    if (zoom != 1) {
      fill(0);
      textSize(14);
      textAlign(LEFT, BOTTOM);
      text("Zoom " + round(zoom * 100) + "%  (0: reset)", 120, height - 5);
      noFill();
    }

    //draw buttons
    for (Button b : buttons) {
      b.drawButton();
    }
    showGridButton.drawButton();
    showJunctionButton.drawButton();
    showLabelButton.drawButton();
    showCrosshairButton.drawButton();
    resetButton.drawButton();

    //draw input box
    if (input.isActive) {
      input.show();
    }
    if (input2.isActive) {
      input2.show();
    }
    if (editBox.isActive) {
      editBox.show();
    }
    if (editBox2.isActive) {
      editBox2.show();
    }
    sourceChoice.show();
    sourceValueBox.show();
    freqBox.show();
    offsetBox.show();
    resetChoice.show();
  }

  //----- moving, editing and deleting existing components and wires -----

  //true when nothing else is going on, so the mouse can pick things up
  boolean isIdle() {
    if (anyPopupActive()) return false;
    if (movingComp != null || dragCurve != null) return false;
    if (currentCurve != null && currentCurve.active) return false;
    for (Component comp : components) {
      if (comp.beingPlaced) return false;
    }
    return true;
  }

  int snapMouseX() {
    return round((wmx()) / (float) gridSize) * gridSize;
  }

  int snapMouseY() {
    return round((wmy()) / (float) gridSize) * gridSize;
  }

  //same key addNode uses for a grid position
  int nodeKey(int gridX, int gridY) {
    float k = gridX + gridY * pow(10, (round(log((float) width) / log(10.0)) ) ) * 10;
    return (int) k;
  }

  CircuitNode nodeAtMouse() {
    return nodes.get(nodeKey(snapMouseX(), snapMouseY()));
  }

  Component componentAtMouse() {
    for (Component comp : components) {
      if (!comp.beingPlaced && comp.isHovered()) return comp;
    }
    return null;
  }

  Curve curveAtMouse() {
    for (Curve curve : curves) {
      if (!curve.active && curve.segmentAt(wmx(), wmy()) >= 0) return curve;
    }
    return null;
  }

  boolean overAnyButton() {
    for (Button b : buttons) {
      if (b.over()) return true;
    }
    return showGridButton.over() || showJunctionButton.over() || showLabelButton.over() || showCrosshairButton.over() || resetButton.over();
  }

  //component a click would pick up right now (clicking a node still starts a wire)
  Component hoverComponent() {
    if (!isIdle() || overAnyButton() || nodeAtMouse() != null) return null;
    return componentAtMouse();
  }

  //wire a click would pick up right now
  Curve hoverCurve() {
    if (!isIdle() || overAnyButton() || nodeAtMouse() != null || componentAtMouse() != null) return null;
    return curveAtMouse();
  }

  //called when the mouse is pressed, returns true if the press picked up or dropped something
  boolean handleMoveClick() {
    if (movingComp != null) {
      dropComponent();
      return true;
    }
    if (dragCurve != null) {
      dropSegment();
      return true;
    }
    if (mouseButton != LEFT) return false;
    Component comp = hoverComponent();
    if (comp != null) {
      pickUp(comp);
      return true;
    }
    if (hoverCurve() != null) {
      return grabSegment();
    }
    return false;
  }

  //called when the mouse is released: drop if it was dragged
  void handleMoveRelease() {
    if (!moveDidMove) return;
    if (movingComp != null) {
      dropComponent();
    } else if (dragCurve != null) {
      dropSegment();
    }
  }

  //start moving a component, wires connected only to it will follow
  void pickUp(Component comp) {
    movingComp = comp;
    moveOrigX = comp.x;
    moveOrigY = comp.y;
    moveOrigRot = comp.rotation;
    movePressX = snapMouseX();
    movePressY = snapMouseY();
    moveOffX = comp.x - movePressX;
    moveOffY = comp.y - movePressY;
    moveDidMove = false;

    movingWires.clear();
    CircuitNode[] ends = {comp.node1, comp.node2};
    for (int e = 0; e < 2; e++) {
      //if another component shares this end the wires stay with that component
      if (sharedWithOther(ends[e], comp)) continue;
      for (Curve curve : curves) {
        if (curve.active) continue;
        if (curve.start == ends[e]) movingWires.add(new WireEnd(curve, true, e));
        if (curve.end == ends[e]) movingWires.add(new WireEnd(curve, false, e));
      }
    }
  }

  boolean sharedWithOther(CircuitNode node, Component comp) {
    for (Component other : components) {
      if (other != comp && !other.beingPlaced && (other.node1 == node || other.node2 == node)) return true;
    }
    return false;
  }

  //start moving the wire segment under the mouse
  boolean grabSegment() {
    Curve curve = curveAtMouse();
    if (curve == null) return false;
    dragSaved = copyPoints(curve.points);
    curve.points = simplifyPoints(curve.points);
    int i = curve.segmentAt(wmx(), wmy());
    if (i < 0) {
      curve.points = dragSaved;
      return false;
    }
    dragHorizontal = curve.points.get(i).y == curve.points.get(i+1).y;
    //if an end segment is moved, add a corner so the wire stays on its node
    if (i == 0) {
      curve.points.add(0, curve.points.get(0).copy());
      i++;
    }
    if (i + 1 == curve.points.size() - 1) {
      curve.points.add(curve.points.get(curve.points.size() - 1).copy());
    }
    dragCurve = curve;
    dragIndex = i;
    movePressX = snapMouseX();
    movePressY = snapMouseY();
    moveDidMove = false;
    return true;
  }

  //make what is being moved follow the mouse
  void updateMove() {
    int gx = snapMouseX();
    int gy = snapMouseY();
    if (gx != movePressX || gy != movePressY) moveDidMove = true;

    if (movingComp != null) {
      movingComp.x = gx + moveOffX;
      movingComp.y = gy + moveOffY;
      PVector[] ends = movingComp.endPoints();
      for (WireEnd we : movingWires) {
        we.curve.points = copyPoints(we.saved);
      }
      for (WireEnd we : movingWires) {
        we.curve.points = reroute(we.curve.points, we.atStart, ends[we.endIndex]);
      }
    } else if (dragCurve != null) {
      PVector a = dragCurve.points.get(dragIndex);
      PVector b = dragCurve.points.get(dragIndex + 1);
      if (dragHorizontal) {
        a.y = gy;
        b.y = gy;
      } else {
        a.x = gx;
        b.x = gx;
      }
    }
  }

  //put the component down and connect it (and its wires) to the nodes at its new position
  void dropComponent() {
    Component comp = movingComp;
    movingComp = null;
    CircuitNode old1 = comp.node1;
    CircuitNode old2 = comp.node2;
    PVector[] ends = comp.endPoints();
    CircuitNode new1 = addNode((int) ends[0].x, (int) ends[0].y);
    CircuitNode new2 = addNode((int) ends[1].x, (int) ends[1].y);
    comp.node1 = new1;
    comp.node2 = new2;

    //move the wires that followed over to the new nodes
    for (WireEnd we : movingWires) {
      CircuitNode oldNode = we.endIndex == 0 ? old1 : old2;
      CircuitNode newNode = we.endIndex == 0 ? new1 : new2;
      if (we.atStart) {
        we.curve.start = newNode;
      } else {
        we.curve.end = newNode;
      }
      newNode.numConnections++;
      oldNode.numConnections--;
    }
    movingWires.clear();

    old1.numConnections--;
    old2.numConnections--;
    removeIfOrphan(old1);
    removeIfOrphan(old2);
    invalidateResults();
  }

  void dropSegment() {
    dragCurve.points = simplifyPoints(dragCurve.points);
    dragCurve = null;
  }

  //put back whatever is being moved, returns true if something was
  boolean cancelMove() {
    if (movingComp != null) {
      movingComp.x = moveOrigX;
      movingComp.y = moveOrigY;
      movingComp.rotation = moveOrigRot;
      for (WireEnd we : movingWires) {
        we.curve.points = copyPoints(we.saved);
      }
      movingWires.clear();
      movingComp = null;
      return true;
    }
    if (dragCurve != null) {
      dragCurve.points = dragSaved;
      dragCurve = null;
      return true;
    }
    return false;
  }

  //change the value of the component under the mouse
  void editHovered() {
    if (!isIdle()) return;
    Component comp = componentAtMouse();
    if (comp == null || comp.type == "Switch" || comp.type == "Voltmeter" || comp.type == "Ammeter" || comp.type == "Diode") return;
    if (comp.type == "Source") {
      startSourceDialog(comp, false);
      return;
    }
    editingComp = comp;
    editBox.popUp(str(comp.value));
  }

  //delete the node, component or wire under the mouse,
  //or while drawing a wire, take back its last corner
  void deleteHovered() {
    if (currentCurve != null && currentCurve.active) {
      removeLastWirePoint();
      return;
    }
    CircuitNode node = hoverNode();
    if (node != null) {
      deleteNode(node);
      return;
    }
    Component comp = hoverComponent();
    if (comp != null) {
      deleteComponent(comp);
      return;
    }
    Curve curve = hoverCurve();
    if (curve != null) {
      deleteWire(curve);
    }
  }

  //node under the mouse that Delete would remove
  CircuitNode hoverNode() {
    if (!isIdle() || overAnyButton()) return null;
    return nodeAtMouse();
  }

  //remove the last corner of the wire being drawn, with none left the wire is cancelled
  void removeLastWirePoint() {
    //a new wire starts with two copies of its start point
    if (currentCurve.points.size() > 2) {
      currentCurve.points.remove(currentCurve.points.size() - 1);
    } else {
      currentCurve.start.numConnections--;
      curves.remove(currentCurve);
      removeIfOrphan(currentCurve.start);
      currentCurve = null;
    }
  }

  //remove a node and every wire connected to it
  //(a component's end can't be removed, so the node stays if a component uses it)
  void deleteNode(CircuitNode node) {
    for (Curve curve : new ArrayList<Curve>(curves)) {
      if (curve.start == node || curve.end == node) {
        deleteWire(curve);
      }
    }
    node.permanent = false;
    removeIfOrphan(node);
    invalidateResults();
  }

  void deleteComponent(Component comp) {
    components.remove(comp);
    comp.node1.numConnections--;
    comp.node2.numConnections--;
    removeIfOrphan(comp.node1);
    removeIfOrphan(comp.node2);
    invalidateResults();
  }

  void deleteWire(Curve curve) {
    curves.remove(curve);
    if (currentCurve == curve) currentCurve = null;
    curve.start.numConnections--;
    removeIfOrphan(curve.start);
    if (curve.end != null) {
      curve.end.numConnections--;
      removeIfOrphan(curve.end);
    }
    invalidateResults();
  }

  //remove a node that nothing is connected to anymore
  void removeIfOrphan(CircuitNode n) {
    int k = nodeKey(n.x, n.y);
    if (n.numConnections < 1 && !n.permanent && nodes.get(k) == n) {
      nodes.remove(k);
    }
  }

  //the circuit changed so old simulation results no longer apply
  void invalidateResults() {
    for (Component comp : components) {
      comp.simulated = false;
      comp.simulatedTransient = false;
      comp.valFound = false;
    }
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

//one end of a wire that follows a component while it is moved
class WireEnd {
  Curve curve;
  boolean atStart;//which end of the wire
  int endIndex;//which end of the component (0 = node1, 1 = node2)
  ArrayList<PVector> saved;//wire's points before the move

  WireEnd(Curve curve, boolean atStart, int endIndex) {
    this.curve = curve;
    this.atStart = atStart;
    this.endIndex = endIndex;
    saved = copyPoints(curve.points);
  }
}

ArrayList<PVector> copyPoints(ArrayList<PVector> pts) {
  ArrayList<PVector> out = new ArrayList<PVector>();
  for (PVector p : pts) {
    out.add(p.copy());
  }
  return out;
}

//remove repeated points and corners that aren't really corners
ArrayList<PVector> simplifyPoints(ArrayList<PVector> pts) {
  ArrayList<PVector> dedup = new ArrayList<PVector>();
  for (PVector p : pts) {
    if (dedup.size() > 0) {
      PVector last = dedup.get(dedup.size() - 1);
      if (last.x == p.x && last.y == p.y) continue;
    }
    dedup.add(p.copy());
  }
  if (dedup.size() == 0) return copyPoints(pts);
  if (dedup.size() == 1) {
    dedup.add(dedup.get(0).copy());
    return dedup;
  }
  ArrayList<PVector> out = new ArrayList<PVector>();
  out.add(dedup.get(0));
  for (int i = 1; i < dedup.size() - 1; i++) {
    PVector a = out.get(out.size() - 1);
    PVector b = dedup.get(i);
    PVector n = dedup.get(i + 1);
    if ((a.x == b.x && b.x == n.x) || (a.y == b.y && b.y == n.y)) continue;
    out.add(b);
  }
  out.add(dedup.get(dedup.size() - 1));
  return out;
}

//move one end of a wire to p, adding a corner so every segment stays horizontal or vertical
ArrayList<PVector> reroute(ArrayList<PVector> pts, boolean atStart, PVector p) {
  ArrayList<PVector> a = copyPoints(pts);
  if (atStart) java.util.Collections.reverse(a);
  int n = a.size();
  if (n >= 2) {
    PVector prev = a.get(n - 2);
    PVector last = a.get(n - 1);
    boolean wasHorizontal = prev.y == last.y && prev.x != last.x;
    a.set(n - 1, p.copy());
    if (prev.x != p.x && prev.y != p.y) {
      if (wasHorizontal) {
        a.add(n - 1, new PVector(p.x, prev.y));
      } else {
        a.add(n - 1, new PVector(prev.x, p.y));
      }
    }
  } else if (n == 1) {
    a.set(0, p.copy());
  }
  ArrayList<PVector> out = simplifyPoints(a);
  if (atStart) java.util.Collections.reverse(out);
  return out;
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

//class for a node/junction of the circuit design

class CircuitNode {

  int x;
  int y;
  char label;//
  boolean labelNode = false;
  String net;
  int numConnections = 1;
  boolean permanent = false;//if placed manually using right click then it is permanent(doesnt get removed by escape or enter)
  boolean explored;//used for convert

  CircuitNode(int x, int y, String netName) {
    this.x = x;
    this.y = y;
    this.net = netName;
  }

  void drawNode () {
    if (numConnections>=2) {
      fill(0);
    }
    circle(x+accumX, y+accumY, 10);
    noFill();
    if(labelNode){
       text(label,x-10+accumX,y-10+accumY);
    }
  }

  //drawn bigger and in blue when the mouse is over it (Delete would remove it)
  void drawHighlighted() {
    stroke(highlightColor);
    if (numConnections>=2) {
      fill(highlightColor);
    }
    circle(x+accumX, y+accumY, 14);
    noFill();
    stroke(0);
    if(labelNode){
       fill(0);
       text(label,x-10+accumX,y-10+accumY);
       noFill();
    }
  }
  
  //used to label by graph character for checking purposes
  void label(char label){
    labelNode = true;
    this.label = label;
    
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

// class for creating a button that can be used to trigger events
class Button {
  //variables
  float x, y, w, h;
  color btnColor;
  boolean isPressed;
  String label;

  Button(float x, float y, float w, float h, color btnColor, String label) {
    this.x = x - w / 2; // Centering the button
    this.y = y - h / 2;
    this.w = w;
    this.h = h;
    this.btnColor = btnColor;
    this.isPressed = false;
    this.label = label;
  }

  void update() {
    //check for press
    if (mousePressed && mouseButton == LEFT &&
      mouseX > x && mouseX < x + w &&
      mouseY > y && mouseY < y + h) {
      isPressed = true;
    } else {
      isPressed = false;
    }
  }

  //is the mouse over the button
  boolean over() {
    return mouseX > x && mouseX < x + w && mouseY > y && mouseY < y + h;
  }

  void drawButton() {
    fill(isPressed ? btnColor - 50 : btnColor); // Darken when pressed
    stroke(0);
    strokeWeight(2);
    rect(x, y, w, h, 10); // Rounded corners

    fill(0);
    textAlign(CENTER, CENTER);
    textSize(16);
    text(label, x + w / 2, y + h / 2);
    noFill();
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

//class for creating connection between nodes

class Curve {
  ArrayList<PVector> points;
  boolean active;
  int gridSize;
  CircuitNode start;
  CircuitNode end;

  Curve(int size) {
    points = new ArrayList<PVector>();
    active = true;
    gridSize = size;
  }

  //add point to circuit
  void addPoint(float x, float y) {
    if (!active) return;
    float gridX = round(x / (float)gridSize) * gridSize;
    float gridY = round(y / (float)gridSize) * gridSize;

    //enforce 90 degree turns
    if (!points.isEmpty()) {
      PVector last = points.get(points.size() - 1);
      if (abs(gridX - last.x) < abs(gridY - last.y)) {
        gridX = last.x;
      } else {
        gridY = last.y;
      }
    }

    points.add(new PVector(gridX, gridY));
  }

  void drawCurve() {
    if (points.size() < 2) return;

    //stroke(0);
    noFill();
    beginShape();

    //if active add two points to show what circuit would be if placed
    if (active) {
      this.addPoint(wmx(), wmy());
      this.addPoint(wmx(), wmy());
    }

    //draw points
    for (PVector p : points) {
      vertex(p.x+accumX, p.y+accumY);
    }

    //if active remove the two points previously added
    if (active) {
      points.remove(points.size() - 1);
      points.remove(points.size() - 1);
    }

    endShape();
  }

  //index of the segment within 5 screen pixels of (px, py), or -1 if none
  int segmentAt(float px, float py) {
    float t = 5 / zoom;
    for (int i = 0; i < points.size() - 1; i++) {
      PVector a = points.get(i);
      PVector b = points.get(i + 1);
      if (a.x == b.x && a.y == b.y) continue;
      if (a.y == b.y) {
        if (abs(py - a.y) <= t && px >= min(a.x, b.x) - t && px <= max(a.x, b.x) + t) return i;
      } else if (a.x == b.x) {
        if (abs(px - a.x) <= t && py >= min(a.y, b.y) - t && py <= max(a.y, b.y) + t) return i;
      }
    }
    return -1;
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//class for a component when drawing circuit

class Component {
  int x = -10000;
  int y = -10000;
  float value;//this is the value of the components
  ArrayList<Float> voltages;
  ArrayList<Float> currents;
  ArrayList<Float> times;
  float voltage = 0;
  float current = 0;
  float startingValue = 0;
  //source settings: waveform is one of WAVEFORMS, value is the DC or peak voltage
  String waveform = "DC";
  float frequency = 0;
  float offset = 0;
  String type;
  int rotation = 0;
  boolean simulated = false;
  boolean simulatedTransient = false;
  boolean beingPlaced = true;
  int id;
  boolean findValueAtTime = false;
  boolean findTimeAtVoltage = false;
  boolean findTimeAtCurrent = false;
  PopupInputBox fvat = new PopupInputBox(1000/2, 35, 300, 60, "What time would you like the values of?", "");
  PopupInputBox ftav = new PopupInputBox(1000/2, 35, 300, 60, "What voltage would you like the time of?", "");
  PopupInputBox ftac = new PopupInputBox(1000/2, 35, 300, 60, "What current would you like the time of?", "");

  float time;
  boolean valFound = false;

  Chart chart;

  CircuitNode node1;
  CircuitNode node2;

  Component(float val, String type) {
    this.value = val;
    this.type = type;
    delay(100);

    //println(value);
  }

  void update() {
    //only updates if it is being placed

    //move to grid
    x = round((wmx()) / (float) gridSize) * gridSize;
    y = round((wmy()) / (float) gridSize) * gridSize;

    //rotate
    if (keyPressed&&key=='r') {
      rotation += 90;
      delay(100);
    }

    //place and add nodes
    if (mousePressed) {
      beingPlaced = false;

      if (rotation%360 ==0) {
        node1 = c.addNode(x+50, y);
        node2 = c.addNode(x-50, y);
      } else if (rotation%360 ==90) {
        node1 = c.addNode(x, y+50);
        node2 = c.addNode(x, y-50);
      } else if (rotation%360 ==180) {
        node1 = c.addNode(x-50, y);
        node2 = c.addNode(x+50, y);
      } else if (rotation%360 ==270) {
        node1 = c.addNode(x, y-50);
        node2 = c.addNode(x, y+50);
      }
      delay(100);
    }
  }

  //positions of node1 and node2 for the current position and rotation (same as when placing)
  PVector[] endPoints() {
    int r = (rotation % 360 + 360) % 360;
    if (r == 0) return new PVector[] {new PVector(x+50, y), new PVector(x-50, y)};
    if (r == 90) return new PVector[] {new PVector(x, y+50), new PVector(x, y-50)};
    if (r == 180) return new PVector[] {new PVector(x-50, y), new PVector(x+50, y)};
    return new PVector[] {new PVector(x, y-50), new PVector(x, y+50)};
  }

  //is the mouse over the component
  boolean isHovered() {
    return rotation%180==0&&wmx()>x-40&&wmx()<x+40&&wmy()>y-25&&wmy()<y+25||rotation%180==90&&wmx()>x-25&&wmx()<x+25&&wmy()>y-40&&wmy()<y+40;
  }

  // Convert value to readable engineering notation
  String formatValue(float val, int decimals) {
    String[] prefixes = {"p", "n", "u", "m", "", "k", "M", "G"};
    float[] scales = {1e-12, 1e-9, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9};

    for (int i = 0; i < scales.length; i++) {
      if (Math.abs(val) >= scales[i] && (i == scales.length - 1 || Math.abs(val) < scales[i + 1])) {
        return nf(val / scales[i], 1, decimals) + prefixes[i];
      }
    }
    return nf(val, 1, decimals);
  }

  void findValues(){
    
    //find the value ar a set time
    if (findValueAtTime) {
      if (fvat.isActive) {
        if (key==ESC) {
          fvat.isActive=false;
          findValueAtTime=false;
          return;
        }
        fvat.show();
        fvat.update();
        if (!fvat.isActive) {
          //if time has been inputed
          fvat.isActive=false;
          println("FVAT");
          findValueAtTime=false;
          float val = times.get(0);
          boolean start = val<fvat.getValue();
          int i = 0;
          //go through until value is found
          while (i<times.size()&&start==(times.get(i)<fvat.getValue())) {
            i++;
          }
          if (i<times.size()) {
            voltage = voltages.get(i);
            current = currents.get(i);
            time = fvat.getValue();
            //println("Voltage at time "+fvat.getValue()+":"+voltages.get(i));
            //println("Current at time "+fvat.getValue()+":"+currents.get(i));
            valFound=true;
          }
        }
        return;
      } else {
        fvat.popUp();
        return;
      }
    }
    //find the time at a voltage
    if (findTimeAtVoltage) {
      if (ftav.isActive) {
        if (key==ESC) {
          ftav.isActive=false;
          findTimeAtVoltage=false;

          return;
        }
        ftav.update();
        ftav.show();
        if (!ftav.isActive) {
          //if voltage is inputed
          ftav.isActive=false;
          println("FTAV");
          findTimeAtVoltage=false;
          float val = voltages.get(0);
          boolean start = abs(val)<ftav.getValue();
          int i = 0;
          //loop through until voltage is found
          while (i<voltages.size()&&start==(abs(voltages.get(i))<ftav.getValue())) {
            i++;
          }
          if (i<voltages.size()) {
            voltage = ftav.getValue();
            current = currents.get(i);
            time = times.get(i);
            valFound = true;
          } else {
            println(i);
          }
        }
        return;
      } else {
        ftav.popUp();
        return;
      }
    }

    //find time at current
    if (findTimeAtCurrent) {
      if (ftac.isActive) {
        if (key==ESC) {
          ftac.isActive=false;
          findTimeAtCurrent=false;

          return;
        }
        ftac.update();
        ftac.show();
        if (!ftac.isActive) {
          //if current has been inputted
          ftac.isActive=false;
          println("FTAC");
          findTimeAtCurrent=false;
          float val = currents.get(5);
          boolean start = val<ftac.getValue();
          int i = 5;
          //loop through until current is fine
          while (i<currents.size()&&start==(currents.get(i)<ftac.getValue())) {
            i++;
          }
          if (i<currents.size()) {
            current = ftac.getValue();
            voltage = voltages.get(i);
            time = times.get(i);
            valFound = true;
          }
        }
        return;
      } else {
        ftac.popUp();
        return;
      }
    }
  }

  //small picture of the source's wave, drawn inside its circle
  void drawWaveGlyph() {
    pushMatrix();
    translate(x+accumX, y+accumY);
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
    popMatrix();
  }

  // Draw rotated scientific notation at (x, y)
  void drawValue() {
    
    //format value add add unit
    String display = formatValue(value, 1);
    switch (type) {
    case "Source":
      display+="V";
      if (!waveform.equals("DC")) {
        //peak voltage and frequency, plus the offset if there is one
        display += "pk " + formatValue(frequency, 1) + "Hz";
        if (offset != 0) display += "\n" + (offset > 0 ? "+" : "") + formatValue(offset, 1) + "V offset";
      }
      break;
    case "Resistor":
      display+="Ω";
      break;
    case "Capacitor":
      display+="f";
      break;
    case "Inductor":
      display+="H";
      break;
    default:
      return;
    }

    //display formatted value
    pushMatrix();
    translate(x+accumX, y+accumY);
    fill(0);
    textSize(16);
    if (type == "Source" && !waveform.equals("DC")) {
      //longer label: under the source, or beside it when it is vertical
      if (rotation % 180 == 0) {
        textAlign(CENTER, TOP);
        text(display, 0, 30);
      } else {
        textAlign(LEFT, CENTER);
        text(display, 32, 0);
      }
    } else {
      rotate(radians(rotation));
      translate(30, 30); // Move to the position after rotating
      rotate(radians(-rotation));
      textAlign(CENTER, CENTER);
      text(display, 0, 0);
    }

    noFill();
    popMatrix();
  }


  //draw the component
  void drawComponent() {

    //source draw
    if (type=="Source") {

      if (waveform.equals("DC")) {
        //battery symbol
        drawRotatedLine(x-50, y, x-5, y, rotation, x, y);
        drawRotatedLine(x+50, y, x+5, y, rotation, x, y);
        drawRotatedLine(x-5, y-30, x-5, y+30, rotation, x, y);
        drawRotatedLine(x+5, y-20, x+5, y+20, rotation, x, y);
      } else {
        //circle with the shape of the wave inside
        drawRotatedLine(x-50, y, x-25, y, rotation, x, y);
        drawRotatedLine(x+50, y, x+25, y, rotation, x, y);
        noFill();
        circle(x+accumX, y+accumY, 50);
        drawWaveGlyph();
      }

      //plus sign on the node2 side
      drawRotatedLine(x-20, y-25, x-10, y-25, rotation, x, y);
      drawRotatedLine(x-15, y-20, x-15, y-30, rotation, x, y);

      //resistor draw
    } else if (type=="Resistor") {

      int h = 12;
      drawRotatedLine(x-50, y, x-24, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+24, y, rotation, x, y);
      for (int i = -24; i<24; i+=12) {
        drawRotatedLine(x+i, y, x+i+3, y+h, rotation, x, y);
        drawRotatedLine(x+i+9, y-h, x+i+3, y+h, rotation, x, y);
        drawRotatedLine(x+i+9, y-h, x+i+12, y, rotation, x, y);
      }

      //capacitor draw
    } else if (type=="Capacitor") {

      drawRotatedLine(x-50, y, x-5, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+5, y, rotation, x, y);
      drawRotatedLine(x-5, y-20, x-5, y+20, rotation, x, y);
      drawRotatedLine(x+5, y-20, x+5, y+20, rotation, x, y);

      //diode draw
    } else if (type=="Diode") {

      drawRotatedLine(x-50, y, x-15, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+15, y, rotation, x, y);
      drawRotatedLine(x-15, y-15, x-15, y+15, rotation, x, y);
      drawRotatedLine(x+15, y-15, x+15, y+15, rotation, x, y);
      drawRotatedLine(x+15, y-15, x-15, y, rotation, x, y);
      drawRotatedLine(x+15, y+15, x-15, y, rotation, x, y);

      //switch draw
    } else if (type=="Switch") {

      drawRotatedLine(x-50, y, x-15, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+15, y, rotation, x, y);
      drawRotatedLine(x+15, y-15, x-15, y, rotation, x, y);

      //voltmeter draw
    } else if (type=="Voltmeter") {
      noFill();
      circle(x, y, 50);
      drawRotatedText("V", x, y, rotation);
      drawRotatedLine(x-50, y, x-25, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+25, y, rotation, x, y);

      //ammeter draw
    } else if (type=="Ammeter") {
      noFill();
      circle(x, y, 50);
      drawRotatedText("A", x, y, rotation);
      drawRotatedLine(x-50, y, x-25, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+25, y, rotation, x, y);

      //inductor draw
    } else if (type=="Inductor") {
      drawRotatedLine(x-50, y, x-30, y, rotation, x, y);
      drawRotatedLine(x+50, y, x+30, y, rotation, x, y);
      for (int i = -30; i<30; i+=15) {
        drawRotatedArc(x-i-7.5, y, 15, 30, 0, 180, rotation, x, y);
      }
    }
  }

  //simulated values (and the chart) of the component under the mouse, drawn in the corner of the screen
  void drawInfo() {
    if (simulated) {
      //if hovering over component show data
      if (isHovered()) {
        textSize(16);
        textAlign(RIGHT, CENTER);
        text(formatValue(abs(voltage), 3)+"V", 80, height - 60);
        text(formatValue(abs(current), 3)+"A", 80, height - 40);
        text(formatValue(abs(voltage*current), 2)+"W", 80, height - 20);
      }
    } else if (simulatedTransient) {
      //if hovering over component show data
      if (isHovered()) {

        if (valFound) {
          textSize(16);
          textAlign(RIGHT, CENTER);
          text(formatValue(abs(voltage), 2)+"V", 80, height - 60);
          text(formatValue(abs(current), 2)+"A", 80, height - 40);
          text(formatValue(abs(voltage*current), 2)+"W", 80, height - 20);
          text(formatValue(abs(time), 2)+"s", 80, height - 80);
        }
        chart.display();

        //check for if the user wants to find a value or time
        if (key == 't') {
          findValueAtTime = true;
        }
        if (key == 'v') {
          findTimeAtVoltage = true;
        }
        if (key == 'c') {
          findTimeAtCurrent = true;
        }
      }
    }
  }

  //function that draws a line based on the rotation of the component
  void drawRotatedLine(float x1, float y1, float x2, float y2, float rotation, float midX, float midY) {
    pushMatrix();
    translate(accumX, accumY);
    // Compute the relative positions of the points to the midpoint
    float relX1 = x1 - midX;
    float relY1 = y1 - midY;
    float relX2 = x2 - midX;
    float relY2 = y2 - midY;

    float newX1, newY1, newX2, newY2;

    // Normalize rotation to 0, 90, 180, or 270 degrees
    rotation = (rotation % 360 + 360) % 360;

    // Apply 90-degree rotations
    if (rotation == 90) {
      newX1 = midX - relY1;
      newY1 = midY + relX1;
      newX2 = midX - relY2;
      newY2 = midY + relX2;
    } else if (rotation == 180) {
      newX1 = midX - relX1;
      newY1 = midY - relY1;
      newX2 = midX - relX2;
      newY2 = midY - relY2;
    } else if (rotation == 270) {
      newX1 = midX + relY1;
      newY1 = midY - relX1;
      newX2 = midX + relY2;
      newY2 = midY - relX2;
    } else { // 0 degrees (no rotation)
      newX1 = x1;
      newY1 = y1;
      newX2 = x2;
      newY2 = y2;
    }

    line(newX1, newY1, newX2, newY2);
    popMatrix();
  }

  //function that draws text based on the rotation of the component
  void drawRotatedText(String txt, float x, float y, int rotation) {
    pushMatrix();
    translate(x+accumX, y+accumY);  // Move to the text location

    // Normalize rotation to 0, 90, 180, or 270 degrees
    rotation = (rotation % 360 + 360) % 360;

    // Apply the correct rotation
    if (rotation == 90) {
      rotate(HALF_PI);
    } else if (rotation == 180) {
      rotate(PI);
    } else if (rotation == 270) {
      rotate(PI + HALF_PI);
    } else { // 0 degrees
    }
    textAlign(CENTER, CENTER);
    textSize(40);
    //stroke(1);
    text(txt, 0, 0);  // Draw text at new rotated position
    popMatrix();
  }

  //function that draws arc based on the rotation of the component
  void drawRotatedArc(float centerX, float centerY, float w, float h, float startAngle, float stopAngle,
    int rotation, float pivotX, float pivotY) {
    noFill();
    pushMatrix();

    // Translate to the pivot point
    translate(pivotX+accumX, pivotY+accumY);

    // Normalize rotation to 0, 90, 180, or 270 degrees
    rotation = (rotation % 360 + 360) % 360;

    // Apply 90-degree rotation
    if (rotation == 90) {
      rotate(HALF_PI);
    } else if (rotation == 180) {
      rotate(PI);
    } else if (rotation == 270) {
      rotate(PI + HALF_PI);
    }

    // Translate to the arc's center relative to pivot, then draw
    translate(centerX - pivotX, centerY - pivotY);
    arc(0, 0, w, h, radians(startAngle), radians(stopAngle));

    popMatrix();
  }
}
