// The left side column (adding parts, simulating, display settings, controls, reset)
// and the dialogs used to type in values. Styled to match the results panel (Results.js).

const SIDEBAR_W = 216;
const UI_HEADER_H = 36;
const DIALOG_HEADER_H = 34;
const DANGER = "#c92a2a";

// ----- typing values -----

// SI prefixes that can be typed after a number: 4.7k, 10u, 2.2n, 1M ...
const SI_PREFIX = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
const VALUE_CHARS = "0123456789.-+eEpnuµmkKMG";

// number typed by the user ("4.7k", "1e-3", "-5", "10 u"), or NaN
function parseValue(text) {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([pnuµmkKMG])?\s*$/.exec(String(text));
  if (!m) return NaN;
  return Number(m[1]) * (m[2] ? SI_PREFIX[m[2]] : 1);
}

// short text for a value that parseValue reads back: 4700 -> "4.7k", 1e-6 -> "1u", 0.5 -> "0.5"
function siText(v) {
  if (!Number.isFinite(v)) return "";
  const a = Math.abs(v);
  const trim = (x) => String(Number(x.toPrecision(6)));
  if (a === 0 || (a >= 0.01 && a < 1000)) return trim(v);
  const steps = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "u"], [1e-9, "n"], [1e-12, "p"]];
  for (const [s, p] of steps) if (a >= s) return trim(v / s) + p;
  return trim(v);
}

// value with a unit, up to 6 digits and no trailing zeros: 4700 -> "4.7 kΩ", 1/60 -> "16.6667 ms"
function engTrim(v, unit) {
  return eng(v, unit, 6).replace(/(\.\d*?)0+ /, "$1 ").replace(/\. /, " ");
}

function withArticle(word) {
  return ("aeiou".includes(word[0].toLowerCase()) ? "an " : "a ") + word;
}

function inRect(mx, my, r) {
  return r && mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
}

// small text button like the ones in the results header
function uiButton(r, label, style, focused) {
  const over = inRect(mouseX, mouseY, r);
  const down = over && mouseIsPressed;
  strokeWeight(1);
  if (style === "primary" || style === "danger") {
    const base = color(style === "danger" ? DANGER : HIGHLIGHT);
    fill(down ? lerpColor(base, color(0), 0.25) : over ? lerpColor(base, color(0), 0.12) : base);
    noStroke();
    rect(r.x, r.y, r.w, r.h, 5);
    fill(255);
  } else {
    stroke(focused ? HIGHLIGHT : 160);
    strokeWeight(focused ? 2 : 1);
    fill(down ? 210 : over ? 225 : 240);
    rect(r.x, r.y, r.w, r.h, 5);
    noStroke();
    fill(30);
  }
  if (focused && style !== "secondary") {
    noFill();
    stroke(HIGHLIGHT);
    strokeWeight(1.5);
    rect(r.x - 3, r.y - 3, r.w + 6, r.h + 6, 7);
    noStroke();
    fill(255);
  }
  textAlign(CENTER, CENTER);
  textSize(13);
  text(label, r.x + r.w / 2, r.y + r.h / 2);
}

// ticked box in the results list style
function uiCheckbox(x, y, on, enabled) {
  strokeWeight(1.5);
  const c = enabled ? HIGHLIGHT : 190;
  stroke(on ? c : enabled ? 150 : 200);
  if (on) fill(c);
  else noFill();
  rect(x, y - 6, 12, 12, 3);
  if (on) {
    stroke(255);
    line(x + 3, y, x + 5.5, y + 3);
    line(x + 5.5, y + 3, x + 9.5, y - 3);
  }
}

// small rounded box with a key's name in it
function keyBadge(label, xRight, y, light) {
  textSize(11);
  const w = Math.max(18, textWidth(label) + 8);
  noStroke();
  fill(light ? color(255, 255, 255, 60) : 235);
  rect(xRight - w, y - 9, w, 18, 4);
  fill(light ? 255 : 100);
  textAlign(CENTER, CENTER);
  text(label, xRight - w / 2, y);
  return w;
}

//----------------------------------------------------------------------------------------------------
// left side column

