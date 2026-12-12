// Builds and solves the circuit's system of equations (modified nodal analysis).
// Unknowns are ordered: node voltages B, C, D... (A is ground), then battery currents,
// then inductor currents.

class Simulator {
  constructor(graph) {
    this.g = graph;
    this.maxIterations = 1500000; // limit on the number of data points kept
    this.dt = 0;

    // circuit is static if it only has resistors and DC sources
    this.staticCircuit = true;
    for (const v of this.g.vertices) {
      for (const e of v.connections) {
        if (e.type === "Capacitor" || e.type === "Inductor" || (e.type === "Source" && e.waveform !== "DC")) {
          this.staticCircuit = false;
        }
      }
    }

    // results of a transient simulation
    this.stride = 0;     // number of unknowns per time step
    this.flat = [];      // all results, one step after another (step k starts at k * stride)
    this.timeList = [];  // time of each kept step
    this.dts = [];       // time since the previous kept step
    this.numPoints = 0;
    this.hitLimit = false;
  }

  solve(maxTime, dtSet) {
    if (this.staticCircuit) {
      return this.staticSolve();
    }

    const g = this.g;
    const dt = dtSet;
    this.dt = dt;
    const n = g.size + g.numSources + g.numInductors - 1;
    this.stride = n;
    this.flat = [];
    this.timeList = [];
    this.dts = [];
    this.hitLimit = false;
    const flat = this.flat;

    let result = null;
    let iterations = 0;
    let currentTime = 0.0;
    let dtDeletedSum = 0;
    let deletedRecent = false;

    // while less than max time and not using millions of data points
    while (currentTime < maxTime && iterations < this.maxIterations) {
      // main updates
      result = this.transientSolve(iterations === 0, result, currentTime);
      if (result === null) {
        return null;
      }
      iterations++;
      const prevIndex = this.timeList.length - 1; // previous kept step
      for (let i = 0; i < n; i++) flat.push(result[i]);
      this.timeList.push(currentTime);
      currentTime += dt;
      this.dts.push(dt + dtDeletedSum);
      dtDeletedSum = 0;

      // find relative change in all the voltages
      let deltaV = 0;
      let prevV = 0;
      for (let i = 0; i < g.size - 1; i++) {
        if (prevIndex >= 0) {
          const pv = Math.abs(flat[prevIndex * n + i]);
          deltaV -= pv;
          prevV += pv;
        }
        deltaV += Math.abs(result[i]);
        if (prevV === 0) deltaV = 1;
        else deltaV /= prevV;
        deltaV = Math.abs(deltaV);
      }

      // this deletes unnecessary data points (never two in a row)
      if (deltaV < 0.001) {
        if (!deletedRecent) {
          flat.length -= n;
          this.timeList.pop();
          this.dts.pop();
          dtDeletedSum = dt;
          deletedRecent = true;
          iterations -= 1;
        } else {
          deletedRecent = false;
        }
      }
    }
    this.hitLimit = currentTime < maxTime;
    this.numPoints = this.timeList.length;
    console.log(`Simulated ${this.numPoints} data points, dt = ${dt}`);
    return result;
  }

