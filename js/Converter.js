// Converts the drawn circuit (nodes, wires and components) into a Graph,
// merging every set of nodes joined by wires into a single net.

class Converter {
  constructor(circuit) {
    this.circ = circuit;
    this.connections = []; // array of nets, each an array of CircuitNodes
  }

  // move the net containing a battery's first terminal to index 0 so it becomes ground
  fix() {
    for (let j = 0; j < this.connections.length; j++) {
      for (const comp of this.circ.components) {
        if (comp.type === "Source" && this.connections[j].includes(comp.node1)) {
          const temp = this.connections[j];
          this.connections[j] = this.connections[0];
          this.connections[0] = temp;
        }
      }
    }
  }

  convert() {
    for (const n of this.circ.nodes.values()) {
      n.explored = false;
    }

    // build the nets: loop through all circuit nodes
    for (const n of this.circ.nodes.values()) {
      if (!n.explored) {
        this.connections.push(this.explore(n));
      }
    }

    const g = new Graph(this.connections.length);

    this.fix();

    // every node (not just the ones at parts) remembers its net, used to color wires by voltage
    this.connections.forEach((net, i) => net.forEach((node) => (node.netIndex = i)));

    // map each node to the index of its net
    const netOf = new Map();
    this.connections.forEach((net, i) => net.forEach((node) => netOf.set(node, i)));

    for (const comp of this.circ.components) {
      if (comp.beingPlaced) continue;
      // the net of each of its pins
      const nets = comp.pins.map((node) => netOf.get(node));
      comp.pins.forEach((node, k) => {
        if (nets[k] !== undefined) node.label(nets[k]);
      });

      comp.element = null;
      if (nets.every((n) => n !== undefined)) {
        const el = makeElement(comp, nets);
        if (el) {
          g.addElement(el);
          comp.element = el;
        }
      }
    }

    g.display();
    return g;
  }

  // returns every node reachable from start through wires
  explore(start) {
    const net = [];
    const stack = [start];
    start.explored = true;
    while (stack.length > 0) {
      const currNode = stack.pop();
      net.push(currNode);
      for (const con of this.circ.curves) {
        if (con.start === currNode && con.end && !con.end.explored) {
          con.end.explored = true;
          stack.push(con.end);
        }
        if (con.end === currNode && !con.start.explored) {
          con.start.explored = true;
          stack.push(con.start);
        }
      }
    }
    return net;
  }
}
