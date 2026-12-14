//The left side column (adding parts, simulating, display settings, controls, reset)
//and the dialogs used to type in values. Styled to match the results panel (Results.pde).

final int SIDEBAR_W = 216;
final int UI_HEADER_H = 36;
final int DIALOG_HEADER_H = 34;
color DANGER = 0xffC92A2A;
String[] WAVE_NAMES = {"DC", "Sine", "Square", "Triangle", "Sawtooth"};
String VALUE_CHARS = "0123456789.-+eEpnumkKMG";

Sidebar sidebar = new Sidebar();
Dialog dialog = null;//only one dialog is open at a time
boolean shiftDown = false;

//middle of the drawing area (right of the side column)
float canvasMidX() {
  return SIDEBAR_W + (width - SIDEBAR_W) / 2.0;
}

boolean inRect(float mx, float my, float[] r) {
  return r != null && mx >= r[0] && mx <= r[0] + r[2] && my >= r[1] && my <= r[1] + r[3];
}

//----- typing values -----

java.util.regex.Pattern VALUE_PATTERN = java.util.regex.Pattern.compile("^\\s*([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?)\\s*([pnumkKMG])?\\s*$");

//number typed by the user ("4.7k", "1e-3", "-5", "10 u"), or NaN
float parseValue(String text) {
  java.util.regex.Matcher m = VALUE_PATTERN.matcher(text);
  if (!m.matches()) return Float.NaN;
  double v = Double.parseDouble(m.group(1));
  String p = m.group(2);
  if (p != null) {
    if (p.equals("p")) v *= 1e-12;
    else if (p.equals("n")) v *= 1e-9;
    else if (p.equals("u")) v *= 1e-6;
    else if (p.equals("m")) v *= 1e-3;
    else if (p.equals("k") || p.equals("K")) v *= 1e3;
    else if (p.equals("M")) v *= 1e6;
    else if (p.equals("G")) v *= 1e9;
  }
  return (float) v;
}

//up to 6 digits without trailing zeros
String trimNumber(double v) {
  if (v == 0) return "0";
  return new java.math.BigDecimal(v).round(new java.math.MathContext(6)).stripTrailingZeros().toPlainString();
}

//short text for a value that parseValue reads back: 4700 -> "4.7k", 1e-6 -> "1u", 0.5 -> "0.5"
String siText(double v) {
  if (Double.isNaN(v) || Double.isInfinite(v)) return "";
  double a = Math.abs(v);
  if (a == 0 || (a >= 0.01 && a < 1000)) return trimNumber(v);
  double[] scales = {1e9, 1e6, 1e3, 1, 1e-3, 1e-6, 1e-9, 1e-12};
  String[] prefixes = {"G", "M", "k", "", "m", "u", "n", "p"};
  for (int i = 0; i < scales.length; i++) {
    if (a >= scales[i] * 0.9999995) return trimNumber(v / scales[i]) + prefixes[i];
  }
  return trimNumber(v);
}

//value with a unit, up to 6 digits and no trailing zeros: 4700 -> "4.7 kohm"
String engTrim(double v, String unit) {
  String s = eng(v, unit, 6);
  int sp = s.indexOf(' ');
  String num = s.substring(0, sp);
  if (num.indexOf('.') >= 0) {
    while (num.endsWith("0")) num = num.substring(0, num.length() - 1);
    if (num.endsWith(".")) num = num.substring(0, num.length() - 1);
  }
  return num + s.substring(sp);
}

String withArticle(String word) {
  return ("aeiou".indexOf(Character.toLowerCase(word.charAt(0))) >= 0 ? "an " : "a ") + word;
}

//points of the small wave picture for each source type
float[][] wavePoints(int k) {
  if (k == 0) return new float[][] {{-14, -3}, {14, -3}};
  if (k == 2) return new float[][] {{-14, 0}, {-14, -8}, {0, -8}, {0, 8}, {14, 8}, {14, 0}};
  if (k == 3) return new float[][] {{-14, 0}, {-7, -8}, {7, 8}, {14, 0}};
  if (k == 4) return new float[][] {{-14, 8}, {0, -8}, {0, 8}, {14, -8}};
  float[][] pts = new float[21][];
  for (int i = 0; i <= 20; i++) pts[i] = new float[] {-14 + 28 * i / 20.0, -8 * sin(TWO_PI * i / 20.0)};
  return pts;
}

//----- small drawing helpers (same look as the results panel) -----

