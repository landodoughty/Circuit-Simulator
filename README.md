# Circuit-Simulator
A circuit simulator for circuits with resistors, capacitors, inductors, transformers, potentiometers, switches, voltage and current sources (DC, AC sine, square, triangle, and sawtooth), diodes (standard, Schottky and Zener), LEDs, op-amps, and transistors (BJT and MOSFET)

All code is provided broken down into general categorized files, most of these files have multiple classes within. A ZIP is also provided for the app itself, but you will have to dowload OpenJDK 17. If you do not want to do that, you can simply create a Processing sketch and add all the original code files and use that to run the program.

You can find more about the program on my [website](https://landodoughty.github.io/projects/circuitSim/index.html).

# BROWSER VERSION

**[Run it in your browser](https://www.landondoughty.com/Circuit-Simulator/)**

The browser version is a JavaScript port of the program built on [p5.js](https://p5js.org/) (the JavaScript version of Processing), so no Java or Processing install is needed. To run it locally, download the repository and open `index.html` in a browser (an internet connection is needed the first time to load p5.js).

Each `.js` file in [js/](js/) corresponds to the `.pde` file of the same name (`Ui.js` and `Ui.pde` hold the side column and the dialogs). Both versions look and work the same.

# USING THE PROGRAM

**The screen**
Everything you click is in the column on the left side of the screen, styled like the results panel:
* **Add a part:** a grid of buttons, each with a small picture of the part (see **The parts** below). Hovering over one says what it is. Keys 1-9 add the first nine.
* **Simulate** (or press 'S'), and beside it **Live** (or press 'L'), which runs the circuit as you watch (see **Running live** below) and turns into a Stop button while it runs. Under them is a note saying whether results are showing, the circuit has changed since the last run, or it is running live.
* **Show:** tick boxes for the grid, nodes, part values, the crosshair, the results panel and the results on the parts (the last two are greyed out until there are results), then the zoom level with -, + and Reset buttons.
* **Controls:** the keys and clicks for whatever you are doing right now. It changes while you place a part, draw a wire or move something, and lists the time cursor keys when time-based results are showing.
* **Reset circuit** at the bottom.

Anything that needs values (adding or editing a part, simulating, the time cursor's T/V/C keys, resetting) opens a dialog near the top of the drawing area. Click a box or use Tab and Shift+Tab (or Up/Down) to move between boxes; the text in a box starts selected, so typing replaces it. Enter does OK and Escape cancels. Under each box it shows the value it read (for example "= 4.7 kΩ"), or what is wrong with it in red. Enter won't go through until every box is valid; instead it jumps to the first box that needs fixing.

Values can be typed as plain numbers (0.0035), in scientific notation (3.5e-3), or with a metric prefix: p, n, u, m, k, M, G (4.7k, 10u, 2.2n, 1M). Lowercase m is milli and capital M is mega.

**Placing Components**
Click a part in the side column (or press 1-9) and fill in its dialog, for example resistance, capacitance or inductance, plus a starting voltage (capacitors) or current (inductors), which starts at 0. Values must be more than 0. Press Enter or click Add, then click on the grid to place the part. Use 'R' to rotate it first if you like; Escape cancels. Choosing another part while one is waiting to be placed swaps it. A ground symbol has no settings, so it goes straight to placing.

**The parts**
* **Source** (voltage) and **Current source**: DC or a wave (see Sources below). A current source pushes its current out of the end its arrow points to.
* **Resistor**, **Capacitor** (with a starting voltage) and **Inductor** (with a starting current).
* **Ground**: sets which node is 0 V. Every node with a ground symbol on it is joined into node A. Without one, node A is the - side of the first source.
* **Switch**: closed, open, or closes or opens at a time you choose (the symbol shows its state at the time cursor).
* **Pot** (potentiometer): a resistor with a third pin, the wiper, set from 0% to 100% of the way from one end to the other. Its hover card adds the wiper's voltage and current.
* **Diode**: standard (about 0.7 V forward at 10 mA), Schottky (about 0.3 V) or Zener, which also conducts backward past the voltage you give it. The anode is on the left of the symbol.
* **LED**: red, yellow, green, blue or white (about 1.8 V to 3 V forward). After simulating it glows with its current at the time cursor, fully at 20 mA.
* **Op-amp**: - input, + input and output. The inputs take no current; the output follows 100k (or the gain you set) times the difference between the inputs, leveling off at the supply voltages you set (±15 V to start, or 0 V to 5 V for a single supply). Its hover card adds the input difference.
* **Transformer**: two coils on one core, with 4 pins. Set the primary's inductance, the turns ratio (2 doubles the voltage, 0.1 steps it down 10 times) and the coupling (1 is perfect, 0.99 to start). The dots mark the ends that rise together. The secondary doesn't need to be connected to the primary or to ground. Its hover card adds the secondary's voltage and current.
* **BJT** (NPN or PNP) with the current gain (beta) you set, and **MOSFET** (N or P channel) with a threshold voltage and gain k. Pins: collector/drain at the top, base/gate on the left, emitter/source at the bottom. Their hover cards add the base-emitter voltage and base current, or the gate-source voltage.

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
Click Simulate or press 'S'. Anything half done is finished first (a wire being drawn ends where it is, a part waiting to be placed is dropped). If nothing in your circuit changes over time, it is solved straight away. If it has capacitors, inductors, transformers, switches that change, or non-DC sources, a dialog asks how long to simulate for and the time step. It shows how many steps that is (and warns if it is over the 1,500,000 step limit, where the run stops early), and if there are wave sources it suggests a step that follows the fastest one well. The boxes start with the values you used last time, so re-simulating after a change is just S, Enter. A time step well below the fastest thing in the circuit works well (for example 1/100 of a wave's period, or of R×C).

**Reading the results**
After simulating, the results are shown in three places:
* **On the circuit.** Every part gets a name (V1, R1, C1, L1, D1, U1, Q1...) and a tag with its voltage and current, with an arrow showing which way the current flows. Every node gets a tag with its voltage relative to ground (node A). Wires are colored by voltage: gray at 0 V, red for positive, blue for negative.
* **Hover card.** Hovering over a part shows its voltage, current and power. For a source the power is what it delivers; for everything else it is what the part absorbs. In a time based circuit the card also shows the minimum, maximum and RMS of the voltage and current over the whole simulation.
* **Results panel** at the bottom of the screen, to the right of the side column. Hide folds it down to its header, X closes it, and the "Results panel" tick box in the side column brings it back. The "Results on parts" tick box hides or shows the voltage/current tags on the parts and nodes separately, so you can have the panel without the tags, the tags without the panel, or neither. Wires stay colored by voltage, and the hover card and time cursor keys keep working, whichever is hidden.
  * DC circuits: a table of every part's voltage, current and power, a power balance (what the sources deliver against what the parts absorb), and a list of node voltages. Hovering over a row highlights that part on the circuit.
  * Time based circuits: a list of parts and a scope with two plots, voltage on top and current below. Tick a part in the list to plot it in its own color (every part whose voltage or current changes over time starts ticked). The tick box at the top of the list shows or hides them all at once: it is ticked when every row is ticked, shows a dash when only some are, and is empty when none are; clicking it ticks everything unless everything is already ticked, in which case it clears them all. Hovering over any part, on the circuit or in the list, adds it to the plots as a gray line until you move away. The vertical line is the **time cursor**. Everything on the circuit, in the list and in the hover card shows the values at the cursor time, so moving the cursor animates the whole circuit. The cursor starts at the end of the simulation.

**Measuring between any two nodes:** press 'M' or click "+ Measure" in the results panel's header, then pick a node and the node to subtract from it (the dialog shows what it reads right away). For example C minus A is node C's voltage to ground, and C minus B is the voltage from B up to C. It becomes a row called C-B in the results: in the DC table, or in the time based list, ticked and plotted on the voltage plot like a part (its voltage keeps its sign). 'V' can search it like a part's voltage. The ✕ on the row removes it. Measurements are kept, by node letters, when you simulate again, as long as those nodes still exist; Reset circuit clears them.

**Running live:** click Live or press 'L' and the circuit runs continuously, as you watch. The results panel says "live", the parts' tags and the wire colors change as it runs, and the scope scrolls along showing the last 5 seconds. While it runs:
* Click a switch to flip it open or closed (a switch set to open or close at a time becomes a plain open or closed switch).
* Scroll over a potentiometer to turn it, 5% a notch.
* Edit any part with E and the change applies straight away. Even adding or deleting parts and wires works: the run carries on with the changed circuit, with the capacitors, inductors and transformers keeping their charge and current. Changing a value, flipping a switch or turning a pot keeps the plots going; changing the wiring starts them again from that moment.
* The speed is how much circuit time passes each real second. It starts at about one cycle of the fastest source a second, or else at the circuit's slowest time constant (a capacitor or inductor against a typical resistance) a second, so an RC circuit visibly charges. Slower and Faster (or '[' and ']') step it through 1, 2, 5, 10... The header says when a circuit is too heavy to keep up and runs slower than asked.
* Space (or the Pause button) pauses it. While paused the time cursor works as usual (click the plots, arrows, T, V, C, scroll to zoom, F to fit), and any of these pauses it first. Space again carries on from where it was, with the cursor back at the end.
* Stop (the button in the side column or the panel, or 'L') ends the run and leaves what it recorded as ordinary time-based results. Simulate and Reset circuit also stop it.

Time cursor controls (time based circuits):
* Click or drag in the plots to move the cursor.
* Space plays through the visible time span (in about 6 seconds), and pressing it again pauses.
* Left/Right arrows step the cursor in small steps and Up/Down in bigger ones (Shift+Left/Right also takes big steps in the browser). Home and End jump to the start and end of the visible span.
* 'T' moves the cursor to a time you type in (the box starts with the cursor's time).
* 'V' and 'C' find when a part's voltage or current reaches a value you type in, and move the cursor there. They search forward from the cursor, and the box starts with the last value you searched for, so pressing 'V' and Enter again finds the next time the value is reached (useful for waves). The part searched is the one under the mouse, or else the last one you ticked.
* Scrolling over the plots zooms the time axis around the mouse. 'F' or the Fit button shows the whole simulation again.

Signs in the panel and plots: for resistors, capacitors and inductors, voltage is measured from the part's first node to its second, and positive current flows through the part from its first node to its second. For sources, voltage is the + side minus the - side, and positive current flows out of the + side. Other parts say what their voltage and current are at the bottom of their hover card (for example, a transistor's voltage is collector minus emitter and its current is the collector current). The tags on the circuit show sizes, and the arrow shows the direction.

# HOW IT WORKS

The simulator uses modified nodal analysis: every node's voltage is an unknown, plus the current through each voltage source, inductor, switch, transformer coil and op-amp output, and each part writes its own entries into the system of equations. Capacitors, inductors and transformers are stepped through time with the trapezoidal method (a live run takes 1,000 steps for every second of real time, as many as it can fit into each frame), switching to backward Euler for the first step and around sudden jumps (a square wave's edge, a switch) so they don't ring. Diodes, LEDs, op-amps and transistors are solved with Newton's method at every step: the simulator guesses, replaces each part with its tangent at the guess, solves, and repeats until the answers settle, limiting how far a diode junction's voltage can move per guess. If that fails it eases the sources up from 0. An op-amp with positive feedback (a Schmitt trigger) is never left balanced between its rails. Any part of a circuit with no path to ground (a transformer's secondary, say) is tied to ground through 1 GΩ so it can be solved.