  // solver used for all components - setup is the same for resistors/sources.
  // capacitors and inductors use backward Euler companion models.
  transientSolve(start, prev, time) {
    const g = this.g;
    const dt = this.dt;
    const n = g.size + g.numSources + g.numInductors - 1;

    // arrays which are then solved to find answers (linear system of equations)
    const arr = [];
    for (let i = 0; i < n; i++) arr.push(new Float64Array(n));
    const ans = new Float64Array(n);

    if (start) {
      prev = new Float64Array(n);
    }
    const batVisited = new Set();
    const capVisited = new Set();
    const indVisited = new Set();

    // loop through all vertices in the graph (skipping A, which is ground)
    for (let i = 1; i < g.size; i++) {
      const v = g.vertices[i];
      const row = v.row;

      // loop through all the edges that each vertex has
      for (const e of v.connections) {
        if (e.type === "Resistor") {
          // set col/col2 to indices of matrix based on polarity of component
          let col, col2;
          if (e.connectionPoint1 === v) {
            col = e.connectionPoint2.row;
            col2 = e.connectionPoint1.row;
          } else {
            col = e.connectionPoint1.row;
            col2 = e.connectionPoint2.row;
          }
          // node A is ground so it has no part in the system
          if (col >= 0) arr[row][col] -= 1 / e.value;
          if (col2 >= 0) arr[row][col2] += 1 / e.value;
        } else if (e.type === "Source") {
          const battRow = g.size + e.ID - 1;
          // makes sure not to add the same one twice
          if (!batVisited.has(e.ID)) {
            batVisited.add(e.ID);
            const col = e.connectionPoint2.row;
            const col2 = e.connectionPoint1.row;
            ans[battRow] = e.valueAt(time);
            if (col >= 0) arr[battRow][col] += 1;
            if (col2 >= 0) arr[battRow][col2] -= 1;
          }
          if (e.connectionPoint1 === v) {
            arr[row][battRow] -= 1;
          } else {
            arr[row][battRow] += 1;
          }
        } else if (e.type === "Capacitor") {
          const n1 = e.connectionPoint1.row;
          const n2 = e.connectionPoint2.row;
          if (!capVisited.has(e.ID)) {
            // this makes sure the capacitor is only handled once
            capVisited.add(e.ID);
            const cond = e.value / dt;
            let volt = 0;
            if (n1 >= 0) volt += prev[n1];
            if (n2 >= 0) volt -= prev[n2];
            if (start) volt = g.capsStart[e.ID];
            const I = cond * volt;

            // matrix contributions
            if (n1 >= 0) {
              arr[n1][n1] += cond;
              if (n2 >= 0) arr[n1][n2] -= cond;
            }
            if (n2 >= 0) {
              arr[n2][n2] += cond;
              if (n1 >= 0) arr[n2][n1] -= cond;
            }
            // ans contributions
            if (n1 >= 0) ans[n1] += I;
            if (n2 >= 0) ans[n2] -= I;
          }
        } else if (e.type === "Inductor") {
          const n1 = e.connectionPoint1.row;
          const n2 = e.connectionPoint2.row;
          if (!indVisited.has(e.ID)) {
            // this makes sure the inductor is only handled once
            indVisited.add(e.ID);
            const indRow = g.size + g.numSources + e.ID - 1;
            const val = -e.value / dt;
            if (n1 >= 0) arr[indRow][n1] = 1;
            if (n2 >= 0) arr[indRow][n2] = -1;
            arr[indRow][indRow] = val;
            ans[indRow] = val * (start ? g.indsStart[e.ID] : prev[indRow]);
            if (n1 >= 0) arr[n1][indRow] += 1;
            if (n2 >= 0) arr[n2][indRow] -= 1;
          }
        }
      }
    }

    const result = new GaussianElimination().doTheThing(arr, ans);
    if (result.length === 0) {
      console.log("Unable to simulate circuit");
      return null;
    }
    return result;
  }

  // first type of solve, only used for resistors and DC sources
  staticSolve() {
    const g = this.g;
    const n = g.size + g.numSources - 1;

    const arr = [];
    for (let i = 0; i < n; i++) arr.push(new Float64Array(n));
    const ans = new Float64Array(n);
    const batVisited = new Set();

    // loop through all vertices in the graph
    for (let i = 1; i < g.size; i++) {
      const v = g.vertices[i];
      const row = v.row;
      for (const e of v.connections) {
        if (e.type === "Resistor") {
          let col, col2;
          if (e.connectionPoint1 === v) {
            col = e.connectionPoint2.row;
            col2 = e.connectionPoint1.row;
          } else {
            col = e.connectionPoint1.row;
            col2 = e.connectionPoint2.row;
          }
          if (col >= 0) arr[row][col] -= 1 / e.value;
          if (col2 >= 0) arr[row][col2] += 1 / e.value;
        } else if (e.type === "Source") {
          const battRow = g.size + e.ID - 1;
          if (!batVisited.has(e.ID)) {
            batVisited.add(e.ID);
            const col = e.connectionPoint2.row;
            const col2 = e.connectionPoint1.row;
            ans[battRow] = e.value;
            if (col >= 0) arr[battRow][col] = 1;
            if (col2 >= 0) arr[battRow][col2] = -1;
          }
          if (e.connectionPoint1 === v) {
            arr[row][battRow] = -1;
          } else {
            arr[row][battRow] = 1;
          }
        }
      }
    }

    const result = new GaussianElimination().doTheThing(arr, ans);
    if (result.length === 0) {
      console.log("Unable to simulate circuit");
      return [];
    }
    for (let i = 0; i < n; i++) {
      if (i < g.size - 1) {
        console.log(`The voltage at vertex ${String.fromCharCode(i + 66)} relative to vertex A is ${result[i]}`);
      } else {
        console.log(`The current at battery number ${i - g.size + 2} is ${result[i]}`);
      }
    }
    return result;
  }
}
