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
    // a circuit with curved parts (diodes...) is solved by repeated guesses at every step
    this.nonlinear = this.elements.some((el) => el.nonlinear);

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

    // t = 0: the parts start from their starting values (capacitor voltages, inductor currents).
    // A very short first step finds every other voltage and current at that instant.
    let step = { t: 0, dt: dt * 1e-6, method: "be", x: null };
    let result = this.solveStep(step);
    if (result === null) return null;
    this.save(result, step);
    for (const el of this.elements) el.accept(result, step);
    this.timeList.push(0);
    this.dts.push(0);

    let iterations = 1;
    let k = 0; // steps taken
    let currentTime = 0.0;
    let dtDeletedSum = 0;
    let deletedRecent = false;
    let lastJump = false;

    // while less than max time and not using millions of data points
    while (iterations < this.maxIterations) {
      const t0 = k * dt;
      const t1 = (k + 1) * dt;
      if (t1 > maxTime * (1 + 1e-9)) break;
      // trapezoidal, except for the first step, and for a step with a sudden jump in it and the step after
      // (backward Euler). Trapezoidal would carry the spike of current at the jump on from step to step,
      // flipping its sign each time; a second backward Euler step settles it.
      const jump = this.elements.some((el) => el.jumpsBetween(t0, t1));
      step = { t: t1, dt, method: k === 0 || jump || lastJump ? "be" : "trap", x: result };
      lastJump = jump;
      result = this.solveStep(step);
      if (result === null) {
        return null;
      }
      k++;
      currentTime = t1;
      iterations++;
      const prevIndex = this.timeList.length - 1; // previous kept step
      this.save(result, step);
      for (const el of this.elements) el.accept(result, step);
      this.timeList.push(currentTime);
      this.dts.push(dt + dtDeletedSum);
      dtDeletedSum = 0;

      // find relative change in all the voltages
      let deltaV = 0;
      let prevV = 0;
      for (let i = 0; i < this.g.size - 1; i++) {
        const pv = Math.abs(flat[prevIndex * stride + i]);
        deltaV -= pv;
        prevV += pv;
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
    this.hitLimit = currentTime + dt <= maxTime * (1 + 1e-9);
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

  // voltage at pin k of an element in saved step s
  pinVoltage(el, k, s) {
    const r = el.rows[k];
    return r >= 0 ? this.flat[s * this.stride + r] : 0;
  }

  // current flowing into an element at pin k in saved step s
  pinCurrent(el, k, s) {
    return this.flat[s * this.stride + this.n + el.out + k];
  }

  // solve one step. Returns null if it can't be.
  solveStep(step) {
    if (this.n === 0) return new Float64Array(0); // everything is ground: nothing to solve
    if (!this.nonlinear) {
      const x = this.linearSolve(step);
      if (!x) console.log("Unable to simulate circuit");
      return x;
    }
    let x = this.newton(step, step.x ? step.x : new Float64Array(this.n), 100);
    if (!x) x = this.sourceStepping(step);
    if (!x) console.log("Unable to simulate circuit: the guesses never settled");
    else x = this.settleLatches(step, x);
    return x;
  }

  // An op-amp with positive feedback has a balanced answer between its rails that a real one can't stay
  // at (the slightest noise tips it to a rail), and guesses that start there stay there. For each op-amp
  // between its rails, nudge its output: if the input difference follows the nudge by more than
  // 1 / gain, the feedback is positive and the balance unstable, so solve again with it started at the
  // rail it was leaning toward.
  settleLatches(step, x) {
    for (const el of this.elements) {
      if (!el.mayLatch || !el.linearAt(x)) continue;
      const vout = el.pinVoltage(x, 2);
      step.guess = x;
      el.forced = vout + 1e-3;
      const y = this.linearSolve(step);
      el.forced = null;
      if (!y || ((el.inputDiff(y) - el.inputDiff(x)) / 1e-3) * el.gain <= 1) continue;
      el.kick = vout >= el.mid ? 20 : -20;
      const z = this.newton(step, x, 100);
      el.kick = null;
      if (z) x = z;
    }
    return x;
  }

  // every element writes its entries, then the system is solved once
  linearSolve(step) {
    const s = new Stamper(this.n);
    for (const el of this.elements) el.stamp(s, step);
    const result = new GaussianElimination().doTheThing(s.A, s.b);
    return result.length === 0 ? null : result;
  }

  // Newton's method: write every curved part's tangent at the guess, solve, and use the answer as the
  // next guess, until the answers stop moving. Returns null if they don't settle in maxTries.
  newton(step, start, maxTries) {
    const nets = this.g.size - 1;
    let guess = Float64Array.from(start);
    for (let tries = 0; tries < maxTries; tries++) {
      step.guess = guess;
      const x = this.linearSolve(step);
      if (!x) return null;
      let settled = tries > 0 && !this.elements.some((el) => el.limited);
      for (let i = 0; settled && i < this.n; i++) {
        const tol = (i < nets ? 1e-6 : 1e-9) + 1e-6 * Math.max(Math.abs(x[i]), Math.abs(guess[i]));
        if (!(Math.abs(x[i] - guess[i]) <= tol)) settled = false;
      }
      guess = Float64Array.from(x);
      if (settled) return guess;
    }
    return null;
  }

  // for a circuit Newton can't find its way into: turn the sources up from 0 a bit at a time,
  // starting each time from the last answer, which is never far from the next
  sourceStepping(step) {
    for (const el of this.elements) if (el.nonlinear) el.reset();
    let x = new Float64Array(this.n);
    let scale = 0;
    let stepSize = 0.1;
    while (scale < 1) {
      const next = Math.min(1, scale + stepSize);
      const tryStep = { ...step, scale: next };
      const r = this.newton(tryStep, x, 50);
      if (r) {
        x = r;
        scale = next;
        stepSize = Math.min(stepSize * 2, 0.25);
      } else {
        stepSize /= 4;
        if (stepSize < 1e-4) return null;
      }
    }
    step.guess = x;
    return x;
  }

  // circuits that don't change over time are solved once
  staticSolve() {
    const step = { t: 0, dt: 0, method: "dc", x: null };
    const result = this.solveStep(step);
    if (!result) return null;
    this.solution = result;
    // saved like a single time step, so results are read the same way
    this.flat = [];
    this.save(result, step);
    this.timeList = [0];
    this.numPoints = 1;
    for (let i = 0; i < this.g.size - 1; i++) {
      console.log(`The voltage at vertex ${String.fromCharCode(i + 66)} relative to vertex A is ${result[i]}`);
    }
    return result;
  }
}
