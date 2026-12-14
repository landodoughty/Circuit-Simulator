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
  double[][] outputs;//pin currents of each element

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

    double[] result = null;
    int iterations = 0;
    double currentTime = 0.0;
    double deltaV = 0;
    resultList = new ArrayList<double[]>();
    timeList = new ArrayList<Double>();
    dts = new ArrayList<Double>();
    double dtDeletedSum = 0;
    boolean deletedRecent = false;

    //while less then max time and not using millions of data points
    while (currentTime<maxTime&&iterations<maxIterations) {
      //main updates
      Step step = new Step(currentTime, dt, "be", result);
      result = solveStep(step);
      if (result == null) return new double[0];
      iterations++;
      resultList.add(save(result, step));
      for (Element el : elements) el.accept(result, step);
      timeList.add(currentTime);
      currentTime += dt;
      dts.add(dt+dtDeletedSum);
      dtDeletedSum=0;

      //find change in all the voltages
      deltaV = 0;
      double prevV = 0;
      for (int i = 0; i<g.size-1; i++) {
        if (resultList.size()>=2) {
          deltaV -= Math.abs(resultList.get(resultList.size()-2)[i]);
          prevV += Math.abs(resultList.get(resultList.size()-2)[i]);
        }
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
    hitLimit = currentTime < maxTime;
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

  //every element writes its entries, then the system is solved. Returns null if it can't be.
  double[] solveStep(Step step) {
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
    if (result == null) return new double[0];
    solution = result;
    outputs = new double[elements.size()][];
    for (int k = 0; k < elements.size(); k++) outputs[k] = elements.get(k).pinCurrents(result, step);
    for (int i = 0; i < g.size - 1; i++) {
      println("The voltage at vertex " + (char) (i + 66) + " relative to vertex A is " + result[i]);
    }
    return result;
  }
}
