import { describe, expect, it } from "vitest";
import { applyEdits, changedLines, editElided, elide, unelide } from "@/lib/edits";

const IMG = `data:image/png;base64,${"A".repeat(4000)}`;

describe("find and replace edits", () => {
  it("changes only the matched text and reports its lines", () => {
    const r = applyEdits("<h1>One</h1>\n<p>Two</p>\n<p>Three</p>", [{ find: "Two", replace: "Zwei" }]);
    expect(r.source).toBe("<h1>One</h1>\n<p>Zwei</p>\n<p>Three</p>");
    expect(r.ranges).toEqual([{ start: 2, end: 2 }]);
    expect(r.errors).toEqual([]);
  });

  it("keeps $ patterns literal", () => {
    expect(applyEdits("price", [{ find: "price", replace: "$19 $& $1 $'" }]).source).toBe("$19 $& $1 $'");
  });

  it("refuses an ambiguous or missing match instead of guessing", () => {
    const r = applyEdits("a a", [
      { find: "a", replace: "b" },
      { find: "zzz", replace: "b" },
    ]);
    expect(r.source).toBe("a a");
    expect(r.errors).toHaveLength(2);
    expect(applyEdits("a a", [{ find: "a", replace: "b", all: true }]).source).toBe("b b");
  });

  it("finds the lines that differ", () => {
    expect(changedLines("a\nb\nc", "a\nX\nY\nc")).toEqual({ start: 2, end: 3 });
    expect(changedLines("a", "a")).toBeNull();
  });
});

describe("embedded images", () => {
  const src = `<img src="${IMG}">\n<p>Hi</p>`;
  it("are swapped for short markers and restored exactly", () => {
    const short = elide(src);
    expect(short.length).toBeLessThan(120);
    expect(unelide(short, src)).toBe(src);
  });
  it("survive an edit made against the short text", () => {
    const marker = /src="([^"]+)"/.exec(elide(src))![0];
    const r = editElided(src, [{ find: marker, replace: `${marker} alt="Logo"` }]);
    expect(r.source).toBe(`<img src="${IMG}" alt="Logo">\n<p>Hi</p>`);
  });
});
