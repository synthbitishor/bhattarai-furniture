import { put } from "@vercel/blob";
import { isAdminRequest } from "../lib/cms.js";

const ALLOWED_TYPES = new Set(["image/webp", "image/jpeg", "image/png", "image/avif"]);

export async function POST(request) {
  try {
    if (!isAdminRequest(request)) {
      return Response.json({ error: "Unauthorized — please sign in first" }, { status: 401 });
    }

    const body = await request.json();
    const { filename = "product.webp", contentType = "image/webp", base64 } = body || {};
    if (!base64 || typeof base64 !== "string") {
      return Response.json({ error: "Missing image data" }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(contentType)) {
      return Response.json({ error: "Unsupported image format" }, { status: 400 });
    }

    const cleanB64 = base64.replace(/^data:[^;]+;base64,/, "");
    const buffer = Buffer.from(cleanB64, "base64");
    if (buffer.length > 3.8 * 1024 * 1024) {
      return Response.json({ error: "Image too large (max 3.8 MB)" }, { status: 413 });
    }

    const safeName = String(filename)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "furniture.webp";

    const blob = await put(`uploads/${safeName}`, buffer, {
      access: "public",
      addRandomSuffix: true,
      contentType
    });

    return Response.json({ ok: true, url: blob.url });
  } catch (err) {
    console.error("POST /api/upload error:", err);
    return Response.json({ error: err.message || "Image upload failed" }, { status: 500 });
  }
}
