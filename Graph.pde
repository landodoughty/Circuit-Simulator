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

  // Displays the list for each vertex
  public void display() {
    //loop through vertex list
    for (int i = 0; i < size; i++) {
      print(vertices[i].name + ": ");
      //print connections list
      for (Element el : vertices[i].connections) {
        String pins = "";
        for (int net : el.nets) pins += (pins.length() > 0 ? "," : "") + vertices[net].name;
        print(el.comp.type + "(" + pins + "), ");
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
