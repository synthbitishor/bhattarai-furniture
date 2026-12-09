import { COLOR_SWATCHES, getRecoloredImage, createFurnitureCutout } from "./recolor.js";

let WHATSAPP_NUM = "9779701755555";
const PAGE_SIZE = 24;
const SHORTLIST_KEY = "bf_shortlist_v1";

const SVG = {
  heart: `<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`,
  cube: `<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  home: `<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  arrowRight: `<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`,
  trash: `<svg class="icon icon-sm" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`
};

let catalogData = null;
let allProducts = [];
let filtered = [];
let visibleCount = PAGE_SIZE;

const state = {
  category: document.body.dataset.defaultCategory || "all",
  priceRange: "all",
  sort: "featured",
  search: "",
  cardColors: new Map(),
  shortlist: loadShortlist(),
  modalProduct: null,
  modalColor: "original",
  modalZoom: 1,
  modalRotX: 0,
  modalRotY: 0,
  modalAutoOrbit: false,
  room: {
    scene: "hall",
    wall: "#f3efe8",
    floor: "oak",
    uploadedUrl: null,
    items: [],
    selectedUid: null
  }
};

const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];

function waUrl(text) {
  return `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(text)}`;
}

function loadShortlist() {
  try {
    const raw = localStorage.getItem(SHORTLIST_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveShortlist() {
  try { localStorage.setItem(SHORTLIST_KEY, JSON.stringify(state.shortlist)); } catch {}
  updateShortlistBadge();
}

function isShortlisted(pid) {
  return state.shortlist.some(item => item.id === pid);
}

function toggleShortlist(prod, colorKey = "original") {
  const idx = state.shortlist.findIndex(x => x.id === prod.id);
  if (idx >= 0) {
    state.shortlist.splice(idx, 1);
  } else {
    state.shortlist.push({ id: prod.id, color: colorKey });
  }
  saveShortlist();
  qsa(`.p-wish-btn[data-wish-id="${prod.id}"]`).forEach(btn => btn.classList.toggle("saved", isShortlisted(prod.id)));
  renderShortlistDrawer();
}

function updateShortlistBadge() {
  const badge = qs("#shortlistCount");
  if (!badge) return;
  const n = state.shortlist.length;
  badge.textContent = String(n);
  badge.classList.toggle("show", n > 0);
}

// ---------- Boot ----------
async function init() {
  window.addEventListener("scroll", () => {
    qs("#siteHeader")?.classList.toggle("scrolled", window.scrollY > 12);
  }, { passive: true });

  try {
    const [baseResult, cmsResult] = await Promise.allSettled([
      fetch("data/products.json").then(r => r.json()),
      fetch("/api/cms").then(r => (r.ok ? r.json() : null))
    ]);
    if (baseResult.status !== "fulfilled") throw new Error("products.json failed");
    catalogData = baseResult.value;
    let merged = catalogData.products || [];

    if (cmsResult.status === "fulfilled" && cmsResult.value) {
      const cms = cmsResult.value;
      const overrides = cms.productOverrides || {};
      const customs = (cms.customProducts || []).filter(p => !p.hidden);
      const baseFiltered = merged
        .map(p => (overrides[p.id] ? { ...p, ...overrides[p.id] } : p))
        .filter(p => !p.hidden);
      merged = [...customs, ...baseFiltered];

      // Recalculate live category counts
      const counts = {};
      for (const p of merged) counts[p.category] = (counts[p.category] || 0) + 1;
      catalogData.categories = (catalogData.categories || []).map(c => ({ ...c, count: counts[c.id] || 0 }));
      catalogData.total = merged.length;

      if (cms.settings) applyCmsSettings(cms.settings);
    }

    allProducts = merged;
    qsa("[data-cms-total]").forEach(el => { el.textContent = `${allProducts.length}+`; });
  } catch (err) {
    console.error("Failed to load catalogue", err);
    return;
  }

  setupHero();
  renderCategories();
  setupFilterListeners();
  applyFilters();
  setupModal();
  setupShortlistDrawer();
  setupRoomStudio();
  updateShortlistBadge();
}

function applyCmsSettings(s) {
  if (s.whatsapp) {
    WHATSAPP_NUM = String(s.whatsapp).replace(/\D/g, "") || WHATSAPP_NUM;
    qsa("[data-cms-wa]").forEach(a => {
      const msg = a.dataset.cmsWa || "Namaste Bhattarai Furniture! I would like to enquire about furniture.";
      a.href = waUrl(msg);
    });
  }
  if (s.address) qsa("[data-cms-address]").forEach(el => { el.textContent = s.address; });
  if (s.hours) qsa("[data-cms-hours]").forEach(el => { el.textContent = s.hours; });
  if (s.phoneDisplay) qsa("[data-cms-phone-text]").forEach(el => { el.textContent = s.phoneDisplay; });
  if (s.phoneTel) qsa("[data-cms-phone-link]").forEach(a => { a.href = `tel:${s.phoneTel}`; });
  if (s.email) {
    qsa("[data-cms-email]").forEach(a => { a.href = `mailto:${s.email}`; a.textContent = s.email; });
  }
  if (s.mapsUrl) qsa("[data-cms-maps]").forEach(a => { a.href = s.mapsUrl; });
  if (s.facebook) qsa("[data-cms-fb]").forEach(a => { a.href = s.facebook; });
  if (s.instagram) qsa("[data-cms-ig]").forEach(a => { a.href = s.instagram; });
  if (s.tiktok) qsa("[data-cms-tt]").forEach(a => { a.href = s.tiktok; });

  if (state.category === "all") {
    if (s.heroEyebrow && qs("[data-cms-hero-eyebrow]")) qs("[data-cms-hero-eyebrow]").textContent = s.heroEyebrow;
    if (s.heroHeadline && qs("[data-cms-hero-h1]")) qs("[data-cms-hero-h1]").textContent = s.heroHeadline;
    if (s.heroSubtitle && qs("[data-cms-hero-sub]")) qs("[data-cms-hero-sub]").textContent = s.heroSubtitle;
  }

  if (Array.isArray(s.faqs) && s.faqs.length && qs("#faqGrid")) {
    const esc = str => String(str || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    qs("#faqGrid").innerHTML = s.faqs.map(f =>
      `<details class="faq-card"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`
    ).join("");
  }
}

// ---------- Flagship Hero ----------
function setupHero() {
  const frame = qs("#heroFrame");
  const img = qs("#heroSlideImg");
  const codeEl = qs("#heroSlideCode");
  const nameEl = qs("#heroSlideName");
  const priceEl = qs("#heroSlidePrice");
  const thumbsEl = qs("#heroThumbs");
  if (!frame || !img) return;

  const defaultCat = state.category;
  let slides = allProducts.filter(p => p.featured && (defaultCat === "all" || p.category === defaultCat));
  if (slides.length < 4) {
    slides = allProducts.filter(p => defaultCat === "all" ? p.featured : p.category === defaultCat).slice(0, 5);
  }
  if (!slides.length) slides = allProducts.slice(0, 5);
  // Pick a visually diverse hero set when on Home
  if (defaultCat === "all") {
    const pick = cat => allProducts.find(p => p.featured && p.category === cat);
    const curated = [
      allProducts.find(p => p.code === "BF-009"),
      allProducts.find(p => p.code === "BF-017"),
      pick("dining"),
      pick("beds"),
      pick("wardrobes")
    ].filter(Boolean);
    if (curated.length >= 4) slides = curated;
  } else {
    slides = slides.slice(0, 5);
  }

  let idx = 0;
  function showSlide(i) {
    idx = (i + slides.length) % slides.length;
    const p = slides[idx];
    img.style.opacity = "0.45";
    setTimeout(() => {
      img.src = p.img;
      img.alt = `${p.name} (${p.code}) — Bhattarai Furniture Butwal`;
      img.style.opacity = "1";
    }, 110);
    if (codeEl) codeEl.textContent = `${p.code} • ${p.subcategory || p.category}`;
    if (nameEl) nameEl.textContent = p.name;
    if (priceEl) priceEl.textContent = p.priceLabel;
    qsa(".hero-thumb-btn", thumbsEl).forEach((b, bi) => b.classList.toggle("active", bi === idx));
  }

  if (thumbsEl) {
    thumbsEl.innerHTML = slides.map((s, i) => `
      <button type="button" class="hero-thumb-btn ${i === 0 ? "active" : ""}" aria-label="View ${s.name}">
        <img src="${s.thumb}" alt="${s.name}" />
      </button>
    `).join("");
    qsa(".hero-thumb-btn", thumbsEl).forEach((b, i) => b.addEventListener("click", () => showSlide(i)));
  }

  showSlide(0);
  frame.addEventListener("click", () => openModal(slides[idx]));

  frame.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    const r = frame.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    frame.style.transform = `rotateY(${(nx * 9).toFixed(2)}deg) rotateX(${(-ny * 7).toFixed(2)}deg)`;
  });
  frame.addEventListener("pointerleave", () => {
    frame.style.transform = "rotateY(0deg) rotateX(0deg)";
  });

  setInterval(() => {
    if (!document.hidden && !qs("#productModal")?.classList.contains("open")) showSlide(idx + 1);
  }, 6000);
}

// ---------- Categories & Editorial Bento ----------
function renderCategories() {
  const strip = qs("#catStrip");
  const sidebar = qs("#sidebarCats");
  const bento = qs("#bentoGrid");

  const cats = [{ id: "all", label: "All Furniture", count: allProducts.length }, ...(catalogData.categories || []).filter(c => c.count > 0)];

  if (strip) {
    strip.innerHTML = cats.map(c =>
      `<button type="button" class="cat-link-pill ${state.category === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`
    ).join("");
    qsa(".cat-link-pill", strip).forEach(btn => btn.addEventListener("click", () => {
      setCategory(btn.dataset.cat);
      qs("#catalogue")?.scrollIntoView({ behavior: "smooth" });
    }));
  }

  if (sidebar) {
    sidebar.innerHTML = cats.map(c =>
      `<button type="button" class="filter-row ${state.category === c.id ? "active" : ""}" data-cat="${c.id}">
        <span>${c.label}</span><span class="f-num">${c.count}</span>
      </button>`
    ).join("");
    qsa(".filter-row", sidebar).forEach(btn => btn.addEventListener("click", () => setCategory(btn.dataset.cat)));
  }

  if (bento) {
    const pickImg = catId => {
      const f = allProducts.find(p => p.category === catId && p.featured) || allProducts.find(p => p.category === catId);
      return f ? f.img : "";
    };
    const findCat = id => (catalogData.categories || []).find(c => c.id === id);
    const layout = [
      { id: "sofas", span: "span-2-2", title: "Sofas & Corner Suites" },
      { id: "dining", span: "span-2-1", title: "Dining Collections" },
      { id: "beds", span: "", title: "Modern Beds" },
      { id: "wardrobes", span: "", title: "Wardrobes & Almirahs" },
      { id: "mattresses", span: "span-2-1", title: "Orthopedic & Spring Mattresses" },
      { id: "tables", span: "", title: "Coffee & Side Tables" },
      { id: "decor", span: "", title: "Plant Stands & Decor" }
    ];

    bento.innerHTML = layout.map(item => {
      const info = findCat(item.id);
      if (!info || !info.count) return "";
      return `
        <button type="button" class="bento-tile ${item.span}" data-cat="${item.id}">
          <img src="${pickImg(item.id)}" alt="${item.title} in Butwal — Bhattarai Furniture" loading="lazy" />
          <div class="bento-meta">
            <div>
              <div class="bento-title">${item.title}</div>
              <span class="bento-count">${info.count} curated pieces</span>
            </div>
            <span class="bento-arrow">${SVG.arrowRight}</span>
          </div>
        </button>
      `;
    }).join("");

    qsa(".bento-tile", bento).forEach(tile => tile.addEventListener("click", () => {
      setCategory(tile.dataset.cat);
      qs("#catalogue")?.scrollIntoView({ behavior: "smooth" });
    }));
  }
}

function setCategory(catId) {
  state.category = catId;
  visibleCount = PAGE_SIZE;
  qsa("[data-cat]").forEach(el => {
    if (!el.classList.contains("bento-tile")) el.classList.toggle("active", el.dataset.cat === catId);
  });
  applyFilters();
}

// ---------- Filters & Sorting ----------
function setupFilterListeners() {
  const searchInputs = [qs("#navSearch"), qs("#mobileSearch")].filter(Boolean);
  searchInputs.forEach(inp => {
    inp.addEventListener("input", e => {
      state.search = e.target.value.trim().toLowerCase();
      searchInputs.forEach(other => { if (other !== inp) other.value = e.target.value; });
      visibleCount = PAGE_SIZE;
      applyFilters();
    });
  });

  qsa("[data-price]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.priceRange = btn.dataset.price;
      qsa("[data-price]").forEach(b => b.classList.toggle("active", b === btn));
      visibleCount = PAGE_SIZE;
      applyFilters();
    });
  });

  qs("#sortSelect")?.addEventListener("change", e => {
    state.sort = e.target.value;
    applyFilters();
  });

  qs("#filterToggleBtn")?.addEventListener("click", () => {
    qs("#filterSidebar")?.classList.toggle("open");
  });

  qs("#loadMoreBtn")?.addEventListener("click", () => {
    visibleCount += PAGE_SIZE;
    renderGrid();
  });
}

