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

  // prints the parts on each vertex to the browser console
  display() {
    for (const v of this.vertices) {
      const parts = v.connections.map((el) => `${el.comp.type}(${el.nets.map((n) => this.vertices[n].name).join(",")})`);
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
