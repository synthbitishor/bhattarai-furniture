import crypto from "crypto";
import { list, put } from "@vercel/blob";

export const CMS_STATE_PATH = "cms/state.json";
export const COOKIE_NAME = "bf_cms_session";

export const DEFAULT_CMS_STATE = {
  settings: {
    brandName: "Bhattarai Furniture",
    address: "Milanchowk (Near Aakase Pul), Butwal-09, Rupandehi, Nepal",
    hours: "Open Daily: 9:00 AM – 7:30 PM",
    phoneDisplay: "+977 9701755555",
    phoneTel: "+9779701755555",
    whatsapp: "9779701755555",
    email: "bhattaraifurniture@gmail.com",
    mapsUrl: "https://maps.google.com/?q=Milanchowk+Butwal+Nepal",
    facebook: "https://www.facebook.com/furniturebutwal",
    instagram: "https://www.instagram.com/bhattaraifurniture",
    tiktok: "https://www.tiktok.com/@bhattaraifurniture1",
    heroEyebrow: "Milanchowk, Butwal • Flagship Showroom",
    heroHeadline: "Timeless Furniture Crafted for Modern Homes in Butwal.",
    heroSubtitle: "Explore 360+ sofas, beds, wardrobes, dining sets and mattresses — inspect 3D angles, switch finishes live, and stage them inside your own room.",
    faqs: [
      {
        q: "Where is Bhattarai Furniture showroom in Butwal?",
        a: "Visit us at Milanchowk (Near Aakase Pul), Butwal-09, Rupandehi, Nepal — open daily from 9:00 AM to 7:30 PM. Call or WhatsApp +977 9701755555 anytime."
      },
      {
        q: "Do you deliver across Butwal and all over Nepal?",
        a: "Yes. We provide direct delivery across Butwal, Tilottama, Bhairahawa, Sainamaina and Rupandehi, plus reliable transport nationwide across Nepal."
      },
      {
        q: "Are custom colors available for sofas, beds & wardrobes?",
        a: "Yes. Sofas, beds, wardrobes and steel almirahs can be ordered in White, Black, Brown, Grey, Light Grey and bespoke showroom finishes."
      },
      {
        q: "Do mattresses come with warranty & custom sizes?",
        a: "Every mattress includes a 2 to 10-year warranty depending on the model and is available in Single, Double, Queen, King and custom sizes."
      }
    ]
  },
  productOverrides: {},
  customProducts: [],
  updatedAt: null
};

function getSecret() {
  return process.env.CMS_TOKEN_SECRET || "bhattarai_fallback_secret_change_me";
}

export function createSessionToken() {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: "admin", exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expected = crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return parsed.role === "admin" && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function getCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function isAdminRequest(request) {
  const token = getCookie(request, COOKIE_NAME);
  return verifySessionToken(token);
}

export function buildCookieHeader(value, maxAgeSeconds) {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`
  ];
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export async function readCmsState() {
  try {
    const { blobs } = await list({ prefix: CMS_STATE_PATH, limit: 5 });
    const exact = blobs.find(b => b.pathname === CMS_STATE_PATH);
    if (!exact) return structuredClone(DEFAULT_CMS_STATE);
    const res = await fetch(`${exact.url}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return structuredClone(DEFAULT_CMS_STATE);
    const stored = await res.json();
    return {
      settings: { ...DEFAULT_CMS_STATE.settings, ...(stored.settings || {}) },
      productOverrides: stored.productOverrides || {},
      customProducts: Array.isArray(stored.customProducts) ? stored.customProducts : [],
      updatedAt: stored.updatedAt || null
    };
  } catch (err) {
    console.error("readCmsState error:", err);
    return structuredClone(DEFAULT_CMS_STATE);
  }
}

export async function writeCmsState(nextState) {
  const payload = {
    settings: { ...DEFAULT_CMS_STATE.settings, ...(nextState.settings || {}) },
    productOverrides: nextState.productOverrides || {},
    customProducts: Array.isArray(nextState.customProducts) ? nextState.customProducts : [],
    updatedAt: new Date().toISOString()
  };
  await put(CMS_STATE_PATH, JSON.stringify(payload), {
    access: "public",
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
    cacheControlMaxAge: 0
  });
  return payload;
}
