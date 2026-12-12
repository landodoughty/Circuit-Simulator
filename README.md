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
To simulate the circuit, press 'S'. If your circuit is purely resistive(contains only DC sources and resistors), the circuit will immediately simulate, and by hovering your cursor over any resistor or source, you can determine its voltage, current, and power. If your circuit contains time based components(capacitors, inductors, or non-DC sources), a pop up will appear asking you to input how long yo simulate for. Once you have filled this in, it will ask for the time increment of the simulation. Do not worry too much about getting these values perfect on the first try, as you can always re-simulate by pressing 'S'. Generally, starting out with a time increment of 0.001 is a good idea, but keep in mind there is a limit to how many datapoints the simulation will collect so if you try to have very small increments over a long simulation period it will likely cut short. Once again, hovering over a component will show its values, this time in graph form.

**Getting Specific Values from Time based Circuit**
When hovering over a component in a time based circuit a graph will appear, showing voltage and current over time. However, if you want a more precise method of determining a specific value, you can use the following tools:
* Get the values at a time by pressing 't' - input the time you want and the voltage, current, and power will appear at the bottom left.
* Get the values at a voltage by pressing 'v' - input the voltage you want and the time, current, and power will appear at the bottom left.
* Get the values at a current by pressing 'c' - input the current you want and the time, voltage, and power will appear at the bottom left.
Keep in mind that the second two of these will return the first time the voltage is seen so in an oscilating circuit you will not get multiple values.
