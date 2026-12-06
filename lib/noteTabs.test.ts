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