function applyFilters() {
  filtered = allProducts.filter(p => {
    if (state.category !== "all" && p.category !== state.category) return false;
    if (state.search) {
      const hay = `${p.code} ${p.name} ${p.subcategory} ${p.category} ${p.dimensions}`.toLowerCase();
      if (!hay.includes(state.search)) return false;
    }
    if (state.priceRange !== "all") {
      if (!p.price) return false;
      if (state.priceRange === "under25" && p.price >= 25000) return false;
      if (state.priceRange === "25to75" && (p.price < 25000 || p.price > 75000)) return false;
      if (state.priceRange === "75to150" && (p.price <= 75000 || p.price > 150000)) return false;
      if (state.priceRange === "above150" && p.price <= 150000) return false;
    }
    return true;
  });

  if (state.sort === "featured") {
    filtered.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
  } else if (state.sort === "low") {
    filtered.sort((a, b) => (a.price || 9999999) - (b.price || 9999999));
  } else if (state.sort === "high") {
    filtered.sort((a, b) => (b.price || 0) - (a.price || 0));
  }

  renderGrid();
}

// ---------- Studio-Grade Product Grid ----------
function renderGrid() {
  const grid = qs("#productGrid");
  const summary = qs("#resultSummary");
  const loadWrap = qs("#loadMoreWrap");
  if (!grid) return;

  const shown = filtered.slice(0, visibleCount);
  if (summary) summary.textContent = `Showing ${shown.length} of ${filtered.length} designs`;

  if (!shown.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;padding:48px 20px;text-align:center;color:var(--muted);background:var(--alabaster);border:1px solid var(--border);border-radius:var(--radius-lg);">No matching pieces found. Try resetting filters or searching another keyword.</div>`;
    if (loadWrap) loadWrap.style.display = "none";
    return;
  }

  grid.innerHTML = shown.map(p => {
    const activeColor = state.cardColors.get(p.id) || "original";
    const saved = isShortlisted(p.id);
    const swatches = p.supportsColor ? `
      <div class="swatch-row" aria-label="Color options">
        ${COLOR_SWATCHES.map(sw => `
          <button type="button"
            class="sw-dot ${activeColor === sw.key ? "active" : ""}"
            data-pid="${p.id}"
            data-color="${sw.key}"
            title="${sw.label}"
            aria-label="${sw.label} finish"
            style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}">
          </button>
        `).join("")}
      </div>` : "";

    return `
      <article class="p-card" data-pid="${p.id}">
        <div class="p-stage" data-open-id="${p.id}">
          <img src="${p.thumb}" alt="${p.name} (${p.code}) — Bhattarai Furniture Butwal" loading="lazy" />
          <div class="p-glare"></div>
          <div class="p-top-actions">
            <span class="p-pill-3d">3D</span>
            <button type="button" class="p-wish-btn ${saved ? "saved" : ""}" data-wish-id="${p.id}" aria-label="Save to shortlist">
              ${SVG.heart}
            </button>
          </div>
          <div class="p-quick-bar">
            <button type="button" class="p-quick-btn light" data-open-id="${p.id}">${SVG.cube} 3D View</button>
            <button type="button" class="p-quick-btn" data-room-id="${p.id}">${SVG.home} In Room</button>
          </div>
        </div>
        <div class="p-info">
          <div class="p-meta-line">
            <span class="p-code">${p.code}</span>
            ${p.warranty ? `<span class="p-code" style="color:var(--accent);">${p.warranty}</span>` : ""}
          </div>
          <h3 class="p-name" data-open-id="${p.id}">${p.name}</h3>
          ${swatches}
          <div class="p-price-row">
            <span class="p-price">${p.priceLabel}</span>
            <a class="section-link" style="font-size:12px;" href="${waUrl(`Namaste Bhattarai Furniture! I am interested in ${p.code} - ${p.name} (${p.priceLabel}).`)}" target="_blank" rel="noopener">Enquire</a>
          </div>
        </div>
      </article>
    `;
  }).join("");

  // Restore any cached color previews
  shown.forEach(p => {
    const activeColor = state.cardColors.get(p.id);
    if (activeColor && activeColor !== "original") {
      const img = qs(`.p-card[data-pid="${p.id}"] .p-stage img`, grid);
      if (img) getRecoloredImage(p.thumb, activeColor, 460).then(u => { img.src = u; });
    }
  });

  // 3D Tilt + Dynamic Specular Glare
  qsa(".p-stage", grid).forEach(stage => {
    const glare = qs(".p-glare", stage);
    stage.addEventListener("pointermove", e => {
      if (e.pointerType === "touch") return;
      const r = stage.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      stage.style.transform = `rotateY(${((px - 0.5) * 12).toFixed(1)}deg) rotateX(${(-(py - 0.5) * 10).toFixed(1)}deg)`;
      if (glare) {
        glare.style.background = `radial-gradient(circle at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(255,255,255,0.32), transparent 58%)`;
      }
    });
    stage.addEventListener("pointerleave", () => {
      stage.style.transform = "rotateY(0deg) rotateX(0deg)";
    });
  });

  // Events
  qsa("[data-open-id]", grid).forEach(el => {
    el.addEventListener("click", e => {
      if (e.target.closest("[data-room-id]") || e.target.closest("[data-wish-id]")) return;
      const prod = allProducts.find(x => x.id === el.dataset.openId);
      if (prod) openModal(prod);
    });
  });

  qsa("[data-room-id]", grid).forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const prod = allProducts.find(x => x.id === btn.dataset.roomId);
      if (prod) sendProductToRoom(prod, state.cardColors.get(prod.id) || "original");
    });
  });

  qsa("[data-wish-id]", grid).forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const prod = allProducts.find(x => x.id === btn.dataset.wishId);
      if (prod) toggleShortlist(prod, state.cardColors.get(prod.id) || "original");
    });
  });

  qsa(".sw-dot", grid).forEach(dot => {
    dot.addEventListener("click", async e => {
      e.stopPropagation();
      const pid = dot.dataset.pid;
      const colorKey = dot.dataset.color;
      const prod = allProducts.find(x => x.id === pid);
      if (!prod) return;
      state.cardColors.set(pid, colorKey);
      const card = dot.closest(".p-card");
      qsa(".sw-dot", card).forEach(d => d.classList.toggle("active", d === dot));
      const img = qs(".p-stage img", card);
      if (img) {
        img.style.opacity = "0.55";
        const newSrc = await getRecoloredImage(prod.thumb, colorKey, 460);
        img.src = newSrc;
        img.style.opacity = "1";
      }
    });
  });

  if (loadWrap) loadWrap.style.display = visibleCount < filtered.length ? "block" : "none";
}

