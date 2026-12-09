const qs = (s, r = document) => r.querySelector(s);
const qsa = (s, r = document) => [...r.querySelectorAll(s)];

const CATEGORIES = [
  { id: "sofas", label: "Sofas" },
  { id: "beds", label: "Beds" },
  { id: "wardrobes", label: "Wardrobes & Almirah" },
  { id: "dining", label: "Dining Sets" },
  { id: "mattresses", label: "Mattresses" },
  { id: "tables", label: "Tables & Storage" },
  { id: "bedroom", label: "Dressing & Bedroom" },
  { id: "office", label: "Office & Study" },
  { id: "steel", label: "Steel & Lockers" },
  { id: "decor", label: "Decor & Plant Stands" }
];

let baseProducts = [];
let cmsState = { settings: {}, productOverrides: {}, customProducts: [], updatedAt: null };
let adminVisible = 40;

function showToast(msg, type = "ok") {
  const el = qs("#toast");
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 3200);
}

function formatPriceLabel(price, category) {
  if (!price || isNaN(price) || Number(price) <= 0) return "Ask for Price";
  const f = "Rs. " + Number(price).toLocaleString("en-IN");
  return category === "mattresses" ? `From ${f}` : f;
}

function getMergedProducts() {
  const customs = (cmsState.customProducts || []).map(p => ({ ...p, _isCustom: true }));
  const baseMerged = baseProducts.map(p => {
    const ov = cmsState.productOverrides?.[p.id];
    return ov ? { ...p, ...ov, _isEdited: true, _isCustom: false } : { ...p, _isEdited: false, _isCustom: false };
  });
  return [...customs, ...baseMerged];
}

// ---------- Auth ----------
async function checkAuth() {
  try {
    const res = await fetch("/api/auth");
    const d = await res.json();
    if (d.authenticated) {
      await enterAdmin();
      return;
    }
  } catch {}
  qs("#loginView").style.display = "flex";
  qs("#adminApp").classList.remove("active");
}

qs("#loginForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const btn = qs("#loginBtn");
  const err = qs("#loginErr");
  err.textContent = "";
  btn.disabled = true;
  btn.textContent = "Signing in...";
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", password: qs("#loginPassword").value })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Sign in failed");
    await enterAdmin();
  } catch (ex) {
    err.textContent = ex.message;
  } finally {
    btn.disabled = false;
    btn.textContent = "Sign In to CMS";
  }
});

qs("#logoutBtn")?.addEventListener("click", async () => {
  await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "logout" })
  });
  location.reload();
});

async function enterAdmin() {
  qs("#loginView").style.display = "none";
  qs("#adminApp").classList.add("active");
  await loadData();
  populateCategorySelects();
  renderAll();
}

async function loadData() {
  const [baseRes, cmsRes] = await Promise.all([
    fetch("data/products.json"),
    fetch("/api/cms?admin=1", { cache: "no-store" })
  ]);
  const baseJson = await baseRes.json();
  baseProducts = baseJson.products || [];
  if (cmsRes.ok) {
    cmsState = await cmsRes.json();
  }
}

async function persistCms(partial, successMsg) {
  const res = await fetch("/api/cms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(partial)
  });
  const d = await res.json();
  if (!res.ok) {
    showToast(d.error || "Failed to save", "err");
    throw new Error(d.error || "Save failed");
  }
  cmsState = d.state;
  renderAll();
  showToast(successMsg || "Saved live to storefront!");
}

// ---------- Navigation Tabs ----------
function switchTab(tab) {
  qsa(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  qsa(".tab-panel").forEach(p => p.classList.toggle("active", p.id === `tab-${tab}`));
}
qsa(".nav-item").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
qsa("[data-jump]").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.jump)));

function populateCategorySelects() {
  const opts = CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join("");
  qs("#adminCatFilter").innerHTML = `<option value="all">All Categories</option>` + opts;
  qs("#drawerCatSelect").innerHTML = opts;
}

function renderAll() {
  renderOverview();
  renderProductsList();
  renderSettingsForm();
  renderFaqsEditor();
}

// ---------- Overview ----------
function renderOverview() {
  const merged = getMergedProducts();
  const live = merged.filter(p => !p.hidden);
  const custom = merged.filter(p => p._isCustom);
  const featured = live.filter(p => p.featured);
  const hidden = merged.filter(p => p.hidden);
  qs("#statTotal").textContent = live.length;
  qs("#statCustom").textContent = custom.length;
  qs("#statFeatured").textContent = featured.length;
  qs("#statHidden").textContent = hidden.length;
  qs("#lastUpdatedLabel").textContent = cmsState.updatedAt
    ? `Last synced live: ${new Date(cmsState.updatedAt).toLocaleString()}`
    : "Connected to Vercel Blob live storage • Base catalog active";
}

