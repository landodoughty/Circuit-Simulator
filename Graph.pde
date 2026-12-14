//Graph representation of a circuit: vertices are electrical nets (A, B, C...) and the parts
//connecting them are elements (Elements.pde). Vertex A is ground.

public class Graph {
  Vertex[] vertices; // vertices
  int size; // size
  ArrayList<Element> elements = new ArrayList<Element>();

  public Graph(int size) {
    this.size = size;
    vertices = new Vertex[size];
    for (int i = 0; i<size; i++) {
      vertices[i] = new Vertex((char) ('A' + i));
    }
  }

  void addElement(Element el) {
    elements.add(el);
    for (int net : el.nets) vertices[net].connections.add(el);
  }

  //A part of the circuit with no path to ground (the far side of a transformer, a net reached only
  //through a current source or an op-amp's input...) has no set voltage, so its equations can't be
  //solved. Tie each one to ground through 1 GOhm, which fixes it without changing anything else.
  void tieIslands() {
    int[] parent = new int[size];
    for (int i = 0; i < size; i++) parent[i] = i;
    for (Element el : elements) {
      for (int[] group : el.pinGroups()) {
        int first = group[0] < 0 ? 0 : el.nets[group[0]];
        for (int k : group) {
          int net = k < 0 ? 0 : el.nets[k];
          parent[findRoot(parent, net)] = findRoot(parent, first);
        }
      }
    }
    for (int net = 1; net < size; net++) {
      if (findRoot(parent, net) == findRoot(parent, 0)) continue;
      addElement(new ResistorElement(null, new int[] {net, 0}, 1e9));
      parent[findRoot(parent, net)] = findRoot(parent, 0);
    }
  }

  int findRoot(int[] parent, int a) {
    while (parent[a] != a) a = parent[a];
    return a;
  }

  // Displays the list for each vertex
  public void display() {
    //loop through vertex list
    for (int i = 0; i < size; i++) {
      print(vertices[i].name + ": ");
      //print connections list
      for (Element el : vertices[i].connections) {
        String pins = "";
        for (int net : el.nets) pins += (pins.length() > 0 ? "," : "") + vertices[net].name;
        print((el.comp == null ? "Tie" : el.comp.type) + "(" + pins + "), ");
      }
      println();
    }
  }
}

//----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------

public class Vertex {
  char name;
  //elements with a pin on this net
  ArrayList<Element> connections = new ArrayList<Element>();

  public Vertex(char name) {
    this.name = name;
  }
}