class Sidebar {
  constructor() {
    this.hits = [];
    // a part of each type for the pictures on the add buttons
    this.samples = {};
    for (const type of COMPONENT_TYPES) {
      const c = new Component(type, 0, 0);
      c.x = 0;
      c.y = 0;
      if (type === "Source") c.waveform = "Sine (AC)";
      this.samples[type] = c;
    }
  }

  contains(mx, my) {
    return mx >= 0 && mx < SIDEBAR_W && my >= 0 && my <= height;
  }

  // everything that can be clicked, with its place on the screen
  layout() {
    const W = SIDEBAR_W;
    const L = { parts: [], toggles: [] };
    let y = UI_HEADER_H + 14;
    L.addLabelY = y;
    y += 12;
    // a grid of tiles, three across
    const cols = 3;
    const gap = 6;
    const tw = Math.floor((W - 20 - gap * (cols - 1)) / cols);
    const th = 50;
    COMPONENT_TYPES.forEach((type, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      L.parts.push({ type, index: i, x: 10 + col * (tw + gap), y: y + row * (th + gap), w: tw, h: th });
    });
    y += Math.ceil(COMPONENT_TYPES.length / cols) * (th + gap) + 4;
    L.simulate = { x: 10, y, w: W - 90, h: 36 };
    L.live = { x: W - 74, y, w: 64, h: 36 };
    y += 36;
    L.simNoteY = y + 12;
    y += 34;
    L.showLabelY = y;
    y += 10;
    const toggles = [
      ["Grid", () => showGrid, () => (showGrid = !showGrid), true],
      ["Nodes", () => showJunction, () => (showJunction = !showJunction), true],
      ["Part values", () => showLabel, () => (showLabel = !showLabel), true],
      ["Crosshair", () => showCrosshair, () => (showCrosshair = !showCrosshair), true],
      ["Results panel", () => results.showing, () => (results.hidden = !results.hidden), results.active],
      ["Results on parts", () => results.showTags, () => (results.tagsHidden = !results.tagsHidden), results.active],
    ];
    for (const [label, get, toggle, enabled] of toggles) {
      L.toggles.push({ label, get, toggle, enabled, x: 6, y, w: W - 12, h: 24 });
      y += 24;
    }
    y += 8;
    L.zoomY = y + 11;
    L.zoomOut = { x: W - 128, y, w: 26, h: 22 };
    L.zoomIn = { x: W - 98, y, w: 26, h: 22 };
    L.zoomReset = { x: W - 68, y, w: 58, h: 22 };
    y += 22;
    L.controlsY = y + 22;
    L.reset = { x: 10, y: Math.max(height - 46, y + 40), w: W - 20, h: 34 };
    return L;
  }

  // the part being placed, moved or drawn decides what the controls list shows
  controls() {
    if (activePopup) return { title: "Controls", lines: [["Tab", "next box"], ["Enter", "OK"], ["Esc", "cancel"]] };
    if (circuit.placing) {
      return {
        title: `Placing ${withArticle(circuit.placing.def.noun)}`,
        lines: [["Click", "put it down"], ["R", "rotate"], ["Esc", "cancel"]],
        active: true,
      };
    }
    if (circuit.moveState) {
      return { title: "Moving a part", lines: [["Click", "drop it here"], ["R", "rotate"], ["Esc", "put it back"]], active: true };
    }
    if (circuit.segDrag) {
      return { title: "Moving a wire", lines: [["Click", "drop it here"], ["Esc", "put it back"]], active: true };
    }
    if (circuit.currentCurve && circuit.currentCurve.active) {
      return {
        title: "Drawing a wire",
        lines: [["Click", "add a corner"], ["Click a node", "connect to it"], ["Enter", "end it here"],
          ["Backspace", "undo a corner"], ["Esc", "cancel the wire"]],
        active: true,
      };
    }
    const lines = [];
    if (live) {
      lines.push(["Click switch", "flip it"], ["Scroll pot", "turn it"], ["Space", "pause / run"], ["[  ]", "slower / faster"],
        ["L", "stop"]);
    } else if (results.active && results.transient) {
      lines.push(["Space", "play / pause"], ["← →  ↑ ↓", "step the time"], ["Home  End", "start / end"],
        ["T", "go to a time"], ["V / C", "find a voltage / current"], ["F", "fit the plots"]);
    }
    lines.push(["Click grid", "start a wire"], ["Right-click", "add a node"], ["Drag", "move a part or wire"],
      ["Hover + E", "edit a part"], ["Hover + Del", "delete it"], ["Middle-drag", "pan"],
      ["Scroll  + −", "zoom"], ["0", "reset the view"]);
    return { title: "Controls", lines };
  }

