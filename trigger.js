const { getLanguage } = require("./i18n");
const type = "Trigger";
const is = (d, n) => d.types?.[n?.kind]?.builtin === type;
const t = (zh, en) => (getLanguage() === "en" ? en : zh);
const symbols = { gte: "≥", gt: ">", lte: "≤", lt: "<" };
function config(n) {
  const { op, threshold, combine } = n.trigger || {};
  return {
    op: Object.hasOwn(symbols, op) ? op : "gte",
    threshold: Number.isFinite(threshold)
      ? Math.min(1, Math.max(0, threshold))
      : 0.8,
    combine: combine === "OR" ? "OR" : "AND",
  };
}
function test(n, values) {
  const { op, threshold: k, combine } = config(n);
  if (!values.length) return null;
  const flags = values.map((x) => {
    if (!Number.isFinite(x)) return null;
    const v = Math.round(x * 1e12) / 1e12;
    return { gte: v >= k, gt: v > k, lte: v <= k, lt: v < k }[op];
  });
  const decisive = combine === "OR";
  return flags.includes(decisive)
    ? Number(decisive)
    : flags.includes(null)
      ? null
      : Number(!decisive);
}
function summary(n, value) {
  const c = config(n);
  return (
    c.combine +
    " · " +
    symbols[c.op] +
    " " +
    Number((100 * c.threshold).toFixed(4)) +
    "% · " +
    (value == null ? "?" : value ? "ON" : "OFF")
  );
}
function panel(v, p, n, input, select) {
  const c = config(n);
  const edit = (k, value) =>
    v.commit(
      (d) =>
        (d.nodes.find((x) => x.id === n.id).trigger = { ...c, [k]: value }),
    );
  select(p, t("触发条件", "Condition"), Object.entries(symbols), c.op, (v) =>
    edit("op", v),
  );
  const el = input(
    p,
    t("置信度阈值（%）", "Threshold (%)"),
    +(100 * c.threshold).toFixed(4),
    (v) => edit("threshold", Math.max(0, Math.min(100, +v || 0)) / 100),
    "number",
  );
  el.min = 0;
  el.max = 100;
  el.step = "any";
  select(
    p,
    t("多个条件", "Multiple conditions"),
    [
      ["AND", t("AND · 全部满足", "AND · All")],
      ["OR", t("OR · 任一满足", "OR · Any")],
    ],
    c.combine,
    (v) => edit("combine", v),
  );
  p.createEl("strong", { text: summary(n, v.portScores.get(n.id)) });
  p.createDiv({
    cls: "obl-info",
    text: t(
      "每个上游信号分别与阈值比较。选中触发器，再从信号端口添加定时器、输入或输出。",
      "Each input is compared with the threshold. Select the trigger, then add a timer, input or output from Signal Ports.",
    ),
  });
}
function controlled(d, n) {
  return d.edges.some(
    ([a, b, m]) =>
      b === n.id &&
      !m?.back &&
      is(
        d,
        d.nodes.find((x) => x.id === a),
      ),
  );
}
// A pure transition: only the saved graph scheduler commits the returned state.
function drive(n, level, previous, now, source) {
  const c = require("./timer").config(n);
  const key = JSON.stringify([source, c.mode, c.delay, c.on, c.release]);
  const prev = previous?.key === key ? previous : null;
  let start = prev?.start ?? null;
  if (level === 1 && prev?.level !== 1) start = now;
  if (level !== 1 && c.release !== "keep") start = null;
  return { key, start, level };
}
module.exports = { type, is, config, test, summary, panel, controlled, drive };
