// Note tabs (Google-Docs-style sidebar tabs with sub-tabs).
//
// No schema change: all tabs live inside the existing `Note.body` string. A
// tabbed body is a sequence of sections, each introduced by an HTML comment
// marker carrying the tab's metadata:
//
//   <!--cnsl-tab:{"id":"a1","title":"Intro"}--><p>…</p>
//   <!--cnsl-tab:{"id":"b2","title":"Details","parent":"a1"}--><p>…</p>
//
// HTML comments are ignored by every renderer, so the sync layer, the public
// page, excerpts and exports keep working unchanged (they just see all tabs'
// content concatenated). A body without markers is a single implicit tab, so
// every existing note is valid as-is and is only rewritten once tabs are used.

export interface NoteTab {
  id: string;
  title: string;
  parentId?: string;
  body: string; // HTML (or legacy Markdown for an untouched single-tab note)
}

const MARKER = /<!--cnsl-tab:(\{[^]*?\})-->/g;

export const MAIN_TAB_ID = "main";

export function newTabId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function parseTabs(body: string): NoteTab[] {
  const src = body ?? "";
  const matches = [...src.matchAll(MARKER)];
  if (matches.length === 0) {
    return [{ id: MAIN_TAB_ID, title: "Main", body: src }];
  }
  const tabs: NoteTab[] = [];
  // Content before the first marker (only possible if a body was hand-edited)
  // is kept as an implicit first tab rather than dropped.
  const lead = src.slice(0, matches[0].index ?? 0);
  if (lead.trim()) tabs.push({ id: MAIN_TAB_ID, title: "Main", body: lead });
  matches.forEach((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? src.length) : src.length;
    let meta: { id?: string; title?: string; parent?: string } = {};
    try {
      meta = JSON.parse(m[1]);
    } catch {
      /* corrupt marker: fall back to defaults below */
    }
    tabs.push({
      id: meta.id || newTabId(),
      title: meta.title ?? "Untitled",
      parentId: meta.parent || undefined,
      body: src.slice(start, end),
    });
  });
  // Drop parent links that point nowhere so the tree never has orphans.
  const ids = new Set(tabs.map((t) => t.id));
  return tabs.map((t) => (t.parentId && !ids.has(t.parentId) ? { ...t, parentId: undefined } : t));
}

export function serializeTabs(tabs: NoteTab[]): string {
  // A single, untitled-by-the-user main tab round-trips as a plain body.
  if (tabs.length === 1 && tabs[0].id === MAIN_TAB_ID && tabs[0].title === "Main" && !tabs[0].parentId) {
    return tabs[0].body;
  }
  return tabs
    .map((t) => {
      const meta: { id: string; title: string; parent?: string } = { id: t.id, title: t.title };
      if (t.parentId) meta.parent = t.parentId;
      // "--" can't appear inside an HTML comment; escape defensively.
      const json = JSON.stringify(meta).replace(/--/g, "-\\u002d");
      return `<!--cnsl-tab:${json}-->${t.body}`;
    })
    .join("");
}

// Tabs in display order: depth-first, children directly under their parent.
export function orderedTabs(tabs: NoteTab[]): { tab: NoteTab; depth: number }[] {
  const out: { tab: NoteTab; depth: number }[] = [];
  const walk = (parentId: string | undefined, depth: number) => {
    for (const t of tabs) {
      if ((t.parentId ?? undefined) === parentId) {
        out.push({ tab: t, depth });
        walk(t.id, depth + 1);
      }
    }
  };
  walk(undefined, 0);
  return out;
}

export function descendantIds(tabs: NoteTab[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of tabs) {
      if (t.parentId && out.has(t.parentId) && !out.has(t.id)) {
        out.add(t.id);
        grew = true;
      }
    }
  }
  return out;
}

export function addTab(tabs: NoteTab[], parentId?: string): { tabs: NoteTab[]; id: string } {
  const id = newTabId();
  const tab: NoteTab = { id, title: "New tab", parentId, body: "" };
  if (!parentId) return { tabs: [...tabs, tab], id };
  // Insert after the parent's last descendant to keep sibling order stable.
  const family = descendantIds(tabs, parentId);
  let last = tabs.findIndex((t) => t.id === parentId);
  tabs.forEach((t, i) => {
    if (family.has(t.id)) last = Math.max(last, i);
  });
  const next = [...tabs];
  next.splice(last + 1, 0, tab);
  return { tabs: next, id };
}

