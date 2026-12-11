// Graph representation of a circuit: vertices are electrical nets (A, B, C...)
// and edges are the components connecting them. Vertex A is ground.

class Graph {
  constructor(size) {
    this.size = size;
    this.vertices = [];
    for (let i = 0; i < size; i++) {
      this.vertices.push(new Vertex(i));
    }
    this.numBatteries = 0;
    this.numCapacitors = 0;
    this.numInductors = 0;
    this.capsStart = [];
    this.indsStart = [];
  }

  // adds an edge between two vertices (given by index) if both exist.
  // Returns the edge's ID within its type (batteries, capacitors and inductors are numbered separately).
  addEdge(v1, v2, val, type, startVal) {
    const vertex1 = this.vertices[v1];
    const vertex2 = this.vertices[v2];
    if (!vertex1 || !vertex2) return -1;

    let id = -1;
    if (type === "Battery") {
      id = this.numBatteries;
    } else if (type === "Capacitor") {
      id = this.numCapacitors;
      this.capsStart.push(startVal);
    } else if (type === "Inductor") {
      id = this.numInductors;
      this.indsStart.push(startVal);
    }
    vertex1.connections.push(new Edge(vertex1, vertex2, val, type, id));
    vertex2.connections.push(new Edge(vertex1, vertex2, val, type, id));
    return id;
  }

  // prints the adjacency list for each vertex to the browser console
  display() {
    for (const v of this.vertices) {
      const parts = v.connections.map(
        (e) => `${e.connectionPoint1.name}->${e.connectionPoint2.name}: ${e.type}(${e.value}, ${e.ID})`
      );
      console.log(`${v.name}: ${parts.join(", ")}`);
    }
  }
}

//----------------------------------------------------------------------------------------------------

class Vertex {
  constructor(index) {
    this.index = index; // 0 = A (ground), 1 = B, ...
    this.name = String.fromCharCode(65 + index);
    this.connections = [];
  }

  // row/column of this vertex in the system of equations (ground is -1, i.e. not in the system)
  get row() {
    return this.index - 1;
  }
}

//----------------------------------------------------------------------------------------------------

class Edge {
  constructor(start, end, val, type, id) {
    this.value = val;
    this.type = type;
    this.connectionPoint1 = start;
    this.connectionPoint2 = end;
    this.ID = id;
  }
}