// ---------- Cinema 3D Product Viewer Modal ----------
function setupModal() {
  const modal = qs("#productModal");
  if (!modal) return;

  qs("#modalCloseBtn")?.addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeModal();
      qs("#shortlistDrawer")?.classList.remove("open");
    }
  });

  const stage = qs("#viewerCanvas");
  let dragging = false, sx = 0, sy = 0, bRotY = 0, bRotX = 0;

  if (stage) {
    stage.addEventListener("pointerdown", e => {
      if (e.target.closest(".viewer-toolbar")) return;
      dragging = true;
      state.modalAutoOrbit = false;
      updateAutoBtn();
      sx = e.clientX; sy = e.clientY;
      bRotY = state.modalRotY; bRotX = state.modalRotX;
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      if (!dragging) return;
      state.modalRotY = Math.max(-36, Math.min(36, bRotY + (e.clientX - sx) * 0.25));
      state.modalRotX = Math.max(-22, Math.min(22, bRotX - (e.clientY - sy) * 0.2));
      apply3dTransform();
    });
    const end = () => { dragging = false; };
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);
  }

  qs("#modalZoom")?.addEventListener("input", e => {
    state.modalZoom = parseFloat(e.target.value);
    apply3dTransform();
  });

  qs("#modalReset3d")?.addEventListener("click", () => {
    state.modalRotX = 0; state.modalRotY = 0; state.modalZoom = 1; state.modalAutoOrbit = false;
    const z = qs("#modalZoom"); if (z) z.value = "1";
    updateAutoBtn(); apply3dTransform();
  });

  qs("#modalAuto3d")?.addEventListener("click", () => {
    state.modalAutoOrbit = !state.modalAutoOrbit;
    updateAutoBtn();
  });

  qs("#modalTryRoom")?.addEventListener("click", () => {
    if (!state.modalProduct) return;
    const p = state.modalProduct, c = state.modalColor;
    closeModal();
    sendProductToRoom(p, c);
  });

  qs("#modalWishBtn")?.addEventListener("click", () => {
    if (!state.modalProduct) return;
    toggleShortlist(state.modalProduct, state.modalColor);
    updateModalWishBtn();
  });

  let tick = 0;
  setInterval(() => {
    if (state.modalAutoOrbit && modal.classList.contains("open")) {
      tick += 0.055;
      state.modalRotY = Math.sin(tick) * 20;
      state.modalRotX = Math.cos(tick * 0.7) * 6;
      apply3dTransform();
    }
  }, 30);
}

