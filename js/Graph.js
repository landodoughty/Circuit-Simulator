// Graph representation of a circuit: vertices are electrical nets (A, B, C...) and the parts
// connecting them are elements (Elements.js). Vertex A is ground.

class Graph {
  constructor(size) {
    this.size = size;
    this.vertices = [];
    for (let i = 0; i < size; i++) {
      this.vertices.push(new Vertex(i));
    }
    this.elements = [];
  }

  addElement(el) {
    this.elements.push(el);
    for (const net of el.nets) this.vertices[net].connections.push(el);
  }

  // A part of the circuit with no path to ground (the far side of a transformer, a net reached only
  // through a current source or an op-amp's input...) has no set voltage, so its equations can't be
  // solved. Tie each one to ground through 1 GΩ, which fixes it without changing anything else.
  tieIslands() {
    const parent = [];
    for (let i = 0; i < this.size; i++) parent.push(i);
    const find = (a) => {
      while (parent[a] !== a) a = parent[a] = parent[parent[a]];
      return a;
    };
    for (const el of this.elements) {
      for (const group of el.pinGroups) {
        const nets = group.map((k) => (k < 0 ? 0 : el.nets[k]));
        for (const n of nets) parent[find(n)] = find(nets[0]);
      }
    }
    for (let net = 1; net < this.size; net++) {
      if (find(net) === find(0)) continue;
      this.addElement(new ResistorElement(null, [net, 0], 1e9));
      parent[find(net)] = find(0);
    }
  }

  // prints the parts on each vertex to the browser console
  display() {
    for (const v of this.vertices) {
      const parts = v.connections.map((el) => `${el.comp ? el.comp.type : "Tie"}(${el.nets.map((n) => this.vertices[n].name).join(",")})`);
      console.log(`${v.name}: ${parts.join(", ")}`);
    }
  }
}

//----------------------------------------------------------------------------------------------------

class Vertex {
  constructor(index) {
    this.index = index; // 0 = A (ground), 1 = B, ...
    this.name = String.fromCharCode(65 + index);
    this.connections = []; // elements with a pin on this net
  }

  // row/column of this vertex in the system of equations (ground is -1, i.e. not in the system)
  get row() {
    return this.index - 1;
  }
}
