// Builds and solves the circuit's system of equations (modified nodal analysis).
// Unknowns are ordered: net voltages B, C, D... (A is ground), then the extra currents the
// elements ask for (voltage sources, inductors...), in the order of the elements.
// Every part writes its own entries (Elements.js), so nothing here depends on the kinds of parts.

class Simulator {
  constructor(graph) {
    this.g = graph;
    this.elements = graph.elements;
    this.maxIterations = 1500000; // limit on the number of data points kept
    this.dt = 0;

    // give every element its extra unknowns, and a place for its pin currents in the saved results
    let n = graph.size - 1;
    let m = 0;
    for (const el of this.elements) {
      el.branch = n;
      n += el.extraRows;
      el.out = m;
      m += el.nets.length;
    }
    this.n = n; // number of unknowns
    // each saved step is the n unknowns followed by every element's pin currents
    this.stride = n + m;

    // circuit is static if nothing in it changes over time (only resistors and DC sources)
    this.staticCircuit = !this.elements.some((el) => el.dynamic);

    // results of a transient simulation
    this.flat = [];      // all results, one step after another (step k starts at k * stride)
    this.timeList = [];  // time of each kept step
    this.dts = [];       // time since the previous kept step
    this.numPoints = 0;
    this.hitLimit = false;
  }

  solve(maxTime, dtSet) {
    for (const el of this.elements) el.reset();
    if (this.staticCircuit) {
      return this.staticSolve();
    }

    const dt = dtSet;
    this.dt = dt;
    const n = this.n;
    const stride = this.stride;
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
      const step = { t: currentTime, dt, method: "be", x: result };
      result = this.solveStep(step);
      if (result === null) {
        return null;
      }
      iterations++;
      const prevIndex = this.timeList.length - 1; // previous kept step
      this.save(result, step);
      for (const el of this.elements) el.accept(result, step);
      this.timeList.push(currentTime);
      currentTime += dt;
      this.dts.push(dt + dtDeletedSum);
      dtDeletedSum = 0;

      // find relative change in all the voltages
      let deltaV = 0;
      let prevV = 0;
      for (let i = 0; i < this.g.size - 1; i++) {
        if (prevIndex >= 0) {
          const pv = Math.abs(flat[prevIndex * stride + i]);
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
          flat.length -= stride;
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

  // add a solved step to the results: the unknowns, then every element's pin currents
  save(x, step) {
    const flat = this.flat;
    for (let i = 0; i < this.n; i++) flat.push(x[i]);
    for (const el of this.elements) for (const i of el.pinCurrents(x, step)) flat.push(i);
  }

  // every element writes its entries, then the system is solved. Returns null if it can't be.
  solveStep(step) {
    const s = new Stamper(this.n);
    for (const el of this.elements) el.stamp(s, step);
    const result = new GaussianElimination().doTheThing(s.A, s.b);
    if (result.length === 0) {
      console.log("Unable to simulate circuit");
      return null;
    }
    return result;
  }

  // circuits that don't change over time are solved once
  staticSolve() {
    const step = { t: 0, dt: 0, method: "dc", x: null };
    const result = this.solveStep(step);
    if (!result) return [];
    this.solution = result;
    this.outputs = this.elements.map((el) => el.pinCurrents(result, step));
    for (let i = 0; i < this.g.size - 1; i++) {
      console.log(`The voltage at vertex ${String.fromCharCode(i + 66)} relative to vertex A is ${result[i]}`);
    }
    return result;
  }
}
