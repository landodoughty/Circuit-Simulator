// Line chart of up to four value series against time, shown in the bottom right corner.

class Chart {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.buffer = 20;
    this.numLines = 12;
    this.times = [];
    this.valueLists = [];
    this.titles = [];
    this.paths = []; // decimated copies of each series, so huge simulations still draw quickly
    this.pathWidth = -1;
    this.colors = [
      color(0, 100, 200, 200), color(0, 200, 100, 200), color(200, 0, 100, 200),
      color(100, 0, 200, 200), color(200, 100, 0, 200), color(100, 200, 0, 200),
    ];
  }

  setArrays(values, times, title) {
    this.times = times;
    if (this.valueLists.length <= 3) {
      this.titles.push(title);
      this.valueLists.push(values);
    }
    // overall y range of all series
    this.maxY = 0;
    this.minY = 0;
    for (const list of this.valueLists) {
      for (const value of list) {
        if (value > this.maxY) this.maxY = value;
        if (value < this.minY) this.minY = value;
      }
    }
    this.pathWidth = -1;
  }

  // keep only the lowest and highest value in each pixel column, in the order they occur
  buildPath(values, graphW) {
    const times = this.times;
    const minT = times[0];
    const span = times[times.length - 1] - minT || 1;
    const pts = [];
    let col = -1, lo = 0, hi = 0, loI = 0, hiI = 0;
    const flush = () => {
      if (col < 0) return;
      if (loI <= hiI) pts.push(times[loI], lo, times[hiI], hi);
      else pts.push(times[hiI], hi, times[loI], lo);
    };
    for (let i = 0; i < values.length; i++) {
      const c = Math.round(((times[i] - minT) / span) * graphW);
      const v = values[i];
      if (c !== col) {
        flush();
        col = c;
        lo = hi = v;
        loI = hiI = i;
      } else {
        if (v < lo) { lo = v; loI = i; }
        if (v > hi) { hi = v; hiI = i; }
      }
    }
    flush();
    return pts;
  }

  display() {
    const w = Math.min(this.w, width);
    const h = Math.min(this.h, height);
    const buffer = this.buffer;
    push();
    translate(width - w, height - h);

    // draw background
    fill(255);
    stroke(0);
    strokeWeight(1);
    rect(0, 0, w, h);

    if (this.valueLists.length === 0 || this.valueLists[0].length < 2) {
      pop();
      return;
    }

    const minT = this.times[0];
    const maxT = this.times[this.times.length - 1];
    let minY = this.minY;
    let maxY = this.maxY;

    // expand bounds with buffer around Y range
    let yRange = maxY - minY;
    if (yRange === 0) yRange = 1;
    minY -= yRange * 0.1;
    maxY += yRange * 0.1;

    const graphW = w - 2 * buffer;
    const graphH = h - 2 * buffer;

    // draw grid lines and axis labels
    textSize(10);
    for (let i = 0; i <= this.numLines; i++) {
      const ty = map(i, 0, this.numLines, 0, graphH);
      const fVal = map(ty, graphH, 0, minY, maxY);
      stroke(200);
      line(buffer, buffer + ty, buffer + graphW, buffer + ty);
      noStroke();
      fill(0);
      textAlign(LEFT, CENTER);
      text(fVal.toFixed(2), 2, buffer + ty);
    }
    for (let i = 0; i <= this.numLines; i++) {
      const tx = map(i, 0, this.numLines, 0, graphW);
      const tVal = map(tx, 0, graphW, minT, maxT);
      stroke(200);
      line(buffer + tx, buffer, buffer + tx, buffer + graphH);
      noStroke();
      fill(0);
      textAlign(CENTER, TOP);
      text(formatValue(tVal, 2), buffer + tx, buffer + graphH + 2);
    }

    // F(t) = 0 axis
    if (minY < 0 && maxY > 0) {
      const zeroY = map(0, minY, maxY, graphH, 0);
      stroke(100);
      line(buffer, buffer + zeroY, buffer + graphW, buffer + zeroY);
    }

    // plot the graph lines
    if (this.pathWidth !== graphW) {
      this.paths = this.valueLists.map((list) => this.buildPath(list, graphW));
      this.pathWidth = graphW;
    }
    noFill();
    strokeWeight(1.5);
    this.paths.forEach((pts, colorIndex) => {
      stroke(this.colors[colorIndex]);
      beginShape();
      for (let i = 0; i < pts.length; i += 2) {
        const tx = map(pts[i], minT, maxT, 0, graphW);
        const ty = map(pts[i + 1], minY, maxY, graphH, 0);
        vertex(buffer + tx, buffer + ty);
      }
      endShape();
    });

    // titles
    noStroke();
    textSize(16);
    textAlign(RIGHT, CENTER);
    const alignment = [w / 4, w / 2, (3 * w) / 4, w];
    this.titles.forEach((t, colorIndex) => {
      fill(this.colors[colorIndex]);
      text(t, alignment[colorIndex], 10);
    });

    pop();
  }
}
