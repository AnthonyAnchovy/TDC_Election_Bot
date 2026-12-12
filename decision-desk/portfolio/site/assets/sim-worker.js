// Runs the Chicago simulator's 10,000 elections off the page's main thread.
importScripts("sim.js");
self.onmessage = e => {
  const { M, inp, n, seed } = e.data;
  const S = self.SIM.makeSimulator(M);
  const result = S.many(inp, n, seed, p => self.postMessage({ progress: p }));
  self.postMessage({ result });
};
