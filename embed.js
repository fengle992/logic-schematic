const { Component } = require("obsidian");
const { getLanguage, tr } = require("./i18n");
const { extensions } = require("./graph-files");

module.exports = function registerEmbeds(plugin, Logic) {
  const { app } = plugin,
    registry = app.embedRegistry;
  if (!registry?.registerExtension || !registry.unregisterExtension) return;
  class GraphEmbed extends Component {
    constructor(ctx, file) {
      super();
      this.containerEl = ctx.containerEl;
      this.file = file;
      this.seq = 0;
    }
    onload() {
      this.active = true;
      (plugin.graphEmbeds ??= new Set()).add(this);
      this.register(() => plugin.graphEmbeds.delete(this));
      const handler = () => {
        if (
          this.data?.nodes.some(
            (n) =>
              require("./ports").input(this.data, n) ||
              require("./timer").isTimer(this.data, n),
          )
        )
          this.schedule();
      };
      plugin.signalHub.listeners.add(handler);
      this.register(() => plugin.signalHub.listeners.delete(handler));
      const el = this.containerEl;
      el.empty();
      this.root = el.createDiv("obl-embed");
      this.root.setAttr("role", "link");
      this.root.tabIndex = 0;
      this.root.setAttr("aria-label", this.file.basename);
      this.root.title = this.file.path;
      this.body = this.root.createDiv("obl-embedded-graph");
      this.body.inert = true;
      const open = (e) => {
        e.preventDefault();
        e.stopPropagation();
        app.workspace.getLeaf("tab").openFile(this.file);
      };
      this.registerDomEvent(this.root, "click", open);
      this.registerDomEvent(this.root, "keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") open(e);
      });
      this.registerEvent(
        app.vault.on("modify", (f) => {
          if (f === this.file) this.loadFile();
        }),
      );
      this.registerEvent(
        app.metadataCache.on("changed", (f) => {
          if (
            this.view?.noteScores &&
            [...this.view.noteScores.values()].some((n) => n.path === f.path)
          )
            this.schedule();
        }),
      );
      for (const key of [
        "changed",
        "deleted",
        "dataview:metadata-change",
        "dataview:index-ready",
      ])
        this.registerEvent(
          app.metadataCache.on(key, () => {
            if (
              this.data?.nodes.some((n) =>
                require("./dataview-input").isInput(this.data, n),
              )
            )
              this.schedule();
          }),
        );
      const observer = new el.ownerDocument.defaultView.ResizeObserver(() => {
        if (this.width !== this.body.clientWidth) this.schedule();
      });
      observer.observe(this.body);
      this.register(() => observer.disconnect());
      this.loadFile();
    }
    async loadFile() {
      if (!this.active) return;
      const seq = ++this.seq;
      try {
        const raw = await app.vault.cachedRead(this.file);
        if (!this.active || seq !== this.seq) return;
        this.data = JSON.parse(raw);
        this.paint();
      } catch {
        if (this.active && seq === this.seq) {
          this.data = null;
          this.body.setText(tr("无法读取逻辑图，原文件已保留。"));
        }
      }
    }
    schedule() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (this.active && this.data) this.paint();
      }, 50);
    }
    paint() {
      const p = this.body;
      this.width = p.clientWidth;
      if (!this.width) return;
      if (!this.data.nodes?.length) {
        p.setText(
          getLanguage() === "en"
            ? "Empty diagram · Click to open"
            : "空逻辑图 · 点击打开",
        );
        return;
      }
      clearTimeout(this.view?.clockTick);
      const v = (this.view = {
        refreshTimer: () => this.schedule(),
        app,
        file: this.file,
        contentEl: p,
        d: this.data,
        flags: { ...this.data.display },
        embedded: true,
        dropTarget() {},
        wire() {},
        zones() {},
        multi: [],
      });
      plugin.applyCanvasStyle(v);
      try {
        Logic.prototype.render.call(v, false);
        const z = Math.min(1, (this.width - 16) / v.w, 480 / v.h);
        v.stage.style.height = Math.max(88, Math.ceil(v.h * z + 16)) + "px";
        v.world.style.transform =
          "translate(" +
          (this.width - v.w * z) / 2 +
          "px," +
          (v.stage.clientHeight - v.h * z) / 2 +
          "px) scale(" +
          z +
          ")";
      } catch (err) {
        console.error("Logic Schematic embed", err);
        p.setText(tr("无法读取逻辑图，原文件已保留。"));
      }
    }
    onunload() {
      this.active = false;
      clearTimeout(this.view?.clockTick);
      clearTimeout(this.timer);
      this.root?.remove();
    }
  }
  const create = (ctx, file) => new GraphEmbed(ctx, file);
  for (const ext of extensions) {
    if (registry.isExtensionRegistered(ext)) continue;
    registry.registerExtension(ext, create);
    plugin.register(() => registry.unregisterExtension(ext));
  }
};
