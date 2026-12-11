// Solves a linear system of equations arr * x = ans and returns x.
// This method is brought to you by:
// https://introcs.cs.princeton.edu/java/95linear/GaussianElimination.java.html

class GaussianElimination {
  static EPSILON = 1e-10;

  // arr is an array of rows (modified in place), ans is the right-hand side.
  // Returns an empty array if the matrix is singular or nearly singular.
  doTheThing(arr, ans) {
    const n = ans.length;

    for (let p = 0; p < n; p++) {
      // find pivot row and swap
      let max = p;
      for (let i = p + 1; i < n; i++) {
        if (Math.abs(arr[i][p]) > Math.abs(arr[max][p])) {
          max = i;
        }
      }
      const temp = arr[p];
      arr[p] = arr[max];
      arr[max] = temp;
      const t = ans[p];
      ans[p] = ans[max];
      ans[max] = t;

      // singular or nearly singular
      if (Math.abs(arr[p][p]) <= GaussianElimination.EPSILON) {
        return [];
      }

      // pivot within A and b
      for (let i = p + 1; i < n; i++) {
        const alpha = arr[i][p] / arr[p][p];
        ans[i] -= alpha * ans[p];
        for (let j = p; j < n; j++) {
          arr[i][j] -= alpha * arr[p][j];
        }
      }
    }

    // back substitution
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = 0.0;
      for (let j = i + 1; j < n; j++) {
        sum += arr[i][j] * x[j];
      }
      x[i] = (ans[i] - sum) / arr[i][i];
    }
    return x;
  }
}
