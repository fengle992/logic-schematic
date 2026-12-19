const { getLanguage } = require("./i18n");
const type = "Timer";
const isTimer = (d, n) => d.types?.[n?.kind]?.builtin === type;
const t = (zh, en) => (getLanguage() === "en" ? en : zh);
const seconds = (v) =>
  Math.min(31536000, Math.max(1, Math.round(Number(v) || 1)));
function config(n) {
  const c = n.timer || {};
  return {
    release: c.release === "keep" ? "keep" : "reset",
    mode: c.mode === "pulse" ? "pulse" : "delay",
    delay: seconds(c.delay ?? 60),
    on: seconds(c.on ?? 5),
    start: Number.isFinite(c.start) ? c.start : null,
    elapsed: Math.max(0, Number.isFinite(c.elapsed) ? c.elapsed : 0),
  };
}
function state(n, now = Date.now()) {
  const c = config(n),
    running = c.start !== null;
  const elapsed = c.elapsed + (running ? Math.max(0, now - c.start) : 0);
  const delay = c.delay * 1000,
    cycle = delay + c.on * 1000;
  const phase = c.mode === "pulse" ? elapsed % cycle : elapsed;
  const value = Number(phase >= delay),
    done = c.mode === "delay" && value === 1;
  const remaining = done ? 0 : (value ? cycle : delay) - phase;
  const status = done
    ? "done"
    : running
      ? "running"
      : elapsed
        ? "paused"
        : "idle";
  return {
    value,
    elapsed,
    remaining,
    status,
    next: running && !done ? Math.max(now, c.start) + remaining : null,
  };
}
function effectiveState(n, runtime, now = Date.now()) {
  if (!runtime) return state(n, now);
  const s = state(
    { ...n, timer: { ...config(n), start: runtime.start, elapsed: 0 } },
    now,
  );
  if (runtime.start === null) {
    s.status = "waiting";
    if (runtime.level === null) s.value = null;
  }
  return s;
}
function command(n, action, now = Date.now()) {
  const c = config(n),
    s = state(n, now);
  if (action === "reset") return { ...c, start: null, elapsed: 0 };
  if (action === "pause") return { ...c, start: null, elapsed: s.elapsed };
  return { ...c, start: now, elapsed: s.status === "paused" ? s.elapsed : 0 };
}
function summary(s) {
  const text = {
    waiting: t("等待触发", "Waiting"),
    done: t("到时", "Done"),
    paused: t("暂停", "Paused"),
    idle: t("待启动", "Ready"),
    running: "",
  }[s.status];
  const left = Math.ceil(s.remaining / 1000);
  const time = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
  return [
    text,
    s.value === null ? "?" : s.value ? "ON" : "OFF",
    s.status === "done" ? "" : time,
  ]
    .filter(Boolean)
    .join(" · ");
}
function panel(v, p, n, input, select, button) {
  const c = config(n),
    s = state(n);
  const save = (timer) =>
    v.commit((d) => {
      d.nodes.find((a) => a.id === n.id).timer = timer;
    });
  const update = (key, value) =>
    save({ ...c, [key]: value, start: null, elapsed: 0 });
  select(
    p,
    t("计时模式", "Timer mode"),
    [
      ["delay", t("倒计时", "Countdown")],
      ["pulse", t("周期脉冲", "Pulse")],
    ],
    c.mode,
    (m) => update("mode", m),
  );
  const units = [
    [1, t("秒", "sec")],
    [60, t("分钟", "min")],
    [3600, t("小时", "hr")],
    [86400, t("天", "days")],
  ];
  const field = (key, label) => {
    const row = p.createDiv("obl-timer-duration");
    const factor = units.find(([f]) => f === n.timerUnits?.[key])?.[0] || 1;
    const display = Number((c[key] / factor).toFixed(8));
    const el = input(
      row,
      label,
      display,
      (raw) => {
        const value = Number(raw) * factor;
        if (!Number.isFinite(value) || value < 0.5 || value > 31536000.5) {
          el.value = display;
          new (require("obsidian").Notice)(
            t(
              "时长范围为 1 秒至 365 天",
              "Duration must be between 1 second and 365 days",
            ),
          );
          return;
        }
        if (seconds(value) !== c[key]) update(key, seconds(value));
        else el.value = display;
      },
      "number",
    );
    el.min = 1 / factor;
    el.max = 31536000 / factor;
    el.step = "any";
    select(row, t("单位", "Unit"), units, factor, (raw) =>
      v.commit((d) => {
        const node = d.nodes.find((a) => a.id === n.id);
        node.timerUnits = { ...node.timerUnits, [key]: Number(raw) };
      }),
    );
  };
  field(
    "delay",
    c.mode === "pulse"
      ? t("OFF 时长", "OFF duration")
      : t("倒计时", "Countdown"),
  );
  if (c.mode === "pulse") field("on", t("ON 时长", "ON duration"));
  p.createDiv({
    cls: "obl-info",
    text:
      c.mode === "pulse"
        ? t(
            "先 OFF，再 ON，循环交替。修改时长会复位，切换单位不会。",
            "Repeats OFF then ON. Changing duration resets the timer. Switching units does not.",
          )
        : t(
            "到时输出 100%，保持到复位或重启。修改时长会复位，切换单位不会。",
            "Holds 100% when done. Changing duration resets the timer. Switching units does not.",
          ),
  });
  if (require("./trigger").controlled(v.d, n)) {
    select(
      p,
      t("条件失效时", "When condition clears"),
      [
        ["reset", t("立即复位", "Reset immediately")],
        ["keep", t("继续计时", "Keep running")],
      ],
      c.release,
      (val) => update("release", val),
    );
    p.createDiv({
      cls: "obl-info",
      text: t(
        "由触发器自动启动。持续 ON 不重复启动；再次从 OFF 转为 ON 时重新计时。",
        "Starts on a rising edge. A steady ON never restarts the timer.",
      ),
    });
    return;
  }
  const bar = p.createDiv("obl-line");
  const running = s.status === "running";
  button(
    bar,
    running
      ? t("暂停", "Pause")
      : s.status === "paused"
        ? t("继续", "Resume")
        : s.status === "done"
          ? t("重新开始", "Restart")
          : t("开始", "Start"),
    () => save(command(n, running ? "pause" : "start")),
  ).addClass("mod-cta");
  button(bar, t("复位", "Reset"), () => save(command(n, "reset")));
}
function watch(view) {
  clearTimeout(view.clockTick);
  const nodes = view.d.nodes.filter((n) => isTimer(view.d, n));
  if (!nodes.length) return;
  const stage = view.stage;
  const tick = () => {
    if (stage !== view.stage || !stage?.isConnected) return;
    const now = Date.now();
    let next = Infinity,
      changed = false;
    for (const n of nodes) {
      const s = effectiveState(n, view.timerStates?.get(n.id), now);
      const badge = view.cards.get(n.id)?.querySelector(".obl-port");
      if (badge) badge.setText(summary(s));
      if (s.value !== view.portScores.get(n.id)) changed = true;
      if (s.next !== null)
        next = Math.min(next, 1 + ((s.remaining - 1) % 1000));
    }
    if (changed) {
      if (view.embedded) {
        view.refreshTimer();
        return;
      }
      const focus = view.contentEl.ownerDocument.activeElement;
      if (
        focus?.matches("input,textarea,select") &&
        view.contentEl.contains(focus)
      ) {
        view.clockTick = setTimeout(tick, 250);
        return;
      }
      view.refreshReferences();
    }
    if (
      Number.isFinite(next) &&
      view.d?.nodes.includes(nodes[0]) &&
      view.stage?.isConnected &&
      !changed
    )
      view.clockTick = setTimeout(tick, Math.max(25, next));
  };
  view.clockTick = setTimeout(tick, 30);
}
module.exports = {
  effectiveState,
  type,
  isTimer,
  config,
  state,
  command,
  summary,
  panel,
  watch,
};
