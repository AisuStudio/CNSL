import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { prisma } from "@/lib/prisma";
import { orderedTabs, parseTabs } from "@/lib/noteTabs";

// Bodies are HTML (editor.getHTML()); legacy notes may still be Markdown. We
// render both: remark parses Markdown, rehype-raw turns embedded raw HTML into
// real nodes, and rehype-sanitize strips anything dangerous afterwards. We keep
// the strict default schema — no `style`/`class` pass through (so inline CSS,
// text-alignment and the caption style are dropped on the published page for
// now; that can become a controlled, class-based feature later).
import CnslLogo from "@/components/CnslLogo";
import MonoTheme from "@/components/MonoTheme";

export const dynamic = "force-dynamic";

type Params = { handle: string; topic: string; slug: string };

// Resolve a published note by its public coordinates. Reads go through Prisma
// (BYPASSRLS) and are filtered to published=true, so only intentionally public
// notes are ever exposed. Content is rendered live (current title/body).
async function findPublished({ handle, topic, slug }: Params) {
  const profile = await prisma.profile.findUnique({
    where: { publisherHandle: handle.toLowerCase() },
    select: { id: true, displayName: true, publisherHandle: true },
  });
  if (!profile) return null;
  const board = await prisma.board.findFirst({
    where: { ownerId: profile.id, kind: "doc" },
    select: { id: true },
  });
  if (!board) return null;
  const note = await prisma.note.findFirst({
    where: {
      boardId: board.id,
      topic: decodeURIComponent(topic),
      slug,
      published: true,
    },
    select: { title: true, body: true, topic: true, updatedAt: true },
  });
  if (!note) return null;
  return { note, profile };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const found = await findPublished(await params);
  if (!found) return { title: "Not found" };
  return {
    title: found.note.title || "Untitled",
    // Pre-beta: keep published notes out of search engines. Flip via the note's
    // `listed` flag once discoverability is enabled.
    robots: { index: false, follow: false },
  };
}

export default async function PublicNotePage({
  params,
}: {
  params: Promise<Params>;
}) {
  const found = await findPublished(await params);
  if (!found) notFound();
  const { note, profile } = found;
  // S8 — never expose an email as the public author. Existing profiles seeded
  // displayName with the address; ignore any "@"-shaped displayName so the
  // byline falls back to the handle or "anonymous".
  const safeName =
    profile.displayName && !profile.displayName.includes("@")
      ? profile.displayName
      : null;
  const author = profile.publisherHandle ?? safeName ?? "anonymous";

  const sections = orderedTabs(parseTabs(note.body));

  return (
    <div
      style={{
        minHeight: "100dvh",
        display: "flex",
        justifyContent: "center",
        padding: "40px 20px",
        background: "var(--color-surface)",
      }}
    >
      <MonoTheme />
      <article
        className="note-md"
        style={{
          width: "720px",
          maxWidth: "100%",
          color: "var(--color-text-primary)",
          fontFamily: "var(--font-family)",
          fontSize: "var(--text-base)",
          lineHeight: 1.6,
        }}
      >
        <Link
          href="/app"
          aria-label="Back to the CNSL app"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            marginBottom: "var(--space-4)",
            width: "fit-content",
            color: "inherit",
            textDecoration: "none",
          }}
        >
          <CnslLogo size={28} />
          <span style={{ fontSize: "var(--text-logo)", fontWeight: 700 }}>CNSL</span>
        </Link>

        {/* No page-level title: the note body provides its own heading, so a
            separate <h1> here just duplicated it. Byline stays. */}
        <Link
          href="/app/publisher"
          style={{
            display: "block",
            color: "var(--color-text-muted)",
            fontSize: "var(--text-sm)",
            margin: "0 0 28px",
            textDecoration: "none",
          }}
        >
          @{author} · {note.topic}
        </Link>

        {sections.length > 1 && (
          <nav
            aria-label="Tabs"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "4px",
              margin: "0 0 32px",
              paddingBottom: "20px",
              borderBottom: "1px solid var(--color-border)",
              fontSize: "var(--text-sm)",
            }}
          >
            {sections.map(({ tab, depth }) => (
              <a
                key={tab.id}
                href={`#tab-${tab.id}`}
                style={{ paddingLeft: `${depth * 16}px`, color: "var(--color-text-muted)", textDecoration: "none" }}
              >
                {tab.title || "Untitled"}
              </a>
            ))}
          </nav>
        )}
        {sections.map(({ tab, depth }) => (
          <section key={tab.id} id={`tab-${tab.id}`} style={{ scrollMarginTop: "24px" }}>
            {sections.length > 1 && (
              depth === 0 ? (
                <h2>{tab.title || "Untitled"}</h2>
              ) : depth === 1 ? (
                <h3>{tab.title || "Untitled"}</h3>
              ) : (
                <h4>{tab.title || "Untitled"}</h4>
              )
            )}
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              rehypePlugins={[rehypeRaw, rehypeSanitize]}
            >
              {tab.body}
            </ReactMarkdown>
          </section>
        ))}
      </article>
    </div>
  );
}