function updateAutoBtn() {
  const b = qs("#modalAuto3d");
  if (b) b.textContent = state.modalAutoOrbit ? "Pause Spin" : "Auto 3D";
}

function updateModalWishBtn() {
  const b = qs("#modalWishBtn");
  if (!b || !state.modalProduct) return;
  const saved = isShortlisted(state.modalProduct.id);
  b.innerHTML = `${SVG.heart} ${saved ? "Saved in Shortlist" : "Add to Shortlist"}`;
}

function apply3dTransform() {
  const frame = qs("#viewer3dStage");
  if (!frame) return;
  frame.style.transform = `scale(${state.modalZoom}) rotateY(${state.modalRotY.toFixed(2)}deg) rotateX(${state.modalRotX.toFixed(2)}deg)`;
}

async function openModal(product) {
  const modal = qs("#productModal");
  if (!modal) return;
  state.modalProduct = product;
  state.modalColor = state.cardColors.get(product.id) || "original";
  state.modalRotX = 3; state.modalRotY = -6; state.modalZoom = 1; state.modalAutoOrbit = false;
  const z = qs("#modalZoom"); if (z) z.value = "1";
  updateAutoBtn();

  qs("#modalTitle").textContent = product.name;
  qs("#modalPrice").textContent = product.priceLabel;

  const specs = [
    { k: "Model Code", v: product.code },
    { k: "Collection", v: product.subcategory || product.category },
    ...(product.dimensions ? [{ k: "Dimensions", v: product.dimensions }] : []),
    ...(product.warranty ? [{ k: "Warranty", v: product.warranty }] : [{ k: "Delivery", v: "Butwal & All Nepal" }])
  ];
  qs("#modalSpecs").innerHTML = specs.map(s => `<div class="spec-cell"><small>${s.k}</small><strong>${s.v}</strong></div>`).join("");

  const swWrap = qs("#modalSwatchWrap");
  const swGrid = qs("#modalSwatches");
  if (product.supportsColor && swWrap && swGrid) {
    swWrap.style.display = "block";
    swGrid.innerHTML = COLOR_SWATCHES.map(sw => `
      <button type="button" class="finish-pill ${state.modalColor === sw.key ? "active" : ""}" data-mcolor="${sw.key}">
        <i style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}"></i>${sw.label}
      </button>
    `).join("");
    qsa("[data-mcolor]", swGrid).forEach(btn => btn.addEventListener("click", () => setModalColor(btn.dataset.mcolor)));
  } else if (swWrap) {
    swWrap.style.display = "none";
  }

  updateModalWishBtn();
  await refreshModalImageAndLinks();
  apply3dTransform();
  modal.classList.add("open");
}

