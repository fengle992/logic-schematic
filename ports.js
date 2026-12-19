const OUT = "Signal Output",
  IN = "Graph Input";
const port = (d, n) => d.types?.[n?.kind]?.builtin;
const output = (d, n) => port(d, n) === OUT;
const input = (d, n) => port(d, n) === IN;
function sample(value, n) {
  const threshold = Number.isFinite(n.threshold)
    ? Math.min(1, Math.max(0, n.threshold))
    : 0.5;
  const confidence = Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : null;
  return {
    confidence,
    state: confidence === null ? null : confidence > threshold,
    threshold,
  };
}
const id = (path, node) => JSON.stringify([path, node]);
function references(d, results) {
  const refs = new Map();
  for (const n of d.nodes)
    if (input(d, n)) {
      const ref = n.graphInput || {},
        s = results.get(id(ref.path, ref.node));
      const state = ref.mode === "state";
      refs.set(n.id, {
        value:
          s?.confidence == null ? null : state ? Number(s.state) : s.confidence,
        path: ref.path || "—",
        key: s?.title || "?",
        error: s?.error || (!s ? "missing" : null),
      });
    }
  return refs;
}
function compute(graphs, resolve, evaluate) {
  const results = new Map(),
    active = new Set(),
    done = new Set();
  function visit(path) {
    if (done.has(path)) return;
    const d = graphs.get(path);
    if (!d) return;
    if (active.has(path)) throw Error("cycle");
    active.add(path);
    try {
      for (const n of d.nodes)
        if (input(d, n) && n.graphInput?.path) visit(n.graphInput.path);
      const refs = resolve(d, path);
      for (const [k, v] of references(d, results)) refs.set(k, v);
      const { scores } = evaluate(d, refs, path);
      for (const n of d.nodes)
        if (output(d, n))
          results.set(id(path, n.id), {
            ...sample(scores.get(n.id), n),
            title: n.title,
          });
    } catch (e) {
      for (const n of d.nodes)
        if (output(d, n))
          results.set(id(path, n.id), {
            ...sample(null, n),
            title: n.title,
            error: e.message === "cycle" ? "cycle" : "invalid",
          });
      if (e.message === "cycle") throw e;
    } finally {
      active.delete(path);
      done.add(path);
    }
  }
  for (const p of graphs.keys())
    try {
      visit(p);
    } catch {}
  return results;
}
module.exports = { OUT, IN, input, output, sample, id, references, compute };
