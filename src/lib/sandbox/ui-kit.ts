/**
 * Stand-ins for the shadcn/ui components Claude and ChatGPT write React with: same names, props and
 * roles, plain neutral look. A string, because it runs inside the frame; Tailwind reads its classes.
 */
export const UI_KIT = String.raw`var UI = (function () {
    var R = window.React, h = R.createElement;
    function cn() {
      var out = [];
      (function add(list) {
        Array.prototype.forEach.call(list, function (x) {
          if (!x) return;
          if (Array.isArray(x)) add(x);
          else if (typeof x === "object") Object.keys(x).forEach(function (k) { if (x[k]) out.push(k); });
          else out.push(x);
        });
      })(arguments);
      return out.join(" ");
    }
    function make(tag, classes, extra) {
      return R.forwardRef(function (p, ref) {
        return h(tag, Object.assign({}, extra, p, { ref: ref, className: cn(classes, p.className) }));
      });
    }
    /** Controlled when "value" is given, otherwise keeps its own state. */
    function useValue(value, initial, onChange) {
      var s = R.useState(initial), now = value === undefined ? s[0] : value;
      return [now, function (v) { if (value === undefined) s[1](v); if (onChange) onChange(v); }];
    }
    var LOOK = {
      "default": "bg-zinc-900 text-white hover:bg-zinc-800",
      secondary: "bg-zinc-100 text-zinc-900 hover:bg-zinc-200",
      destructive: "bg-red-600 text-white hover:bg-red-500",
      outline: "border border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-100",
      ghost: "hover:bg-zinc-100",
      link: "text-zinc-900 underline-offset-4 hover:underline"
    };
    var SIZE = { "default": "h-10 px-4 py-2", sm: "h-9 px-3", lg: "h-11 px-8", icon: "h-10 w-10" };
    var Button = R.forwardRef(function (p, ref) {
      var q = Object.assign({}, p); delete q.variant; delete q.size; delete q.asChild;
      var cls = cn("inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50", LOOK[p.variant || "default"], SIZE[p.size || "default"], p.className);
      if (p.asChild && R.isValidElement(p.children)) return R.cloneElement(p.children, { className: cn(cls, p.children.props.className) });
      return h("button", Object.assign({ type: "button" }, q, { ref: ref, className: cls }));
    });
    function Badge(p) {
      var q = Object.assign({}, p); delete q.variant;
      return h("div", Object.assign(q, { className: cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", LOOK[p.variant || "default"], p.className) }));
    }
    function Alert(p) {
      var q = Object.assign({}, p); delete q.variant;
      return h("div", Object.assign({ role: "alert" }, q, { className: cn("relative w-full rounded-lg border p-4 text-sm", p.variant === "destructive" ? "border-red-300 text-red-700" : "border-zinc-200", p.className) }));
    }
    function toggle(shape) {
      return R.forwardRef(function (p, ref) {
        var v = useValue(p.checked, p.defaultChecked || false, p.onCheckedChange), on = v[0];
        var q = Object.assign({}, p); ["checked", "defaultChecked", "onCheckedChange", "className"].forEach(function (k) { delete q[k]; });
        return h("button", Object.assign({ type: "button" }, q, {
          ref: ref, role: shape, "aria-checked": !!on, "data-state": on ? "checked" : "unchecked",
          onClick: function (e) { v[1](!on); if (p.onClick) p.onClick(e); },
          className: cn(shape === "switch"
            ? "inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors " + (on ? "bg-zinc-900" : "bg-zinc-200")
            : "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-zinc-900 " + (on ? "bg-zinc-900 text-white" : ""), p.className)
        }), shape === "switch"
          ? h("span", { className: "block h-5 w-5 rounded-full bg-white shadow transition-transform " + (on ? "translate-x-5" : "translate-x-0") })
          : on ? h("svg", { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 3 }, h("path", { d: "M5 12l5 5L20 7" })) : null);
      });
    }
    function Progress(p) {
      return h("div", { role: "progressbar", "aria-valuenow": p.value || 0, className: cn("relative h-4 w-full overflow-hidden rounded-full bg-zinc-100", p.className) },
        h("div", { className: "h-full bg-zinc-900 transition-all", style: { width: Math.min(100, Math.max(0, p.value || 0)) + "%" } }));
    }
    function Slider(p) {
      var v = useValue(p.value, p.defaultValue || [0], p.onValueChange);
      return h("input", { type: "range", min: p.min || 0, max: p.max === undefined ? 100 : p.max, step: p.step || 1, disabled: p.disabled, value: v[0][0], "aria-label": p["aria-label"], className: cn("w-full accent-zinc-900", p.className), onChange: function (e) { v[1]([Number(e.target.value)]); } });
    }
    function context() { return R.createContext({}); }
    var TabsCtx = context(), OpenCtx = context(), PickCtx = context(), FoldCtx = context(), ItemCtx = context();
    function Tabs(p) {
      var v = useValue(p.value, p.defaultValue, p.onValueChange);
      return h(TabsCtx.Provider, { value: { now: v[0], set: v[1] } }, h("div", { className: p.className }, p.children));
    }
    function TabsTrigger(p) {
      var c = R.useContext(TabsCtx), on = c.now === p.value;
      return h("button", { type: "button", role: "tab", "aria-selected": on, "data-state": on ? "active" : "inactive", disabled: p.disabled, onClick: function () { c.set(p.value); }, className: cn("inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1.5 text-sm font-medium transition-all", on ? "bg-white text-zinc-900 shadow-sm" : "", p.className) }, p.children);
    }
    function TabsContent(p) { return R.useContext(TabsCtx).now === p.value ? h("div", { role: "tabpanel", className: cn("mt-2", p.className) }, p.children) : null; }

    function Dialog(p) {
      var v = useValue(p.open, p.defaultOpen || false, p.onOpenChange);
      return h(OpenCtx.Provider, { value: { open: v[0], set: v[1] } }, p.children);
    }
    function opener(to) {
      return function (p) {
        var c = R.useContext(OpenCtx), click = function () { c.set(to(c.open)); };
        if (p.asChild && R.isValidElement(p.children)) {
          var was = p.children.props.onClick;
          return R.cloneElement(p.children, { onClick: function (e) { if (was) was(e); click(); } });
        }
        return h("button", { type: "button", onClick: click, className: p.className }, p.children);
      };
    }
    function DialogContent(p) {
      var c = R.useContext(OpenCtx);
      if (!c.open) return null;
      return h("div", { className: "fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4", onClick: function (e) { if (e.target === e.currentTarget) c.set(false); } },
        h("div", { role: "dialog", "aria-modal": true, className: cn("relative grid w-full max-w-lg gap-4 rounded-lg bg-white p-6 text-zinc-900 shadow-lg", p.className) }, p.children,
          h("button", { type: "button", "aria-label": "Close", className: "absolute right-4 top-4 opacity-70 hover:opacity-100", onClick: function () { c.set(false); } }, "\u00d7")));
    }
    function Floating(p) {
      return R.useContext(OpenCtx).open ? h("div", { className: cn("absolute z-50 mt-1 min-w-40 rounded-md border border-zinc-200 bg-white p-1 text-sm text-zinc-900 shadow-md", p.className) }, p.children) : null;
    }
    function Popup(p) { return h(Dialog, p, h("div", { className: "relative inline-block" }, p.children)); }
    function MenuItem(p) {
      var c = R.useContext(OpenCtx);
      return h("button", { type: "button", className: cn("flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-zinc-100", p.className), onClick: function (e) { if (p.onClick) p.onClick(e); if (p.onSelect) p.onSelect(e); c.set(false); } }, p.children);
    }

    function textOf(n) { return typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : n && n.props ? textOf(n.props.children) : ""; }
    /** A native select: the options are read from the children. */
    function Select(p) {
      var v = useValue(p.value, p.defaultValue || "", p.onValueChange), items = [], look = {};
      (function scan(n) {
        R.Children.forEach(n, function (c) {
          if (!R.isValidElement(c)) return;
          if (c.type === SelectItem) return void items.push(h("option", { key: c.props.value, value: c.props.value, disabled: c.props.disabled }, textOf(c.props.children)));
          if (c.type === SelectTrigger) look = c.props;
          if (c.type === SelectValue) look = Object.assign({ placeholder: c.props.placeholder }, look);
          scan(c.props.children);
        });
      })(p.children);
      return h("select", { id: look.id, "aria-label": look["aria-label"], value: v[0], disabled: p.disabled, onChange: function (e) { v[1](e.target.value); }, className: cn("h-10 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm", look.className) },
        look.placeholder ? h("option", { value: "", disabled: true }, look.placeholder) : null, items);
    }
    function SelectItem() { return null; }
    function SelectTrigger() { return null; }
    function SelectValue() { return null; }
    function RadioGroup(p) {
      var v = useValue(p.value, p.defaultValue, p.onValueChange), name = R.useId();
      return h(PickCtx.Provider, { value: { now: v[0], set: v[1], name: p.name || name } }, h("div", { role: "radiogroup", className: cn("grid gap-2", p.className) }, p.children));
    }
    function RadioGroupItem(p) {
      var c = R.useContext(PickCtx);
      return h("input", { type: "radio", id: p.id, name: c.name, value: p.value, checked: c.now === p.value, onChange: function () { c.set(p.value); }, className: cn("h-4 w-4 accent-zinc-900", p.className) });
    }
    function Accordion(p) {
      var many = p.type === "multiple", v = useValue(p.value, p.defaultValue || (many ? [] : ""), p.onValueChange);
      var has = function (x) { return many ? v[0].indexOf(x) !== -1 : v[0] === x; };
      return h(FoldCtx.Provider, { value: { has: has, flip: function (x) { v[1](many ? (has(x) ? v[0].filter(function (y) { return y !== x; }) : v[0].concat(x)) : has(x) ? "" : x); } } }, h("div", { className: p.className }, p.children));
    }
    function AccordionItem(p) { return h(ItemCtx.Provider, { value: p.value }, h("div", { className: cn("border-b border-zinc-200", p.className) }, p.children)); }
    function AccordionTrigger(p) {
      var c = R.useContext(FoldCtx), id = R.useContext(ItemCtx);
      return h("button", { type: "button", "aria-expanded": c.has(id), onClick: function () { c.flip(id); }, className: cn("flex w-full items-center justify-between py-4 text-left font-medium hover:underline", p.className) }, p.children, h("span", { "aria-hidden": true }, c.has(id) ? "\u2212" : "+"));
    }
    function AccordionContent(p) { return R.useContext(FoldCtx).has(R.useContext(ItemCtx)) ? h("div", { className: cn("pb-4 text-sm", p.className) }, p.children) : null; }
    function Avatar(p) { return h("span", { className: cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", p.className) }, p.children); }
    function AvatarImage(p) {
      var s = R.useState(false);
      return p.src && !s[0] ? h("img", { src: p.src, alt: p.alt || "", onError: function () { s[1](true); }, className: cn("absolute inset-0 z-10 h-full w-full object-cover", p.className) }) : null;
    }
    function Separator(p) { return h("div", { role: "separator", className: cn("shrink-0 bg-zinc-200", p.orientation === "vertical" ? "h-full w-px" : "h-px w-full", p.className) }); }
    function Tooltip(p) { return h(R.Fragment, null, p.children); }

    var kit = {
      cn: cn, Button: Button, Badge: Badge, Alert: Alert, Progress: Progress, Slider: Slider, Separator: Separator,
      Card: make("div", "rounded-lg border border-zinc-200 bg-white text-zinc-950 shadow-sm"),
      CardHeader: make("div", "flex flex-col space-y-1.5 p-6"),
      CardTitle: make("h3", "text-2xl font-semibold leading-none tracking-tight"),
      CardDescription: make("p", "text-sm text-zinc-500"),
      CardContent: make("div", "p-6 pt-0"),
      CardFooter: make("div", "flex items-center p-6 pt-0"),
      Input: make("input", "flex h-10 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm placeholder:text-zinc-500 disabled:opacity-50"),
      Textarea: make("textarea", "flex min-h-20 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm placeholder:text-zinc-500"),
      Label: make("label", "text-sm font-medium leading-none"),
      Skeleton: make("div", "animate-pulse rounded-md bg-zinc-100"),
      ScrollArea: make("div", "relative overflow-auto"),
      AlertTitle: make("h5", "mb-1 font-medium leading-none tracking-tight"), AlertDescription: make("div", "text-sm"),
      Switch: toggle("switch"), Checkbox: toggle("checkbox"),
      Tabs: Tabs, TabsList: make("div", "inline-flex h-10 items-center justify-center rounded-md bg-zinc-100 p-1 text-zinc-500", { role: "tablist" }), TabsTrigger: TabsTrigger, TabsContent: TabsContent,
      Dialog: Dialog, DialogTrigger: opener(function () { return true; }), DialogClose: opener(function () { return false; }), DialogContent: DialogContent,
      DialogHeader: make("div", "flex flex-col space-y-1.5"), DialogFooter: make("div", "flex justify-end gap-2"),
      DialogTitle: make("h2", "text-lg font-semibold leading-none"), DialogDescription: make("p", "text-sm text-zinc-500"),
      Popover: Popup, PopoverTrigger: opener(function (o) { return !o; }), PopoverContent: Floating,
      DropdownMenu: Popup, DropdownMenuTrigger: opener(function (o) { return !o; }), DropdownMenuContent: Floating, DropdownMenuItem: MenuItem,
      DropdownMenuLabel: make("div", "px-2 py-1.5 font-semibold"), DropdownMenuSeparator: make("div", "my-1 h-px bg-zinc-100"),
      Select: Select, SelectTrigger: SelectTrigger, SelectValue: SelectValue, SelectContent: Tooltip, SelectGroup: Tooltip, SelectLabel: SelectValue, SelectItem: SelectItem,
      RadioGroup: RadioGroup, RadioGroupItem: RadioGroupItem,
      Accordion: Accordion, AccordionItem: AccordionItem, AccordionTrigger: AccordionTrigger, AccordionContent: AccordionContent,
      Avatar: Avatar, AvatarImage: AvatarImage, AvatarFallback: make("span", "flex h-full w-full items-center justify-center rounded-full bg-zinc-100"),
      Table: make("table", "w-full caption-bottom text-sm"), TableHeader: make("thead", ""), TableBody: make("tbody", ""), TableFooter: make("tfoot", "border-t font-medium"),
      TableRow: make("tr", "border-b border-zinc-200"), TableHead: make("th", "h-12 px-4 text-left align-middle font-medium text-zinc-500"), TableCell: make("td", "p-4 align-middle"), TableCaption: make("caption", "mt-4 text-sm text-zinc-500"),
      Tooltip: Tooltip, TooltipProvider: Tooltip, TooltipTrigger: Tooltip, TooltipContent: function () { return null; }
    };
    kit.Sheet = kit.AlertDialog = Dialog;
    ["Trigger", "Content", "Header", "Footer", "Title", "Description"].forEach(function (x) { kit["Sheet" + x] = kit["AlertDialog" + x] = kit["Dialog" + x]; });
    kit.AlertDialogAction = kit.AlertDialogCancel = kit.DialogClose;
    kit.__esModule = true;
    return kit;
  })();`;
