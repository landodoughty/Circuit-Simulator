// Graph representation of a circuit: vertices are electrical nets (A, B, C...)
// and edges are the components connecting them. Vertex A is ground.

class Graph {
  constructor(size) {
    this.size = size;
    this.vertices = [];
    for (let i = 0; i < size; i++) {
      this.vertices.push(new Vertex(i));
    }
    this.numSources = 0;
    this.numCapacitors = 0;
    this.numInductors = 0;
    this.capsStart = [];
    this.indsStart = [];
  }

  // adds an edge between two vertices (given by index) if both exist.
  // Returns the edge's ID within its type (sources, capacitors and inductors are numbered separately).
  // wave is { waveform, frequency, offset } for sources.
  addEdge(v1, v2, val, type, startVal, wave) {
    const vertex1 = this.vertices[v1];
    const vertex2 = this.vertices[v2];
    if (!vertex1 || !vertex2) return -1;

    let id = -1;
    if (type === "Source") {
      id = this.numSources;
    } else if (type === "Capacitor") {
      id = this.numCapacitors;
      this.capsStart.push(startVal);
    } else if (type === "Inductor") {
      id = this.numInductors;
      this.indsStart.push(startVal);
    }
    vertex1.connections.push(new Edge(vertex1, vertex2, val, type, id, wave));
    vertex2.connections.push(new Edge(vertex1, vertex2, val, type, id, wave));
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
  constructor(start, end, val, type, id, wave) {
    this.value = val;
    this.type = type;
    this.connectionPoint1 = start;
    this.connectionPoint2 = end;
    this.ID = id;
    // source waveform (DC unless given)
    this.waveform = wave ? wave.waveform : "DC";
    this.frequency = wave ? wave.frequency : 0;
    this.offset = wave ? wave.offset : 0;
  }

  // source voltage at time t
  valueAt(t) {
    return waveValue(this.waveform, this.value, this.frequency, this.offset, t);
  }
}

//----------------------------------------------------------------------------------------------------
// source waveforms

const WAVEFORMS = ["DC", "Sine (AC)", "Square", "Triangle", "Sawtooth"];

// voltage of a source at time t. amp is the DC voltage or the peak of the wave.
// Every wave starts at its offset (or its peak, for square) at t = 0.
function waveValue(waveform, amp, freq, offset, t) {
  if (waveform === "DC") return amp;
  const cycles = freq * t;
  const frac = cycles - Math.floor(cycles);
  switch (waveform) {
    case "Sine (AC)":
      return offset + amp * Math.sin(2 * Math.PI * cycles);
    case "Square":
      return offset + (frac < 0.5 ? amp : -amp);
    case "Triangle": {
      const f = (frac + 0.25) % 1; // starts at 0, rising
      return offset + amp * (1 - 4 * Math.abs(f - 0.5));
    }
    case "Sawtooth": {
      const f = (frac + 0.5) % 1; // starts at 0, rising
      return offset + amp * (2 * f - 1);
    }
  }
  return amp;
}