async function setModalColor(colorKey) {
  state.modalColor = colorKey;
  if (state.modalProduct) state.cardColors.set(state.modalProduct.id, colorKey);
  qsa("#modalSwatches .finish-pill").forEach(b => b.classList.toggle("active", b.dataset.mcolor === colorKey));
  await refreshModalImageAndLinks();
}

async function refreshModalImageAndLinks() {
  const p = state.modalProduct;
  if (!p) return;
  const imgEl = qs("#modalImg");
  if (imgEl) {
    imgEl.alt = `${p.name} (${p.code}) — Bhattarai Furniture Butwal`;
    imgEl.src = state.modalColor === "original" ? p.img : await getRecoloredImage(p.img, state.modalColor, 960);
  }
  const colorLabel = COLOR_SWATCHES.find(s => s.key === state.modalColor)?.label || "Original";
  const waBtn = qs("#modalWaBtn");
  if (waBtn) {
    waBtn.href = waUrl(`Namaste Bhattarai Furniture! Please share details & availability for ${p.code} - ${p.name} (${colorLabel} finish, ${p.priceLabel}).`);
  }
}

function closeModal() {
  qs("#productModal")?.classList.remove("open");
  state.modalAutoOrbit = false;
}

// ---------- Shortlist Drawer ----------
function setupShortlistDrawer() {
  const drawer = qs("#shortlistDrawer");
  if (!drawer) return;
  qs("#openShortlistBtn")?.addEventListener("click", () => {
    renderShortlistDrawer();
    drawer.classList.add("open");
  });
  qs("#closeShortlistBtn")?.addEventListener("click", () => drawer.classList.remove("open"));
  drawer.addEventListener("click", e => { if (e.target === drawer) drawer.classList.remove("open"); });
}

function renderShortlistDrawer() {
  const body = qs("#shortlistBody");
  const totalEl = qs("#shortlistTotal");
  const waBtn = qs("#shortlistWaBtn");
  if (!body) return;

  const entries = state.shortlist
    .map(item => ({ ...item, prod: allProducts.find(p => p.id === item.id) }))
    .filter(x => x.prod);

  if (!entries.length) {
    body.innerHTML = `<p style="color:var(--muted);font-size:14px;text-align:center;margin:40px 0;">Your shortlist is empty. Tap the heart icon on any sofa, bed, wardrobe, or dining set to save pieces here.</p>`;
    if (totalEl) totalEl.textContent = "Rs. 0";
    if (waBtn) waBtn.href = waUrl("Namaste Bhattarai Furniture! I would like to enquire about furniture.");
    return;
  }

  let est = 0;
  body.innerHTML = entries.map(({ prod, color }) => {
    if (prod.price) est += prod.price;
    const cLabel = COLOR_SWATCHES.find(s => s.key === color)?.label || "Original";
    return `
      <div class="shortlist-item">
        <img src="${prod.thumb}" alt="${prod.name}" />
        <div>
          <div style="font-size:11px;color:var(--muted);font-weight:700;">${prod.code} • ${cLabel}</div>
          <div style="font-size:13.5px;font-weight:600;">${prod.name}</div>
          <div style="font-size:13px;font-weight:700;color:var(--accent);">${prod.priceLabel}</div>
        </div>
        <button type="button" class="icon-btn" style="width:32px;height:32px;" data-rm-wish="${prod.id}" aria-label="Remove">${SVG.trash}</button>
      </div>
    `;
  }).join("");

  qsa("[data-rm-wish]", body).forEach(btn => {
    btn.addEventListener("click", () => {
      const prod = allProducts.find(p => p.id === btn.dataset.rmWish);
      if (prod) toggleShortlist(prod);
    });
  });

  if (totalEl) totalEl.textContent = est ? `Rs. ${est.toLocaleString("en-IN")}` : "Ask for Quote";
  if (waBtn) {
    const lines = entries.map(({ prod, color }) => `- ${prod.code} ${prod.name} (${COLOR_SWATCHES.find(s => s.key === color)?.label || "Original"}, ${prod.priceLabel})`).join("\n");
    waBtn.href = waUrl(`Namaste Bhattarai Furniture! Here is my shortlisted furniture package:\n${lines}\n\nPlease share best package price & delivery to Butwal.`);
  }
}

