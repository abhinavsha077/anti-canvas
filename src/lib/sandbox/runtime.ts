import type { TweakMap } from "../types";
import { SHOW_CODE } from "./show";

/** Applies knob values to a page. Used live, and by exported pages so they open looking the same. */
const TWEAK_CODE = `  function parseTweaks() {
    const script = document.querySelector('script[type="application/atelier-tweaks"]');
    let raw = script ? script.textContent : null;
    if (!raw) {
      const html = document.documentElement.innerHTML;
      const start = html.indexOf("/*@" + "atelier-tweaks");
      const end = html.indexOf("@atelier-tweaks" + "*/");
      if (start !== -1 && end !== -1) raw = html.slice(start + 17, end);
    }
    if (!raw) return {};
    try { return JSON.parse(raw); } catch { return {}; }
  }

  function kebabKey(key) {
    return String(key).replace(/[A-Z]/g, function (m) { return "-" + m.toLowerCase(); }).replace(/^-/, "");
  }
  function attrValue(v) {
    if (typeof v === "boolean") return v ? "on" : "off";
    return String(v);
  }
  function truthy(v) {
    return v === true || v === 1 || v === "1" || v === "true" || v === "on";
  }

  function applyTweaks(tweaks) {
    lastTweaks = tweaks;
    const schema = parseTweaks();
    const root = document.documentElement;
    Object.keys(tweaks).forEach((key) => {
      const field = schema[key] || {};
      const raw = tweaks[key];
      let v = raw;
      if (typeof v === "boolean") v = v ? "1" : "0";
      else if (typeof v === "number" && field.unit) v = v + field.unit;
      root.style.setProperty("--tweak-" + key.replace(/[^\\w-]/g, "-"), String(v));
      const av = attrValue(raw);
      const dataKey = kebabKey(key);
      if (/^[\\w-]+$/.test(dataKey)) {
        root.setAttribute("data-" + dataKey, av);
        if (document.body) document.body.setAttribute("data-" + dataKey, av);
      }
      document.querySelectorAll('[data-copy-for="' + key + '"]').forEach((n) => {
        const pack = n.getAttribute("data-copy-" + String(raw));
        if (pack != null) n.textContent = pack;
      });
      document.querySelectorAll('[data-tweak-show="' + key + '"]').forEach((n) => {
        const on = truthy(raw);
        n.hidden = !on;
        n.style.display = on ? "" : "none";
      });
      document.querySelectorAll('[data-tweak-count="' + key + '"]').forEach((el) => {
        const n = Number(raw);
        Array.prototype.forEach.call(el.children, function (child, i) {
          child.style.display = i < n ? "" : "none";
        });
      });
      document.querySelectorAll('[data-tweak="' + key + '"]').forEach((n) => {
        if (n.getAttribute("data-copy-for")) return;
        if (field.type === "text" || typeof raw === "string") {
          n.textContent = String(raw);
        }
      });
      if (key === "paper" && document.body) document.body.style.background = String(raw);
      if (key === "ink" && document.body) document.body.style.color = String(raw);
      if (key === "layout") {
        root.setAttribute("data-layout", String(raw));
        if (document.body) document.body.setAttribute("data-layout", String(raw));
      }
    });
    if (tweaks.billing != null) {
      document.querySelectorAll("[data-price-monthly]").forEach((n) => {
        const monthly = n.getAttribute("data-price-monthly");
        const yearly = n.getAttribute("data-price-yearly");
        const amount = String(tweaks.billing) === "yearly" ? yearly : monthly;
        if (amount == null) return;
        const unit = n.querySelector("small, .price-unit");
        const prefix = n.querySelector(".price-amount");
        if (prefix) prefix.textContent = amount;
        else if (unit) {
          n.childNodes.forEach((child) => {
            if (child.nodeType === 3) child.textContent = amount + " ";
          });
        } else n.textContent = amount;
      });
    }
    applySections(tweaks);
    try { window.dispatchEvent(new CustomEvent("atelier:tweaks", { detail: tweaks })); } catch (e) {}
  }

  function applySections(tweaks) {
    const by = {};
    Object.keys(tweaks).forEach((key) => {
      const m = /^sec:([a-z0-9-]+):(layout|visible|order|variant)$/.exec(key);
      if (!m) return;
      const id = m[1], prop = m[2];
      by[id] = by[id] || {};
      by[id][prop] = tweaks[key];
    });
    document.querySelectorAll("[data-section]").forEach((el) => {
      const id = el.getAttribute("data-section");
      const s = by[id];
      if (!s) return;
      if (s.layout != null) el.setAttribute("data-layout", String(s.layout));
      if (s.variant != null) el.setAttribute("data-variant", String(s.variant));
      if (s.order != null) el.style.order = String(s.order);
      if (s.visible != null) {
        const on = s.visible === true || s.visible === 1 || s.visible === "1" || s.visible === "true";
        el.hidden = !on;
        el.style.display = on ? "" : "none";
      }
    });
  }
`;