//style: "primary", "danger" or "secondary"
void uiButton(float[] r, String label, String style, boolean focused) {
  boolean over = inRect(mouseX, mouseY, r);
  boolean down = over && mousePressed;
  strokeWeight(1);
  if (style.equals("primary") || style.equals("danger")) {
    color base = style.equals("danger") ? DANGER : highlightColor;
    noStroke();
    fill(down ? lerpColor(base, color(0), 0.25) : over ? lerpColor(base, color(0), 0.12) : base);
    rect(r[0], r[1], r[2], r[3], 5);
    if (focused) {
      noFill();
      stroke(highlightColor);
      strokeWeight(1.5);
      rect(r[0] - 3, r[1] - 3, r[2] + 6, r[3] + 6, 7);
    }
    noStroke();
    fill(255);
  } else {
    stroke(focused ? highlightColor : color(160));
    strokeWeight(focused ? 2 : 1);
    fill(down ? 210 : over ? 225 : 240);
    rect(r[0], r[1], r[2], r[3], 5);
    noStroke();
    fill(30);
  }
  textAlign(CENTER, CENTER);
  textSize(13);
  text(label, r[0] + r[2] / 2, r[1] + r[3] / 2 - 1);
}

//ticked box in the results list style
void uiCheckbox(float x, float y, boolean on, boolean enabled) {
  strokeWeight(1.5);
  color c = enabled ? highlightColor : color(190);
  stroke(on ? c : (enabled ? color(150) : color(200)));
  if (on) fill(c);
  else noFill();
  rect(x, y - 6, 12, 12, 3);
  if (on) {
    stroke(255);
    line(x + 3, y, x + 5.5, y + 3);
    line(x + 5.5, y + 3, x + 9.5, y - 3);
  }
}