// ---------- Architectural Room & Hall Visualizer ----------
function setupRoomStudio() {
  const stage = qs("#roomViewport");
  if (!stage) return;

  qsa("[data-scene]").forEach(btn => {
    btn.addEventListener("click", () => {
      state.room.scene = btn.dataset.scene;
      qsa("[data-scene]").forEach(b => b.classList.toggle("active", b === btn));
      if (state.room.scene === "upload" && !state.room.uploadedUrl) {
        qs("#roomPhotoInput")?.click();
      }
      renderRoomBackdrop();
    });
  });

  qs("#roomPhotoBtn")?.addEventListener("click", () => qs("#roomPhotoInput")?.click());
  qs("#roomPhotoInput")?.addEventListener("change", e => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      state.room.uploadedUrl = ev.target.result;
      state.room.scene = "upload";
      qsa("[data-scene]").forEach(b => b.classList.toggle("active", b.dataset.scene === "upload"));
      renderRoomBackdrop();
    };
    reader.readAsDataURL(file);
  });

  qsa("[data-wall]").forEach(btn => btn.addEventListener("click", () => {
    state.room.wall = btn.dataset.wall;
    qsa("[data-wall]").forEach(b => b.classList.toggle("active", b === btn));
    renderRoomBackdrop();
  }));
  qsa("[data-floor]").forEach(btn => btn.addEventListener("click", () => {
    state.room.floor = btn.dataset.floor;
    qsa("[data-floor]").forEach(b => b.classList.toggle("active", b === btn));
    renderRoomBackdrop();
  }));

  const sel = qs("#roomProductSelect");
  if (sel) {
    const picks = [
      ...allProducts.filter(p => p.category === "sofas").slice(0, 12),
      ...allProducts.filter(p => p.category === "beds").slice(0, 8),
      ...allProducts.filter(p => p.category === "wardrobes").slice(0, 8),
      ...allProducts.filter(p => p.category === "dining").slice(0, 6),
      ...allProducts.filter(p => p.category === "tables").slice(0, 6),
      ...allProducts.filter(p => p.category === "decor").slice(0, 6)
    ];
    sel.innerHTML = picks.map(p => `<option value="${p.id}">${p.code} — ${p.name} (${p.priceLabel})</option>`).join("");
  }

  qs("#roomReplaceBtn")?.addEventListener("click", () => {
    const prod = allProducts.find(p => p.id === qs("#roomProductSelect")?.value);
    if (!prod) return;
    const cur = getSelectedRoomItem();
    if (cur) {
      cur.product = prod;
      cur.color = prod.supportsColor ? cur.color : "original";
      renderRoomItems();
    } else {
      addRoomItem(prod, "original", 50, 65, 48);
    }
  });

  qs("#roomAddBtn")?.addEventListener("click", () => {
    const prod = allProducts.find(p => p.id === qs("#roomProductSelect")?.value);
    if (prod) addRoomItem(prod, "original", 72, 70, 26);
  });

  qs("#roomSize")?.addEventListener("input", e => {
    const cur = getSelectedRoomItem();
    if (!cur) return;
    cur.sizePct = parseInt(e.target.value, 10);
    qs("#roomSizeVal").textContent = cur.sizePct + "%";
    updateSelectedRoomItemStyle();
  });

  qs("#roomAngle")?.addEventListener("input", e => {
    const cur = getSelectedRoomItem();
    if (!cur) return;
    cur.angleDeg = parseInt(e.target.value, 10);
    qs("#roomAngleVal").textContent = cur.angleDeg + "°";
    updateSelectedRoomItemStyle();
  });

  qs("#roomFlipBtn")?.addEventListener("click", () => {
    const cur = getSelectedRoomItem();
    if (!cur) return;
    cur.flip = !cur.flip;
    updateSelectedRoomItemStyle();
  });

  qs("#roomRemoveBtn")?.addEventListener("click", () => {
    if (state.room.items.length <= 1) return;
    state.room.items = state.room.items.filter(it => it.uid !== state.room.selectedUid);
    state.room.selectedUid = state.room.items[0]?.uid || null;
    renderRoomItems();
  });

  const rSw = qs("#roomSwatches");
  if (rSw) {
    rSw.innerHTML = COLOR_SWATCHES.map(sw => `
      <button type="button" class="sw-dot" data-rcolor="${sw.key}" title="${sw.label}" style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}"></button>
    `).join("");
    qsa("[data-rcolor]", rSw).forEach(dot => {
      dot.addEventListener("click", () => {
        const cur = getSelectedRoomItem();
        if (!cur || !cur.product.supportsColor) return;
        cur.color = dot.dataset.rcolor;
        renderRoomItems();
      });
    });
  }

  qs("#roomDownloadBtn")?.addEventListener("click", downloadRoomPreview);

  const initialProd = allProducts.find(p => p.code === "BF-009" && state.category === "all")
    || allProducts.find(p => p.featured && (state.category === "all" || p.category === state.category))
    || allProducts[0];
  if (initialProd) addRoomItem(initialProd, "original", 48, 65, 50);

  // Pair a subtle plant stand on Living Hall default so the studio feels alive immediately
  const stand = allProducts.find(p => p.category === "decor");
  if (stand && state.category === "all") {
    state.room.items.push({ uid: "ri_decor", product: stand, color: "original", xPct: 84, yPct: 60, sizePct: 19, angleDeg: 0, flip: false });
    renderRoomItems();
  }

  renderRoomBackdrop();
}

function sendProductToRoom(product, colorKey = "original") {
  const cur = getSelectedRoomItem();
  if (cur) {
    cur.product = product;
    cur.color = product.supportsColor ? colorKey : "original";
    renderRoomItems();
  } else {
    addRoomItem(product, colorKey, 50, 65, 48);
  }
  const selBox = qs("#roomProductSelect");
  if (selBox && [...selBox.options].some(o => o.value === product.id)) selBox.value = product.id;
  qs("#room-studio")?.scrollIntoView({ behavior: "smooth" });
}

function addRoomItem(product, color = "original", xPct = 50, yPct = 64, sizePct = 46) {
  const uid = "ri_" + Math.random().toString(36).slice(2, 8);
  state.room.items.push({ uid, product, color, xPct, yPct, sizePct, angleDeg: 0, flip: false });
  state.room.selectedUid = uid;
  renderRoomItems();
}

