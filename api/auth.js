import crypto from "crypto";
import { buildCookieHeader, createSessionToken, isAdminRequest } from "../lib/cms.js";

export async function GET(request) {
  try {
    return Response.json(
      { authenticated: isAdminRequest(request) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/auth error:", err);
    return Response.json({ error: "Auth check failed" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    if (body.action === "logout") {
      return Response.json(
        { ok: true, authenticated: false },
        {
          headers: {
            "Set-Cookie": buildCookieHeader("", 0),
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const supplied = String(body.password || "");
    const expected = process.env.CMS_ADMIN_PASSWORD || "";
    if (!expected) {
      return Response.json({ error: "CMS_ADMIN_PASSWORD is not configured on Vercel" }, { status: 500 });
    }

    const hashA = crypto.createHash("sha256").update(supplied).digest();
    const hashB = crypto.createHash("sha256").update(expected).digest();
    if (!crypto.timingSafeEqual(hashA, hashB)) {
      return Response.json({ error: "Invalid password" }, { status: 401 });
    }

    const token = createSessionToken();
    return Response.json(
      { ok: true, authenticated: true },
      {
        headers: {
          "Set-Cookie": buildCookieHeader(token, 7 * 24 * 60 * 60),
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (err) {
    console.error("POST /api/auth error:", err);
    return Response.json({ error: "Authentication failed" }, { status: 500 });
  }
}