  draw() {
    const L = this.layout();
    const W = SIDEBAR_W;
    push();
    noStroke();
    fill(250);
    rect(0, 0, W, height);
    stroke(180);
    strokeWeight(1);
    line(W, 0, W, height);

    // header
    noStroke();
    fill(238);
    rect(0, 0, W, UI_HEADER_H);
    stroke(210);
    line(0, UI_HEADER_H, W, UI_HEADER_H);
    noStroke();
    fill(20);
    textSize(15);
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    text("Circuit Simulator", 14, UI_HEADER_H / 2);
    textStyle(NORMAL);

    this.sectionLabel("ADD A PART", L.addLabelY);
    L.parts.forEach((r, i) => this.drawPart(r, i));

    // simulate
    uiButton(L.simulate, "", "primary");
    fill(255);
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    textSize(14);
    noStroke();
    triangle(L.simulate.x + 14, L.simulate.y + 12, L.simulate.x + 14, L.simulate.y + 24, L.simulate.x + 24, L.simulate.y + 18);
    text("Simulate", L.simulate.x + 32, L.simulate.y + 18);
    textStyle(NORMAL);
    keyBadge("S", L.simulate.x + L.simulate.w - 10, L.simulate.y + 18, true);
    // live: runs the circuit as you watch, or stops it
    uiButton(L.live, "", live ? "danger" : "secondary");
    noStroke();
    textSize(13);
    textAlign(LEFT, CENTER);
    if (live) {
      fill(255);
      rect(L.live.x + 11, L.live.y + 13, 10, 10, 1);
      text("Stop", L.live.x + 27, L.live.y + 18);
    } else {
      fill(DANGER);
      circle(L.live.x + 16, L.live.y + 18, 10);
      fill(30);
      text("Live", L.live.x + 27, L.live.y + 18);
    }
    fill(110);
    textSize(11);
    textAlign(LEFT, CENTER);
    const note = live
      ? live.paused ? "Live run paused · Space runs it" : "Running live · L stops it"
      : results.active
      ? results.transient ? "Showing time-based results" : "Showing DC results"
      : sim ? "Circuit changed since the last run" : "Not simulated yet";
    text(note, 12, L.simNoteY);

    // display settings
    this.sectionLabel("SHOW", L.showLabelY);
    for (const t of L.toggles) {
      const over = t.enabled && inRect(mouseX, mouseY, t) && !activePopup;
      if (over) {
        noStroke();
        fill(228, 238, 252);
        rect(t.x, t.y, t.w, t.h, 4);
      }
      uiCheckbox(t.x + 8, t.y + t.h / 2, t.get(), t.enabled);
      noStroke();
      fill(t.enabled ? 30 : 160);
      textSize(13);
      textAlign(LEFT, CENTER);
      text(t.label, t.x + 30, t.y + t.h / 2);
    }
    fill(30);
    textSize(13);
    text(`Zoom ${Math.round(zoom * 100)}%`, 14, L.zoomY);
    uiButton(L.zoomOut, "−", "secondary");
    uiButton(L.zoomIn, "+", "secondary");
    uiButton(L.zoomReset, "Reset", "secondary");

    // what the mouse and keys do right now
    const ctl = this.controls();
    const bottom = L.reset.y - 10;
    let y = L.controlsY;
    if (y < bottom) {
      stroke(225);
      line(10, y - 12, W - 10, y - 12);
      noStroke();
      textSize(11);
      textStyle(BOLD);
      fill(ctl.active ? HIGHLIGHT : 120);
      textAlign(LEFT, CENTER);
      text(ctl.active ? ctl.title : ctl.title.toUpperCase(), 12, y);
      textStyle(NORMAL);
      y += 18;
      for (const [k, desc] of ctl.lines) {
        if (y > bottom - 6) break;
        fill(40);
        textStyle(BOLD);
        text(k, 12, y);
        textStyle(NORMAL);
        fill(105);
        text(desc, 92, y);
        y += 16;
      }
    }

    // reset at the bottom
    const r = L.reset;
    const over = inRect(mouseX, mouseY, r) && !activePopup;
    stroke(DANGER);
    strokeWeight(1);
    fill(over ? (mouseIsPressed ? color(248, 215, 215) : color(253, 236, 236)) : 255);
    rect(r.x, r.y, r.w, r.h, 5);
    noStroke();
    fill(DANGER);
    textSize(13);
    textAlign(CENTER, CENTER);
    text("Reset circuit", r.x + r.w / 2, r.y + r.h / 2);
    this.drawPartTip(L);
    pop();
  }

