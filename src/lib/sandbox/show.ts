/**
 * Runs inside a frame, as part of its runtime. Shows an agent's change happening: new text is typed,
 * styles ease over, added elements arrive one after another. The document itself is final the whole
 * time except for text being typed, and finishShow() settles that at once.
 * Plain JS in a string: no bundler reaches the frame.
 */
export const SHOW_CODE = String.raw`
  const SHOWN_CSS = ["color", "backgroundColor", "borderColor", "borderRadius", "boxShadow", "opacity", "fontSize", "letterSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "gap"];
  const MOVES_OTHERS = 6; // from fontSize on, a change pushes its neighbours by itself
  const ARRIVE = 380; // the cursor needs this long to get there
  let showing = null;

  function finishShow() {
    const s = showing;
    showing = null;
    if (!s) return;
    clearInterval(s.timer);
    s.typed.forEach((t) => { if (t.node.data === t.now) t.node.data = t.next; });
    s.moves.forEach((m) => { try { m.finish(); } catch (e) {} });
  }

  function inView(r) { return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; }
  function clipped(r) {
    const x = Math.min(innerWidth - 4, Math.max(0, r.left)), y = Math.min(innerHeight - 4, Math.max(0, r.top));
    return { x: x, y: y, width: Math.max(4, Math.min(innerWidth, r.right) - x), height: Math.max(4, Math.min(innerHeight, r.bottom) - y) };
  }

  function lookAround() {
    const known = new Set(), styles = new Map(), texts = new Map();
    const note = (el) => {
      if (styles.size >= 300) return;
      const r = el.getBoundingClientRect();
      if (!inView(r)) return;
      const cs = getComputedStyle(el);
      styles.set(el, { rect: r, css: SHOWN_CSS.map((k) => cs[k]) });
    };
    note(document.body);
    document.body.querySelectorAll("*").forEach((el) => {
      known.add(el);
      if (!isChrome(el) && !/^(script|style|template)$/i.test(el.tagName)) note(el);
    });
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode() && texts.size < 3000) texts.set(walk.currentNode, walk.currentNode.data);
    return { known: known, styles: styles, texts: texts };
  }

  /** Text of one node, on its way from old to next: the part that differs is removed, then typed. */
  function typing(node, old) {
    const next = node.data;
    let a = 0, b = 0;
    while (a < old.length && a < next.length && old[a] === next[a]) a++;
    while (b < old.length - a && b < next.length - a && old[old.length - 1 - b] === next[next.length - 1 - b]) b++;
    const cut = old.length - a - b, all = cut + next.length - a - b;
    return {
      node: node, next: next, now: old, count: all,
      at: (t) => {
        const k = Math.round(t * all);
        if (t >= 1) return next;
        return k < cut ? old.slice(0, old.length - b - k) + old.slice(old.length - b) : next.slice(0, a + k - cut) + next.slice(next.length - b);
      },
    };
  }

  /** Run change() and show what it did. "by" is handed back so the studio can move the right cursor. */
  function showChange(change, by) {
    finishShow();
    if (!by || !document.body || document.hidden) return change();
    const before = lookAround();
    change();

    const sites = [], restyled = new Map(), typed = [], added = [];
    let pushes = false;
    before.styles.forEach((was, el) => {
      if (!el.isConnected) return;
      const cs = getComputedStyle(el), from = {}, to = {};
      let any = false;
      SHOWN_CSS.forEach((k, i) => {
        if (was.css[i] === cs[k]) return;
        any = true;
        from[k] = was.css[i]; to[k] = cs[k];
        if (i >= MOVES_OTHERS) pushes = true;
      });
      if (any) restyled.set(el, [from, to]);
    });
    before.texts.forEach((old, node) => {
      if (!node.isConnected || node.data === old || !node.parentElement || /^(script|style)$/i.test(node.parentElement.tagName)) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (!inView(r)) return;
      const t = typing(node, old);
      if (t.count > 600) return;
      typed.push(t);
      sites.push({ rect: clipped(r), text: t });
    });
    document.body.querySelectorAll("*").forEach((el) => {
      if (before.known.has(el) || isChrome(el) || !(before.known.has(el.parentElement) || el.parentElement === document.body)) return;
      const r = el.getBoundingClientRect();
      if (!inView(r) || added.length >= 40) return;
      added.push(el);
      sites.push({ rect: clipped(r), el: el });
    });
    restyled.forEach((_, el) => {
      const up = el.parentElement && restyled.has(el.parentElement);
      if (!up) sites.push({ rect: clipped(el.getBoundingClientRect()), el: el });
    });
    if (!sites.length) return;

    sites.sort((p, q) => p.rect.y - q.rect.y || p.rect.x - q.rect.x);
    // A few stops for the cursor; the rest changes along with the stop before it.
    const stops = sites.length <= 5 ? sites : sites.filter((s, i) => i % Math.ceil(sites.length / 5) === 0);
    let at = ARRIVE;
    stops.forEach((s) => { s.at = at; s.ms = s.text ? Math.min(800, Math.max(240, s.text.count * 24)) : 360; at += s.ms + 260; });
    const squeeze = Math.min(1, 2600 / at);
    stops.forEach((s) => { s.at = Math.round(ARRIVE + (s.at - ARRIVE) * squeeze); s.ms = Math.round(s.ms * squeeze); });
    let stop = stops[0];
    const when = new Map();
    sites.forEach((s) => { if (s.at !== undefined) stop = s; else { s.at = stop.at; s.ms = Math.min(400, stop.ms); } if (s.el) when.set(s.el, s); if (s.text) { s.text.from = s.at; s.text.ms = s.ms; } });
    const timeOf = (el) => { for (let n = el; n; n = n.parentElement) if (when.has(n)) return when.get(n).at; return stops[0].at; };

    const moves = [];
    const play = (el, frames, delay, ms) => { try { moves.push(el.animate(frames, { duration: ms, delay: delay, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" })); } catch (e) {} };
    restyled.forEach((f, el) => play(el, f, timeOf(el), 420));
    added.forEach((el, i) => play(el, [{ opacity: 0, translate: "0 10px" }, {}], timeOf(el) + Math.min(i, 8) * 40, 420));
    if (!pushes && !typed.length) {
      // What was there before slides to its new place instead of jumping.
      const shift = new Map();
      before.styles.forEach((was, el) => {
        if (!el.isConnected || restyled.has(el)) return;
        const r = el.getBoundingClientRect();
        shift.set(el, [was.rect.left - r.left, was.rect.top - r.top]);
      });
      shift.forEach((d, el) => {
        const up = shift.get(el.parentElement) || [0, 0], x = d[0] - up[0], y = d[1] - up[1];
        if (Math.abs(x) + Math.abs(y) > 1) play(el, [{ translate: x + "px " + y + "px" }, {}], stops[0].at, 420);
      });
    }
    typed.forEach((t) => { t.node.data = t.now; });
    const began = performance.now(), end = Math.max.apply(null, sites.map((s) => s.at + s.ms));
    const step = () => {
      const now = performance.now() - began;
      typed.forEach((t) => {
        if (t.node.data !== t.now) return; // changed by someone else meanwhile
        const text = now < t.from ? t.now : t.at((now - t.from) / t.ms);
        if (text !== t.now) t.node.data = t.now = text;
      });
      if (now > end + 900) finishShow();
    };
    showing = { typed: typed, moves: moves, timer: setInterval(step, 24) };
    send({ type: "shown", by: by, sites: stops.map((s) => Object.assign({ at: s.at, ms: s.ms, typed: !!s.text }, s.rect)) });
  }

  /** The element a piece of source stands for: by id, by its text, by a style rule, by class. */
  function locate(hint) {
    const seen = (el) => (el && el !== document.body && !isChrome(el) && inView(el.getBoundingClientRect()) ? el : null);
    const query = (css) => { try { return Array.from(document.body.querySelectorAll(css)).find(seen) || null; } catch (e) { return null; } };
    const all = (re, n) => Array.from(hint.matchAll(re)).slice(0, 12).map((m) => m[n]);
    const flat = (s) => s.replace(/\s+/g, " ").trim();
    const attrs = Array.from(hint.matchAll(/\b(id|data-[\w-]+)=["']([^"'<>]+)["']/g)).slice(0, 12);
    for (const m of attrs) { const el = query("[" + m[1] + "=" + JSON.stringify(m[2]) + "]"); if (el) return el; }
    const runs = all(/(?:^|>)([^<>{}]{2,})(?=<|$)/g, 1).concat(all(/(["'])((?:(?!\1)[^<>{}\\]){3,}?)\1/g, 2))
      .map(flat).filter((s) => /[\p{L}\p{N}]/u.test(s)).sort((a, b) => b.length - a.length);
    if (runs.length) {
      const nodes = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode() && nodes.length < 4000) { const s = flat(walk.currentNode.data).toLowerCase(); if (s) nodes.push([s, walk.currentNode]); }
      for (const run of runs) {
        const want = run.toLowerCase();
        const hit = nodes.find((n) => n[0].indexOf(want) !== -1 && seen(n[1].parentElement));
        if (hit) return hit[1].parentElement;
      }
    }
    for (const css of all(/([.#][\w-]+)[^{}<>;]*\{/g, 1)) { const el = query(css); if (el) return el; }
    for (const names of all(/class(?:Name)?=["']([^"']+)["']/g, 1)) {
      const el = query(names.trim().split(/\s+/).map((c) => "." + CSS.escape(c)).join(""));
      if (el) return el;
    }
    return null;
  }
`;
