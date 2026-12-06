"use client";

import { useEffect, useRef, useState } from "react";
import { useIsMobile } from "@/lib/useIsMobile";
import type { Editor } from "@tiptap/react";
import type { MarkdownStorage } from "tiptap-markdown";
import {
  Link as LinkGlyph,
  Image as ImageGlyph,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "lucide-react";
import { copyText, downloadFile } from "@/lib/export";
import { htmlToRtf } from "@/lib/rtf";
import { isImageFile, uploadNoteImage } from "@/lib/noteImage";
import { DOMParser as PMDOMParser } from "@tiptap/pm/model";

// One tab of the note, in display order, for whole-note export.
export interface ExportTab {
  title: string;
  depth: number;
  body: string;
}

const escapeHtml = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Formatting toolbar for the NotePad editor (Phase A).
// - Inline marks: B / I / U / S + Link
// - "aA" button opens a type-style menu (Title…Monospaced)
// - text alignment (left / center / right)
// Hover state = lime, active state = bright beige (driven by CSS classes in
// globals.css: .cnsl-tb-btn / .is-active, .cnsl-tstyle / .is-active).

// Caption + Monospaced are editor-only (no native markdown round-trip): Caption
// is a class-tagged paragraph (lost on reload), Monospaced maps to the inline
// `code` mark (round-trips as `…`). See plan Phase A.

type StyleItem = {
  label: string;
  isActive: (e: Editor) => boolean;
  run: (e: Editor) => void;
  className?: string; // preview styling for the menu row
};

const TYPE_STYLES: StyleItem[] = [
  {
    label: "Title",
    className: "ts-title",
    isActive: (e) => e.isActive("heading", { level: 1 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    label: "Heading",
    className: "ts-heading",
    isActive: (e) => e.isActive("heading", { level: 2 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: "Subheading",
    className: "ts-subheading",
    isActive: (e) => e.isActive("heading", { level: 3 }),
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    label: "Paragraph",
    className: "ts-paragraph",
    isActive: (e) =>
      e.isActive("paragraph") &&
      e.getAttributes("paragraph").class !== "cnsl-caption" &&
      !e.isActive("bulletList") &&
      !e.isActive("orderedList"),
    run: (e) =>
      e
        .chain()
        .focus()
        .setParagraph()
        .updateAttributes("paragraph", { class: null })
        .run(),
  },
  {
    label: "Bulleted List",
    className: "ts-bulleted",
    isActive: (e) => e.isActive("bulletList"),
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    label: "Numbered List",
    className: "ts-numbered",
    isActive: (e) => e.isActive("orderedList"),
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    label: "Caption",
    className: "ts-caption",
    // editor-only: toggle a class on the current paragraph node
    isActive: (e) => e.getAttributes("paragraph").class === "cnsl-caption",
    run: (e) => {
      const isCap = e.getAttributes("paragraph").class === "cnsl-caption";
      e.chain()
        .focus()
        .setParagraph()
        .updateAttributes("paragraph", { class: isCap ? null : "cnsl-caption" })
        .run();
    },
  },
  {
    label: "Monospaced",
    className: "ts-mono",
    isActive: (e) => e.isActive("code"),
    run: (e) => e.chain().focus().toggleCode().run(),
  },
];

export default function NoteToolbar({
  editor,
  title,
  exportTabs,
}: {
  editor: Editor | null;
  title?: string;
  // All tabs of the note. With more than one, exports cover the whole note
  // (tab titles become headings) instead of only the open tab.
  exportTabs?: ExportTab[];
}) {
  const isMobile = useIsMobile();
  const [styleOpen, setStyleOpen] = useState(false);
  const [, force] = useState(0);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // Hooks must stay above the `if (!editor) return null` below.
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  // Re-render on selection/transaction so active states stay in sync.
  useEffect(() => {
    if (!editor) return;
    const update = () => force((n) => n + 1);
    editor.on("selectionUpdate", update);
    editor.on("transaction", update);
    return () => {
      editor.off("selectionUpdate", update);
      editor.off("transaction", update);
    };
  }, [editor]);

  // Close the type menu on outside click.
  useEffect(() => {
    if (!styleOpen) return;
    const onDown = (ev: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(ev.target as Node)) {
        setStyleOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [styleOpen]);

  if (!editor) return null;

  const setLink = () => {
    if (editor.isActive("link")) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    const prev = (editor.getAttributes("link").href as string) || "";
    const url = window.prompt("Link URL", prev);
    if (url === null) return; // cancelled
    if (url === "") {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  // Insert an image by URL (the image lives elsewhere — no upload). Optional alt
  // text for accessibility / the published page.
  const canUpload = process.env.NEXT_PUBLIC_DEMO !== "true"; // the static demo has no backend
  const onPickFile = async (file: File | undefined) => {
    if (!file || !isImageFile(file)) return;
    setUploading(true);
    try {
      const src = await uploadNoteImage(file);
      editor.chain().focus().setImage({ src, alt: file.name.replace(/\.[^.]+$/, "") }).run();
    } catch (e) {
      window.alert(`Image upload failed: ${e instanceof Error ? e.message : "unknown error"}`);
    } finally {
      setUploading(false);
    }
  };
  // Click = upload from disk (converted to WebP); Shift+click = by URL.
  const onImageClick = (e: React.MouseEvent) => {
    if (canUpload && !e.shiftKey) fileRef.current?.click();
    else insertImage();
  };
  const insertImage = () => {
    const url = window.prompt("Image URL (https://…)");
    if (url === null) return; // cancelled
    const src = url.trim();
    if (!src) return;
    const alt = window.prompt("Alt text (optional, for accessibility)") ?? "";
    editor.chain().focus().setImage({ src, alt: alt.trim() || undefined }).run();
  };

  // ── Exports (Copy MD · Save MD · Save RTF) ──
  const mdStorage = () =>
    editor.storage as unknown as {
      markdown: MarkdownStorage & {
        parser: { parse: (c: string) => string };
        serializer: { serialize: (doc: unknown) => string };
      };
    };
  const multi = !!exportTabs && exportTabs.length > 1;
  // Tab body (HTML or legacy Markdown) → HTML, the same way the editor loads it.
  const tabHtml = (body: string) => mdStorage().markdown.parser.parse(body);
  // Whole-note Markdown: each tab title as a heading (# per depth level), then its body.
  const getMarkdown = () => {
    if (!multi) return mdStorage().markdown.getMarkdown();
    const { markdown } = mdStorage();
    return exportTabs!
      .map((t) => {
        const dom = new window.DOMParser().parseFromString(`<body>${tabHtml(t.body)}</body>`, "text/html").body;
        const doc = PMDOMParser.fromSchema(editor.schema).parse(dom);
        const heading = `${"#".repeat(Math.min(t.depth + 1, 6))} ${t.title || "Untitled"}`;
        return `${heading}\n\n${markdown.serializer.serialize(doc)}`;
      })
      .join("\n\n");
  };
  const getExportHtml = () =>
    multi
      ? exportTabs!
          .map((t) => `<h${Math.min(t.depth + 1, 6)}>${escapeHtml(t.title || "Untitled")}</h${Math.min(t.depth + 1, 6)}>${tabHtml(t.body)}`)
          .join("")
      : editor.getHTML();
  const baseName = () =>
    (title || "").trim().replace(/[^a-z0-9\-]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 60) ||
    "note";
  const copyMD = () => {
    copyText(getMarkdown());
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  // "Save MD" hidden per user — restore this with its button to re-enable.
  // const saveMD = () => downloadFile(`${baseName()}.md`, getMarkdown(), "text/markdown");
  const saveRTF = () =>
    downloadFile(`${baseName()}.rtf`, htmlToRtf(getExportHtml()), "application/rtf");

  const activeStyle = TYPE_STYLES.find((s) => s.isActive(editor));

  return (
    <div className="cnsl-toolbar">
      {/* aA — type-style menu: hidden on mobile */}
      {!isMobile && (
        <>
          <div ref={menuRef} style={{ position: "relative" }}>
            <button
              type="button"
              className={`cnsl-tb-btn cnsl-tb-aa${styleOpen ? " is-active" : ""}`}
              onClick={() => setStyleOpen((o) => !o)}
              title="Text style"
            >
              aA
            </button>
            {styleOpen && (
              <div className="cnsl-style-menu" role="menu">
                {TYPE_STYLES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    role="menuitem"
                    className={`cnsl-tstyle ${s.className ?? ""}${
                      s.isActive(editor) ? " is-active" : ""
                    }`}
                    onClick={() => {
                      s.run(editor);
                      setStyleOpen(false);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="cnsl-tb-sep" aria-hidden />
        </>
      )}

      {/* Inline marks */}
      <button
        type="button"
        className={`cnsl-tb-btn${editor.isActive("bold") ? " is-active" : ""}`}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="Bold"
        style={{ fontWeight: 700 }}
      >
        B
      </button>
      <button
        type="button"
        className={`cnsl-tb-btn${editor.isActive("italic") ? " is-active" : ""}`}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="Italic"
        style={{ fontStyle: "italic" }}
      >
        I
      </button>
      <button
        type="button"
        className={`cnsl-tb-btn${editor.isActive("underline") ? " is-active" : ""}`}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        title="Underline"
        style={{ textDecoration: "underline" }}
      >
        U
      </button>
      <button
        type="button"
        className={`cnsl-tb-btn${editor.isActive("strike") ? " is-active" : ""}`}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="Strikethrough"
        style={{ textDecoration: "line-through" }}
      >
        S
      </button>
      <button
        type="button"
        className={`cnsl-tb-btn${editor.isActive("link") ? " is-active" : ""}`}
        onClick={setLink}
        title="Link"
      >
        <LinkIcon />
      </button>
      <button
        type="button"
        className="cnsl-tb-btn"
        onClick={onImageClick}
        disabled={uploading}
        title={canUpload ? "Upload image (Shift+click: by URL)" : "Insert image by URL"}
      >
        <ImageIcon />
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        hidden
        onChange={(e) => {
          void onPickFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      <span className="cnsl-tb-sep" aria-hidden />

      {/* Alignment */}
      {(["left", "center", "right"] as const).map((align) => (
        <button
          key={align}
          type="button"
          className={`cnsl-tb-btn${
            editor.isActive({ textAlign: align }) ? " is-active" : ""
          }`}
          onClick={() => editor.chain().focus().setTextAlign(align).run()}
          title={`Align ${align}`}
        >
          <AlignIcon align={align} />
        </button>
      ))}

      {/* Current block style — desktop only (mobile toolbar stays single-row) */}
      {!isMobile && activeStyle && (
        <span className="cnsl-tb-current" title="Current style">
          {activeStyle.label}
        </span>
      )}

      {/* Right end: export buttons — hidden on mobile */}
      {!isMobile && (
        <div className="cnsl-tb-right">
          <button type="button" className="cnsl-tb-out" onClick={copyMD} title="Copy as Markdown">
            {copied ? "Copied" : "Copy MD"}
          </button>
          <button type="button" className="cnsl-tb-out" onClick={saveRTF} title="Save as RTF">
            Save RTF
          </button>
        </div>
      )}
    </div>
  );
}

// Toolbar action icons render from Lucide (lighter than the custom CNSL glyphs);
// currentColor tracks the button's hover/active state. A heavier stroke + size
// keeps them legible on the dark toolbar next to the bold B/I/U/S letters.
const TB_ICON = 17;
const TB_STROKE = 2.5;
function LinkIcon() {
  return <LinkGlyph size={TB_ICON} strokeWidth={TB_STROKE} aria-hidden />;
}

function ImageIcon() {
  return <ImageGlyph size={TB_ICON} strokeWidth={TB_STROKE} aria-hidden />;
}

function AlignIcon({ align }: { align: "left" | "center" | "right" }) {
  const Glyph =
    align === "left" ? AlignLeft : align === "center" ? AlignCenter : AlignRight;
  return <Glyph size={TB_ICON} strokeWidth={TB_STROKE} aria-hidden />;
}
