class PopupInputBox {
  float x, y, w, h;
  String prompt;
  String inputText = "";
  boolean isActive = false;
  boolean inputSubmitted = false;
  float result = Float.NaN;
  int lastTypedTime = 0;
  char lastTyped;
  String unit;

  PopupInputBox(float x, float y, float w, float h, String prompt, String unit) {
    this.x = x - w / 2; // Centering the button
    this.y = y - h / 2;
    this.w = w;
    this.h = h;
    this.prompt = prompt;
    this.unit = unit;
  }

  void popUp() {
    isActive = true;
    inputText = "";
    inputSubmitted = false;
    result = Float.NaN;
  }

  //pop up with some text already typed in (used to show the current value when editing)
  void popUp(String initialText) {
    popUp();
    inputText = initialText;
  }

  void update() {
    if (isActive && ( lastTyped!=key || (millis()>50+lastTypedTime && key==BACKSPACE)||millis()>200+lastTypedTime)) {
      lastTyped = key;
      lastTypedTime = millis();
      // Handle key input only when a key is pressed
      if (keyPressed) {
        //println("keypressed");
        if (key == ENTER || key == RETURN) {
          try {
            result = Float.parseFloat(inputText);
            inputSubmitted = true;
            isActive = false;  // Hide popup after input
          }
          catch (NumberFormatException e) {
            inputText = ""; // Clear input if invalid
          }
        } else if (key == BACKSPACE && inputText.length() > 0) {
          inputText = inputText.substring(0, inputText.length() - 1);
        } else if ((key >= '0' && key <= '9') || key == '.' || key == '-'|| key == 'e') {
          inputText += key;
          //println(key);
          key = ' ';
          
        }
        //delay(100);
      }
      key = ' ';
    }
    key = ' ';
  }

  void show() {
    if (isActive) {
      // Draw the input box
      fill(200);
      stroke(0);
      rect(x, y, w, h, 10);

      // Draw the prompt
      fill(0);
      textSize(16);
      textAlign(CENTER, CENTER);
      text(prompt, x + w / 2, y + 20);

      // Draw the input text
      textAlign(CENTER, CENTER);
      text(inputText+unit, x + w / 2, y + h / 2 + 10);
    }
  }



  float getValue() {
    return inputSubmitted ? result : Float.NaN;
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

//popup that asks the user to pick one of several options: click one or press its number (Enter keeps the highlighted one)
class ChoicePopup {
  String prompt;
  String[] options;
  boolean isActive = false;
  int chosen = -1;//index picked, -1 until something is picked
  int selected = 0;//highlighted option
  int openedTime = 0;
  float optW = 110;
  float optH = 36;

  ChoicePopup(String prompt, String[] options) {
    this.prompt = prompt;
    this.options = options;
  }

  void popUp(int selected) {
    isActive = true;
    chosen = -1;
    this.selected = max(0, selected);
    openedTime = millis();
  }

  float boxW() {
    return options.length * (optW + 10) + 10;
  }

  float boxX() {
    return width / 2 - boxW() / 2;
  }

  float optX(int i) {
    return boxX() + 10 + i * (optW + 10);
  }

  float optY() {
    return 49;
  }

  //index of the option under (mx, my), or -1
  int optionAt(float mx, float my) {
    for (int i = 0; i < options.length; i++) {
      if (mx > optX(i) && mx < optX(i) + optW && my > optY() && my < optY() + optH) return i;
    }
    return -1;
  }

  void update() {
    if (keyPressed) {
      if (key >= '1' && key < '1' + options.length) {
        choose(key - '1');
        key = ' ';
        return;
      }
      if (key == ENTER || key == RETURN) {
        choose(selected);
        key = ' ';
        return;
      }
    }
    //ignore the click that opened the popup
    if (mousePressed && mouseButton == LEFT && millis() > openedTime + 150) {
      int i = optionAt(mouseX, mouseY);
      if (i >= 0) choose(i);
    }
  }

  void choose(int i) {
    chosen = i;
    isActive = false;
  }

  void show() {
    if (!isActive) return;
    fill(200);
    stroke(0);
    strokeWeight(2);
    rect(boxX(), 5, boxW(), 90, 10);
    fill(0);
    textSize(16);
    textAlign(CENTER, CENTER);
    text(prompt, boxX() + boxW() / 2, 27);
    for (int i = 0; i < options.length; i++) {
      boolean hover = optionAt(mouseX, mouseY) == i;
      fill(i == selected ? 120 : (hover ? 165 : 150));
      stroke(0);
      strokeWeight(i == selected ? 3 : 1.5);
      rect(optX(i), optY(), optW, optH, 8);
      fill(0);
      textSize(14);
      text((i + 1) + ": " + options[i], optX(i) + optW / 2, optY() + optH / 2);
    }
    strokeWeight(2);
    noFill();
  }
}
