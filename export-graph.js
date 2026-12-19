const { tr } = require("./i18n");
const { Menu, Notice } = require("obsidian");

// Freeze the unscaled graph, including HTML cards and the SVG wiring layer.
function snapshot(v) {
  const w = Math.ceil(v.w) + 48,
    h = Math.ceil(v.h) + 48;
  const root = v.world.cloneNode(true),
    stage = v.stage.cloneNode(false);
  root
    .querySelectorAll('.obl-zone,polyline[stroke="transparent"]')
    .forEach((el) => el.remove());
  root
    .querySelectorAll(".chosen,.picked,.match,.source,.obl-target")
    .forEach((el) =>
      el.classList.remove("chosen", "picked", "match", "source", "obl-target"),
    );
  stage.append(root);
  stage.style.cssText =
    "position:fixed;left:-100000px;top:0;pointer-events:none;width:" +
    w +
    "px;height:" +
    h +
    "px";
  root.style.transform = "none";
  v.stage.parentElement.append(stage);
  try {
    const out = stage.cloneNode(true);
    const targets = [out, ...out.querySelectorAll("*")];
    const properties =
      "display position box-sizing width height margin padding border-top border-right border-bottom border-left border-radius box-shadow color background font font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration white-space word-break overflow-wrap overflow text-overflow opacity z-index flex-direction flex-wrap align-items align-self justify-content gap vertical-align appearance fill stroke stroke-width stroke-dasharray stroke-linejoin stroke-linecap".split(
        " ",
      );
    [stage, ...stage.querySelectorAll("*")].forEach((el, i) => {
      const s = el.ownerDocument.defaultView.getComputedStyle(el),
        dest = targets[i];
      dest.removeAttribute("style");
      for (const key of properties) {
        const value = s.getPropertyValue(key);
        if (value && !value.includes("url("))
          dest.style.setProperty(key, value);
      }
      if (s.position !== "static") {
        dest.style.left = s.left;
        dest.style.top = s.top;
      }
      if (!(el instanceof SVGElement) && s.transform !== "none")
        dest.style.transform = s.transform;
      if (el.tagName === "PROGRESS") dest.setAttribute("value", el.value);
    });
    Object.assign(out.style, { position: "relative", left: "0", top: "0" });
    Object.assign(out.firstElementChild.style, { left: "24px", top: "24px" });
    const xml = new XMLSerializer().serializeToString(out);
    const scale = Math.min(
      2,
      16000 / w,
      16000 / h,
      Math.sqrt(24000000 / (w * h)),
    );
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    return {
      width,
      height,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`,
    };
  } finally {
    stage.remove();
  }
}

// Single-page PDF with lossless RGB data so small labels stay sharp.
function pdf(canvas, ctx) {
  const { width: w, height: h } = canvas;
  const rgb = Buffer.allocUnsafe(w * h * 3);
  for (let y = 0; y < h; y += 256) {
    const data = ctx.getImageData(0, y, w, Math.min(256, h - y)).data;
    for (let i = 0, j = y * w * 3; i < data.length; i += 4) {
      rgb[j++] = data[i];
      rgb[j++] = data[i + 1];
      rgb[j++] = data[i + 2];
    }
  }
  const chunks = [],
    offsets = [0];
  let size = 0;
  function put(val) {
    const b = Buffer.from(val);
    chunks.push(b);
    size += b.length;
  }
  function object(body, data) {
    offsets.push(size);
    put(offsets.length - 1 + " 0 obj\n<< " + body);
    if (data) {
      put(" /Length " + data.length + " >>\nstream\n");
      put(data);
      put("\nendstream");
    } else put(" >>");
    put("\nendobj\n");
  }
  const x = w * 0.375,
    y = h * 0.375;
  put("%PDF-1.4\n");
  object("/Type /Catalog /Pages 2 0 R");
  object("/Type /Pages /Kids [3 0 R] /Count 1");
  object(
    `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${x} ${y}] /Resources << /XObject << /Graph 4 0 R >> >> /Contents 5 0 R`,
  );
  object(
    `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
    require("zlib").deflateSync(rgb),
  );
  object("", Buffer.from(`q ${x} 0 0 ${y} 0 0 cm /Graph Do Q`));
  const start = size;
  put("xref\n0 6\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1))
    put(String(offset).padStart(10, "0") + " 00000 n \n");
  put("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + start + "\n%%EOF\n");
  return Buffer.concat(chunks);
}
async function render(v, format) {
  const { width, height, svg } = snapshot(v);
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.drawImage(img, 0, 0);
  if (format === "pdf") return pdf(canvas, ctx);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, format === "jpg" ? "image/jpeg" : "image/png", 0.96),
  );
  if (!blob) throw Error(tr("图片编码失败"));
  return Buffer.from(await blob.arrayBuffer());
}
async function save(v, format) {
  if (!v.d.nodes.length) return new Notice(tr("请先创建节点"));
  try {
    const remote =
      require("electron").remote || window.require("@electron/remote");
    const name = format.toUpperCase();
    const { filePath, canceled } = await remote.dialog.showSaveDialog(
      remote.getCurrentWindow(),
      {
        defaultPath: v.file.basename + "." + format,
        filters: [{ name, extensions: [format] }],
      },
    );
    if (canceled || !filePath) return;
    const bytes = await v.exportBytes(format);
    await require("fs").promises.writeFile(filePath, bytes);
    new Notice(tr("已导出") + " " + filePath);
  } catch (e) {
    new Notice(tr("导出失败") + " " + e.message);
  }
}
function menu(v, button) {
  const m = new Menu();
  for (const format of ["pdf", "png", "jpg"])
    m.addItem((item) =>
      item
        .setTitle(tr("导出") + " " + format.toUpperCase())
        .setIcon(format === "pdf" ? "file-text" : "image")
        .onClick(() => save(v, format)),
    );
  const r = button.getBoundingClientRect();
  m.showAtPosition({ x: r.left, y: r.bottom + 3 });
}
module.exports = { menu, render };

