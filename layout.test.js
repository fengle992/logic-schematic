const assert = require("node:assert/strict");
const dagre = require("@dagrejs/dagre");
const layout = require("./layout");
const nodes = "abcdef".split("").map((id) => ({ id })),
  edges = ["ab", "bc", "cd", "ae", "fc"].map((s) => s.split(""));
function run(dir, bias, increment) {
  const g = new dagre.graphlib.Graph({ compound: true })
    .setGraph({ ranksep: 70, nodesep: 35 })
    .setDefaultEdgeLabel(() => ({}));
  const previous = new Map();
  nodes.forEach(({ id }, i) => {
    g.setNode(id, { width: 202, height: i === 0 ? 149 : 82 });
    previous.set(id, {
      style: { left: 600 - i * 40 + "px", top: i * 40 + "px" },
    });
  });
  layout(g, { nodes, edges, dir, bias }, previous, increment);
  for (const { id } of nodes) {
    const a = g.node(id);
    for (const other of nodes) {
      if (id === other.id) continue;
      const b = g.node(other.id);
      assert(
        Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2,
      );
    }
  }
  for (const [x, y] of edges) {
    const a = g.node(x),
      b = g.node(y),
      pts = g.edge(x, y).points;
    assert(pts.length >= 2 && pts.every((p) => Number.isFinite(p.x + p.y)));
    assert(
      ({ TB: b.y - a.y, BT: a.y - b.y, LR: b.x - a.x, RL: a.x - b.x }[dir] ??
        1) > 0,
    );
  }
  return g;
}
for (const dir of ["TB", "BT", "LR", "RL", "IN", "OUT"])
  for (const bias of ["start", "end", "balance"])
    for (const inc of [true, false]) run(dir, bias, inc);
assert(
  run("TB", "start", false).node("e").y < run("TB", "end", false).node("e").y,
);
console.log("36 layout cases and bias check passed");

for (const dir of ["TB", "BT", "LR", "RL"]) {
  function draw(ids, links, prev) {
    const g = new dagre.graphlib.Graph({ compound: true })
      .setGraph({ ranksep: 80, nodesep: 34, marginx: 60, marginy: 36 })
      .setDefaultEdgeLabel(() => ({}));
    const nodes = [...ids].map((id) => ({ id }));
    for (const { id } of nodes) g.setNode(id, { width: 118, height: 48 });
    layout(
      g,
      { dir, nodes, edges: links.map((s) => s.split("")) },
      prev,
      !!prev,
    );
    if (prev) assert(g.graph().incremental);
    for (const a of ids)
      for (const b of ids)
        if (a !== b)
          assert(
            Math.abs(g.node(a).x - g.node(b).x) >= 118 ||
              Math.abs(g.node(a).y - g.node(b).y) >= 48,
          );
    for (const e of g.edges()) {
      const pts = g.edge(e).points;
      for (const [p, id] of [
        [pts[0], e.v],
        [pts.at(-1), e.w],
      ]) {
        const n = g.node(id);
        assert.equal(
          Math.max(Math.abs(p.x - n.x) / 59, Math.abs(p.y - n.y) / 24),
          1,
        );
      }
    }
    return g;
  }
  const base = draw("abcd", ["ab", "cd"]),
    prev = new Map(base.nodes().map((id) => [id, base.node(id)]));
  for (const [ids, links, stable] of [
    ["abcde", ["ab", "cd", "ae"], "abcd"],
    ["abcde", ["ab", "cd", "ea"], "abcd"],
    ["abcd", ["cd"], "abcd"],
    ["abcde", ["ae", "eb", "cd"], "acd"],
  ]) {
    const g = draw(ids, links, prev);
    for (const id of stable)
      for (const k of ["x", "y"])
        assert.equal(g.node(id)[k] - g.graph()["d" + k], prev.get(id)[k]);
  }
}
console.log("16 incremental placement and routing cases passed");