  sectionLabel(label, y) {
    noStroke();
    fill(120);
    textSize(11);
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    text(label, 12, y);
    textStyle(NORMAL);
  }

  // add-a-part tile: picture of the part, its short name and its key (1 to 9)
  drawPart(r, i) {
    const placing = circuit.placing && circuit.placing.type === r.type;
    const over = inRect(mouseX, mouseY, r) && !activePopup;
    stroke(placing || over ? HIGHLIGHT : 215);
    strokeWeight(placing ? 1.5 : 1);
    fill(placing ? color(228, 238, 252) : over ? (mouseIsPressed ? color(215, 230, 250) : color(240, 246, 254)) : 255);
    rect(r.x, r.y, r.w, r.h, 6);
    // picture, scaled to fit the top of the tile
    const def = PARTS[r.type];
    const span = Math.max(...def.pins.map(([px, py]) => Math.max(Math.abs(px), Math.abs(py))), def.box[0], def.box[1]);
    push();
    translate(r.x + r.w / 2, r.y + 19);
    scale(Math.min(0.3, 13 / def.box[1], 26 / span));
    this.samples[r.type].drawComponent(placing || over);
    pop();
    noStroke();
    fill(30);
    textSize(10.5);
    textAlign(CENTER, CENTER);
    text(def.short || def.name, r.x + r.w / 2, r.y + r.h - 10);
    if (i < 9) {
      fill(150);
      textSize(9);
      textAlign(RIGHT, TOP);
      text(String(i + 1), r.x + r.w - 4, r.y + 3);
    }
  }

  // name and description of the part tile under the mouse, beside the column
  drawPartTip(L) {
    if (activePopup) return;
    const r = L.parts.find((p) => inRect(mouseX, mouseY, p));
    if (!r) return;
    const def = PARTS[r.type];
    const keyText = r.index < 9 ? `key ${r.index + 1}` : "";
    push();
    textSize(13);
    textStyle(BOLD);
    const w1 = textWidth(def.name) + (keyText ? 60 : 0);
    textStyle(NORMAL);
    textSize(11);
    const w = Math.max(w1, textWidth(def.sub)) + 20;
    const x = SIDEBAR_W + 6;
    const y = r.y + r.h / 2 - 22;
    drawingContext.shadowColor = "rgba(0,0,0,0.18)";
    drawingContext.shadowBlur = 8;
    fill(255);
    stroke(190);
    strokeWeight(1);
    rect(x, y, w, 44, 6);
    drawingContext.shadowBlur = 0;
    noStroke();
    fill(20);
    textSize(13);
    textStyle(BOLD);
    textAlign(LEFT, CENTER);
    text(def.name, x + 10, y + 14);
    textStyle(NORMAL);
    if (keyText) {
      fill(140);
      textSize(11);
      textAlign(RIGHT, CENTER);
      text(keyText, x + w - 10, y + 14);
    }
    fill(110);
    textSize(11);
    textAlign(LEFT, CENTER);
    text(def.sub, x + 10, y + 31);
    pop();
  }

