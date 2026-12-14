//Builds and solves the circuit's system of equations (modified nodal analysis).
//Unknowns are ordered: net voltages B, C, D... (A is ground), then the extra currents the
//elements ask for (voltage sources, inductors...), in the order of the elements.
//Every part writes its own entries (Elements.pde), so nothing here depends on the kinds of parts.

class Simulator {
  Graph g;
  ArrayList<Element> elements;
  int maxIterations = 1500000;//limit on the number of data points kept
  double dt;
  int n;//number of unknowns
  int stride;//each saved step is the n unknowns followed by every element's pin currents

  boolean staticCircuit;
  boolean nonlinear;//has curved parts (diodes...), solved by repeated guesses at every step
  ArrayList<double[]> resultList;//saved steps
  ArrayList<Double> timeList;//time of each saved step
  ArrayList<Double> dts;//time since the previous saved step
  boolean hitLimit = false;

  //result of a static circuit
  double[] solution;

  public Simulator(Graph graph) {
    g = graph;
    elements = graph.elements;
    //give every element its extra unknowns, and a place for its pin currents in the saved results
    n = g.size - 1;
    int m = 0;
    for (Element el : elements) {
      el.branch = n;
      n += el.extraRows();
      el.out = m;
      m += el.nets.length;
    }
    stride = n + m;

    //circuit is static if nothing in it changes over time (only resistors and DC sources)
    staticCircuit = true;
    for (Element el : elements) {
      if (el.dynamic()) staticCircuit = false;
      if (el.nonlinear()) nonlinear = true;
    }
  }

  double[] solve (double maxTime, double dtSet) {
    for (Element el : elements) el.reset();
    if (staticCircuit) {
      return staticSolve();
    }
    println("Simulating time based components");
    dt = dtSet;

    resultList = new ArrayList<double[]>();
    timeList = new ArrayList<Double>();
    dts = new ArrayList<Double>();

    //t = 0: the parts start from their starting values (capacitor voltages, inductor currents).
    //A very short first step finds every other voltage and current at that instant.
    Step step = new Step(0, dt * 1e-6, "be", null);
    double[] result = solveStep(step);
    if (result == null) return null;
    resultList.add(save(result, step));
    for (Element el : elements) el.accept(result, step);
    timeList.add((double) 0);
    dts.add((double) 0);

    int iterations = 1;
    int k = 0;//steps taken
    double currentTime = 0.0;
    double deltaV = 0;
    double dtDeletedSum = 0;
    boolean deletedRecent = false;
    boolean lastJump = false;

    //while less then max time and not using millions of data points
    while (iterations<maxIterations) {
      double t0 = k * dt;
      double t1 = (k + 1) * dt;
      if (t1 > maxTime * (1 + 1e-9)) break;
      //trapezoidal, except for the first step, and for a step with a sudden jump in it and the step after
      //(backward Euler). Trapezoidal would carry the spike of current at the jump on from step to step,
      //flipping its sign each time; a second backward Euler step settles it.
      boolean jump = false;
      for (Element el : elements) if (el.jumpsBetween(t0, t1)) jump = true;
      step = new Step(t1, dt, k == 0 || jump || lastJump ? "be" : "trap", result);
      lastJump = jump;
      result = solveStep(step);
      if (result == null) return null;
      k++;
      currentTime = t1;
      iterations++;
      resultList.add(save(result, step));
      for (Element el : elements) el.accept(result, step);
      timeList.add(currentTime);
      dts.add(dt+dtDeletedSum);
      dtDeletedSum=0;

      //find change in all the voltages
      deltaV = 0;
      double prevV = 0;
      for (int i = 0; i<g.size-1; i++) {
        deltaV -= Math.abs(resultList.get(resultList.size()-2)[i]);
        prevV += Math.abs(resultList.get(resultList.size()-2)[i]);
        deltaV += Math.abs(result[i]);
        if (prevV == 0) deltaV = 1;
        else deltaV/=prevV;
        deltaV = Math.abs(deltaV);
      }

      //this deletes unnecesary data points (never two in a row)
      if (deltaV<0.001) {
        if (!deletedRecent) {
          resultList.remove(resultList.size()-1);
          timeList.remove(timeList.size()-1);
          dts.remove(dts.size()-1);
          dtDeletedSum=dt;
          deletedRecent = true;
          iterations-=1;
        } else {
          deletedRecent =false;
        }
      }
    }
    hitLimit = currentTime + dt <= maxTime * (1 + 1e-9);
    println(resultList.size());
    return result;
  }

