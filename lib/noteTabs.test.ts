import { describe, it, expect } from "vitest";
import { parseTabs, serializeTabs, addTab, removeTab, moveTab, orderedTabs, setTabBody, renameTab } from "./noteTabs";

describe("noteTabs", () => {
  it("treats a plain body as a single tab and round-trips it unchanged", () => {
    const t = parseTabs("<p>hi</p>");
    expect(t).toHaveLength(1);
    expect(serializeTabs(t)).toBe("<p>hi</p>");
  });
  it("round-trips multiple tabs with sub-tabs", () => {
    let t = parseTabs("<p>a</p>");
    const r = addTab(t); t = r.tabs;
    const c = addTab(t, r.id); t = c.tabs;
    t = setTabBody(t, r.id, "<p>b</p>");
    t = renameTab(t, c.id, "Child");
    const back = parseTabs(serializeTabs(t));
    expect(back.map((x) => x.title)).toEqual(["Main", "New tab", "Child"]);
    expect(back[2].parentId).toBe(r.id);
    expect(back[1].body).toBe("<p>b</p>");
  });
  it("removes a tab with its descendants but never the last one", () => {
    let t = parseTabs("x");
    const a = addTab(t); const b = addTab(a.tabs, a.id);
    expect(removeTab(b.tabs, a.id)).toHaveLength(1);
    expect(removeTab(parseTabs("x"), "main")).toHaveLength(1);
  });
  it("moves a tab among siblings", () => {
    let t = parseTabs("x");
    const a = addTab(t); const b = addTab(a.tabs);
    const moved = moveTab(b.tabs, b.id, -1);
    expect(orderedTabs(moved).map((x) => x.tab.id)).toEqual(["main", b.id, a.id]);
  });
});

import { duplicateTab, moveTabTo, stripTabMarkers } from "./noteTabs";
describe("noteTabs drag/duplicate", () => {
  it("duplicates a tab with its sub-tabs under new ids", () => {
    let t = parseTabs("x");
    const a = addTab(t); const c = addTab(a.tabs, a.id);
    const d = duplicateTab(c.tabs, a.id);
    expect(d.tabs).toHaveLength(5);
    expect(new Set(d.tabs.map((x) => x.id)).size).toBe(5);
    const copy = d.tabs.find((x) => x.id === d.id)!;
    expect(copy.title).toBe("New tab (copy)");
    expect(d.tabs.filter((x) => x.parentId === d.id)).toHaveLength(1);
  });
  it("drags a tab before, after and inside another", () => {
    let t = parseTabs("x");
    const a = addTab(t); const b = addTab(a.tabs);
    const ids = (x: typeof t) => orderedTabs(x).map((y) => y.tab.id);
    expect(ids(moveTabTo(b.tabs, b.id, "main", "before"))).toEqual([b.id, "main", a.id]);
    expect(ids(moveTabTo(b.tabs, "main", b.id, "after"))).toEqual([a.id, b.id, "main"]);
    const nested = moveTabTo(b.tabs, b.id, a.id, "inside");
    expect(nested.find((y) => y.id === b.id)!.parentId).toBe(a.id);
    expect(moveTabTo(nested, a.id, b.id, "inside")).toBe(nested); // into own subtree: no-op
  });
  it("strips markers", () => {
    expect(stripTabMarkers('<!--cnsl-tab:{"id":"a","title":"T"}--><p>x</p>')).toBe(" <p>x</p>");
  });
});