  // returns true if the press was on the side column (so the circuit should ignore it)
  handleMousePressed(mx, my) {
    if (!this.contains(mx, my)) return false;
    if (mouseButton !== LEFT) return true;
    const L = this.layout();
    for (const r of L.parts) {
      if (inRect(mx, my, r)) {
        circuit.requestAdd(r.type);
        return true;
      }
    }
    if (inRect(mx, my, L.simulate)) {
      requestSimulation();
      return true;
    }
    if (inRect(mx, my, L.live)) {
      toggleLive();
      return true;
    }
    for (const t of L.toggles) {
      if (t.enabled && inRect(mx, my, t)) {
        t.toggle();
        return true;
      }
    }
    const mid = SIDEBAR_W + (width - SIDEBAR_W) / 2;
    if (inRect(mx, my, L.zoomOut)) zoomAt(mid, height / 2, 1 / 1.25);
    else if (inRect(mx, my, L.zoomIn)) zoomAt(mid, height / 2, 1.25);
    else if (inRect(mx, my, L.zoomReset)) resetView();
    else if (inRect(mx, my, L.reset)) circuit.confirmReset();
    return true;
  }

  // hand cursor over things that can be clicked
  overClickable(mx, my) {
    if (!this.contains(mx, my)) return false;
    const L = this.layout();
    return [...L.parts, L.simulate, ...L.toggles.filter((t) => t.enabled), L.zoomOut, L.zoomIn, L.zoomReset, L.reset]
      .some((r) => inRect(mx, my, r));
  }
}

//----------------------------------------------------------------------------------------------------
// dialog with boxes to type values in (and option buttons, like a source's wave type)
//
// opts: title, fields, submitLabel, danger, message, hint, summary(values) -> text, onSubmit(values, dialog), onCancel
// a field: { key, label (text or function of the dialog), unit, value (starting text), check(v, values) -> error text,
//            visible(dialog) -> bool, kind: "choice" with options and choice (index), and minWidth: the
//            narrowest a choice's button may get before they wrap onto more rows }

class Dialog {
  constructor(opts) {
    this.title = opts.title;
    this.prompt = opts.title;
    this.message = opts.message || null;
    this.hint = opts.hint || null;
    this.submitLabel = opts.submitLabel || "OK";
    this.danger = !!opts.danger;
    this.summaryFn = opts.summary || null;
    this.onSubmit = opts.onSubmit;
    this.onCancel = opts.onCancel;
    this.width = opts.width || (this.message ? 380 : 420);
    this.fields = (opts.fields || []).map((f) => ({
      kind: "number", unit: "", value: "", ...f,
      text: f.value === undefined || f.value === null ? "" : String(f.value),
      choice: f.choice >= 0 ? f.choice : 0,
    }));
    this.tried = false; // errors for empty boxes show after the first try
    this.fresh = true; // the focused box's text is selected: typing replaces it
    this.focus = opts.focus !== undefined ? opts.focus : this.fields.findIndex((f) => this.isVisible(f));
    // dialogs without boxes are questions: the button with focus is what Enter does
    this.buttonFocus = opts.defaultCancel ? "cancel" : "submit";
  }

  isVisible(f) {
    return !f.visible || f.visible(this);
  }

  visibleFields() {
    return this.fields.filter((f) => this.isVisible(f));
  }

  field(key) {
    return this.fields.find((f) => f.key === key);
  }

  choice(key) {
    return this.field(key).choice;
  }

  text(key) {
    return this.field(key).text;
  }

  labelOf(f) {
    return typeof f.label === "function" ? f.label(this) : f.label;
  }

  // text of the box with focus (handy for typing in tests)
  get inputText() {
    const f = this.fields[this.focus];
    return f ? f.text : "";
  }

  set inputText(v) {
    const f = this.fields[this.focus];
    if (f) f.text = v;
    this.fresh = false;
  }

  values() {
    const vals = {};
    for (const f of this.fields) vals[f.key] = f.kind === "choice" ? f.choice : parseValue(f.text);
    return vals;
  }

  // error text for a box, or null
  errorOf(f, vals) {
    if (!this.isVisible(f)) return null;
    if (f.kind === "choice") return f.check ? f.check(f.choice, vals) || null : null;
    if (f.text.trim() === "") return this.tried ? "Type a value" : null;
    const v = parseValue(f.text);
    if (!Number.isFinite(v)) return "Not a number (examples: 4.7k, 10u, 1e-3)";
    return f.check ? f.check(v, vals) || null : null;
  }

  firstError() {
    const vals = this.values();
    const was = this.tried;
    this.tried = true;
    const i = this.fields.findIndex((f) => this.errorOf(f, vals));
    this.tried = was;
    return i;
  }