function getSelectedRoomItem() {
  return state.room.items.find(it => it.uid === state.room.selectedUid) || state.room.items[0] || null;
}

// Renders architectural interior perspective onto canvas (natural light, wall molding, oak/marble/walnut floor)
function drawArchitecturalRoom(canvas, scene, wallHex, floorType) {
  const w = canvas.width = 1200;
  const h = canvas.height = 750;
  const ctx = canvas.getContext("2d");

  const horizonY = 478;

  // Back wall with subtle top-to-bottom daylight gradient
  const wGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  wGrad.addColorStop(0, wallHex);
  wGrad.addColorStop(1, shadeHex(wallHex, -10));
  ctx.fillStyle = wGrad;
  ctx.fillRect(0, 0, w, horizonY);

  // Subtle side perspective walls with ambient occlusion
  const lWall = ctx.createLinearGradient(0, 0, 125, 0);
  lWall.addColorStop(0, "rgba(20,18,16,0.13)");
  lWall.addColorStop(1, "rgba(20,18,16,0.015)");
  ctx.fillStyle = lWall;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(118, 42); ctx.lineTo(118, horizonY); ctx.lineTo(0, horizonY + 46);
  ctx.closePath(); ctx.fill();

  const rWall = ctx.createLinearGradient(w, 0, w - 125, 0);
  rWall.addColorStop(0, "rgba(20,18,16,0.11)");
  rWall.addColorStop(1, "rgba(20,18,16,0.01)");
  ctx.fillStyle = rWall;
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w - 118, 42); ctx.lineTo(w - 118, horizonY); ctx.lineTo(w, horizonY + 46);
  ctx.closePath(); ctx.fill();

  // Architectural wall detailing by room type
  ctx.strokeStyle = "rgba(20,18,16,0.075)";
  ctx.lineWidth = 2;
  if (scene === "hall") {
    // Tall sunlit architectural window on right-center + minimalist molding frame left
    ctx.strokeRect(170, 92, 390, 290);
    ctx.strokeRect(182, 104, 366, 266);

    // Sunlit window recess
    const winX = 720, winY = 66, winW = 310, winH = 316;
    const sky = ctx.createLinearGradient(winX, winY, winX, winY + winH);
    sky.addColorStop(0, "#e6f0f8");
    sky.addColorStop(1, "#faf6ee");
    ctx.fillStyle = sky;
    ctx.fillRect(winX, winY, winW, winH);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 10;
    ctx.strokeRect(winX, winY, winW, winH);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(winX + winW / 2, winY); ctx.lineTo(winX + winW / 2, winY + winH);
    ctx.moveTo(winX, winY + winH * 0.55); ctx.lineTo(winX + winW, winY + winH * 0.55);
    ctx.stroke();

    // Soft daylight floor spill from window
    const beam = ctx.createLinearGradient(winX, winY + winH, winX - 240, h);
    beam.addColorStop(0, "rgba(255,250,238,0.34)");
    beam.addColorStop(1, "rgba(255,250,238,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(winX, winY + winH);
    ctx.lineTo(winX + winW, winY + winH);
    ctx.lineTo(winX + winW - 140, h);
    ctx.lineTo(winX - 240, h);
    ctx.closePath(); ctx.fill();
  } else if (scene === "bedroom") {
    // Wainscoting + calm centered architectural panel behind headboard
    ctx.fillStyle = "rgba(20,18,16,0.03)";
    ctx.fillRect(280, 74, 640, 390);
    ctx.strokeRect(298, 92, 604, 354);
    ctx.strokeRect(145, 110, 115, 290);
    ctx.strokeRect(940, 110, 115, 290);
  } else {
    // Dining room recessed gallery frame + warm pendant glow
    ctx.strokeRect(230, 86, 740, 290);
    const glow = ctx.createRadialGradient(600, 130, 10, 600, 130, 240);
    glow.addColorStop(0, "rgba(255,244,220,0.55)");
    glow.addColorStop(1, "rgba(255,244,220,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(360, 0, 480, 380);
  }

  // Crisp baseboard skirting
  ctx.fillStyle = "#faf8f5";
  ctx.fillRect(0, horizonY - 14, w, 14);
  ctx.fillStyle = "rgba(20,18,16,0.12)";
  ctx.fillRect(0, horizonY - 1, w, 2);

  // Floor perspective surface
  const floorColors = {
    oak: ["#d8c2a5", "#c5aa86", "rgba(95,65,36,0.12)"],
    marble: ["#ebe8e3", "#dcd7cf", "rgba(80,75,70,0.08)"],
    walnut: ["#9a7454", "#7b593c", "rgba(35,20,10,0.18)"]
  };
  const [fTop, fBot, fLine] = floorColors[floorType] || floorColors.oak;
  const fGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  fGrad.addColorStop(0, fTop);
  fGrad.addColorStop(1, fBot);
  ctx.fillStyle = fGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Perspective plank / tile joints converging toward room vanishing point
  ctx.strokeStyle = fLine;
  ctx.lineWidth = 1.5;
  const vpX = w / 2, vpY = horizonY - 260;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(vpX + i * 74, horizonY);
    ctx.lineTo(vpX + i * 195, h);
    ctx.stroke();
  }
  const rows = floorType === "marble" ? [512, 560, 622, 700] : [502, 534, 574, 624, 686];
  rows.forEach(ry => {
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(w, ry);
    ctx.stroke();
  });

  // Soft wall-to-floor ambient shadow
  const ao = ctx.createLinearGradient(0, horizonY, 0, horizonY + 34);
  ao.addColorStop(0, "rgba(20,18,16,0.14)");
  ao.addColorStop(1, "rgba(20,18,16,0)");
  ctx.fillStyle = ao;
  ctx.fillRect(0, horizonY, w, 34);
}

function shadeHex(hex, amt) {
  const num = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, (num >> 16) + amt));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amt));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

