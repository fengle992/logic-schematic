const { isSystem } = require("./domains");
const { extension, isGraph, graphName } = require("./graph-files");
const tools = require("./mcp-tools");
const { classify, evaluate } = require("./logic");
const { resolve } = require("./dataview-input");
const { parseRef } = require("./refs");
const { destination } = require("./settings");
const { hash } = require("./mcp-address");
function applyBatch(d, args) {
  const opts = args.graph || {};
  if (opts.direction) d.dir = opts.direction;
  if (opts.entityOperator) {
    d.defaultGate = opts.entityOperator;
    for (const n of d.nodes) if (!n.junctor) n.gate = d.defaultGate;
  }
  if (opts.defaultJunctor) d.defaultJunctor = opts.defaultJunctor;
  if (opts.showConfidence !== undefined)
    d.display = { ...d.display, confidence: opts.showConfidence };
  const index = new Map(d.nodes.map((n) => [n.id, n]));
  function requireNode(id) {
    const n = index.get(id);
    if (!n) throw Error("Unknown node: " + id);
    return n;
  }
  function edgeIndex(e) {
    return d.edges.findIndex(([a, b]) => a === e.from && b === e.to);
  }
  for (const e of args.removeEdges || []) {
    const i = edgeIndex(e);
    if (i < 0) throw Error("Unknown edge");
    d.edges.splice(i, 1);
  }
  const removed = new Set(args.removeNodes);
  for (const id of removed) {
    requireNode(id);
    index.delete(id);
  }
  d.nodes = d.nodes.filter((n) => !removed.has(n.id));
  d.edges = d.edges.filter(([a, b]) => !removed.has(a) && !removed.has(b));
  const explicit = new Set();
  function assign(n, patch) {
    const { confidence, gate, ...props } = patch;
    if (props.note && !parseRef(props.note)?.target)
      throw Error("Invalid note reference");
    if (gate && !n.junctor && d.version >= 2 && gate !== d.defaultGate)
      throw Error("Set graph.entityOperator for ordinary nodes");
    Object.assign(n, props);
    if (gate) n.gate = gate;
    if (confidence !== undefined) {
      n.conf = confidence;
      n.on = confidence > 0.5;
      explicit.add(n.id);
    }
  }
  for (const patch of args.addNodes || []) {
    if (
      index.has(patch.id) ||
      removed.has(patch.id) ||
      patch.id.startsWith("group-")
    )
      throw Error("Duplicate or reserved ID: " + patch.id);
    const n = {
      kind: 0,
      note: "",
      conf: 0.5,
      on: false,
      gate: patch.junctor ? d.defaultJunctor || "AND" : d.defaultGate || "AND",
    };
    assign(n, patch);
    index.set(n.id, n);
    d.nodes.push(n);
  }
  for (const patch of args.updateNodes || []) {
    const n = requireNode(patch.id);
    if (
      patch.kind !== undefined &&
      patch.kind !== n.kind &&
      (isSystem(d.types?.[n.kind]) || isSystem(d.types?.[patch.kind]))
    )
      throw Error("Cannot convert a signal port. Create a new node instead.");
    assign(n, patch);
  }
  for (const e of args.setEdges || []) {
    requireNode(e.from);
    requireNode(e.to);
    const i = edgeIndex(e),
      { from, to, ...props } = e;
    if (i < 0) d.edges.push([from, to, props]);
    else d.edges[i][2] = { ...d.edges[i][2], ...props };
  }
  classify(d);
  return explicit;
}
function inspect(p, d, path) {
  const notes = resolve(p.app, path, d, p.settings.titleLinks);
  const state = evaluate(d, notes);
  const scores = d.nodes.map((n) => ({
    id: n.id,
    value: state.scores.get(n.id),
    ...(require("./ports").output(d, n)
      ? { output: require("./ports").sample(state.scores.get(n.id), n) }
      : {}),
    source:
      (state.timers.has(n.id)
        ? {
            path: "Timer",
            value: state.scores.get(n.id),
            level: state.timers.get(n.id).level,
          }
        : notes.get(n.id)) ||
      (state.inputs.get(n.id).length ||
      state.controls.has(n.id) ||
      require("./trigger").is(d, n)
        ? "computed"
        : "manual"),
  }));
  return { notes, state, scores };
}
const revision = (d) => hash(JSON.stringify(d));
function viewFor(p, path) {
  return p.app.workspace
    .getLeavesOfType("ob-logic")
    .map((l) => l.view)
    .filter((v) => v.file?.path === path && v.d);
}
function fileFor(vault, path) {
  const file = vault.getFiles().find((f) => isGraph(f) && f.path === path);
  if (!file) throw Error("Graph not found. Use list_graphs for an exact path.");
  return file;
}
function checkWrite(p) {
  if (p.settings.mcpMode !== "edit" || !p.mcp?.running)
    throw Error("Editing disabled in Logic Schematic settings");
}
async function dispatch(p, name, raw, base) {
  if (!Object.hasOwn(tools, name) || p.settings.mcpMode === "off")
    throw Error("MCP disabled or unknown tool");
  const [, schema, write] = tools[name],
    a = schema.parse(raw);
  if (write && !a.preview) checkWrite(p);
  const { vault, workspace } = p.app;
  if (name === "list_graphs") {
    const active = workspace.getActiveFile();
    return {
      mode: p.settings.mcpMode,
      active: isGraph(active) ? active.path : null,
      graphs: vault
        .getFiles()
        .filter((f) => isGraph(f))
        .map((f) => ({ path: f.path, modified: f.stat.mtime })),
    };
  }
  const creating = name === "create_graph";
  let file,
    d,
    path,
    views = [];
  if (creating) {
    if (/^\.|\.$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(a.name))
      throw Error("Invalid graph name");
    d = {
      version: 2,
      dir: "TB",
      defaultGate: "OR",
      defaultJunctor: "AND",
      nodes: [],
      edges: [],
    };
    path = graphName(a.name) + "." + extension;
  } else {
    file = fileFor(vault, a.path);
    path = file.path;
    views = viewFor(p, path);
    d = views[0]?.d || JSON.parse(await vault.read(file));
  }
  if (name === "open_graph") {
    if (a.nodeId && !d.nodes.some((n) => n.id === a.nodeId))
      throw Error("Unknown node");
    const leaf = views[0]?.leaf || workspace.getLeaf("tab");
    if (!views.length) await leaf.openFile(file);
    await workspace.revealLeaf(leaf);
    if (a.nodeId) leaf.view.focusNode(a.nodeId);
    return { path, selected: a.nodeId || null };
  }
  const rev = revision(d);
  if (name === "read_graph")
    return {
      path,
      revision: rev,
      graph: d,
      classes: base(d.types),
      scores: inspect(p, d, path).scores,
    };
  if (name === "simulate_graph") {
    const { notes, state } = inspect(p, d, path);
    for (const { id, confidence } of a.overrides) {
      if (!state.scores.has(id)) throw Error("Unknown node: " + id);
      notes.set(id, { value: confidence });
    }
    const result = evaluate(d, notes);
    return {
      path,
      revision: rev,
      saved: false,
      scores: d.nodes.map(({ id }) => ({
        id,
        before: state.scores.get(id),
        after: result.scores.get(id),
      })),
    };
  }
  if (!creating && a.revision !== rev)
    throw Error("Revision conflict. Read graph again.");
  const next = structuredClone(d);
  next.types = base(next.types);
  const explicit = applyBatch(next, a);
  if (creating) {
    evaluate(next);
    const folder = await destination(p.app, p.settings);
    path = vault.getAvailablePath(folder + graphName(a.name), extension);
  }
  const { scores } = inspect(p, next, path);
  for (const s of scores)
    if (explicit.has(s.id) && s.source !== "manual")
      throw Error("Confidence controlled by a note or inputs: " + s.id);
  const summary = {
    path,
    revision: revision(next),
    nodes: next.nodes.length,
    edges: next.edges.length,
    scores,
    backEdges: next.edges.filter((e) => e[2]?.back).map((e) => e.slice(0, 2)),
  };
  if (a.preview) return { ...summary, saved: false, graph: next };
  checkWrite(p);
  const content = JSON.stringify(next, null, 2);
  if (creating) await vault.create(path, content);
  else {
    const checkViews = () => {
      checkWrite(p);
      if (
        file.path !== path ||
        viewFor(p, path).some(
          (v) =>
            revision(v.d) !== rev ||
            v.cancelPie ||
            v.contentEl.querySelector("textarea:focus,input:focus"),
        )
      )
        throw Error("Graph is being edited. Read graph again.");
    };
    checkViews();
    if (views.length > 1)
      throw Error(
        "Graph is open in multiple tabs. Close duplicate tabs before editing.",
      );
    if (views.length) {
      const v = views[0];
      const disk = await vault.read(file);
      checkViews();
      if (revision(JSON.parse(disk)) !== rev || v.file !== file)
        throw Error("Graph has unsaved changes. Retry after saving.");
      v.commit((x) => {
        for (const k of Object.keys(x)) delete x[k];
        Object.assign(x, next);
      }, true);
      await v.save();
    } else
      await vault.process(file, (old) => {
        checkViews();
        if (revision(JSON.parse(old)) !== rev || viewFor(p, path).length)
          throw Error("Revision conflict. Read graph again.");
        return content;
      });
  }
  if (
    revision(JSON.parse(await vault.read(fileFor(vault, path)))) !==
    summary.revision
  )
    throw Error("File changed during save. Read it again before retrying.");
  return { ...summary, saved: true };
}
module.exports = { dispatch, applyBatch };
