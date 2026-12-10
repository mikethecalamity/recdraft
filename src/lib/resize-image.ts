"use client";

/**
 * Shrinks a photo in the browser before upload: square-cropped to the center,
 * at most `size` px, saved as JPEG. Phone photos go from several MB to ~50 KB.
 */
export async function resizeImage(file: File, size = 512): Promise<Blob> {
  const bitmap = await decode(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(size, side);
  const canvas = document.createElement("canvas");
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process that image");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't process that image"))), "image/jpeg", 0.85),
  );
}

/** Shrinks a logo to fit within `max` px, keeping its shape and transparency (PNG). */
export async function resizeLogo(file: File, max = 800): Promise<Blob> {
  const bitmap = await decode(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process that image");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't process that image"))), "image/png"),
  );
}

const HEIC = /\.(heic|heif)$/i;

/**
 * Opens the image. iPhone HEIC photos only open natively in Safari, so elsewhere
 * they're converted in the browser (the converter is only downloaded when needed).
 */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch (e) {
    const { heicTo, isHeic } = await import("heic-to/next");
    if (!HEIC.test(file.name) && !/hei[cf]/i.test(file.type) && !(await isHeic(file))) throw e;
    return heicTo({ blob: file, type: "bitmap" });
  }
}
