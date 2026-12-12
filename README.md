# Circuit-Simulator
A circuit simulator for passive circuits containing resistors, inductors, capacitors, and voltage sources (DC, AC sine, square, triangle, and sawtooth)

All code is provided broken down into general categorized files, most of these files have multiple classes within. A ZIP is also provided for the app itself, but you will have to dowload OpenJDK 17. If you do not want to do that, you can simply create a Processing sketch and add all the original code files and use that to run the program.

You can find more about the program on my [website](https://landodoughty.github.io/projects/circuitSim/index.html).

# BROWSER VERSION

**[Run it in your browser](https://www.landondoughty.com/Circuit-Simulator/)**

The browser version is a JavaScript port of the program built on [p5.js](https://p5js.org/) (the JavaScript version of Processing), so no Java or Processing install is needed. To run it locally, download the repository and open `index.html` in a browser (an internet connection is needed the first time to load p5.js).

Each `.js` file in [js/](js/) corresponds to the `.pde` file of the same name. Controls are the same as below; a short reminder of them is shown at the top of the page.

# USING THE PROGRAM

**Placing Components**
Place components by pressing their button and providing the value you want that component to be. For capacitors and inductors, it will also ask for a starting voltage or current respectively. This number can be inputted in decimal form (0.0035) or in scientific notation (3.5e-3) for your conveinance. Once you have provided the values neccesary, you can place the component. Use 'R' to rotate the component if desired. 

**Sources**
Pressing the Source button first asks what kind of source it is: DC, Sine (AC), Square, Triangle, or Sawtooth. Click one or press its number (1-5). A DC source just needs its voltage and is drawn as a battery. The others ask for the amplitude (peak voltage), the frequency, and a DC offset, and are drawn as a circle with the shape of their wave inside. Every wave starts at its offset at time 0 and rises (a square wave starts at its high value). The '+' marks the positive side. Any source other than DC makes the circuit time based, so pressing 'S' will ask how long to simulate for; pick a time increment well below one period of the wave (for example 1/100 of it). Hovering over a source after simulating shows its voltage and current like any other component.

**Connecting Components**
Placed components will have empty circles on their ends, representing each node. You can connect components by placing two component so that their ends/circles line up. Alternatively, you can click on one node and draw a line to another to connect it, clicking to terminate the line. Pressing escape will terminate the current line being drawn and pressing enter will cut it off to the most recent point. Pressing Backspace or Delete while drawing removes the most recent corner, and pressing it with only the starting point left cancels the line.

**Moving, Editing, and Deleting**
Hovering over a placed component or wire highlights it in blue. Click it to pick it up and click again to drop it, or drag it with the mouse held down. While moving a component you can press 'R' to rotate it, and any wires connected to it will follow and reroute themselves. Clicking a wire moves the segment you clicked, keeping both of its ends connected. Pressing escape while moving something puts it back where it was. To start a new wire from a component, click on its node (the circle at its end).
* Change a component's value by hovering over it and pressing 'E' - the input box starts with the current value. For capacitors and inductors it will then ask for the starting voltage/current, and for sources it asks for the source type again (press Enter to keep the current one) and then its settings.
* Delete a component or wire by hovering over it and pressing Delete or Backspace.
* Delete a node by hovering over it (it turns blue) and pressing Delete or Backspace. This removes the node and every wire connected to it, including nodes placed with right click. Nodes at the end of a component stay as long as the component is there, but their wires are removed.
Changing the circuit clears the previous simulation results, so press 'S' again to re-simulate.

**Zooming, Panning, and Starting Over**
* Zoom in and out with the scroll wheel (it zooms around the mouse), or with '+' and '-' (around the middle of the screen). Zoom goes from 25% to 400%, and the current zoom is shown on screen.
* Pan by dragging with the middle mouse button.
* Press '0' to go back to 100% zoom with nothing panned.
* The Reset button (under the Show/Hide buttons) clears the whole circuit and resets the view. It asks first, with Cancel selected, so pressing Enter or Escape keeps your circuit; click "Yes, clear" or press 1 to clear it.

**Simulating the circuit**
To simulate the circuit, press 'S'. If your circuit only has DC sources and resistors, it is solved straight away. If it has capacitors, inductors, or non-DC sources, it asks how long to simulate for and then the time increment. The boxes start with the values you used last time, so re-simulating after a change is just S, Enter, Enter. A time increment well below the fastest thing in the circuit works well (for example 1/100 of a wave's period, or of R×C). There is a limit to how many data points are kept, so very small increments over a long simulation will be cut short and a message will say where it stopped.

**Reading the results**
After simulating, the results are shown in three places:
* **On the circuit.** Every part gets a name (V1, R1, C1, L1...) and a tag with its voltage and current, with an arrow showing which way the current flows. Every node gets a tag with its voltage relative to ground (node A, the - side of the first source). Wires are colored by voltage: gray at 0 V, red for positive, blue for negative.
* **Hover card.** Hovering over a part shows its voltage, current and power. For a source the power is what it delivers; for everything else it is what the part absorbs. In a time based circuit the card also shows the minimum, maximum and RMS of the voltage and current over the whole simulation.
* **Results panel** at the bottom of the screen. Hide folds it down to its header, X closes it, and the Show/Hide Results button brings back the panel and the tags on the circuit.
  * DC circuits: a table of every part's voltage, current and power, a power balance (what the sources deliver against what the parts absorb), and a list of node voltages. Hovering over a row highlights that part on the circuit.
  * Time based circuits: a list of parts and a scope with two plots, voltage on top and current below. Tick a part in the list to plot it in its own color (capacitors and inductors start ticked); hovering over any part, on the circuit or in the list, adds it to the plots as a gray line until you move away. The vertical line is the **time cursor**. Everything on the circuit, in the list and in the hover card shows the values at the cursor time, so moving the cursor animates the whole circuit. The cursor starts at the end of the simulation.

Time cursor controls (time based circuits):
* Click or drag in the plots to move the cursor.
* Space plays through the visible time span (in about 6 seconds), and pressing it again pauses.
* Left/Right arrows step the cursor in small steps and Up/Down in bigger ones (Shift+Left/Right also takes big steps in the browser). Home and End jump to the start and end of the visible span.
* 'T' moves the cursor to a time you type in.
* 'V' and 'C' find when a part's voltage or current reaches a value you type in, and move the cursor there. They search forward from the cursor, so pressing 'V' and Enter again finds the next time the value is reached (useful for waves). The part searched is the one under the mouse, or else the last one you ticked.
* Scrolling over the plots zooms the time axis around the mouse. 'F' or the Fit button shows the whole simulation again.

Signs in the panel and plots: for resistors, capacitors and inductors, voltage is measured from the part's first node to its second, and positive current flows through the part from its first node to its second. For sources, voltage is the + side minus the - side, and positive current flows out of the + side. The tags on the circuit show sizes, and the arrow shows the direction.
