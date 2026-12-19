const { confidence, fromProperties } = require("./note-confidence");
const { getLanguage } = require("./i18n");
const label = (zh, en) => (getLanguage() === "en" ? en : zh);
const type = "Dataview Input";
const isInput = (d, n) => d.types?.[n.kind]?.builtin === type;
const operators = [
  "AVG",
  "AND",
  "OR",
  "MIN",
  "MAX",
  "SUM",
  "PRODUCT",
  "PROB",
  "COUNT",
  "RATIO",
];
function settings(n) {
  return {
    source: "",
    field: "",
    operator: "AVG",
    target: 10,
    threshold: 0.5,
    ...n.dataview,
  };
}
function aggregate(vals, c) {
  if (c.operator === "COUNT")
    return c.target > 0 ? Math.min(1, vals.length / c.target) : null;
  if (!vals.length) return null;
  switch (c.operator) {
    case "AVG":
      return vals.reduce((a, b) => a + b, 0) / vals.length;
    case "MIN":
    case "AND":
      return vals.reduce((a, b) => Math.min(a, b));
    case "MAX":
    case "OR":
      return vals.reduce((a, b) => Math.max(a, b));
    case "PRODUCT":
      return vals.reduce((a, b) => a * b, 1);
    case "SUM":
      return Math.min(
        1,
        vals.reduce((a, b) => a + b, 0),
      );
    case "PROB":
      return 1 - vals.reduce((a, b) => a * (1 - b), 1);
    case "RATIO":
      return vals.filter((x) => x >= c.threshold).length / vals.length;
    default:
      return null;
  }
}
function nativePages(app, source) {
  const folder = source.match(/^"([^"]*)"$/)?.[1]?.replace(/\/+$/, "");
  if (source && folder === undefined && !/^#[^\s,()]+$/.test(source))
    throw Error(
      label(
        '内置模式仅支持单个 #标签 或 "文件夹"，组合来源需要 Dataview',
        'Use one #tag or "folder". Compound sources require Dataview.',
      ),
    );
  const pages = [];
  for (const f of app.vault.getMarkdownFiles()) {
    if (folder && !f.path.startsWith(folder + "/")) continue;
    const cache = app.metadataCache.getFileCache(f);
    if (source.startsWith("#")) {
      const tags = [
        ...(cache?.tags || []).map((t) => t.tag),
        ...String(
          cache?.frontmatter?.tags ?? cache?.frontmatter?.tag ?? "",
        ).split(/[\s,]+/),
      ];
      if (
        !tags.some((t) => {
          const tag = "#" + t.replace(/^#/, "");
          return tag === source || tag.startsWith(source + "/");
        })
      )
        continue;
    }
    pages.push(cache?.frontmatter || {});
  }
  return pages;
}
function collect(app, origin, n) {
  const c = settings(n),
    dv = app.plugins?.plugins?.dataview?.api;
  const result = {
    path: dv ? "Dataview" : label("内置采集", "Built-in"),
    key: c.operator,
    value: null,
    total: 0,
    valid: 0,
  };
  try {
    const source = c.source.trim(),
      field = c.field.trim();
    if (c.operator === "TASKS") {
      result.path = source || label("引用笔记", "Note link");
      const target = require("./refs").parseRef(source)?.target?.split("#")[0];
      if (!target) throw Error(label("请选择任务笔记", "Select a task note"));
      const file = app.metadataCache.getFirstLinkpathDest(target, origin);
      if (!file || file.extension !== "md")
        throw Error(label("找不到任务笔记", "Task note not found"));
      const tasks = (
        app.metadataCache.getFileCache(file)?.listItems || []
      ).filter((item) => typeof item.task === "string");
      result.total = tasks.length;
      result.valid = tasks.filter((item) => /^[xX]$/.test(item.task)).length;
      if (!tasks.length)
        throw Error(label("笔记中暂无任务", "No tasks in the note"));
      result.value = result.valid / result.total;
      return result;
    }
    const rows = dv
      ? dv.pages(source || undefined, origin)
      : nativePages(app, source);
    const vals = [];
    for (const page of rows) {
      result.total++;
      const raw = field ? page[field] : undefined;
      const val = field
        ? typeof raw === "boolean"
          ? Number(raw)
          : confidence(raw)
        : fromProperties(page)?.value;
      if (val !== undefined) vals.push(val);
    }
    result.valid = vals.length;
    result.value = aggregate(vals, c);
    if (result.value === null)
      result.error = label("无有效数值", "No valid values");
  } catch (err) {
    result.error = String(err.message || err).slice(0, 220);
  }
  return result;
}
function resolve(app, source, d, links, localOnly = false, now = Date.now()) {
  const clock = require("./timer");
  const scores = require("./note-confidence").resolveNotes(
    app.metadataCache,
    source,
    d,
    links,
  );
  for (const n of d.nodes)
    if (isInput(d, n)) {
      if (d.edges.some((e) => e[1] === n.id && !e[2]?.back)) {
        scores.pendingReads ??= new Map();
        scores.pendingReads.set(n.id, () => collect(app, source, n));
        scores.set(n.id, {
          path: "Dataview",
          key: settings(n).operator,
          total: 0,
          valid: 0,
          value: null,
          waiting: true,
        });
      } else scores.set(n.id, collect(app, source, n));
    }
  const ports = require("./ports"),
    trigger = require("./trigger");
  scores.now = now;
  for (const n of d.nodes)
    if (trigger.is(d, n) || ports.output(d, n) || ports.input(d, n))
      scores.delete(n.id);
  if (!localOnly && d.nodes.some((n) => ports.input(d, n)))
    for (const [id, r] of ports.references(
      d,
      require("./signal-hub").hub(app)?.results || new Map(),
    ))
      scores.set(id, r);
  for (const n of d.nodes)
    if (clock.isTimer(d, n))
      scores.set(n.id, {
        runtime: require("./signal-hub")
          .hub(app)
          ?.runtime?.get(ports.id(source, n.id)),
        value: clock.state(n, now).value,
        path: "Timer",
        key: clock.config(n).mode,
      });
  return scores;
}
function summary(r) {
  if (r.waiting)
    return r.key + " · " + label("等待触发", "Waiting for trigger");
  return (
    r.key +
    " · " +
    r.valid +
    "/" +
    r.total +
    " · " +
    (r.value === null ? "?" : Number((r.value * 100).toFixed(2)) + "%")
  );
}
function panel(view, p, n, input, select, button) {
  const c = settings(n),
    r = view.noteScores.get(n.id);
  const save = (k, v) =>
    view.commit((d) => {
      const node = d.nodes.find((x) => x.id === n.id);
      node.dataview = { ...settings(node), [k]: v };
    });
  p.createEl("strong", { text: label("Dataview 输入", "Dataview Input") });
  select(
    p,
    label("聚合运算符", "Aggregation"),
    [
      ...operators.map((k) => [k, k]),
      ["TASKS", label("TASKS · 任务完成率", "TASKS · Task completion")],
    ],
    c.operator,
    (v) =>
      view.commit((d) => {
        const node = d.nodes.find((x) => x.id === n.id);
        node.dataview = { ...settings(node), operator: v };
        if (v === "TASKS" || c.operator === "TASKS") {
          node.dataview.source = c.alternateSource || "";
          node.dataview.alternateSource = c.source;
        }
      }),
  );
  if (c.operator === "TASKS") {
    require("./refs").refField(p, view, c.source, (v) => save("source", v));
    p.createDiv({
      cls: "obl-info",
      text: label(
        "统计整篇笔记（含子任务），已勾选 [x] 或 [X] 的任务数 ÷ 总任务数。",
        "Completed [x] or [X] / all tasks in the note, including subtasks.",
      ),
    });
  } else {
    const source = input(
      p,
      label("来源（留空为全库）", "Source (blank = vault)"),
      c.source,
      (v) => save("source", v.trim()),
    );
    source.placeholder = "#project";
    p.createDiv({
      cls: "obl-info",
      text: label(
        '输入 #标签 或 "文件夹"。安装 Dataview 后可组合来源，如 #项目 and "工作"。无需写 FROM。',
        'Use #tag or "folder". With Dataview, combine sources like #project and "Work". Omit FROM.',
      ),
    });
    input(
      p,
      label("字段（留空取 CL 或置信度）", "Field (blank = CL or 置信度)"),
      c.field,
      (v) => save("field", v.trim()),
    ).placeholder = "CL";
  }
  if (c.operator === "COUNT")
    input(
      p,
      label("目标有效笔记数", "Target valid notes"),
      c.target,
      (v) => save("target", Math.max(1, Math.floor(+v) || 1)),
      "number",
    ).min = "1";
  if (c.operator === "RATIO") {
    const el = input(
      p,
      label("达标阈值（0–1）", "Threshold (0–1)"),
      c.threshold,
      (v) => save("threshold", Math.min(1, Math.max(0, +v))),
      "number",
    );
    el.step = ".05";
    el.min = "0";
    el.max = "1";
  }
  const help = {
    AVG: ["有效值的平均数", "Mean of valid values"],
    AND: ["取最低置信度", "Lowest confidence"],
    OR: ["取最高置信度", "Highest confidence"],
    MIN: ["最小值", "Minimum"],
    MAX: ["最大值", "Maximum"],
    SUM: ["求和，最高 100%", "Sum capped at 100%"],
    PRODUCT: ["所有有效值相乘", "Product of valid values"],
    PROB: [
      "独立事件至少一项发生的概率",
      "Probability of at least one independent event",
    ],
    COUNT: [
      "有效笔记数 ÷ 目标数，最高 100%",
      "Valid notes / target, capped at 100%",
    ],
    RATIO: [
      "达到阈值的笔记数 ÷ 有效笔记数",
      "Fraction of valid notes meeting the threshold",
    ],
  };
  if (help[c.operator])
    p.createDiv({ cls: "obl-info", text: label(...help[c.operator]) });
  p.createDiv({
    cls: "obl-info",
    text:
      r.path +
      " · " +
      (c.operator === "TASKS"
        ? label("完成/总数", "Done/total")
        : label("有效/匹配", "Valid/matched")) +
      " · " +
      summary(r),
  });
  if (r.error) p.createDiv({ cls: "obl-muted", text: r.error });
  button(p, label("刷新采集", "Refresh input"), () => view.render(false));
}
module.exports = {
  isInput,
  type,
  resolve,
  collect,
  settings,
  summary,
  panel,
  operators,
  aggregate,
};