// ---------- Products List ----------
function renderProductsList() {
  const q = (qs("#adminSearch")?.value || "").trim().toLowerCase();
  const cat = qs("#adminCatFilter")?.value || "all";
  const st = qs("#adminStatusFilter")?.value || "all";

  const merged = getMergedProducts();
  const list = merged.filter(p => {
    if (cat !== "all" && p.category !== cat) return false;
    if (st === "custom" && !p._isCustom) return false;
    if (st === "featured" && !p.featured) return false;
    if (st === "edited" && !p._isEdited) return false;
    if (st === "hidden" && !p.hidden) return false;
    if (q) {
      const hay = `${p.code} ${p.name} ${p.subcategory || ""} ${p.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const shown = list.slice(0, adminVisible);
  qs("#adminProdCount").textContent = `Showing ${shown.length} of ${list.length}`;
  qs("#adminLoadMoreBtn").style.display = adminVisible < list.length ? "inline-flex" : "none";

  const container = qs("#adminProdList");
  if (!shown.length) {
    container.innerHTML = `<div class="card" style="text-align:center;color:var(--muted);">No products match your filter.</div>`;
    return;
  }

  container.innerHTML = shown.map(p => `
    <div class="prod-row ${p.hidden ? "is-hidden" : ""}">
      <img class="prod-thumb" src="${p.thumb || p.img}" alt="${p.name}" loading="lazy" />
      <div class="prod-meta">
        <div class="prod-title-line">
          <strong>${p.name}</strong>
          <span class="pill">${p.code}</span>
          <span class="pill">${CATEGORIES.find(c => c.id === p.category)?.label || p.category}</span>
          ${p._isCustom ? `<span class="pill custom">CMS Added</span>` : ""}
          ${p.featured ? `<span class="pill featured">Featured</span>` : ""}
          ${p.hidden ? `<span class="pill hidden">Hidden</span>` : ""}
        </div>
        <div class="prod-sub">${p.priceLabel}${p.dimensions ? ` • ${p.dimensions}` : ""}${p.supportsColor ? " • 6 Color Options" : ""}</div>
      </div>
      <div class="prod-actions">
        <button type="button" class="btn btn-sm btn-outline" data-edit="${p.id}">Edit</button>
        <button type="button" class="btn btn-sm btn-outline" data-toggle-hide="${p.id}">${p.hidden ? "Show" : "Hide"}</button>
      </div>
    </div>
  `).join("");

  qsa("[data-edit]", container).forEach(b => b.addEventListener("click", () => {
    const prod = getMergedProducts().find(x => x.id === b.dataset.edit);
    if (prod) openProductDrawer(prod);
  }));

  qsa("[data-toggle-hide]", container).forEach(b => b.addEventListener("click", async () => {
    const prod = getMergedProducts().find(x => x.id === b.dataset.toggleHide);
    if (!prod) return;
    if (prod._isCustom) {
      const nextCustom = (cmsState.customProducts || []).map(x => x.id === prod.id ? { ...x, hidden: !prod.hidden } : x);
      await persistCms({ customProducts: nextCustom }, prod.hidden ? "Product restored to live site" : "Product hidden from storefront");
    } else {
      const nextOv = { ...(cmsState.productOverrides || {}) };
      nextOv[prod.id] = { ...(nextOv[prod.id] || {}), hidden: !prod.hidden };
      await persistCms({ productOverrides: nextOv }, prod.hidden ? "Product restored to live site" : "Product hidden from storefront");
    }
  }));
}

["#adminSearch", "#adminCatFilter", "#adminStatusFilter"].forEach(sel => {
  qs(sel)?.addEventListener("input", () => { adminVisible = 40; renderProductsList(); });
  qs(sel)?.addEventListener("change", () => { adminVisible = 40; renderProductsList(); });
});
qs("#adminLoadMoreBtn")?.addEventListener("click", () => { adminVisible += 40; renderProductsList(); });

// ---------- Product Add/Edit Drawer ----------
const drawer = qs("#productDrawer");
const form = qs("#productForm");

function openProductDrawer(prod = null) {
  form.reset();
  qs("#uploadStatus").textContent = "Auto-compressed to crisp WebP on Vercel Blob";
  if (prod) {
    qs("#drawerTitle").textContent = `Edit ${prod.code}`;
    form.id.value = prod.id;
    form.isCustom.value = prod._isCustom ? "1" : "0";
    form.img.value = prod.img || "";
    form.code.value = prod.code || "";
    form.category.value = prod.category || "sofas";
    form.name.value = prod.name || "";
    form.price.value = prod.price || "";
    form.subcategory.value = prod.subcategory || "";
    form.dimensions.value = prod.dimensions || "";
    form.warranty.value = prod.warranty || "";
    form.supportsColor.checked = Boolean(prod.supportsColor);
    form.featured.checked = Boolean(prod.featured);
    form.hidden.checked = Boolean(prod.hidden);
    qs("#prodImgPreview").src = prod.img || "assets/bf-icon.png";
    qs("#drawerDeleteBtn").style.display = "inline-flex";
    qs("#drawerDeleteBtn").textContent = prod._isCustom ? "Delete Product" : "Reset to Original";
  } else {
    qs("#drawerTitle").textContent = "Add New Product";
    form.id.value = "";
    form.isCustom.value = "1";
    form.category.value = "sofas";
    form.supportsColor.checked = true;
    form.featured.checked = true;
    qs("#prodImgPreview").src = "assets/bf-icon.png";
    qs("#drawerDeleteBtn").style.display = "none";
  }
  drawer.classList.add("open");
}

function closeDrawer() { drawer.classList.remove("open"); }
qs("#addProductBtn")?.addEventListener("click", () => openProductDrawer(null));
qs("#quickAddBtn")?.addEventListener("click", () => { switchTab("products"); openProductDrawer(null); });
qs("#closeDrawerBtn")?.addEventListener("click", closeDrawer);
qs("#drawerCancelBtn")?.addEventListener("click", closeDrawer);

form.img?.addEventListener("input", () => {
  if (form.img.value.trim()) qs("#prodImgPreview").src = form.img.value.trim();
});

// Client-side image compression + upload to /api/upload (Vercel Blob)
qs("#triggerUploadBtn")?.addEventListener("click", () => qs("#prodFileInput").click());
qs("#prodFileInput")?.addEventListener("change", async e => {
  const file = e.target.files?.[0];
  if (!file) return;
  const st = qs("#uploadStatus");
  st.textContent = "Optimizing & uploading to Vercel Blob...";
  try {
    const dataUrl = await compressImageFile(file, 1200);
    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: file.name.replace(/\.[^.]+$/, ".webp"),
        contentType: "image/webp",
        base64: dataUrl
      })
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || "Upload failed");
    form.img.value = d.url;
    qs("#prodImgPreview").src = d.url;
    st.textContent = "Uploaded live to Vercel Blob CDN!";
    showToast("Photo uploaded!");
  } catch (ex) {
    st.textContent = "Upload error: " + ex.message;
    showToast(ex.message, "err");
  }
  e.target.value = "";
});

function compressImageFile(file, maxW) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = ev => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxW / img.naturalWidth);
        const w = Math.round(img.naturalWidth * scale);
        const h = Math.round(img.naturalHeight * scale);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/webp", 0.85));
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

qs("#drawerSaveBtn")?.addEventListener("click", async () => {
  if (!form.reportValidity()) return;
  const btn = qs("#drawerSaveBtn");
  btn.disabled = true;
  btn.textContent = "Saving...";
  try {
    const isCustom = form.isCustom.value === "1";
    const priceVal = form.price.value.trim() ? Math.round(Number(form.price.value)) : null;
    const cat = form.category.value;
    const imgUrl = form.img.value.trim();
    const record = {
      id: form.id.value || `cms-${Date.now()}`,
      code: form.code.value.trim(),
      name: form.name.value.trim(),
      category: cat,
      subcategory: form.subcategory.value.trim() || (CATEGORIES.find(c => c.id === cat)?.label || cat),
      price: priceVal,
      priceLabel: formatPriceLabel(priceVal, cat),
      dimensions: form.dimensions.value.trim(),
      warranty: form.warranty.value.trim(),
      supportsColor: form.supportsColor.checked,
      featured: form.featured.checked,
      hidden: form.hidden.checked,
      img: imgUrl,
      thumb: imgUrl
    };

    if (isCustom) {
      const prev = cmsState.customProducts || [];
      const exists = prev.some(x => x.id === record.id);
      const nextCustom = exists ? prev.map(x => x.id === record.id ? record : x) : [record, ...prev];
      await persistCms({ customProducts: nextCustom }, exists ? "Custom product updated live!" : "New product published live!");
    } else {
      const nextOv = { ...(cmsState.productOverrides || {}) };
      nextOv[record.id] = record;
      await persistCms({ productOverrides: nextOv }, `${record.code} updated live!`);
    }
    closeDrawer();
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Live";
  }
});

qs("#drawerDeleteBtn")?.addEventListener("click", async () => {
  const id = form.id.value;
  if (!id) return;
  const isCustom = form.isCustom.value === "1";
  if (isCustom) {
    if (!confirm("Delete this custom product permanently?")) return;
    const nextCustom = (cmsState.customProducts || []).filter(x => x.id !== id);
    await persistCms({ customProducts: nextCustom }, "Product deleted");
  } else {
    if (!confirm("Reset this catalog product back to its original catalogue price & details?")) return;
    const nextOv = { ...(cmsState.productOverrides || {}) };
    delete nextOv[id];
    await persistCms({ productOverrides: nextOv }, "Restored to original catalogue data");
  }
  closeDrawer();
});

// ---------- Site & Showroom Settings ----------
function renderSettingsForm() {
  const s = cmsState.settings || {};
  const f = qs("#settingsForm");
  if (!f) return;
  for (const key of ["brandName", "hours", "address", "phoneDisplay", "whatsapp", "email", "mapsUrl", "facebook", "instagram", "tiktok", "heroEyebrow", "heroHeadline", "heroSubtitle"]) {
    if (f.elements[key]) f.elements[key].value = s[key] || "";
  }
}

qs("#saveSettingsBtn")?.addEventListener("click", async () => {
  const f = qs("#settingsForm");
  const btn = qs("#saveSettingsBtn");
  btn.disabled = true;
  btn.textContent = "Saving...";
  try {
    const waDigits = (f.whatsapp.value || "").replace(/\D/g, "") || "9779701755555";
    const phoneTel = "+" + (f.phoneDisplay.value || "").replace(/\D/g, "");
    const nextSettings = {
      ...(cmsState.settings || {}),
      brandName: f.brandName.value.trim(),
      hours: f.hours.value.trim(),
      address: f.address.value.trim(),
      phoneDisplay: f.phoneDisplay.value.trim(),
      phoneTel: phoneTel.length > 5 ? phoneTel : "+9779701755555",
      whatsapp: waDigits,
      email: f.email.value.trim(),
      mapsUrl: f.mapsUrl.value.trim(),
      facebook: f.facebook.value.trim(),
      instagram: f.instagram.value.trim(),
      tiktok: f.tiktok.value.trim(),
      heroEyebrow: f.heroEyebrow.value.trim(),
      heroHeadline: f.heroHeadline.value.trim(),
      heroSubtitle: f.heroSubtitle.value.trim()
    };
    await persistCms({ settings: nextSettings }, "Showroom & site details updated live!");
  } finally {
    btn.disabled = false;
    btn.textContent = "Save Site Details";
  }
});

// ---------- FAQs Editor ----------
let draftFaqs = [];
function renderFaqsEditor() {
  draftFaqs = (cmsState.settings?.faqs || []).map(x => ({ ...x }));
  drawFaqCards();
}

function drawFaqCards() {
  const wrap = qs("#faqListEditor");
  if (!wrap) return;
  if (!draftFaqs.length) {
    wrap.innerHTML = `<p style="color:var(--muted);text-align:center;">No FAQs yet. Click "+ Add FAQ" to add one.</p>`;
    return;
  }
  wrap.innerHTML = draftFaqs.map((f, i) => `
    <div class="faq-edit-card">
      <div class="field">
        <label>Question ${i + 1}</label>
        <input class="input" data-fq="${i}" value="${escapeAttr(f.q)}" />
      </div>
      <div class="field" style="margin-bottom:8px;">
        <label>Answer</label>
        <textarea class="textarea" data-fa="${i}">${escapeHtml(f.a)}</textarea>
      </div>
      <button type="button" class="btn btn-sm btn-danger" data-fdel="${i}">Remove FAQ</button>
    </div>
  `).join("");

  qsa("[data-fq]", wrap).forEach(inp => inp.addEventListener("input", e => { draftFaqs[+inp.dataset.fq].q = e.target.value; }));
  qsa("[data-fa]", wrap).forEach(inp => inp.addEventListener("input", e => { draftFaqs[+inp.dataset.fa].a = e.target.value; }));
  qsa("[data-fdel]", wrap).forEach(btn => btn.addEventListener("click", () => { draftFaqs.splice(+btn.dataset.fdel, 1); drawFaqCards(); }));
}

function escapeAttr(s) { return String(s || "").replace(/"/g, "&quot;"); }
function escapeHtml(s) { return String(s || "").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

qs("#addFaqBtn")?.addEventListener("click", () => {
  draftFaqs.push({ q: "", a: "" });
  drawFaqCards();
});

qs("#saveFaqsBtn")?.addEventListener("click", async () => {
  const cleaned = draftFaqs.filter(x => x.q.trim() && x.a.trim());
  await persistCms({ settings: { ...(cmsState.settings || {}), faqs: cleaned } }, "FAQs updated live!");
});

checkAuth();