  submit() {
    const bad = this.firstError();
    if (bad >= 0) {
      this.tried = true;
      this.focus = bad;
      this.fresh = false;
      return false;
    }
    closePopup();
    if (this.onSubmit) this.onSubmit(this.values(), this);
    return true;
  }

  cancel() {
    closePopup();
    if (this.onCancel) this.onCancel();
  }

  moveFocus(step) {
    const vis = this.fields.map((f, i) => (this.isVisible(f) ? i : -1)).filter((i) => i >= 0);
    if (vis.length === 0) {
      this.buttonFocus = this.buttonFocus === "submit" ? "cancel" : "submit";
      return;
    }
    const at = Math.max(0, vis.indexOf(this.focus));
    this.focus = vis[(at + step + vis.length) % vis.length];
    this.fresh = true;
  }

  pick(f, i) {
    f.choice = i;
    // a box that just appeared or disappeared may have had focus
    if (!this.isVisible(this.fields[this.focus])) this.focus = this.fields.indexOf(f);
  }

  // returns true if the key was used
  handleKey(k, code) {
    if (code === ESCAPE) {
      this.cancel();
      return true;
    }
    if (code === ENTER || code === RETURN) {
      if (this.visibleFields().length === 0 && this.buttonFocus === "cancel") this.cancel();
      else this.submit();
      return true;
    }
    if (code === 9) { // Tab, Shift+Tab
      this.moveFocus(keyIsDown(SHIFT) ? -1 : 1);
      return true;
    }
    if (code === 38 || code === 40) {
      this.moveFocus(code === 38 ? -1 : 1);
      return true;
    }
    const f = this.fields[this.focus];
    if (!f) {
      if (code === LEFT_ARROW || code === RIGHT_ARROW) this.moveFocus(1);
      return true;
    }
    if (f.kind === "choice") {
      const n = f.options.length;
      if (code === LEFT_ARROW || code === RIGHT_ARROW) {
        this.pick(f, (f.choice + (code === LEFT_ARROW ? n - 1 : 1)) % n);
        return true;
      }
      const i = "123456789".indexOf(k);
      if (k.length === 1 && i >= 0 && i < n) {
        // picking with a number moves on to the next box, ready for typing
        this.pick(f, i);
        this.moveFocus(1);
        return true;
      }
      return true;
    }
    if (code === BACKSPACE) {
      f.text = this.fresh ? "" : f.text.slice(0, -1);
      this.fresh = false;
      return true;
    }
    if (k.length === 1 && (VALUE_CHARS.includes(k) || k === " ")) {
      f.text = this.fresh ? k.trim() : f.text + k;
      this.fresh = false;
      return true;
    }
    return true; // keys go nowhere else while a dialog is open
  }

  // where everything goes on the screen
  layout() {
    const W = this.width;
    const x = Math.round(Math.max(SIDEBAR_W + 12, SIDEBAR_W + (width - SIDEBAR_W) / 2 - W / 2));
    const y = 60;
    const L = { x, y, w: W, rows: [] };
    L.close = { x: x + W - 30, y: y + 6, w: 22, h: 22 };
    let yy = y + DIALOG_HEADER_H + 14;
    if (this.message) {
      L.messageY = yy;
      yy += this.message.split("\n").length * 18 + 8;
    }
    this.fields.forEach((f, i) => {
      if (!this.isVisible(f)) return;
      const row = { f, i, labelY: yy + 7 };
      yy += 18;
      if (f.kind === "choice") {
        const n = f.options.length;
        const gap = 6;
        // as many to a row as fit (all of them, unless the field says how narrow they may get)
        const perRow = f.minWidth ? Math.max(1, Math.min(n, Math.floor((W - 28 + gap) / (f.minWidth + gap)))) : n;
        const lines = Math.ceil(n / perRow);
        const sw = (W - 28 - gap * (perRow - 1)) / perRow;
        const sh = f.glyph ? 50 : 32; // choices with pictures are taller
        row.box = { x: x + 14, y: yy, w: W - 28, h: lines * sh + (lines - 1) * gap };
        row.segs = f.options.map((_, k) => ({
          x: x + 14 + (k % perRow) * (sw + gap), y: yy + Math.floor(k / perRow) * (sh + gap), w: sw, h: sh,
        }));
        yy += row.box.h + 14;
      } else {
        row.box = { x: x + 14, y: yy, w: W - 28, h: 30 };
        yy += 30;
        row.noteY = yy + 9;
        yy += 24;
      }
      L.rows.push(row);
    });
    const summary = this.summaryFn ? this.summaryFn(this.values(), this) : null;
    if (summary) {
      L.summary = summary;
      L.summaryY = yy + 2;
      yy += summary.split("\n").length * 16 + 10;
    }
    yy += 4;
    const bw = 96;
    L.submit = { x: x + W - 14 - bw, y: yy, w: bw, h: 30 };
    L.cancel = { x: L.submit.x - 8 - 84, y: yy, w: 84, h: 30 };
    L.hintY = yy + 15;
    L.h = yy + 30 + 14 - y;
    return L;
  }

