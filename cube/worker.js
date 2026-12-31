/* Runs the solver away from the screen, so nothing freezes */
importScripts('cube.js', 'solver.js');
self.onmessage = e => {
  const { id, cube } = e.data;
  try {
    if (!cube) { Solver.init(); self.postMessage({ id, ready: true }); return; }
    self.postMessage({ id, moves: Solver.solve(cube) });
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
