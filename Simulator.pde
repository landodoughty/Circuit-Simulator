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
    int r = el.rows[k];
    return r >= 0 ? resultList.get(s)[r] : 0;
  }

  //current flowing into an element at pin k in saved step s
  double pinCurrent(Element el, int k, int s) {
    return resultList.get(s)[n + el.out + k];
  }

  //every element writes its entries, then the system is solved. Returns null if it can't be.
  double[] solveStep(Step step) {
    if (n == 0) return new double[0];//everything is ground: nothing to solve
    Stamper s = new Stamper(n);
    for (Element el : elements) el.stamp(s, step);
    double[] result = new GaussianElimination().doTheThing(s.A, s.b);
    if (result.length == 0) {
      println("Unable to simulate circuit");
      return null;
    }
    return result;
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