  handleClick(mx, my) {
    const L = this.layout();
    if (inRect(mx, my, L.close) || inRect(mx, my, L.cancel)) {
      this.cancel();
      return;
    }
    if (inRect(mx, my, L.submit)) {
      this.submit();
      return;
    }
    for (const row of L.rows) {
      if (row.segs) {
        row.segs.forEach((s, k) => {
          if (inRect(mx, my, s)) {
            this.pick(row.f, k);
            this.focus = row.i;
          }
        });
      } else if (inRect(mx, my, row.box)) {
        if (this.focus !== row.i) {
          this.focus = row.i;
          this.fresh = true;
        } else {
          this.fresh = false; // a second click puts the cursor at the end
        }
      }
    }
  }

  overClickable(mx, my) {
    const L = this.layout();
    if ([L.close, L.cancel, L.submit].some((r) => inRect(mx, my, r))) return true;
    return L.rows.some((row) => (row.segs ? row.segs.some((s) => inRect(mx, my, s)) : false));
  }

  show() {
    const L = this.layout();
    const vals = this.values();
    push();
    // dim everything behind a little
    noStroke();
    fill(0, 0, 0, 22);
    rect(0, 0, width, height);

    drawingContext.shadowColor = "rgba(0,0,0,0.22)";
    drawingContext.shadowBlur = 18;
    drawingContext.shadowOffsetY = 4;
    fill(255);
    stroke(190);
    strokeWeight(1);
    rect(L.x, L.y, L.w, L.h, 8);
    drawingContext.shadowBlur = 0;
    drawingContext.shadowOffsetY = 0;

    // header
    noStroke();
    fill(238);
    rect(L.x + 1, L.y + 1, L.w - 2, DIALOG_HEADER_H - 1, 8, 8, 0, 0);
    stroke(215);
    line(L.x, L.y + DIALOG_HEADER_H, L.x + L.w, L.y + DIALOG_HEADER_H);
    noStroke();
    fill(20);
    textStyle(BOLD);
    textSize(14);
    textAlign(LEFT, CENTER);
    text(this.title, L.x + 14, L.y + DIALOG_HEADER_H / 2);
    textStyle(NORMAL);
    const overClose = inRect(mouseX, mouseY, L.close);
    if (overClose) {
      fill(225);
      rect(L.close.x, L.close.y, L.close.w, L.close.h, 5);
    }
    fill(80);
    textAlign(CENTER, CENTER);
    textSize(13);
    text("✕", L.close.x + L.close.w / 2, L.close.y + L.close.h / 2);

    if (this.message) {
      fill(40);
      textSize(13);
      textAlign(LEFT, TOP);
      this.message.split("\n").forEach((ln, k) => text(ln, L.x + 14, L.messageY + k * 18));
    }

    for (const row of L.rows) {
      const f = row.f;
      const focused = row.i === this.focus;
      noStroke();
      fill(60);
      textSize(12);
      textAlign(LEFT, CENTER);
      text(this.labelOf(f), L.x + 14, row.labelY);
      if (row.segs) this.drawChoice(row, focused);
      else this.drawBox(row, focused, this.errorOf(f, vals));
    }

    if (L.summary) {
      noStroke();
      fill(70);
      textSize(12);
      textAlign(LEFT, TOP);
      L.summary.split("\n").forEach((ln, k) => text(ln, L.x + 14, L.summaryY + k * 16));
    }

    // footer
    noStroke();
    fill(130);
    textSize(11);
    textAlign(LEFT, CENTER);
    if (this.hint) text(this.hint, L.x + 14, L.hintY);
    const question = this.visibleFields().length === 0;
    uiButton(L.cancel, "Cancel", "secondary", question && this.buttonFocus === "cancel");
    uiButton(L.submit, this.submitLabel, this.danger ? "danger" : "primary", question && this.buttonFocus === "submit");
    pop();
  }

