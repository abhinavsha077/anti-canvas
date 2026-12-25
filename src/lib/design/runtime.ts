/** Runs inside the frame of a design that has logic. Plain JS in a string: no bundler reaches the frame. */
export const DESIGN_RUNTIME = String.raw`function (data) {
  var R = window.React, h = R.createElement, own = Object.prototype.hasOwnProperty;
  var decoder = document.createElement("textarea"), decoded = {};
  function decode(s) {
    if (s.indexOf("&") === -1) return s;
    if (!own.call(decoded, s)) { decoder.innerHTML = s; decoded[s] = decoder.value; }
    return decoded[s];
  }
  function lookup(path, scope) {
    path = path.trim();
    if (path === "true") return true;
    if (path === "false") return false;
    if (path === "null") return null;
    if (path === "undefined" || path === "") return undefined;
    if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
    var quoted = /^(["'])(.*)\1$/.exec(path);
    if (quoted) return quoted[2];
    return path.split(".").reduce(function (v, key) { return v == null ? undefined : v[key]; }, scope);
  }
  var WHOLE = /^\s*\{\{([^{}]*)\}\}\s*$/, HOLE = /\{\{([^{}]*)\}\}/g;
  function value(raw, scope) {
    if (raw === null) return true;
    var whole = WHOLE.exec(raw);
    if (whole) return lookup(decode(whole[1]), scope);
    return decode(raw.indexOf("{{") === -1 ? raw : raw.replace(HOLE, function (_, p) {
      var v = lookup(decode(p), scope);
      return v == null || v === false ? "" : String(v).replace(/&/g, "&amp;");
    }));
  }
  function shown(v) {
    if (v == null || typeof v === "boolean" || typeof v === "function") return null;
    if (typeof v !== "object" || R.isValidElement(v)) return v;
    return Array.isArray(v) ? v.map(shown) : String(v);
  }
  function text(raw, scope, out) {
    var at = 0;
    raw.replace(HOLE, function (all, p, i) {
      if (i > at) out.push(decode(raw.slice(at, i)));
      out.push(shown(lookup(decode(p), scope)));
      at = i + all.length;
    });
    if (at < raw.length) out.push(decode(raw.slice(at)));
  }
  var NAMES = { "class": "className", "for": "htmlFor", tabindex: "tabIndex", readonly: "readOnly", maxlength: "maxLength", colspan: "colSpan", rowspan: "rowSpan", autofocus: "autoFocus", autoplay: "autoPlay", playsinline: "playsInline", contenteditable: "contentEditable", srcset: "srcSet", novalidate: "noValidate" };
  var camel = function (s) { return s.replace(/-([a-z0-9])/g, function (_, c) { return c.toUpperCase(); }); };

  /** Inline styles go in as text, so "!important" and custom properties work as written. */
  function styled(css, ref) {
    return function (el) {
      if (el && el.__css !== css) { el.style.cssText = css; el.__css = css; }
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };
  }
  function props(attrs, scope) {
    var p = {}, css = null;
    attrs.forEach(function (a) {
      var name = own.call(NAMES, a[0].toLowerCase()) ? NAMES[a[0].toLowerCase()] : a[0];
      if (/^hint-/.test(name)) return;
      var v = value(a[1], scope);
      if (name === "style" && typeof v !== "object") css = v == null ? "" : String(v);
      else p[name] = v;
    });
    if (css !== null) p.ref = styled(css, p.ref);
    // A typed-in value without a handler is a starting value, as in plain HTML.
    if (own.call(p, "value") && !p.onChange && !p.onInput) { p.defaultValue = p.value; delete p.value; }
    if (own.call(p, "checked") && !p.onChange && !p.onClick) { p.defaultChecked = p.checked; delete p.checked; }
    return p;
  }
  function find(attrs, name) {
    for (var i = 0; i < attrs.length; i++) if (attrs[i][0].toLowerCase() === name) return attrs[i][1];
    return undefined;
  }
  function missing(label, size) {
    var wh = String(size || "").split(",");
    return h("div", { style: { width: wh[0] || "100%", height: wh[1] || 48, boxSizing: "border-box", border: "1px dashed #b42318", color: "#b42318", font: "12px system-ui", padding: 8 } }, label);
  }

  /** "path" is set only for markup of the board itself; hand edits use it to find the source. */
  function nodes(list, scope, path) {
    var out = [], n = -1;
    list.forEach(function (node) {
      if (typeof node === "string") return text(node, scope, out);
      n++;
      out.push(element(node, scope, path === null ? null : path.concat(n)));
    });
    return out;
  }
  function group(children) { return h.apply(null, [R.Fragment, null].concat(children)); }
  function element(node, scope, path) {
    var tag = node[0].toLowerCase(), attrs = node[1], kids = node[2];
    if (tag === "sc-if") return value(find(attrs, "value") || "", scope) ? group(nodes(kids, scope, path)) : null;
    if (tag === "sc-for") {
      var list = value(find(attrs, "list") || "", scope), as = find(attrs, "as") || "item";
      if (!Array.isArray(list)) return null;
      return h.apply(null, [R.Fragment, null].concat(list.map(function (item, i) {
        var inner = Object.assign({}, scope, { $index: i });
        inner[as] = item;
        return h.apply(null, [R.Fragment, { key: i }].concat(nodes(kids, inner, path)));
      })));
    }
    if (tag === "dc-import") {
      var size = find(attrs, "hint-size");
      var C = component(node[3]);
      if (!C) return missing("Component " + node[3] + " is not on the canvas", size);
      var given = {};
      attrs.forEach(function (a) {
        if (a[0] !== "name" && !/^hint-/.test(a[0])) given[camel(a[0])] = value(a[1], scope);
      });
      return h.apply(null, [C, given].concat(nodes(kids, scope, path)));
    }
    if (tag === "x-import") return missing("Design system component " + (find(attrs, "name") || find(attrs, "component") || ""), find(attrs, "hint-size"));
    var p = props(attrs, scope);
    if (path) p["data-dc-at"] = path.join();
    if (tag === "textarea" || tag === "style" || tag === "title") {
      var inner = value(kids.join(""), scope);
      if (tag === "textarea") { if (inner && !own.call(p, "value")) p.defaultValue = inner; }
      else p.dangerouslySetInnerHTML = { __html: inner };
      return h(node[0], p);
    }
    return h.apply(null, [node[0], p].concat(p.dangerouslySetInnerHTML || !kids.length ? [] : nodes(kids, scope, path)));
  }

  var DCLogic = class extends R.Component {
    renderVals() { return {}; }
    render() {
      var part = this.constructor.__part;
      return group(nodes(part.tree, Object.assign({}, this.props, this.renderVals()), part.root ? [] : null));
    }
  };
  var built = {};
  function component(path) {
    if (own.call(built, path)) return built[path];
    var part = data.parts[path];
    if (!part) return null;
    var C = new Function("DCLogic", "React", part.logic + "\n;return typeof Component === 'function' ? Component : null;")(DCLogic, R);
    if (!C || !(C.prototype instanceof DCLogic)) C = class extends DCLogic {};
    C.__part = { tree: part.tree, root: path === data.root };
    return (built[path] = C);
  }

  var Root = component(data.root), current = data.props;
  var root = window.ReactDOM.createRoot(document.getElementById("dc-root"));
  function draw() { root.render(h(Root, current)); }
  window.addEventListener("atelier:tweaks", function (e) {
    var next = {};
    Object.keys(e.detail || {}).forEach(function (k) {
      if (own.call(data.defaults, k) && e.detail[k] !== data.defaults[k]) next[k] = e.detail[k];
    });
    current = next;
    draw();
  });
  draw();
}`;
