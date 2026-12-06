import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BUCKET = "note-images";
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB (the client already shrinks to WebP)
// The browser converts to WebP before uploading; GIFs pass through unchanged.
const ALLOWED: Record<string, string> = {
  "image/webp": "webp",
  "image/gif": "gif",
};

// POST /api/notes/image  (multipart/form-data, field "file")
// Stores an image in the public 'note-images' bucket under the user's folder and
// returns its public URL. Setup: data/phase-note-images.sql.
export async function POST(req: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file required" }, { status: 400 });
  }
  const ext = ALLOWED[file.type];
  if (!ext) {
    return NextResponse.json({ error: "unsupported type — expected WebP or GIF" }, { status: 415 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "file too large (max 10 MB)" }, { status: 413 });
  }

  const path = `${user.id}/${randomUUID()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const admin = createSupabaseAdminClient();
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: file.type, upsert: false });
  if (error) {
    return NextResponse.json({ error: "upload failed", detail: error.message }, { status: 502 });
  }
  const { data } = admin.storage.from(BUCKET).getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl });
}