  drawBox(row, focused, error) {
    const f = row.f;
    const b = row.box;
    fill(255);
    stroke(focused ? HIGHLIGHT : error ? DANGER : 190);
    strokeWeight(focused ? 2 : 1);
    rect(b.x, b.y, b.w, b.h, 5);
    noStroke();
    textSize(14);
    textAlign(LEFT, CENTER);
    const tw = textWidth(f.text);
    if (focused && this.fresh && f.text) {
      fill(204, 224, 250);
      rect(b.x + 7, b.y + 6, tw + 2, b.h - 12, 2);
    }
    fill(20);
    text(f.text, b.x + 8, b.y + b.h / 2);
    if (focused && !this.fresh && frameCount % 60 < 32) {
      stroke(20);
      strokeWeight(1);
      line(b.x + 9 + tw, b.y + 7, b.x + 9 + tw, b.y + b.h - 7);
      noStroke();
    }
    fill(120);
    textSize(13);
    textAlign(RIGHT, CENTER);
    text(f.unit, b.x + b.w - 10, b.y + b.h / 2);

    // under the box: the value read back, or what is wrong with it
    textSize(11);
    textAlign(LEFT, CENTER);
    if (error) {
      fill(DANGER);
      text(error, b.x + 2, row.noteY);
    } else if (f.text.trim() === "") {
      fill(150);
      text(f.example || "Examples: 4.7k, 10u, 2.2n, 1e-3", b.x + 2, row.noteY);
    } else {
      fill(120);
      text("= " + engTrim(parseValue(f.text), f.unit), b.x + 2, row.noteY);
    }
  }

  drawChoice(row, focused) {
    const f = row.f;
    const err = this.tried ? this.errorOf(f, this.values()) : null;
    if (err) {
      noStroke();
      fill(200, 40, 40);
      textSize(11);
      textAlign(RIGHT, CENTER);
      text(err, row.box.x + row.box.w, row.labelY);
    } else if (focused) {
      noStroke();
      fill(140);
      textSize(11);
      textAlign(RIGHT, CENTER);
      text(`${f.options.length > 9 ? "← →" : `1–${f.options.length} or ← →`} to pick`, row.box.x + row.box.w, row.labelY);
    }
    row.segs.forEach((s, k) => {
      const on = f.choice === k;
      const over = inRect(mouseX, mouseY, s);
      stroke(on ? HIGHLIGHT : over ? 160 : 205);
      strokeWeight(on ? (focused ? 2 : 1.5) : 1);
      fill(on ? color(228, 238, 252) : over ? 246 : 255);
      rect(s.x, s.y, s.w, s.h, 6);
      // little picture of the wave
      push();
      translate(s.x + s.w / 2, s.y + 18);
      stroke(on ? HIGHLIGHT : 70);
      strokeWeight(1.5);
      noFill();
      const pts = f.glyph ? f.glyph(k) : null;
      if (pts) {
        beginShape();
        for (const [px, py] of pts) vertex(px * 0.85, py * 0.85);
        endShape();
      }
      pop();
      noStroke();
      fill(on ? 20 : 70);
      textSize(11);
      textAlign(CENTER, CENTER);
      text(f.options.length > 9 ? f.options[k] : `${k + 1} ${f.options[k]}`, s.x + s.w / 2, pts ? s.y + 38 : s.y + s.h / 2);
    });
  }
}

// only one dialog is shown at a time
let activePopup = null;

function openDialog(opts) {
  activePopup = new Dialog(opts);
  return activePopup;
}

function closePopup() {
  activePopup = null;
}
