class Converter {
  Circuit circ;
  ArrayList<ArrayList<CircuitNode>> connections;
  int i;

  Converter(Circuit circuit) {
    this.circ = circuit;
    connections = new ArrayList<ArrayList<CircuitNode>>();
  }

  //choose ground (net A, 0 V): every net with a ground symbol on it, joined into one.
  //With no ground symbol, the net on a source's - side (its first pin) becomes ground.
  void fix() {
    ArrayList<CircuitNode> grounded = new ArrayList<CircuitNode>();
    ArrayList<ArrayList<CircuitNode>> others = new ArrayList<ArrayList<CircuitNode>>();
    for (ArrayList<CircuitNode> net : connections) {
      boolean hasGround = false;
      for (Component comp : c.components) {
        if (!comp.beingPlaced && comp.type.equals("Ground") && net.contains(comp.pins[0])) hasGround = true;
      }
      if (hasGround) grounded.addAll(net);
      else others.add(net);
    }
    if (grounded.size() > 0) {
      connections = new ArrayList<ArrayList<CircuitNode>>();
      connections.add(grounded);
      connections.addAll(others);
      return;
    }
    for (int j = 0; j<connections.size(); j++) {

      for (int i =0; i<c.components.size(); i++) {
        if (partDef(c.components.get(i).type).delivers) {
          if (!c.components.get(i).beingPlaced && connections.get(j).contains(c.components.get(i).pins[0])) {
            ArrayList<CircuitNode> temp = connections.get(j);
            connections.set(j, connections.get(0));
            connections.set(0, temp);
          }
        }
      }
    }
  }

  Graph convert() {
    i = 0;
    for (Map.Entry entry : circ.nodes.entrySet()) {
      CircuitNode n = (CircuitNode) entry.getValue();
      n.explored = false;
    }
    //create connection map - loop  thtough all circuit nodes
    for (Map.Entry entry : circ.nodes.entrySet()) {
      CircuitNode n = (CircuitNode) entry.getValue();

      if (!n.explored) {
        convertHelper(i, n, true);
        i++;
      }
    }

    //(joining the ground nets first, so the graph has one place per net)
    fix();

    Graph g = new Graph(connections.size());

    //every node (not just the ones at parts) remembers its net, used to color wires by voltage
    for (int j = 0; j < connections.size(); j++) {
      for (CircuitNode n : connections.get(j)) n.netIndex = j;
    }

    for (Component comp : c.components) {
      if (comp.beingPlaced) continue;
      //the net of each of its pins
      int[] nets = new int[comp.pins.length];
      boolean allConnected = true;
      for (int k = 0; k < comp.pins.length; k++) {
        nets[k] = -1;
        for (int i =0; i<connections.size(); i++) {
          if (connections.get(i).contains(comp.pins[k])) {
            nets[k] = i;
            comp.pins[k].label((char) ('A' + i));
          }
        }
        if (nets[k] < 0) allConnected = false;
      }
      comp.element = null;
      if (allConnected) {
        Element el = makeElement(comp, nets);
        if (el != null) {
          g.addElement(el);
          comp.element = el;
        }
      }
    }


    //int index = node1 - 'B';
    //g.startingValues[index] += comp.startingValue;

    g.tieIslands();
    g.display();
    println(connections);
    return g;
  }

  void convertHelper(int index, CircuitNode currNode, boolean add) {
    if (!currNode.explored) {

      //println(currNode);
      //println(index);
      //println(add);
      if (add) {
        connections.add(new ArrayList<CircuitNode>());
      }
      connections.get(index).add(currNode);
      currNode.explored=true;
      for (Curve con : circ.curves) {
        if (con.start == currNode && con.end!= null && !con.end.explored) {
          convertHelper(index, con.end, false);
          //i--;
        }
        if (con.end == currNode && !con.start.explored) {
          convertHelper(index, con.start, false);
          //i--;
        }
      }
    }
  }
}
