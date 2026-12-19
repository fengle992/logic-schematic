const { tr } = require("./i18n");
const { evaluate } = require("./logic");
const clamp = (n) => Math.max(0, Math.min(100, n));
function paint(el, value, numeric, mode) {
  const pct = value === null ? null : Number((value * 100).toFixed(4));
  const text =
    value === null
      ? tr("未定义")
      : numeric
        ? String(+value.toPrecision(6))
        : pct + "%";
  el.style.setProperty(
    "--fill",
    (numeric || pct === null ? 0 : clamp(pct)) + "%",
  );
  el.toggleClass("obl-raw", numeric || pct === null);
  el.setText(
    value === null
      ? "?"
      : numeric
        ? text
        : mode === "number"
          ? String(Math.round(pct))
          : mode === "symbol"
            ? pct === 100
              ? "T"
              : pct === 0
                ? "F"
                : ""
            : "",
  );
  el.title = tr("置信度 ") + text + " · " + el.dataset.hint;
  el.setAttribute("aria-label", el.title);
  if (!el.disabled) {
    el.setAttribute("aria-valuenow", String(pct));
    el.setAttribute("aria-valuetext", text);
  }
}
function preview(view, model) {
  const { scores, numbers, values } = evaluate(model, view.noteScores);
  for (const [id, el] of view.pies)
    paint(el, scores.get(id), numbers.has(id), view.pieMode);
  for (const [line, a, , arrow, m] of view.edgeEls) {
    const color = m?.back
      ? "#d37c25"
      : m?.weight < 0
        ? "#cd5656"
        : values.get(a)
          ? "#299987"
          : "var(--obl-edge, var(--text-faint))";
    line.setAttribute("stroke", color);
    line.setAttribute(
      "stroke-dasharray",
      m?.back || values.get(a) ? "none" : "5 4",
    );
    arrow.setAttribute("fill", color);
  }
}
function update(view, ids, pct) {
  view.commit((d) => {
    for (const n of d.nodes)
      if (ids.includes(n.id)) {
        n.conf = pct / 100;
        n.on = pct > 50;
      }
  });
}
function shortcut(view, e) {
  if (
    !view.flags.confidence ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.isComposing
  )
    return false;
  const key = e.key.toLowerCase(),
    pct = /^[0-9]$/.test(key) ? Number(key) * 10 : { t: 100, u: 50, f: 0 }[key];
  if (typeof pct !== "number") return false;
  const ids = view
    .ids()
    .filter((id) => view.pies.has(id) && !view.pies.get(id).disabled);
  if (!ids.length) return false;
  e.preventDefault();
  e.stopPropagation();
  update(view, ids, pct);
  view.contentEl.focus({ preventScroll: true });
  return true;
}
function addPie(view, card, id, value, numeric, driven, source) {
  const readOnly = driven || !!source || numeric || value === null;
  card.addClass("obl-with-pie");
  const el = card.createEl("button", {
    cls: "obl-pie",
    attr: { type: "button" },
  });
  view.pies.set(id, el);
  el.disabled = readOnly;
  el.dataset.hint = source
    ? source.path + " · " + source.key
    : driven
      ? tr("由前提推演")
      : numeric
        ? tr("数值")
        : tr("向右或向上拖动增加，按住 Shift 每次调整 5%");
  paint(el, value, numeric, view.pieMode);
  if (readOnly) return;
  el.setAttribute("role", "slider");
  el.setAttribute("aria-valuemin", "0");
  el.setAttribute("aria-valuemax", "100");
  function delta(e) {
    return (
      { ArrowRight: 1, ArrowUp: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key] || 0
    );
  }
  el.onkeydown = (e) => {
    const step = delta(e);
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    e.stopPropagation();
    const pct = step
      ? clamp(Math.round(value * 100) + step * (e.shiftKey ? 5 : 1))
      : e.key === "Home"
        ? 0
        : 100;
    update(view, [id], pct);
    view.pies.get(id)?.focus({ preventScroll: true });
  };
  el.onpointerdown = (e) => {
    if (e.button !== 0 || view.cancelPie) return;
    e.preventDefault();
    e.stopPropagation();
    el.focus({ preventScroll: true });
    const doc = el.ownerDocument,
      win = doc.defaultView,
      original = view.d,
      model = structuredClone(original),
      node = model.nodes.find((n) => n.id === id);
    let pct = value * 100,
      adjust = 0;
    const set = (n) => {
      pct = clamp(n);
      node.conf = pct / 100;
      preview(view, model);
      if (pct > 0 && pct < 100) el.setText(String(pct));
    };
    const move = (t) => {
      if (t.pointerId !== e.pointerId) return;
      const step = t.shiftKey ? 5 : 1;
      set(
        Math.round(
          (value * 100 + t.clientX - e.clientX + e.clientY - t.clientY) / step,
        ) *
          step +
          adjust,
      );
    };
    const key = (t) => {
      if (t.key === "Escape") {
        t.preventDefault();
        t.stopPropagation();
        cancel();
        return;
      }
      const step = delta(t);
      if (step) {
        t.preventDefault();
        t.stopPropagation();
        adjust += step;
        set(Math.round(pct) + step);
      }
    };
    const up = (t) => {
      if (t.pointerId === e.pointerId) finish(t.type === "pointerup");
    };
    const cancel = () => finish(false);
    function finish(save) {
      doc.removeEventListener("pointermove", move, true);
      doc.removeEventListener("pointerup", up, true);
      doc.removeEventListener("pointercancel", up, true);
      doc.removeEventListener("keydown", key, true);
      win.removeEventListener("blur", cancel);
      view.cancelPie = null;
      if (view.d !== original || !el.isConnected) return;
      if (save && pct !== value * 100) {
        update(view, [id], pct);
        view.pies.get(id)?.focus({ preventScroll: true });
      } else preview(view, original);
    }
    view.cancelPie = cancel;
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("pointercancel", up, true);
    doc.addEventListener("keydown", key, true);
    win.addEventListener("blur", cancel);
  };
}
module.exports = { addPie, shortcut };

