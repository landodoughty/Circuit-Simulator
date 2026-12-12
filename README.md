# Circuit-Simulator
A circuit simulator for passive circuits containing resistors, inductors, capacitors, and voltage sources (DC, AC sine, square, triangle, and sawtooth)

All code is provided broken down into general categorized files, most of these files have multiple classes within. A ZIP is also provided for the app itself, but you will have to dowload OpenJDK 17. If you do not want to do that, you can simply create a Processing sketch and add all the original code files and use that to run the program.

You can find more about the program on my [website](https://landodoughty.github.io/projects/circuitSim/index.html).

# BROWSER VERSION

**[Run it in your browser](https://www.landondoughty.com/Circuit-Simulator/)**

The browser version is a JavaScript port of the program built on [p5.js](https://p5js.org/) (the JavaScript version of Processing), so no Java or Processing install is needed. To run it locally, download the repository and open `index.html` in a browser (an internet connection is needed the first time to load p5.js).

Each `.js` file in [js/](js/) corresponds to the `.pde` file of the same name (`Ui.js` and `Ui.pde` hold the side column and the dialogs). Both versions look and work the same.

# USING THE PROGRAM

**The screen**
Everything you click is in the column on the left side of the screen, styled like the results panel:
* **Add a part:** Source, Resistor, Capacitor and Inductor, each with a small picture of the part. Keys 1-4 do the same.
* **Simulate** (or press 'S'). Under it is a note saying whether results are showing or the circuit has changed since the last run.
* **Show:** tick boxes for the grid, nodes, part values, the crosshair, the results panel and the results on the parts (the last two are greyed out until there are results), then the zoom level with -, + and Reset buttons.
* **Controls:** the keys and clicks for whatever you are doing right now. It changes while you place a part, draw a wire or move something, and lists the time cursor keys when time-based results are showing.
* **Reset circuit** at the bottom.

Anything that needs values (adding or editing a part, simulating, the time cursor's T/V/C keys, resetting) opens a dialog near the top of the drawing area. Click a box or use Tab and Shift+Tab (or Up/Down) to move between boxes; the text in a box starts selected, so typing replaces it. Enter does OK and Escape cancels. Under each box it shows the value it read (for example "= 4.7 kΩ"), or what is wrong with it in red. Enter won't go through until every box is valid; instead it jumps to the first box that needs fixing.

Values can be typed as plain numbers (0.0035), in scientific notation (3.5e-3), or with a metric prefix: p, n, u, m, k, M, G (4.7k, 10u, 2.2n, 1M). Lowercase m is milli and capital M is mega.

**Placing Components**
Click a part in the side column (or press 1-4) and fill in its dialog: resistance, capacitance or inductance, plus a starting voltage (capacitors) or current (inductors), which starts at 0. Values must be more than 0. Press Enter or click Add, then click on the grid to place the part. Use 'R' to rotate it first if you like; Escape cancels. Choosing another part while one is waiting to be placed swaps it.

**Sources**
The source dialog starts with a row of buttons for the type: DC, Sine (AC), Square, Triangle or Sawtooth. Click one, or press its number (1-5), which also moves on to the next box ready for typing. A DC source just needs its voltage and is drawn as a battery. The others ask for the amplitude (peak voltage), the frequency and a DC offset (which starts at 0), and the dialog shows how long one cycle is and what range the wave covers. Waves are drawn as a circle with the shape of their wave inside. Every wave starts at its offset at time 0 and rises (a square wave starts at its high value). The '+' marks the positive side. Any source other than DC makes the circuit time based. Hovering over a source after simulating shows its voltage and current like any other component.

**Connecting Components**
Placed components will have empty circles on their ends, representing each node. You can connect components by placing two component so that their ends/circles line up. Alternatively, you can click on one node and draw a line to another to connect it, clicking to terminate the line. Pressing escape will terminate the current line being drawn and pressing enter will cut it off to the most recent point. Pressing Backspace or Delete while drawing removes the most recent corner, and pressing it with only the starting point left cancels the line. Clicking a button in the side column while drawing ends the line where it is.

**Moving, Editing, and Deleting**
Hovering over a placed component or wire highlights it in blue. Click it to pick it up and click again to drop it, or drag it with the mouse held down. While moving a component you can press 'R' to rotate it, and any wires connected to it will follow and reroute themselves. Clicking a wire moves the segment you clicked, keeping both of its ends connected. Pressing escape while moving something puts it back where it was. To start a new wire from a component, click on its node (the circle at its end).
* Change a component's values by hovering over it and pressing 'E'. The same dialog opens with the current values filled in (a source can switch type there too); click Save or press Enter.
* Delete a component or wire by hovering over it and pressing Delete or Backspace.
* Delete a node by hovering over it (it turns blue) and pressing Delete or Backspace. This removes the node and every wire connected to it, including nodes placed with right click. Nodes at the end of a component stay as long as the component is there, but their wires are removed.
Changing the circuit clears the previous simulation results, so simulate again to see new ones.

**Zooming, Panning, and Starting Over**
* Zoom in and out with the scroll wheel (it zooms around the mouse), with '+' and '-' (around the middle of the drawing area), or with the - and + buttons in the side column. Zoom goes from 25% to 400%, and the current zoom is shown in the side column.
* Pan by dragging with the middle mouse button.
* Press '0' or the zoom Reset button to go back to 100% zoom with nothing panned.
* Reset circuit (at the bottom of the side column) clears the whole circuit and resets the view. It asks first and says how many parts and wires will go. Cancel has focus, so pressing Enter or Escape keeps your circuit; click Reset (or press Tab, then Enter) to clear it.

**Simulating the circuit**
Click Simulate or press 'S'. Anything half done is finished first (a wire being drawn ends where it is, a part waiting to be placed is dropped). If your circuit only has DC sources and resistors, it is solved straight away. If it has capacitors, inductors, or non-DC sources, a dialog asks how long to simulate for and the time step. It shows how many steps that is (and warns if it is over the 1,500,000 step limit, where the run stops early), and if there are wave sources it suggests a step that follows the fastest one well. The boxes start with the values you used last time, so re-simulating after a change is just S, Enter. A time step well below the fastest thing in the circuit works well (for example 1/100 of a wave's period, or of R×C).

**Reading the results**
After simulating, the results are shown in three places:
* **On the circuit.** Every part gets a name (V1, R1, C1, L1...) and a tag with its voltage and current, with an arrow showing which way the current flows. Every node gets a tag with its voltage relative to ground (node A, the - side of the first source). Wires are colored by voltage: gray at 0 V, red for positive, blue for negative.
* **Hover card.** Hovering over a part shows its voltage, current and power. For a source the power is what it delivers; for everything else it is what the part absorbs. In a time based circuit the card also shows the minimum, maximum and RMS of the voltage and current over the whole simulation.
* **Results panel** at the bottom of the screen, to the right of the side column. Hide folds it down to its header, X closes it, and the "Results panel" tick box in the side column brings it back. The "Results on parts" tick box hides or shows the voltage/current tags on the parts and nodes separately, so you can have the panel without the tags, the tags without the panel, or neither. Wires stay colored by voltage, and the hover card and time cursor keys keep working, whichever is hidden.
  * DC circuits: a table of every part's voltage, current and power, a power balance (what the sources deliver against what the parts absorb), and a list of node voltages. Hovering over a row highlights that part on the circuit.
  * Time based circuits: a list of parts and a scope with two plots, voltage on top and current below. Tick a part in the list to plot it in its own color (capacitors and inductors start ticked); hovering over any part, on the circuit or in the list, adds it to the plots as a gray line until you move away. The vertical line is the **time cursor**. Everything on the circuit, in the list and in the hover card shows the values at the cursor time, so moving the cursor animates the whole circuit. The cursor starts at the end of the simulation.

Time cursor controls (time based circuits):
* Click or drag in the plots to move the cursor.
* Space plays through the visible time span (in about 6 seconds), and pressing it again pauses.
* Left/Right arrows step the cursor in small steps and Up/Down in bigger ones (Shift+Left/Right also takes big steps in the browser). Home and End jump to the start and end of the visible span.
* 'T' moves the cursor to a time you type in (the box starts with the cursor's time).
* 'V' and 'C' find when a part's voltage or current reaches a value you type in, and move the cursor there. They search forward from the cursor, and the box starts with the last value you searched for, so pressing 'V' and Enter again finds the next time the value is reached (useful for waves). The part searched is the one under the mouse, or else the last one you ticked.
* Scrolling over the plots zooms the time axis around the mouse. 'F' or the Fit button shows the whole simulation again.

Signs in the panel and plots: for resistors, capacitors and inductors, voltage is measured from the part's first node to its second, and positive current flows through the part from its first node to its second. For sources, voltage is the + side minus the - side, and positive current flows out of the + side. The tags on the circuit show sizes, and the arrow shows the direction.