export function renameTab(tabs: NoteTab[], id: string, title: string): NoteTab[] {
  return tabs.map((t) => (t.id === id ? { ...t, title } : t));
}

export function setTabBody(tabs: NoteTab[], id: string, body: string): NoteTab[] {
  return tabs.map((t) => (t.id === id ? { ...t, body } : t));
}

// Deletes a tab and all its sub-tabs. The last remaining tab can't be deleted.
export function removeTab(tabs: NoteTab[], id: string): NoteTab[] {
  const doomed = descendantIds(tabs, id);
  const rest = tabs.filter((t) => !doomed.has(t.id));
  return rest.length === 0 ? tabs : rest;
}

// Move a tab (with its sub-tabs) one step among its siblings.
export function moveTab(tabs: NoteTab[], id: string, dir: -1 | 1): NoteTab[] {
  const me = tabs.find((t) => t.id === id);
  if (!me) return tabs;
  const sibs = tabs.filter((t) => (t.parentId ?? undefined) === (me.parentId ?? undefined));
  const i = sibs.findIndex((t) => t.id === id);
  const other = sibs[i + dir];
  if (!other) return tabs;
  const mine = descendantIds(tabs, id);
  const theirs = descendantIds(tabs, other.id);
  const block = (set: Set<string>) => tabs.filter((t) => set.has(t.id));
  const first = dir === -1 ? mine : theirs;
  const second = dir === -1 ? theirs : mine;
  const startIdx = Math.min(...tabs.map((t, idx) => (mine.has(t.id) || theirs.has(t.id) ? idx : Infinity)));
  const others = tabs.filter((t) => !mine.has(t.id) && !theirs.has(t.id));
  const merged = [...block(first), ...block(second)];
  const next = [...others];
  next.splice(startIdx, 0, ...merged);
  return next;
}

// Deep-copies a tab with all its sub-tabs (fresh ids) and places the copy right
// after the original's family. Returns the new tab list and the copy's root id.
export function duplicateTab(tabs: NoteTab[], id: string): { tabs: NoteTab[]; id: string } {
  const family = tabs.filter((t) => descendantIds(tabs, id).has(t.id));
  const idMap = new Map(family.map((t) => [t.id, newTabId()]));
  const copies = family.map((t) => ({
    ...t,
    id: idMap.get(t.id)!,
    parentId: t.id === id ? t.parentId : t.parentId ? idMap.get(t.parentId) : undefined,
    title: t.id === id ? `${t.title} (copy)` : t.title,
  }));
  const lastIdx = Math.max(...family.map((t) => tabs.indexOf(t)));
  const next = [...tabs];
  next.splice(lastIdx + 1, 0, ...copies);
  return { tabs: next, id: idMap.get(id)! };
}

export type DropPosition = "before" | "after" | "inside";

// Drag & drop move: relocates `dragId` (with its sub-tabs) relative to `targetId`.
// "inside" nests it as the target's last child. Dropping onto itself or into its
// own subtree is a no-op.
export function moveTabTo(
  tabs: NoteTab[],
  dragId: string,
  targetId: string,
  pos: DropPosition
): NoteTab[] {
  if (dragId === targetId) return tabs;
  const moving = descendantIds(tabs, dragId);
  if (moving.has(targetId)) return tabs;
  const target = tabs.find((t) => t.id === targetId);
  const drag = tabs.find((t) => t.id === dragId);
  if (!target || !drag) return tabs;
  const block = tabs
    .filter((t) => moving.has(t.id))
    .map((t) => (t.id === dragId ? { ...t, parentId: pos === "inside" ? targetId : target.parentId } : t));
  const rest = tabs.filter((t) => !moving.has(t.id));
  let at: number;
  if (pos === "before") {
    at = rest.findIndex((t) => t.id === targetId);
  } else {
    const fam = descendantIds(rest, targetId);
    at = Math.max(...rest.map((t, i) => (fam.has(t.id) ? i : -1))) + 1;
  }
  rest.splice(at, 0, ...block);
  return rest;
}

// Plain-text-friendly body: markers removed (for excerpts / snippets).
export function stripTabMarkers(body: string): string {
  return (body ?? "").replace(MARKER, " ");
}