function renderRoomBackdrop() {
  const canvas = qs("#roomCanvasBg");
  const photo = qs("#roomPhotoBg");
  const customCtrl = qs("#roomCustomColors");
  if (!canvas || !photo) return;

  if (state.room.scene === "upload" && state.room.uploadedUrl) {
    photo.src = state.room.uploadedUrl;
    photo.style.display = "block";
    canvas.style.display = "none";
    if (customCtrl) customCtrl.style.display = "none";
    return;
  }

  photo.style.display = "none";
  canvas.style.display = "block";
  if (customCtrl) customCtrl.style.display = "block";
  drawArchitecturalRoom(canvas, state.room.scene, state.room.wall, state.room.floor);
}

async function renderRoomItems() {
  const layer = qs("#roomItemsLayer");
  if (!layer) return;

  layer.innerHTML = state.room.items.map(it => `
    <div class="room-item ${it.uid === state.room.selectedUid ? "selected" : ""}" data-uid="${it.uid}" style="left:${it.xPct}%;top:${it.yPct}%;width:${it.sizePct}%;">
      <img alt="${it.product.name}" draggable="false" />
    </div>
  `).join("");

  for (const it of state.room.items) {
    const el = qs(`.room-item[data-uid="${it.uid}"]`, layer);
    const img = qs("img", el);
    if (img) {
      createFurnitureCutout(it.product.img, it.color, 760).then(url => { img.src = url; });
    }
    applyItemTransform(el, it);

    let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
    el.addEventListener("pointerdown", e => {
      e.stopPropagation();
      state.room.selectedUid = it.uid;
      qsa(".room-item", layer).forEach(n => n.classList.toggle("selected", n.dataset.uid === it.uid));
      syncRoomControls();
      drag = true; sx = e.clientX; sy = e.clientY; ox = it.xPct; oy = it.yPct;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", e => {
      if (!drag) return;
      const r = qs("#roomViewport").getBoundingClientRect();
      it.xPct = Math.max(8, Math.min(92, ox + ((e.clientX - sx) / r.width) * 100));
      it.yPct = Math.max(22, Math.min(90, oy + ((e.clientY - sy) / r.height) * 100));
      el.style.left = it.xPct + "%";
      el.style.top = it.yPct + "%";
    });
    const stop = () => { drag = false; };
    el.addEventListener("pointerup", stop);
    el.addEventListener("pointercancel", stop);
  }

  syncRoomControls();
}

function applyItemTransform(el, it) {
  if (!el) return;
  const scaleX = it.flip ? -1 : 1;
  el.style.width = it.sizePct + "%";
  el.style.transform = `translate(-50%, -50%) perspective(850px) rotateY(${it.angleDeg}deg) scaleX(${scaleX})`;
}

function updateSelectedRoomItemStyle() {
  const cur = getSelectedRoomItem();
  if (!cur) return;
  applyItemTransform(qs(`.room-item[data-uid="${cur.uid}"]`), cur);
  syncRoomWaLink();
}

function syncRoomControls() {
  const cur = getSelectedRoomItem();
  if (!cur) return;
  const sizeInp = qs("#roomSize"), angleInp = qs("#roomAngle");
  if (sizeInp) { sizeInp.value = cur.sizePct; qs("#roomSizeVal").textContent = cur.sizePct + "%"; }
  if (angleInp) { angleInp.value = cur.angleDeg; qs("#roomAngleVal").textContent = cur.angleDeg + "°"; }
  const swWrap = qs("#roomColorBlock");
  if (swWrap) swWrap.style.display = cur.product.supportsColor ? "block" : "none";
  qsa("#roomSwatches .sw-dot").forEach(d => d.classList.toggle("active", d.dataset.rcolor === cur.color));
  const rmBtn = qs("#roomRemoveBtn");
  if (rmBtn) rmBtn.disabled = state.room.items.length <= 1;
  syncRoomWaLink();
}

function syncRoomWaLink() {
  const btn = qs("#roomWaBtn");
  if (!btn) return;
  const summary = state.room.items.map(it => {
    const c = COLOR_SWATCHES.find(s => s.key === it.color)?.label || "Original";
    return `${it.product.code} ${it.product.name} (${c})`;
  }).join(", ");
  btn.href = waUrl(`Namaste Bhattarai Furniture! I previewed these in your Room Studio: ${summary}. Please share pricing & delivery to Butwal.`);
}

async function downloadRoomPreview() {
  const w = 1200, h = 750;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (state.room.scene === "upload" && state.room.uploadedUrl) {
    const bg = new Image();
    bg.src = state.room.uploadedUrl;
    await new Promise(r => { bg.onload = r; });
    ctx.drawImage(bg, 0, 0, w, h);
  } else {
    drawArchitecturalRoom(canvas, state.room.scene, state.room.wall, state.room.floor);
  }

  for (const it of state.room.items) {
    const cutUrl = await createFurnitureCutout(it.product.img, it.color, 760);
    const im = new Image();
    im.src = cutUrl;
    await new Promise(r => { im.onload = r; });
    const drawW = (it.sizePct / 100) * w;
    const drawH = drawW * (im.naturalHeight / im.naturalWidth);
    const cx = (it.xPct / 100) * w;
    const cy = (it.yPct / 100) * h;
    ctx.save();
    ctx.translate(cx, cy);
    if (it.flip) ctx.scale(-1, 1);
    ctx.shadowColor = "rgba(20,18,16,0.32)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 14;
    ctx.drawImage(im, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  const logo = new Image();
  logo.src = "assets/bf-logo.png";
  await new Promise(r => { logo.onload = r; logo.onerror = r; });
  if (logo.naturalWidth) {
    const lw = 200, lh = lw * (logo.naturalHeight / logo.naturalWidth);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(20, 20, lw + 20, lh + 14);
    ctx.drawImage(logo, 30, 27, lw, lh);
  }

  const a = document.createElement("a");
  a.download = "bhattarai-furniture-room-studio.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
}

init();
