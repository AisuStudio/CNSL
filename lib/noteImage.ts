// Note image upload: the browser converts the picture to WebP (and shrinks it),
// then sends it to /api/notes/image, which stores it in the public
// 'note-images' bucket and returns its URL. Animated GIFs are uploaded as-is,
// since a canvas would flatten them to one frame.

const MAX_EDGE = 2000; // px — longest side after resize
const QUALITY = 0.85;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export function isImageFile(f: File): boolean {
  return IMAGE_TYPES.includes(f.type);
}

export async function toWebp(file: File): Promise<Blob> {
  if (file.type === "image/gif") return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", QUALITY));
  // Very old browsers can't encode WebP and silently return PNG.
  if (!blob || blob.type !== "image/webp") throw new Error("WebP encoding not supported by this browser");
  return blob;
}

// Converts + uploads; resolves to the public image URL.
export async function uploadNoteImage(file: File): Promise<string> {
  const blob = await toWebp(file);
  const form = new FormData();
  form.set("file", blob, blob.type === "image/gif" ? "image.gif" : "image.webp");
  const res = await fetch("/api/notes/image", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new Error(data.error || `upload failed (${res.status})`);
  return data.url as string;
}
