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

// only one popup is shown at a time
let activePopup = null;

// initialText (optional) starts in the box, e.g. the current value when editing
function askNumber(prompt, unit, onSubmit, onCancel, initialText) {
  activePopup = new PopupInputBox(prompt, unit, onSubmit, onCancel, initialText);
}

function closePopup() {
  activePopup = null;
}
