import { isAdminRequest, readCmsState, writeCmsState } from "../lib/cms.js";

export async function GET(request) {
  try {
    const state = await readCmsState();
    const isAdmin = new URL(request.url).searchParams.get("admin") === "1";
    return Response.json(state, {
      headers: {
        "Cache-Control": isAdmin ? "no-store" : "public, s-maxage=10, stale-while-revalidate=30"
      }
    });
  } catch (err) {
    console.error("GET /api/cms error:", err);
    return Response.json({ error: "Failed to load CMS data" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    if (!isAdminRequest(request)) {
      return Response.json({ error: "Unauthorized — please sign in first" }, { status: 401 });
    }

    const body = await request.json();
    const current = await readCmsState();

    // Support targeted actions OR full-state save
    const next = {
      settings: body.settings ? { ...current.settings, ...body.settings } : current.settings,
      productOverrides: body.productOverrides !== undefined ? body.productOverrides : current.productOverrides,
      customProducts: Array.isArray(body.customProducts) ? body.customProducts : current.customProducts
    };

    const saved = await writeCmsState(next);
    return Response.json({ ok: true, state: saved }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("POST /api/cms error:", err);
    return Response.json({ error: err.message || "Failed to save CMS state" }, { status: 500 });
  }
}