  //a solved step as it is saved: the unknowns, then every element's pin currents
  double[] save(double[] x, Step step) {
    double[] row = new double[stride];
    for (int i = 0; i < n; i++) row[i] = x[i];
    for (Element el : elements) {
      double[] pins = el.pinCurrents(x, step);
      for (int k = 0; k < pins.length; k++) row[n + el.out + k] = pins[k];
    }
    return row;
  }

  //voltage at pin k of an element in saved step s
  double pinVoltage(Element el, int k, int s) {
    if (k < 0) return 0;//ground
    int r = el.rows[k];
    return r >= 0 ? resultList.get(s)[r] : 0;
  }

  //current flowing into an element at pin k in saved step s
  double pinCurrent(Element el, int k, int s) {
    return resultList.get(s)[n + el.out + k];
  }

  //solve one step. Returns null if it can't be.
  double[] solveStep(Step step) {
    if (n == 0) return new double[0];//everything is ground: nothing to solve
    if (!nonlinear) {
      double[] x = linearSolve(step);
      if (x == null) println("Unable to simulate circuit");
      return x;
    }
    double[] x = newton(step, step.x != null ? step.x : new double[n], 100);
    if (x == null) x = sourceStepping(step);
    if (x == null) println("Unable to simulate circuit: the guesses never settled");
    else x = settleLatches(step, x);
    return x;
  }

  //An op-amp with positive feedback has a balanced answer between its rails that a real one can't stay
  //at (the slightest noise tips it to a rail), and guesses that start there stay there. For each op-amp
  //between its rails, nudge its output: if the input difference follows the nudge by more than
  //1 / gain, the feedback is positive and the balance unstable, so solve again with it started at the
  //rail it was leaning toward.
  double[] settleLatches(Step step, double[] x) {
    for (Element e : elements) {
      if (!(e instanceof OpAmpElement)) continue;
      OpAmpElement el = (OpAmpElement) e;
      if (!el.linearAt(x)) continue;
      double vout = el.pinVoltage(x, 2);
      step.guess = x;
      el.forcing = true;
      el.forced = vout + 1e-3;
      double[] y = linearSolve(step);
      el.forcing = false;
      if (y == null || (el.inputDiff(y) - el.inputDiff(x)) / 1e-3 * el.gain <= 1) continue;
      el.kicking = true;
      el.kick = vout >= el.mid ? 20 : -20;
      double[] z = newton(step, x, 100);
      el.kicking = false;
      if (z != null) x = z;
    }
    return x;
  }

  //every element writes its entries, then the system is solved once
  double[] linearSolve(Step step) {
    Stamper s = new Stamper(n);
    for (Element el : elements) el.stamp(s, step);
    double[] result = new GaussianElimination().doTheThing(s.A, s.b);
    return result.length == 0 ? null : result;
  }

  //Newton's method: write every curved part's tangent at the guess, solve, and use the answer as the
  //next guess, until the answers stop moving. Returns null if they don't settle in maxTries.
  double[] newton(Step step, double[] start, int maxTries) {
    int nets = g.size - 1;
    double[] guess = start.clone();
    for (int tries = 0; tries < maxTries; tries++) {
      step.guess = guess;
      double[] x = linearSolve(step);
      if (x == null) return null;
      boolean settled = tries > 0;
      for (Element el : elements) if (el.limited) settled = false;
      for (int i = 0; settled && i < n; i++) {
        double tol = (i < nets ? 1e-6 : 1e-9) + 1e-6 * Math.max(Math.abs(x[i]), Math.abs(guess[i]));
        if (!(Math.abs(x[i] - guess[i]) <= tol)) settled = false;
      }
      guess = x;
      if (settled) return guess;
    }
    return null;
  }

  //for a circuit Newton can't find its way into: turn the sources up from 0 a bit at a time,
  //starting each time from the last answer, which is never far from the next
  double[] sourceStepping(Step step) {
    for (Element el : elements) if (el.nonlinear()) el.reset();
    double[] x = new double[n];
    double scale = 0;
    double stepSize = 0.1;
    while (scale < 1) {
      double next = Math.min(1, scale + stepSize);
      double[] r = newton(step.scaled(next), x, 50);
      if (r != null) {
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

  //circuits that don't change over time are solved once
  double[] staticSolve() {
    Step step = new Step(0, 0, "dc", null);
    double[] result = solveStep(step);
    if (result == null) return null;
    solution = result;
    //saved like a single time step, so results are read the same way
    resultList = new ArrayList<double[]>();
    resultList.add(save(result, step));
    timeList = new ArrayList<Double>();
    timeList.add((double) 0);
    for (int i = 0; i < g.size - 1; i++) {
      println("The voltage at vertex " + (char) (i + 66) + " relative to vertex A is " + result[i]);
    }
    return result;
  }
}