//small rounded box with a key's name in it
void keyBadge(String label, float xRight, float y, boolean light) {
  textSize(11);
  float w = max(18, textWidth(label) + 8);
  noStroke();
  fill(light ? color(255, 255, 255, 60) : color(235));
  rect(xRight - w, y - 9, w, 18, 4);
  fill(light ? color(255) : color(100));
  textAlign(CENTER, CENTER);
  text(label, xRight - w / 2, y - 1);
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//left side column

class Sidebar {
  Component[] samples = new Component[PART_TYPES.length];//one of each part for the pictures on the add buttons
  String[] toggleNames = {"Grid", "Nodes", "Part values", "Crosshair", "Results panel", "Results on parts"};

  //where everything goes (worked out again every frame from the window size)
  float[][] partRects = new float[PART_TYPES.length][];
  float[] simRect, liveRect, zoomOut, zoomIn, zoomReset, resetRect;
  float[][] toggleRects = new float[toggleNames.length][];
  float addLabelY, simNoteY, showLabelY, zoomY, controlsY;

  Sidebar() {
    for (int i = 0; i < PART_TYPES.length; i++) {
      samples[i] = new Component(0, PART_TYPES[i]);
      samples[i].x = 0;
      samples[i].y = 0;
      if (PART_TYPES[i].equals("Source")) samples[i].waveform = "Sine (AC)";
    }
  }

  boolean contains(float mx, float my) {
    return mx >= 0 && mx < SIDEBAR_W && my >= 0 && my <= height;
  }

  void layout() {
    float W = SIDEBAR_W;
    float y = UI_HEADER_H + 14;
    addLabelY = y;
    y += 12;
    //a grid of tiles, three across
    int cols = 3;
    float gap = 6;
    float tw = floor((W - 20 - gap * (cols - 1)) / cols);
    float th = 50;
    for (int i = 0; i < PART_TYPES.length; i++) {
      partRects[i] = new float[] {10 + (i % cols) * (tw + gap), y + (i / cols) * (th + gap), tw, th};
    }
    y += ceil(PART_TYPES.length / (float) cols) * (th + gap) + 4;
    simRect = new float[] {10, y, W - 90, 36};
    liveRect = new float[] {W - 74, y, 64, 36};
    y += 36;
    simNoteY = y + 12;
    y += 34;
    showLabelY = y;
    y += 10;
    for (int i = 0; i < toggleNames.length; i++) {
      toggleRects[i] = new float[] {6, y, W - 12, 24};
      y += 24;
    }
    y += 8;
    zoomY = y + 11;
    zoomOut = new float[] {W - 128, y, 26, 22};
    zoomIn = new float[] {W - 98, y, 26, 22};
    zoomReset = new float[] {W - 68, y, 58, 22};
    y += 22;
    controlsY = y + 22;
    resetRect = new float[] {10, max(height - 46, y + 40), W - 20, 34};
  }

  boolean toggleOn(int i) {
    if (i == 0) return showGrid;
    if (i == 1) return showJunction;
    if (i == 2) return showLabel;
    if (i == 3) return showCrosshair;
    if (i == 4) return results.showing();
    return results.showTags();
  }

  boolean toggleEnabled(int i) {
    return i < 4 || results.active();
  }

  void toggle(int i) {
    if (i == 0) showGrid = !showGrid;
    else if (i == 1) showJunction = !showJunction;
    else if (i == 2) showLabel = !showLabel;
    else if (i == 3) showCrosshair = !showCrosshair;
    else if (i == 4) results.hidden = !results.hidden;
    else results.tagsHidden = !results.tagsHidden;
  }

  //the part being placed, moved or drawn decides what the controls list shows: {title, "1" if active, then key, description pairs}
  String[] controls() {
    if (dialog != null) return new String[] {"CONTROLS", "", "Tab", "next box", "Enter", "OK", "Esc", "cancel"};
    Component placing = c.placingComponent();
    if (placing != null) {
      String noun = partDef(placing.type).noun;
      return new String[] {"Placing " + withArticle(noun), "1", "Click", "put it down", "R", "rotate", "Esc", "cancel"};
    }
    if (c.movingComp != null) return new String[] {"Moving a part", "1", "Click", "drop it here", "R", "rotate", "Esc", "put it back"};
    if (c.dragCurve != null) return new String[] {"Moving a wire", "1", "Click", "drop it here", "Esc", "put it back"};
    if (c.currentCurve != null && c.currentCurve.active) {
      return new String[] {"Drawing a wire", "1", "Click", "add a corner", "Click a node", "connect to it", "Enter", "end it here",
        "Backspace", "undo a corner", "Esc", "cancel the wire"};
    }
    ArrayList<String> l = new ArrayList<String>();
    l.add("CONTROLS");
    l.add("");
    if (live != null) {
      String[] r = {"Click switch", "flip it", "Scroll pot", "turn it", "Space", "pause / run", "[  ]", "slower / faster", "L", "stop"};
      for (String s : r) l.add(s);
    } else if (results.active() && results.isTransient()) {
      String[] r = {"Space", "play / pause", "Arrows", "step the time", "Home  End", "start / end", "T", "go to a time",
        "V / C", "find a voltage / current", "F", "fit the plots"};
      for (String s : r) l.add(s);
    }
    String[] idle = {"Click grid", "start a wire", "Right-click", "add a node", "Drag", "move a part or wire", "Hover + E", "edit a part",
      "Hover + Del", "delete it", "Middle-drag", "pan", "Scroll  + -", "zoom", "0", "reset the view"};
    for (String s : idle) l.add(s);
    return l.toArray(new String[0]);
  }

  void draw() {
    layout();
    float W = SIDEBAR_W;
    noStroke();
    fill(250);
    rect(0, 0, W, height);
    stroke(180);
    strokeWeight(1);
    line(W, 0, W, height);

    //header
    noStroke();
    fill(238);
    rect(0, 0, W, UI_HEADER_H);
    stroke(210);
    line(0, UI_HEADER_H, W, UI_HEADER_H);
    noStroke();
    fill(20);
    textSize(15);
    textAlign(LEFT, CENTER);
    text("Circuit Simulator", 14, UI_HEADER_H / 2 - 1);

    sectionLabel("ADD A PART", addLabelY);
    for (int i = 0; i < PART_TYPES.length; i++) drawPart(i);

    //simulate
    uiButton(simRect, "", "primary", false);
    noStroke();
    fill(255);
    triangle(simRect[0] + 14, simRect[1] + 12, simRect[0] + 14, simRect[1] + 24, simRect[0] + 24, simRect[1] + 18);
    textSize(14);
    textAlign(LEFT, CENTER);
    text("Simulate", simRect[0] + 32, simRect[1] + 17);
    keyBadge("S", simRect[0] + simRect[2] - 10, simRect[1] + 18, true);
    //live: runs the circuit as you watch, or stops it
    uiButton(liveRect, "", live != null ? "danger" : "secondary", false);
    noStroke();
    textSize(13);
    textAlign(LEFT, CENTER);
    if (live != null) {
      fill(255);
      rect(liveRect[0] + 11, liveRect[1] + 13, 10, 10, 1);
      text("Stop", liveRect[0] + 27, liveRect[1] + 17);
    } else {
      fill(DANGER);
      ellipse(liveRect[0] + 16, liveRect[1] + 18, 10, 10);
      fill(30);
      text("Live", liveRect[0] + 27, liveRect[1] + 17);
    }
    fill(110);
    textSize(11);
    textAlign(LEFT, CENTER);
    String note = live != null ? (live.paused ? "Live run paused - Space runs it" : "Running live - L stops it")
      : results.active() ? (results.isTransient() ? "Showing time-based results" : "Showing DC results")
      : (sim != null ? "Circuit changed since the last run" : "Not simulated yet");
    text(note, 12, simNoteY);

    //display settings
    sectionLabel("SHOW", showLabelY);
    for (int i = 0; i < toggleNames.length; i++) {
      float[] t = toggleRects[i];
      boolean enabled = toggleEnabled(i);
      if (enabled && inRect(mouseX, mouseY, t) && dialog == null) {
        noStroke();
        fill(228, 238, 252);
        rect(t[0], t[1], t[2], t[3], 4);
      }
      uiCheckbox(t[0] + 8, t[1] + t[3] / 2, toggleOn(i), enabled);
      noStroke();
      fill(enabled ? 30 : 160);
      textSize(13);
      textAlign(LEFT, CENTER);
      text(toggleNames[i], t[0] + 30, t[1] + t[3] / 2 - 1);
    }
    fill(30);
    textSize(13);
    textAlign(LEFT, CENTER);
    text("Zoom " + round(zoom * 100) + "%", 14, zoomY - 1);
    uiButton(zoomOut, "-", "secondary", false);
    uiButton(zoomIn, "+", "secondary", false);
    uiButton(zoomReset, "Reset", "secondary", false);

    //what the mouse and keys do right now
    String[] ctl = controls();
    float bottom = resetRect[1] - 10;
    float y = controlsY;
    if (y < bottom) {
      stroke(225);
      strokeWeight(1);
      line(10, y - 12, W - 10, y - 12);
      noStroke();
      textSize(11);
      fill(ctl[1].length() > 0 ? highlightColor : color(120));
      textAlign(LEFT, CENTER);
      text(ctl[0], 12, y - 1);
      y += 18;
      for (int i = 2; i + 1 < ctl.length; i += 2) {
        if (y > bottom - 6) break;
        fill(40);
        text(ctl[i], 12, y - 1);
        fill(105);
        text(ctl[i + 1], 92, y - 1);
        y += 16;
      }
    }

    //reset at the bottom
    float[] r = resetRect;
    boolean over = inRect(mouseX, mouseY, r) && dialog == null;
    stroke(DANGER);
    strokeWeight(1);
    fill(over ? (mousePressed ? color(248, 215, 215) : color(253, 236, 236)) : color(255));
    rect(r[0], r[1], r[2], r[3], 5);
    noStroke();
    fill(DANGER);
    textSize(13);
    textAlign(CENTER, CENTER);
    text("Reset circuit", r[0] + r[2] / 2, r[1] + r[3] / 2 - 1);
    drawPartTip();
    strokeWeight(2);
    stroke(0);
    noFill();
  }

  //name and description of the part tile under the mouse, beside the column
  void drawPartTip() {
    if (dialog != null) return;
    for (int i = 0; i < PART_TYPES.length; i++) {
      float[] r = partRects[i];
      if (!inRect(mouseX, mouseY, r)) continue;
      PartDef def = partDef(PART_TYPES[i]);
      String keyText = i < 9 ? "key " + (i + 1) : "";
      textSize(13);
      float w1 = textWidth(def.name) + (keyText.length() > 0 ? 60 : 0);
      textSize(11);
      float w = max(w1, textWidth(def.sub)) + 20;
      float x = SIDEBAR_W + 6;
      float y = r[1] + r[3] / 2 - 22;
      fill(255);
      stroke(190);
      strokeWeight(1);
      rect(x, y, w, 44, 6);
      noStroke();
      fill(20);
      textSize(13);
      textAlign(LEFT, CENTER);
      text(def.name, x + 10, y + 13);
      if (keyText.length() > 0) {
        fill(140);
        textSize(11);
        textAlign(RIGHT, CENTER);
        text(keyText, x + w - 10, y + 13);
      }
      fill(110);
      textSize(11);
      textAlign(LEFT, CENTER);
      text(def.sub, x + 10, y + 30);
    }
  }

  void sectionLabel(String label, float y) {
    noStroke();
    fill(120);
    textSize(11);
    textAlign(LEFT, CENTER);
    text(label, 12, y - 1);
  }

  //add-a-part button: picture of the part, its name, what it asks for and its key
  void drawPart(int i) {
    float[] r = partRects[i];
    Component placing = c.placingComponent();
    boolean isPlacing = placing != null && placing.type.equals(PART_TYPES[i]);
    boolean over = inRect(mouseX, mouseY, r) && dialog == null;
    stroke(isPlacing || over ? highlightColor : color(215));
    strokeWeight(isPlacing ? 1.5 : 1);
    fill(isPlacing ? color(228, 238, 252) : over ? (mousePressed ? color(215, 230, 250) : color(240, 246, 254)) : color(255));
    rect(r[0], r[1], r[2], r[3], 6);
    //picture, scaled to fit the top of the tile (parts draw themselves shifted by the pan, so undo that)
    PartDef def = partDef(PART_TYPES[i]);
    float span = max(def.box[0], def.box[1]);
    for (int[] p : def.pins) span = max(span, max(abs(p[0]), abs(p[1])));
    float s = min(0.3, min(13.0 / def.box[1], 26 / span));
    pushMatrix();
    translate(r[0] + r[2] / 2, r[1] + 19);
    scale(s);
    translate(-accumX, -accumY);
    stroke(isPlacing || over ? highlightColor : color(0));
    strokeWeight(2.5 * 0.4 / s);
    noFill();
    samples[i].drawComponent();
    popMatrix();
    noStroke();
    fill(30);
    textSize(10.5);
    textAlign(CENTER, CENTER);
    text(def.shortName, r[0] + r[2] / 2, r[1] + r[3] - 11);
    if (i < 9) {
      fill(150);
      textSize(9);
      textAlign(RIGHT, TOP);
      text(str(i + 1), r[0] + r[2] - 4, r[1] + 2);
    }
  }

  //returns true if the press was on the side column (so the circuit should ignore it)
  boolean handleMousePressed(float mx, float my) {
    if (!contains(mx, my)) return false;
    if (mouseButton != LEFT) return true;
    layout();
    for (int i = 0; i < PART_TYPES.length; i++) {
      if (inRect(mx, my, partRects[i])) {
        c.requestAdd(PART_TYPES[i]);
        return true;
      }
    }
    if (inRect(mx, my, simRect)) {
      requestSimulation();
      return true;
    }
    if (inRect(mx, my, liveRect)) {
      toggleLive();
      return true;
    }
    for (int i = 0; i < toggleNames.length; i++) {
      if (toggleEnabled(i) && inRect(mx, my, toggleRects[i])) {
        toggle(i);
        return true;
      }
    }
    if (inRect(mx, my, zoomOut)) zoomAt(canvasMidX(), height / 2, 1 / 1.25);
    else if (inRect(mx, my, zoomIn)) zoomAt(canvasMidX(), height / 2, 1.25);
    else if (inRect(mx, my, zoomReset)) resetView();
    else if (inRect(mx, my, resetRect)) c.confirmReset();
    return true;
  }

  //hand cursor over things that can be clicked
  boolean overClickable(float mx, float my) {
    if (!contains(mx, my)) return false;
    layout();
    for (float[] r : partRects) if (inRect(mx, my, r)) return true;
    for (int i = 0; i < toggleNames.length; i++) if (toggleEnabled(i) && inRect(mx, my, toggleRects[i])) return true;
    return inRect(mx, my, simRect) || inRect(mx, my, liveRect) || inRect(mx, my, zoomOut) || inRect(mx, my, zoomIn) || inRect(mx, my, zoomReset) || inRect(mx, my, resetRect);
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
//dialog with boxes to type values in (and option buttons, like a source's wave type)

class DialogField {
  String key;
  String label;
  String altLabel;//used instead of label when a wave type other than DC is picked
  String unit = "";
  String text = "";
  String example = "Examples: 4.7k, 10u, 2.2n, 1e-3";
  String check;//"positive", "nonnegative", "percent", "step", "time"... (see Dialog.errorOf), or null
  boolean choice = false;
  String showKey;//only shown when the choice with this key...
  int showFrom = 0;//...has this option or one after it picked
  String[] options;
  int pick = 0;
  float minWidth = 0;//narrowest a choice's button may get before they wrap onto more rows (0: never wrap)

  void showWith(String key, int from) {
    showKey = key;
    showFrom = from;
  }
  //where it goes on the screen
  float labelY, noteY;
  float[] box;
  float[][] segs;
}

class Dialog {
  String purpose;//what happens when it is submitted: see dialogDone() in CircuitSim
  String title;
  String message;
  String hint;
  String submitLabel;
  boolean danger = false;
  boolean tried = false;//errors for empty boxes show after the first try
  boolean fresh = true;//the focused box's text is selected: typing replaces it
  boolean cancelFocused = false;//dialogs without boxes are questions: Enter does the focused button
  ArrayList<DialogField> fields = new ArrayList<DialogField>();
  int focus = 0;
  float w = 420;
  String partType;//part being added or edited
  Component target;//part being edited
  float fastest = 0;//fastest source in the circuit (simulation dialog)

  //where everything goes, worked out by layout()
  float x, y, h, messageY, summaryY, hintY;
  float[] closeR, cancelR, submitR;
  String summary;

  Dialog(String purpose, String title, String submitLabel) {
    this.purpose = purpose;
    this.title = title;
    this.submitLabel = submitLabel;
  }

  DialogField addNumber(String key, String label, String unit, String text, String check) {
    DialogField f = new DialogField();
    f.key = key;
    f.label = label;
    f.unit = unit;
    f.text = text == null ? "" : text;
    f.check = check;
    fields.add(f);
    return f;
  }

  DialogField addChoice(String key, String label, String[] options, int pick) {
    DialogField f = new DialogField();
    f.key = key;
    f.label = label;
    f.choice = true;
    f.options = options;
    f.pick = max(0, pick);
    fields.add(f);
    return f;
  }

  DialogField field(String key) {
    for (DialogField f : fields) if (f.key.equals(key)) return f;
    return null;
  }

  boolean wavePicked() {
    DialogField wf = field("wave");
    return wf != null && wf.pick != 0;
  }

  boolean visible(DialogField f) {
    if (f.showKey == null) return true;
    DialogField ch = field(f.showKey);
    return ch != null && ch.pick >= f.showFrom;
  }

  int visibleCount() {
    int n = 0;
    for (DialogField f : fields) if (visible(f)) n++;
    return n;
  }

  String labelOf(DialogField f) {
    return f.altLabel != null && wavePicked() ? f.altLabel : f.label;
  }

  //value typed in a box (NaN if it isn't a number)
  float value(String key) {
    DialogField f = field(key);
    return f == null ? Float.NaN : parseValue(f.text);
  }

  //error text for a box, or null
  String errorOf(DialogField f) {
    if (!visible(f)) return null;
    if (f.choice) {
      if ("differentFromA".equals(f.check) && f.pick == field("a").pick) return "Pick a different node from the first";
      return null;
    }
    if (f.text.trim().length() == 0) return tried ? "Type a value" : null;
    float v = parseValue(f.text);
    if (Float.isNaN(v) || Float.isInfinite(v)) return "Not a number (examples: 4.7k, 10u, 1e-3)";
    if (f.check == null) return null;
    if (f.check.equals("positive") && !(v > 0)) return "Must be more than 0";
    if (f.check.equals("nonnegative") && !(v >= 0)) return "Can't be before the start";
    if (f.check.equals("percent") && !(v >= 0 && v <= 100)) return "Between 0 and 100";
    if (f.check.equals("coupling") && !(v > 0 && v <= 1)) return "More than 0, up to 1";
    if (f.check.equals("belowHigh") && !(v < value("high"))) return "Must be below the positive supply";
    if (f.check.equals("step")) {
      if (!(v > 0)) return "Must be more than 0";
      float len = value("len");
      if (len > 0 && v >= len) return "Must be shorter than the whole run";
    }
    if (f.check.equals("time") && results.times != null && (v < results.times[0] || v > results.endT)) {
      return "Must be between 0 and " + eng(results.endT, "s");
    }
    return null;
  }

  int firstError() {
    boolean was = tried;
    tried = true;
    int bad = -1;
    for (int i = 0; i < fields.size() && bad < 0; i++) {
      if (errorOf(fields.get(i)) != null) bad = i;
    }
    tried = was;
    return bad;
  }

  void submit() {
    int bad = firstError();
    if (bad >= 0) {
      tried = true;
      focus = bad;
      fresh = false;
      return;
    }
    dialog = null;
    dialogDone(this);
  }

  void cancel() {
    dialog = null;
  }

  void moveFocus(int step) {
    if (visibleCount() == 0) {
      cancelFocused = !cancelFocused;
      return;
    }
    int n = fields.size();
    int i = focus;
    for (int k = 0; k < n; k++) {
      i = ((i + step) % n + n) % n;
      if (visible(fields.get(i))) break;
    }
    focus = i;
    fresh = true;
  }

  void pick(DialogField f, int i) {
    f.pick = i;
    //a box that just disappeared may have had focus
    if (!visible(fields.get(focus))) focus = fields.indexOf(f);
  }

  void handleKey(char k, int code) {
    if (k == ESC) {
      cancel();
      return;
    }
    if (k == ENTER || k == RETURN) {
      if (visibleCount() == 0 && cancelFocused) cancel();
      else submit();
      return;
    }
    if (k == TAB) {
      moveFocus(shiftDown ? -1 : 1);
      return;
    }
    if (k == CODED && (code == UP || code == DOWN)) {
      moveFocus(code == UP ? -1 : 1);
      return;
    }
    if (fields.size() == 0) {
      if (k == CODED && (code == LEFT || code == RIGHT)) cancelFocused = !cancelFocused;
      return;
    }
    DialogField f = fields.get(focus);
    if (f.choice) {
      int n = f.options.length;
      if (k == CODED && (code == LEFT || code == RIGHT)) {
        pick(f, (f.pick + (code == LEFT ? n - 1 : 1)) % n);
        return;
      }
      int i = k - '1';
      if (i >= 0 && i < n) {
        //picking with a number moves on to the next box, ready for typing
        pick(f, i);
        moveFocus(1);
      }
      return;
    }
    if (k == BACKSPACE) {
      f.text = fresh || f.text.length() == 0 ? "" : f.text.substring(0, f.text.length() - 1);
      fresh = false;
      return;
    }
    if (k != CODED && (VALUE_CHARS.indexOf(k) >= 0 || k == ' ' || k == 'µ')) {
      String ch = k == 'µ' ? "u" : str(k);
      f.text = fresh ? ch.trim() : f.text + ch;
      fresh = false;
    }
  }

  String summaryText() {
    if ("measure".equals(purpose)) return results.measureSummary(this);
    if ("sim".equals(purpose)) {
      String s = "";
      float len = value("len");
      float dt = value("dt");
      if (len > 0 && dt > 0 && dt < len) {
        long steps = (long) Math.ceil((double) len / dt * (1 - 1e-6));//(shrinking it a tiny bit stops float rounding adding a step)
        long limit = 1500000;//same limit as Simulator.solve
        s = String.format(java.util.Locale.US, "%,d steps", steps);
        if (steps > limit) s += String.format(java.util.Locale.US, ": more than the %,d limit, so it stops early", limit);
      }
      if (fastest > 0) {
        if (s.length() > 0) s += "\n";
        s += "Fastest source: " + engTrim(fastest, "Hz") + ". A step of " + engShort(1 / (fastest * 100.0), "s") + " or less follows it well";
      }
      return s.length() > 0 ? s : null;
    }
    if (partType != null && partDef(partType).wave && wavePicked()) {
      String unit = unitOf(partType);
      float f = value("frequency");
      float a = abs(value("value"));
      float off = value("offset");
      if (!(f > 0) || Float.isNaN(a) || Float.isNaN(off)) return null;
      return "One cycle every " + engShort(1.0 / f, "s") + ", goes from " + engTrim(off - a, unit) + " to " + engTrim(off + a, unit);
    }
    return null;
  }

  //where everything goes on the screen
  void layout() {
    x = round(max(SIDEBAR_W + 12, canvasMidX() - w / 2));
    y = 60;
    closeR = new float[] {x + w - 30, y + 6, 22, 22};
    float yy = y + DIALOG_HEADER_H + 14;
    if (message != null) {
      messageY = yy;
      yy += split(message, '\n').length * 18 + 8;
    }
    for (DialogField f : fields) {
      if (!visible(f)) continue;
      f.labelY = yy + 7;
      yy += 18;
      if (f.choice) {
        int n = f.options.length;
        float gap = 6;
        //as many to a row as fit (all of them, unless the field says how narrow they may get)
        int perRow = f.minWidth > 0 ? max(1, min(n, floor((w - 28 + gap) / (f.minWidth + gap)))) : n;
        int lines = (n + perRow - 1) / perRow;
        float sw = (w - 28 - gap * (perRow - 1)) / perRow;
        float sh = f.key.equals("wave") ? 50 : 32;//choices with pictures are taller
        f.box = new float[] {x + 14, yy, w - 28, lines * sh + (lines - 1) * gap};
        f.segs = new float[n][];
        for (int k = 0; k < n; k++) f.segs[k] = new float[] {x + 14 + (k % perRow) * (sw + gap), yy + (k / perRow) * (sh + gap), sw, sh};
        yy += f.box[3] + 14;
      } else {
        f.box = new float[] {x + 14, yy, w - 28, 30};
        yy += 30;
        f.noteY = yy + 9;
        yy += 24;
      }
    }
    summary = summaryText();
    if (summary != null) {
      summaryY = yy + 2;
      yy += split(summary, '\n').length * 16 + 10;
    }
    yy += 4;
    submitR = new float[] {x + w - 14 - 96, yy, 96, 30};
    cancelR = new float[] {submitR[0] - 8 - 84, yy, 84, 30};
    hintY = yy + 15;
    h = yy + 30 + 14 - y;
  }

  void handleClick(float mx, float my) {
    layout();
    if (inRect(mx, my, closeR) || inRect(mx, my, cancelR)) {
      cancel();
      return;
    }
    if (inRect(mx, my, submitR)) {
      submit();
      return;
    }
    for (int i = 0; i < fields.size(); i++) {
      DialogField f = fields.get(i);
      if (!visible(f)) continue;
      if (f.choice) {
        for (int k = 0; k < f.segs.length; k++) {
          if (inRect(mx, my, f.segs[k])) {
            pick(f, k);
            focus = i;
          }
        }
      } else if (inRect(mx, my, f.box)) {
        if (focus != i) {
          focus = i;
          fresh = true;
        } else {
          fresh = false;//a second click puts the cursor at the end
        }
      }
    }
  }

  boolean overClickable(float mx, float my) {
    layout();
    if (inRect(mx, my, closeR) || inRect(mx, my, cancelR) || inRect(mx, my, submitR)) return true;
    for (DialogField f : fields) {
      if (f.choice && visible(f)) for (float[] s : f.segs) if (inRect(mx, my, s)) return true;
    }
    return false;
  }

  void show() {
    layout();
    //dim everything behind a little
    noStroke();
    fill(0, 22);
    rect(0, 0, width, height);
    //soft shadow, then the box
    for (int i = 4; i >= 1; i--) {
      fill(0, 10);
      rect(x - i + 1, y - i + 4, w + 2 * i - 2, h + 2 * i - 2, 8 + i);
    }
    fill(255);
    stroke(190);
    strokeWeight(1);
    rect(x, y, w, h, 8);

    //header
    noStroke();
    fill(238);
    rect(x + 1, y + 1, w - 2, DIALOG_HEADER_H - 1, 8, 8, 0, 0);
    stroke(215);
    line(x, y + DIALOG_HEADER_H, x + w, y + DIALOG_HEADER_H);
    noStroke();
    fill(20);
    textSize(15);
    textAlign(LEFT, CENTER);
    text(title, x + 14, y + DIALOG_HEADER_H / 2 - 1);
    if (inRect(mouseX, mouseY, closeR)) {
      fill(225);
      rect(closeR[0], closeR[1], closeR[2], closeR[3], 5);
    }
    stroke(80);
    strokeWeight(1.5);
    float cx = closeR[0] + 11;
    float cy = closeR[1] + 11;
    line(cx - 4, cy - 4, cx + 4, cy + 4);
    line(cx - 4, cy + 4, cx + 4, cy - 4);
    noStroke();

    if (message != null) {
      fill(40);
      textSize(13);
      textAlign(LEFT, TOP);
      String[] lines = split(message, '\n');
      for (int k = 0; k < lines.length; k++) text(lines[k], x + 14, messageY + k * 18);
    }

    for (int i = 0; i < fields.size(); i++) {
      DialogField f = fields.get(i);
      if (!visible(f)) continue;
      noStroke();
      fill(60);
      textSize(12);
      textAlign(LEFT, CENTER);
      text(labelOf(f), x + 14, f.labelY - 1);
      if (f.choice) drawChoice(f, i == focus);
      else drawBox(f, i == focus, errorOf(f));
    }

    if (summary != null) {
      noStroke();
      fill(70);
      textSize(12);
      textAlign(LEFT, TOP);
      String[] lines = split(summary, '\n');
      for (int k = 0; k < lines.length; k++) text(lines[k], x + 14, summaryY + k * 16);
    }

    //footer
    noStroke();
    fill(130);
    textSize(11);
    textAlign(LEFT, CENTER);
    if (hint != null) text(hint, x + 14, hintY - 1);
    boolean question = visibleCount() == 0;
    uiButton(cancelR, "Cancel", "secondary", question && cancelFocused);
    uiButton(submitR, submitLabel, danger ? "danger" : "primary", question && !cancelFocused);
    strokeWeight(2);
    stroke(0);
    noFill();
  }

  void drawBox(DialogField f, boolean focused, String error) {
    float[] b = f.box;
    fill(255);
    stroke(focused ? highlightColor : (error != null ? DANGER : color(190)));
    strokeWeight(focused ? 2 : 1);
    rect(b[0], b[1], b[2], b[3], 5);
    noStroke();
    textSize(14);
    textAlign(LEFT, CENTER);
    float tw = textWidth(f.text);
    if (focused && fresh && f.text.length() > 0) {
      fill(204, 224, 250);
      rect(b[0] + 7, b[1] + 6, tw + 2, b[3] - 12, 2);
    }
    fill(20);
    text(f.text, b[0] + 8, b[1] + b[3] / 2 - 1);
    if (focused && !fresh && frameCount % 60 < 32) {
      stroke(20);
      strokeWeight(1);
      line(b[0] + 9 + tw, b[1] + 7, b[0] + 9 + tw, b[1] + b[3] - 7);
      noStroke();
    }
    fill(120);
    textSize(13);
    textAlign(RIGHT, CENTER);
    text(f.unit, b[0] + b[2] - 10, b[1] + b[3] / 2 - 1);

    //under the box: the value read back, or what is wrong with it
    textSize(11);
    textAlign(LEFT, CENTER);
    if (error != null) {
      fill(DANGER);
      text(error, b[0] + 2, f.noteY - 1);
    } else if (f.text.trim().length() == 0) {
      fill(150);
      text(f.example, b[0] + 2, f.noteY - 1);
    } else {
      fill(120);
      text("= " + engTrim(parseValue(f.text), f.unit), b[0] + 2, f.noteY - 1);
    }
  }

  void drawChoice(DialogField f, boolean focused) {
    String err = tried ? errorOf(f) : null;
    if (err != null) {
      noStroke();
      fill(200, 40, 40);
      textSize(11);
      textAlign(RIGHT, CENTER);
      text(err, f.box[0] + f.box[2], f.labelY - 1);
    } else if (focused) {
      noStroke();
      fill(140);
      textSize(11);
      textAlign(RIGHT, CENTER);
      text((f.options.length > 9 ? "" : "1-" + f.options.length + " or ") + "Left/Right to pick", f.box[0] + f.box[2], f.labelY - 1);
    }
    for (int k = 0; k < f.segs.length; k++) {
      float[] s = f.segs[k];
      boolean on = f.pick == k;
      boolean over = inRect(mouseX, mouseY, s);
      stroke(on ? highlightColor : (over ? color(160) : color(205)));
      strokeWeight(on ? (focused ? 2 : 1.5) : 1);
      fill(on ? color(228, 238, 252) : (over ? color(246) : color(255)));
      rect(s[0], s[1], s[2], s[3], 6);
      boolean pictures = f.key.equals("wave");
      if (pictures) {
        //little picture of the wave
        pushMatrix();
        translate(s[0] + s[2] / 2, s[1] + 18);
        stroke(on ? highlightColor : color(70));
        strokeWeight(1.5);
        noFill();
        beginShape();
        for (float[] p : wavePoints(k)) vertex(p[0] * 0.85, p[1] * 0.85);
        endShape();
        popMatrix();
      }
      noStroke();
      fill(on ? 20 : 70);
      textSize(11);
      textAlign(CENTER, CENTER);
      text((f.options.length > 9 ? "" : (k + 1) + " ") + f.options[k], s[0] + s[2] / 2, s[1] + (pictures ? 37 : s[3] / 2 - 1));
    }
  }
}

void openDialog(Dialog d) {
  d.focus = 0;
  for (int i = 0; i < d.fields.size(); i++) {
    if (d.visible(d.fields.get(i))) {
      d.focus = i;
      break;
    }
  }
  dialog = d;
}
