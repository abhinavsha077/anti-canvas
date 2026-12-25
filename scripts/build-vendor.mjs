/**
 * Bundles the packages React boards may import into public/vendor, one file each, loaded only by
 * boards that use them. React itself stays the copy the frame already has.
 * Run after upgrading one of them: node scripts/build-vendor.mjs
 */
import { build } from "esbuild";
import { stat } from "node:fs/promises";
import * as lucide from "lucide-react";

/** lucide exports every icon under three names. Keep one, plus the older names boards still use. */
const current = new Map(Object.entries(lucide.icons).map(([name, icon]) => [icon, name]));
const older = {};
for (const [name, icon] of Object.entries(lucide)) {
  const plain = name.replace(/^Lucide(?=[A-Z])|Icon$/g, "");
  if (current.has(icon) && !lucide.icons[plain]) older[plain] = current.get(icon);
}

const LIBS = {
  "lucide-react": `
    import { icons, createLucideIcon } from "lucide-react";
    const older = ${JSON.stringify(older)};
    const find = (name) => {
      const plain = name.replace(/^Lucide(?=[A-Z])|Icon$/g, "");
      return icons[name] || icons[plain] || icons[older[plain]];
    };
    // A name that does not exist still draws something, so one wrong icon does not break a board.
    export const all = new Proxy({ icons, createLucideIcon }, { get: (t, k) => (k === "__esModule" ? true : t[k] || find(String(k)) || icons.Circle) });
  `,
  recharts: 'export * from "recharts";',
  "framer-motion": 'export * from "framer-motion";',
  d3: 'export * from "d3";',
  lodash: 'import _ from "lodash"; export default _; export * from "lodash";',
};

const REACT = {
  react: "module.exports = window.React;",
  "react-dom": "module.exports = window.ReactDOM;",
  "react/jsx-runtime": `
    var R = window.React;
    function jsx(type, props, key) { return R.createElement(type, key === undefined ? props : Object.assign({ key: key }, props)); }
    module.exports = { jsx: jsx, jsxs: jsx, Fragment: R.Fragment };`,
};

const fromFrame = {
  name: "react-from-frame",
  setup(b) {
    b.onResolve({ filter: /^react(-dom)?(\/jsx-runtime)?$/ }, (a) => ({ path: a.path, namespace: "frame" }));
    b.onLoad({ filter: /.*/, namespace: "frame" }, (a) => ({ contents: REACT[a.path], loader: "js" }));
  },
};

for (const [name, contents] of Object.entries(LIBS)) {
  const outfile = `public/vendor/${name}.min.js`;
  await build({
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    minify: true,
    format: "iife",
    globalName: `__lib_${name.replace(/\W/g, "_")}`,
    target: "es2020",
    define: { "process.env.NODE_ENV": '"production"' },
    legalComments: "inline",
    plugins: [fromFrame],
    outfile,
  });
  console.log(outfile, `${Math.round((await stat(outfile)).size / 1024)} KB`);
}
