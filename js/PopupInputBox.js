// Popup box that asks the user to type a number.
// Accepts decimal (0.0035) or scientific notation (3.5e-3).
// Enter submits, Escape cancels, Backspace deletes.

class PopupInputBox {
  constructor(prompt, unit, onSubmit, onCancel, initialText) {
    this.prompt = prompt;
    this.unit = unit;
    this.onSubmit = onSubmit;
    this.onCancel = onCancel;
    this.inputText = initialText || "";
    this.h = 60;
  }

  // returns true if the key was used
  handleKey(k, code) {
    if (code === ENTER || code === RETURN) {
      const text = this.inputText.trim();
      const value = Number(text);
      if (text !== "" && Number.isFinite(value)) {
        closePopup();
        if (this.onSubmit) this.onSubmit(value);
      } else {
        this.inputText = ""; // clear input if invalid
      }
      return true;
    }
    if (code === ESCAPE) {
      closePopup();
      if (this.onCancel) this.onCancel();
      return true;
    }
    if (code === BACKSPACE) {
      this.inputText = this.inputText.slice(0, -1);
      return true;
    }
    if (k.length === 1 && "0123456789.-eE".includes(k)) {
      this.inputText += k;
      return true;
    }
    return false;
  }

  show() {
    textSize(16);
    const w = Math.max(300, textWidth(this.prompt) + 40);
    const x = width / 2 - w / 2;
    const y = 35 - this.h / 2;

    // draw the input box
    fill(200);
    stroke(0);
    strokeWeight(2);
    rect(x, y, w, this.h, 10);

    // draw the prompt and the text typed so far
    noStroke();
    fill(0);
    textAlign(CENTER, CENTER);
    text(this.prompt, x + w / 2, y + 20);
    const cursor = frameCount % 60 < 30 ? "|" : " ";
    text(this.inputText + cursor + this.unit, x + w / 2, y + this.h / 2 + 10);
  }
}

// Popup that asks the user to pick one of several options.
// Click an option or press its number; Enter keeps the highlighted one, Escape cancels.
class ChoicePopup {
  constructor(prompt, options, selected, onChoose, onCancel) {
    this.prompt = prompt;
    this.options = options;
    this.selected = selected >= 0 ? selected : 0;
    this.onChoose = onChoose;
    this.onCancel = onCancel;
    this.optW = 110;
    this.optH = 36;
  }

  choose(i) {
    closePopup();
    if (this.onChoose) this.onChoose(i);
  }

  handleKey(k, code) {
    if (code === ESCAPE) {
      closePopup();
      if (this.onCancel) this.onCancel();
      return true;
    }
    if (code === ENTER || code === RETURN) {
      this.choose(this.selected);
      return true;
    }
    if (code === LEFT_ARROW || code === RIGHT_ARROW) {
      const n = this.options.length;
      this.selected = (this.selected + (code === LEFT_ARROW ? n - 1 : 1)) % n;
      return true;
    }
    const i = "123456789".indexOf(k);
    if (i >= 0 && i < this.options.length) {
      this.choose(i);
      return true;
    }
    return false;
  }

  layout() {
    const w = this.options.length * (this.optW + 10) + 10;
    return { x: width / 2 - w / 2, y: 5, w, h: 90 };
  }

  optionRect(i) {
    const box = this.layout();
    return { x: box.x + 10 + i * (this.optW + 10), y: box.y + 44, w: this.optW, h: this.optH };
  }

  handleClick(mx, my) {
    for (let i = 0; i < this.options.length; i++) {
      const r = this.optionRect(i);
      if (mx > r.x && mx < r.x + r.w && my > r.y && my < r.y + r.h) {
        this.choose(i);
        return;
      }
    }
  }

  show() {
    const box = this.layout();
    fill(200);
    stroke(0);
    strokeWeight(2);
    rect(box.x, box.y, box.w, box.h, 10);
    noStroke();
    fill(0);
    textSize(16);
    textAlign(CENTER, CENTER);
    text(this.prompt, box.x + box.w / 2, box.y + 22);
    for (let i = 0; i < this.options.length; i++) {
      const r = this.optionRect(i);
      const hover = mouseX > r.x && mouseX < r.x + r.w && mouseY > r.y && mouseY < r.y + r.h;
      fill(i === this.selected ? 120 : hover ? 165 : 150);
      stroke(0);
      strokeWeight(i === this.selected ? 3 : 1.5);
      rect(r.x, r.y, r.w, r.h, 8);
      noStroke();
      fill(0);
      textSize(14);
      text(`${i + 1}: ${this.options[i]}`, r.x + r.w / 2, r.y + r.h / 2);
    }
  }
}

// only one popup is shown at a time
let activePopup = null;

function chooseOption(prompt, options, selected, onChoose, onCancel) {
  activePopup = new ChoicePopup(prompt, options, selected, onChoose, onCancel);
}

// initialText (optional) starts in the box, e.g. the current value when editing
function askNumber(prompt, unit, onSubmit, onCancel, initialText) {
  activePopup = new PopupInputBox(prompt, unit, onSubmit, onCancel, initialText);
}

function closePopup() {
  activePopup = null;
}