/** A small script that gives an exported page its current knob values. */
export function buildTweakScript(tweaks: TweakMap): string {
  const values = JSON.stringify(tweaks).replace(/</g, "\\u003c");
  return `(() => {
  let lastTweaks = {};
${TWEAK_CODE}
  const run = () => applyTweaks(${values});
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();`;
}

/**
 * Injected into every sandboxed artboard. Pure string — no bundler, no host imports.
 * Lives in an opaque-origin iframe; talks only via postMessage.
 */
export function buildRuntimeScript(nonce: string): string {
  return `(() => {
  const CHANNEL = "atelier";
  const NONCE = ${JSON.stringify(nonce)};
  const STYLE_KEYS = ${JSON.stringify([
    "color",
    "backgroundColor",
    "fontSize",
    "fontWeight",
    "fontFamily",
    "lineHeight",
    "letterSpacing",
    "textAlign",
    "padding",
    "margin",
    "borderRadius",
    "border",
    "opacity",
    "width",
    "height",
    "display",
    "gap",
  ])};

  const RT = "script[data-atelier-rt]";
  let mode = "preview";
  let failed = false;
  let lastTweaks = {};
  let overlay = null;
  let selectedEl = null;
  let vendorBase = "";
  const pendingComplete = {};

  function send(payload) {
    parent.postMessage({ channel: CHANNEL, nonce: NONCE, payload }, "*");
  }

  // Storage throws in a sandbox. Pages often use it, so give them one that lasts until reload.
  function memoryStorage() {
    const data = new Map();
    return {
      getItem: (k) => (data.has(String(k)) ? data.get(String(k)) : null),
      setItem: (k, v) => void data.set(String(k), String(v)),
      removeItem: (k) => void data.delete(String(k)),
      clear: () => data.clear(),
      key: (i) => Array.from(data.keys())[i] ?? null,
      get length() { return data.size; },
    };
  }
  ["localStorage", "sessionStorage"].forEach((name) => {
    try { void window[name]; } catch { Object.defineProperty(window, name, { value: memoryStorage() }); }
  });

  // Registered before any board script so early errors are reported too.
  function fail(message, stack) {
    failed = true;
    send({ type: "error", message: message, stack: stack });
  }
  window.addEventListener("error", (e) => {
    if (/ResizeObserver loop/.test(e.message || "")) return;
    fail(e.message || "Script error", e.error && e.error.stack);
  });
  window.addEventListener("unhandledrejection", (e) => {
    fail(String((e.reason && e.reason.message) || e.reason));
  });

  /** Child indexes from <body>, ignoring nodes this runtime added. */
  function pathOf(el) {
    const at = el.getAttribute("data-dc-at");
    if (at !== null) return at.split(",").map(Number);
    if (document.getElementById("dc-root")) return []; // drawn by a component file, not by this board
    const path = [];
    let node = el;
    while (node && node !== document.body && node.parentElement) {
      const sibs = Array.from(node.parentElement.children).filter((c) => !isChrome(c) && !c.matches(RT));
      path.unshift(sibs.indexOf(node));
      node = node.parentElement;
    }
    return path;
  }

  function cssPath(el) {
    if (!el || el === document.documentElement) return "html";
    if (el.id) return "#" + CSS.escape(el.id);
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body) {
      let sel = node.nodeName.toLowerCase();
      if (node.className && typeof node.className === "string") {
        const cls = node.className.trim().split(/\\s+/).slice(0, 2).join(".");
        if (cls) sel += "." + cls.replace(/\\./g, "\\\\.");
      }
      const parent = node.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.nodeName === node.nodeName);
        if (siblings.length > 1) {
          sel += ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")";
        }
      }
      parts.unshift(sel);
      node = node.parentElement;
      if (parts.length > 6) break;
    }
    return parts.join(" > ") || el.nodeName.toLowerCase();
  }

  function pickStyles(el) {
    const cs = getComputedStyle(el);
    const out = {};
    for (const k of STYLE_KEYS) out[k] = cs[k];
    return out;
  }

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement("div");
    overlay.setAttribute("data-atelier-chrome", "overlay");
    overlay.style.cssText = "position:fixed;pointer-events:none;border:2px solid #e8a87c;background:rgba(232,168,124,0.12);z-index:2147483646;display:none;border-radius:3px;";
    document.documentElement.appendChild(overlay);
    return overlay;
  }

  function showOverlay(el) {
    if (!el) { ensureOverlay().style.display = "none"; return; }
    const o = ensureOverlay();
    const r = el.getBoundingClientRect();
    o.style.display = "block";
    o.style.left = r.left + "px";
    o.style.top = r.top + "px";
    o.style.width = r.width + "px";
    o.style.height = r.height + "px";
  }

${TWEAK_CODE}
  function isChrome(el) {
    return el && el.closest && el.closest("[data-atelier-chrome]");
  }

${SHOW_CODE}
  function targetFrom(e) {
    const el = e.target;
    if (!el || el === document.documentElement || el === document.body || isChrome(el)) return null;
    return el.nodeType === 1 ? el : el.parentElement;
  }

  document.addEventListener("mousemove", (e) => {
    if (mode === "preview") return;
    const el = targetFrom(e);
    if (!el) { send({ type: "hover", selector: null }); showOverlay(null); return; }
    showOverlay(el);
    send({ type: "hover", selector: cssPath(el), rect: rectOf(el) });
  }, true);

  document.addEventListener("click", (e) => {
    if (mode === "preview") return;
    const el = targetFrom(e);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    if (mode === "comment") {
      send({ type: "comment-pin", x: e.clientX, y: e.clientY, selector: cssPath(el) });
      return;
    }
    if (editing && editing.el.contains(el)) return;
    commitEdit(true);
    finishShow();
    selectedEl = el;
    showOverlay(el);
    const before = el.innerHTML;
    const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.data.trim());
    if (mode === "edit" && hasText) {
      editing = { el: el, path: pathOf(el), selector: cssPath(el), before: before };
      el.setAttribute("contenteditable", "true");
      el.focus();
    }
    send({
      type: "selected",
      path: pathOf(el),
      html: before,
      selector: cssPath(el),
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || "").slice(0, 500),
      styles: pickStyles(el),
      rect: rectOf(el),
    });
  }, true);

  let editing = null;
  let editTimer = 0;
  function commitEdit(done) {
    clearTimeout(editTimer);
    if (!editing) return;
    const cur = editing;
    const html = cur.el.innerHTML;
    if (html !== cur.before || done) {
      send({
        type: "text-changed", selector: cur.selector, path: cur.path, tag: cur.el.tagName.toLowerCase(),
        before: cur.before, html: html, text: cur.el.innerText || "", done: !!done,
      });
    }
    if (done) {
      cur.el.removeAttribute("contenteditable");
      editing = null;
    }
  }
  document.addEventListener("input", (e) => {
    if (!editing || e.target !== editing.el) return;
    clearTimeout(editTimer);
    editTimer = setTimeout(() => commitEdit(false), 400);
  }, true);
  document.addEventListener("focusout", (e) => {
    if (editing && e.target === editing.el) commitEdit(true);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && editing) { e.preventDefault(); editing.el.blur(); commitEdit(true); return; }
    // The host cannot see keys pressed inside a frame; pass on its own shortcuts.
    if (editing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape" || (mod && /^[zy]$/i.test(e.key))) {
      send({ type: "key", key: e.key, shift: e.shiftKey, mod: mod });
    }
  }, true);

  // Zooming, and scrolling a page that has nowhere to go, move the canvas instead.
  function canScroll(el, dy) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const o = n === document.documentElement ? "auto" : getComputedStyle(n).overflowY;
      if (!/auto|scroll|overlay/.test(o) || n.scrollHeight <= n.clientHeight + 1) continue;
      if (dy < 0 ? n.scrollTop > 0 : n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;
    }
    return false;
  }
  document.addEventListener("wheel", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod && canScroll(e.target, e.deltaY)) return;
    e.preventDefault();
    send({ type: "wheel", x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY, mod: mod });
  }, { passive: false });

  /* ---- live document updates: keeps scroll, focus and running animations ---- */
  function sameNode(a, b) {
    return a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.id || "") === (b.id || "");
  }
  function morphNode(from, to) {
    if (from.nodeType !== 1) {
      if (from.data !== to.data) from.data = to.data;
      return;
    }
    Array.from(from.attributes).forEach((a) => { if (!to.hasAttribute(a.name)) from.removeAttribute(a.name); });
    Array.from(to.attributes).forEach((a) => { if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value); });
    morphChildren(from, to);
  }
  function morphChildren(from, to) {
    const keep = (n) => n.nodeType === 1 && (n.hasAttribute("data-atelier-chrome") || n.matches(RT));
    const olds = Array.from(from.childNodes).filter((n) => !keep(n));
    const news = Array.from(to.childNodes).filter((n) => !keep(n));
    news.forEach((next, i) => {
      const cur = olds[i];
      if (!cur) from.appendChild(document.importNode(next, true));
      else if (sameNode(cur, next)) morphNode(cur, next);
      else from.replaceChild(document.importNode(next, true), cur);
    });
    olds.slice(news.length).forEach((n) => n.remove());
  }
  function patchDocument(html, by) {
    if (editing) return;
    showChange(() => morphDocument(html), by);
    failed = false;
    send({ type: "patched" });
  }
  function morphDocument(html) {
    const next = new DOMParser().parseFromString(html, "text/html");
    ["head", "body"].forEach((part) => { if (document[part]) morphNode(document[part], next[part]); });
    Array.from(next.documentElement.attributes).forEach((a) => document.documentElement.setAttribute(a.name, a.value));
    applyTweaks(lastTweaks);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("failed to load " + src));
      document.head.appendChild(s);
    });
  }

  async function toDataUrl(url) {
    const blob = await (await fetch(url)).blob();
    return await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  /** Let the browser paint the page through an SVG foreignObject: exact CSS, no extra library. */
  async function paintDocument(scale) {
    const root = document.documentElement;
    const w = root.clientWidth, h = root.clientHeight;
    const copy = root.cloneNode(true);
    copy.querySelectorAll("script, [data-atelier-chrome], link[rel=preconnect]").forEach((n) => n.remove());
    const liveCanvases = document.querySelectorAll("canvas");
    copy.querySelectorAll("canvas").forEach((c, i) => {
      const img = document.createElement("img");
      Array.from(c.attributes).forEach((a) => img.setAttribute(a.name, a.value));
      img.src = liveCanvases[i].toDataURL();
      c.replaceWith(img);
    });
    const liveInputs = document.querySelectorAll("input, textarea");
    copy.querySelectorAll("input, textarea").forEach((n, i) => {
      if (n.tagName === "TEXTAREA") n.textContent = liveInputs[i].value;
      else n.setAttribute("value", liveInputs[i].value);
    });
    await Promise.all(Array.from(copy.querySelectorAll("img[src]")).map(async (n) => {
      if (/^data:/.test(n.getAttribute("src"))) return;
      try { n.setAttribute("src", await toDataUrl(n.src)); } catch (e) { n.removeAttribute("src"); }
    }));
    await Promise.all(Array.from(copy.querySelectorAll('link[rel="stylesheet"][href]')).map(async (n) => {
      try {
        let css = await (await fetch(n.href)).text();
        const urls = Array.from(new Set(Array.from(css.matchAll(/url\\((https?:[^)"']+)\\)/g)).map((m) => m[1]))).slice(0, 24);
        await Promise.all(urls.map(async (u) => { try { css = css.split(u).join(await toDataUrl(u)); } catch (e) {} }));
        const st = document.createElement("style");
        st.textContent = css;
        n.replaceWith(st);
      } catch (e) { n.remove(); }
    }));
    // The copy would play its opening animations from the start: show how they end.
    const still = document.createElement("style");
    still.textContent = "*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition: none !important; }";
    (copy.querySelector("head") || copy).appendChild(still);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", w); svg.setAttribute("height", h);
    // ":root" rules resolve to the svg element, so it carries the page's variables and attributes.
    Array.from(root.attributes).forEach((a) => { if (a.name === "style" || a.name.startsWith("data-")) svg.setAttribute(a.name, a.value); });
    const fo = document.createElementNS(NS, "foreignObject");
    fo.setAttribute("width", "100%"); fo.setAttribute("height", "100%");
    const view = document.createElement("div");
    view.style.cssText = "width:" + w + "px;height:" + h + "px;overflow:hidden;position:relative";
    copy.style.width = w + "px"; copy.style.minHeight = h + "px"; copy.style.display = "block";
    copy.style.marginTop = -window.scrollY + "px";
    const cs = getComputedStyle(document.body), rs = getComputedStyle(root);
    view.style.background = rs.backgroundColor !== "rgba(0, 0, 0, 0)" ? rs.background : cs.background;
    view.appendChild(copy); fo.appendChild(view); svg.appendChild(fo);
    const img = new Image();
    // Backgrounds and SVG pictures kept by the studio: an image cannot load anything from outside itself.
    let page = new XMLSerializer().serializeToString(svg);
    const kept = Array.from(new Set(page.match(/(?:https?:\\/\\/[^\\s"'()<>&]*)?\\/api\\/asset\\/[\\w.-]+/g) || []));
    await Promise.all(kept.map(async (u) => { try { const d = await toDataUrl(u); page = page.split(u).join(d); } catch (e) {} }));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(page);
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toDataURL("image/png", 0.1); // throws here if tainted, so the fallback can run
    return canvas;
  }

  /** Charts grow and pages fade in when they open: a picture taken then would show them half there. */
  async function settle(quick) {
    // A frame that was off screen is paused: its charts measure themselves only once it paints again.
    const paint = () => new Promise((r) => requestAnimationFrame(r));
    await Promise.race([paint().then(paint).then(paint), new Promise((r) => setTimeout(r, 1000))]);
    let last = performance.now();
    // A small picture for the overview need not wait out every entrance animation: the copy skips them.
    const quiet = quick ? 40 : 150;
    const until = last + (quick ? 600 : last < 5000 ? 2500 : 1000);
    const watch = new MutationObserver(() => { last = performance.now(); });
    watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const running = () => document.getAnimations().some((a) => a.playState === "running" && a.effect && isFinite(a.effect.getComputedTiming().endTime));
    while (performance.now() < until && (performance.now() - last < quiet || running())) await new Promise((r) => setTimeout(r, quick ? 20 : 50));
    watch.disconnect();
  }

  async function exportImage(opts) {
    finishShow();
    await settle(opts.quick);
    // A frame that was just made has no size for a moment.
    for (let i = 0; i < 40 && !document.documentElement.clientWidth; i++) await new Promise((r) => setTimeout(r, 50));
    if (!document.documentElement.clientWidth) throw new Error("the board has no size yet");
    const scale = opts.maxWidth ? Math.min(1, opts.maxWidth / document.documentElement.clientWidth) : 2;
    const mime = opts.format === "jpeg" ? "image/jpeg" : "image/png";
    let canvas;
    try { canvas = await paintDocument(scale); } catch (e) { canvas = await legacyPaint(scale); }
    return { data: canvas.toDataURL(mime, 0.8), mime: mime, width: canvas.width, height: canvas.height };
  }

  async function legacyPaint(scale) {
    if (!window.html2canvas) {
      const base = vendorBase || "";
      await loadScript(base + "/vendor/html2canvas.min.js");
    }
    return window.html2canvas(document.documentElement, {
      backgroundColor: "#ffffff",
      scale: scale,
      useCORS: true,
      logging: false,
    });
  }

  function pageInfo() {
    const w = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    const h = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
    return { width: w, height: h };
  }

  // A link leads to another board or to the web, never to a new page inside this frame.
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a || mode !== "preview" || e.defaultPrevented) return;
    const href = a.getAttribute("href").trim();
    if (/^(javascript|mailto|tel|data|blob):/i.test(href)) return;
    e.preventDefault();
    if (href[0] === "#") {
      const to = href === "#" ? document.documentElement : document.getElementById(decodeURIComponent(href.slice(1)));
      if (to) to.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    send({ type: "open-link", href: href });
  });

  // A form that nothing handles must not replace the page either.
  window.addEventListener("submit", (e) => { if (!e.defaultPrevented) e.preventDefault(); });

  // What Claude gives its artifacts: a small key-value store and a way to ask the model.
  const kept = new Map();
  window.storage = {
    get: async (key) => { if (!kept.has(key)) throw new Error("Key not found: " + key); return { key: key, value: kept.get(key), shared: false }; },
    set: async (key, value) => { kept.set(key, value); return { key: key, value: value, shared: false }; },
    delete: async (key) => ({ key: key, deleted: kept.delete(key), shared: false }),
    list: async (prefix) => ({ keys: Array.from(kept.keys()).filter((k) => !prefix || k.startsWith(prefix)), prefix: prefix, shared: false }),
  };
  window.artifact = {
    complete: function (prompt, options) {
      const id = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now());
      return new Promise((resolve, reject) => {
        pendingComplete[id] = { resolve, reject };
        send({ type: "complete", id, prompt: String(prompt), options: options || {} });
        setTimeout(() => {
          if (pendingComplete[id]) {
            pendingComplete[id].reject(new Error("artifact.complete timed out"));
            delete pendingComplete[id];
          }
        }, 60000);
      });
    },
  };

  window.claude = { complete: (prompt) => window.artifact.complete(prompt) };

  window.addEventListener("message", (e) => {
    const data = e.data;
    if (!data || data.channel !== CHANNEL || !data.payload) return;
    if (data.nonce && data.nonce !== NONCE) return;
    const msg = data.payload;
    switch (msg.type) {
      case "init":
        vendorBase = msg.vendorBase || "";
        break;
      case "set-mode":
        mode = msg.mode || "preview";
        if (mode !== "edit") commitEdit(true);
        if (mode === "preview") showOverlay(null);
        break;
      case "apply-tweaks":
        if (msg.show) showChange(() => applyTweaks(msg.tweaks || {}), msg.show);
        else applyTweaks(msg.tweaks || {});
        break;
      case "patch-html":
        patchDocument(String(msg.html || ""), msg.show);
        break;
      case "locate":
        send({ type: "located", requestId: msg.requestId, sites: (msg.hints || []).map((h) => { const el = locate(String(h)); return el && clipped(el.getBoundingClientRect()); }).filter(Boolean) });
        break;
      case "edit-style": {
        const el = document.querySelector(msg.selector);
        if (el && msg.styles) {
          Object.keys(msg.styles).forEach((k) => { el.style[k] = msg.styles[k]; });
          showOverlay(el);
        }
        break;
      }
      case "edit-text": {
        const el = document.querySelector(msg.selector);
        if (el && el !== document.activeElement) el.innerText = msg.text;
        break;
      }
      case "highlight": {
        const el = msg.selector ? document.querySelector(msg.selector) : null;
        showOverlay(el);
        break;
      }
      case "ping":
        send({ type: "pong", requestId: msg.requestId });
        break;
      case "export":
        (async () => {
          try {
            finishShow();
            if (msg.format === "html") {
              send({
                type: "export-result",
                requestId: msg.requestId,
                format: "html",
                data: "<!DOCTYPE html>\\n" + document.documentElement.outerHTML,
                mime: "text/html",
                ...pageInfo(),
              });
            } else if (msg.format === "pdf-info") {
              send({
                type: "export-result",
                requestId: msg.requestId,
                format: "pdf-info",
                data: JSON.stringify(pageInfo()),
                mime: "application/json",
                ...pageInfo(),
              });
            } else {
              const image = await exportImage(msg);
              send({ type: "export-result", requestId: msg.requestId, format: msg.format, ...image });
            }
          } catch (err) {
            send({
              type: "export-result", requestId: msg.requestId, format: msg.format, data: "", mime: "",
              error: "export failed: " + (err && err.message),
            });
          }
        })();
        break;
      case "complete-result": {
        const p = pendingComplete[msg.id];
        if (!p) break;
        delete pendingComplete[msg.id];
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg.text || "");
        break;
      }
      default:
        break;
    }
  });

  function boot() {
    const schema = parseTweaks();
    const values = {};
    Object.keys(schema).forEach((k) => { values[k] = schema[k] && schema[k].value; });
    applyTweaks(values);
    const size = pageInfo();
    send({ type: "ready", tweaks: schema, size: { w: size.width, h: size.height }, nonce: NONCE });
    // A beat for frameworks to commit their first render, so its errors arrive before "loaded".
    setTimeout(() => send({ type: "loaded", ok: !failed }), 40);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();`;
}
