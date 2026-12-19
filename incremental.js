// Project each direction onto a forward axis u and a lateral axis v.
module.exports = function incremental(g, d, prev) {
  if (
    !prev?.size ||
    !["TB", "BT", "LR", "RL"].includes(d.dir || "TB") ||
    d.nodes.some((n) => n.group)
  )
    return false;
  const h = ["LR", "RL"].includes(d.dir),
    sign = ["BT", "RL"].includes(d.dir) ? -1 : 1;
  const cfg = g.graph(),
    gap = cfg.ranksep ?? 74,
    sep = cfg.nodesep ?? 34;
  const items = new Map();
  for (const { id } of d.nodes) {
    const box = g.node(id),
      old = prev.get(id);
    if (old && (!Number.isFinite(old.x) || !Number.isFinite(old.y)))
      return false;
    items.set(id, {
      id,
      box,
      old,
      a: (h ? box.width : box.height) / 2,
      b: (h ? box.height : box.width) / 2,
      u: old && sign * (h ? old.x : old.y),
      v: old && (h ? old.y : old.x),
      parents: [],
      kids: [],
    });
  }
  const all = [...items.values()],
    fixed = all.filter((n) => n.old);
  if (!fixed.length) return false;
  for (const [a, b] of d.edges) {
    items.get(a).kids.push(items.get(b));
    items.get(b).parents.push(items.get(a));
  }
  const queue = all.filter((n) => !(n.pending = n.parents.length));
  for (const n of queue)
    for (const k of n.kids) if (!--k.pending) queue.push(k);
  if (queue.length !== all.length) return false;
  const first = Math.min(...fixed.map((n) => n.u - n.a)),
    base = Math.min(...fixed.map((n) => n.v - n.b));
  for (const n of [...queue].reverse()) {
    if (n.old) continue;
    const known = n.kids.filter((k) => k.u != null);
    if (known.length) {
      n.u = Math.min(...known.map((k) => k.u - k.a - gap - n.a));
      n.v = known[0].v;
    }
  }
  for (const n of queue) {
    if (n.parents.length) {
      const min = Math.max(...n.parents.map((p) => p.u + p.a + gap + n.a));
      n.u = n.old ? Math.max(n.u, min) : min;
    }
    n.u ??= first + n.a;
  }
  // Reserve unchanged cards before placing resized cards and new branches.
  const placed = [];
  function priority(n) {
    return !n.old
      ? 2
      : +(
          n.old.width !== n.box.width ||
          n.old.height !== n.box.height ||
          n.u !== sign * (h ? n.old.x : n.old.y)
        );
  }
  for (const n of [...queue].sort((a, b) => priority(a) - priority(b))) {
    const center =
      n.v ??
      (n.parents.length
        ? n.parents.reduce((s, p) => s + p.v, 0) / n.parents.length
        : base + n.b);
    const blocked = placed
      .filter((p) => Math.abs(n.u - p.u) < n.a + p.a + 12)
      .map((p) => [p.v - p.b - sep - n.b, p.v + p.b + sep + n.b])
      .sort((a, b) => a[0] - b[0]);
    let lo = center,
      hi = center;
    for (const [a, b] of blocked) if (hi > a && hi < b) hi = b;
    for (const [a, b] of blocked.reverse()) if (lo > a && lo < b) lo = a;
    n.v = hi - center <= center - lo ? hi : lo;
    placed.push(n);
  }
  const xy = (u, v) => (h ? { x: u * sign, y: v } : { x: v, y: u * sign });
  const changed = all.filter((n) => {
    const pos = xy(n.u, n.v);
    return (
      !n.old ||
      n.old.x !== pos.x ||
      n.old.y !== pos.y ||
      n.old.width !== n.box.width ||
      n.old.height !== n.box.height
    );
  });
  const dirty = new Set(changed);
  const routes = [];
  for (const [a, b] of d.edges) {
    const p = items.get(a),
      q = items.get(b),
      start = p.u + p.a,
      end = q.u - q.a,
      mid = (start + end) / 2;
    const old = prev.routes?.get(JSON.stringify([a, b]));
    if (
      old &&
      !dirty.has(p) &&
      !dirty.has(q) &&
      !changed.some((n) => {
        const c = xy(n.u, n.v);
        return old
          .slice(1)
          .some(
            (r, i) =>
              Math.min(old[i].x, r.x) < c.x + n.box.width / 2 + 5 &&
              Math.max(old[i].x, r.x) > c.x - n.box.width / 2 - 5 &&
              Math.min(old[i].y, r.y) < c.y + n.box.height / 2 + 5 &&
              Math.max(old[i].y, r.y) > c.y - n.box.height / 2 - 5,
          );
      })
    ) {
      routes.push([a, b, old.map((pt) => ({ ...pt }))]);
      continue;
    }
    const obs = all.filter(
      (n) => n !== p && n !== q && n.u + n.a + 5 > start && n.u - n.a - 5 < end,
    );
    const clear = (pts) =>
      pts
        .slice(1)
        .every(
          ([u, v], i) =>
            !obs.some(
              (n) =>
                Math.min(u, pts[i][0]) < n.u + n.a + 5 &&
                Math.max(u, pts[i][0]) > n.u - n.a - 5 &&
                Math.min(v, pts[i][1]) < n.v + n.b + 5 &&
                Math.max(v, pts[i][1]) > n.v - n.b - 5,
            ),
        );
    const center = (p.v + q.v) / 2;
    let path = [
      [start, p.v],
      [mid, p.v],
      [mid, center],
      [mid, q.v],
      [end, q.v],
    ];
    if (p.v === q.v) path.splice(1, 3, [mid, p.v]);
    if (!clear(path)) {
      const lanes = [
        center,
        p.v,
        q.v,
        ...obs.flatMap((n) => [n.v + n.b + 14, n.v - n.b - 14]),
      ].sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
      path = lanes
        .map((v) => [
          [start, p.v],
          [start + 18, p.v],
          [start + 18, v],
          [mid, v],
          [end - 18, v],
          [end - 18, q.v],
          [end, q.v],
        ])
        .find(clear);
      if (!path) return false;
    }
    routes.push([a, b, path.map(([u, v]) => xy(u, v))]);
  }
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  function include({ x, y, width = 0, height = 0 }) {
    left = Math.min(left, x - width / 2);
    top = Math.min(top, y - height / 2);
    right = Math.max(right, x + width / 2);
    bottom = Math.max(bottom, y + height / 2);
  }
  for (const n of all) include(Object.assign(n.box, xy(n.u, n.v)));
  for (const [, , pts] of routes) pts.forEach(include);
  const mx = cfg.marginx ?? 0,
    my = cfg.marginy ?? 0,
    dx = mx - left,
    dy = my - top;
  function shift(p) {
    p.x += dx;
    p.y += dy;
  }
  for (const n of all) shift(n.box);
  for (const [a, b, points] of routes) {
    points.forEach(shift);
    g.setEdge(a, b, { points });
  }
  Object.assign(cfg, {
    width: right + dx + mx,
    height: bottom + dy + my,
    incremental: true,
    dx,
    dy,
  });
  return true;
};
