import { COLOR_SWATCHES, getRecoloredImage, createFurnitureCutout } from "./recolor.js";

const WHATSAPP_NUM = "9779701755555";
const PHONE_DISPLAY = "+977 9701755555";
const PAGE_SIZE = 24;

let catalogData = null;
let allProducts = [];
let filtered = [];
let visibleCount = PAGE_SIZE;

const state = {
  category: document.body.dataset.defaultCategory || "all",
  priceRange: "all",
  sort: "featured",
  search: "",
  cardColors: new Map(), // productId -> colorKey
  modalProduct: null,
  modalColor: "original",
  modalZoom: 1,
  modalRotX: 0,
  modalRotY: 0,
  modalAutoOrbit: false,
  room: {
    scene: "hall",
    wall: "#f3efe8",
    floor: "#d8c3a8",
    uploadedUrl: null,
    items: [], // { uid, product, color, xPct, yPct, sizePct, angleDeg, flip }
    selectedUid: null
  }
};

const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];

function waUrl(text) {
  return `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(text)}`;
}

// ---------- Boot ----------
async function init() {
  try {
    const res = await fetch("data/products.json");
    catalogData = await res.json();
    allProducts = catalogData.products || [];
  } catch (err) {
    console.error("Failed to load products.json", err);
    return;
  }

  setupHero();
  renderCategories();
  setupFilterListeners();
  applyFilters();
  setupModal();
  setupRoomStudio();
}

// ---------- Hero 3D Showcase ----------
function setupHero() {
  const stage = qs("#heroCard3d");
  const img = qs("#heroSlideImg");
  const titleEl = qs("#heroSlideTitle");
  const priceEl = qs("#heroSlidePrice");
  const dotsEl = qs("#heroDots");
  if (!stage || !img) return;

  const defaultCat = state.category;
  let slides = allProducts.filter(p => p.featured && (defaultCat === "all" || p.category === defaultCat));
  if (slides.length < 4) {
    slides = allProducts.filter(p => defaultCat === "all" ? p.featured : p.category === defaultCat).slice(0, 6);
  }
  if (!slides.length) slides = allProducts.slice(0, 5);
  slides = slides.slice(0, 5);

  let idx = 0;
  function showSlide(i) {
    idx = (i + slides.length) % slides.length;
    const p = slides[idx];
    img.src = p.img;
    img.alt = `${p.name} — Bhattarai Furniture Butwal`;
    if (titleEl) titleEl.textContent = `${p.code} • ${p.name}`;
    if (priceEl) priceEl.textContent = p.priceLabel;
    qsa(".hero-dot", dotsEl).forEach((d, di) => d.classList.toggle("active", di === idx));
  }

  if (dotsEl) {
    dotsEl.innerHTML = slides.map((_, i) => `<button type="button" class="hero-dot ${i === 0 ? "active" : ""}" aria-label="Slide ${i + 1}"></button>`).join("");
    qsa(".hero-dot", dotsEl).forEach((d, i) => d.addEventListener("click", () => showSlide(i)));
  }

  showSlide(0);
  stage.addEventListener("click", () => openModal(slides[idx]));

  // Subtle 3D perspective tilt on hero stage
  stage.addEventListener("pointermove", e => {
    const r = stage.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    stage.style.transform = `rotateY(${(nx * 12).toFixed(2)}deg) rotateX(${(-ny * 10).toFixed(2)}deg)`;
  });
  stage.addEventListener("pointerleave", () => {
    stage.style.transform = "rotateY(0deg) rotateX(0deg)";
  });

  setInterval(() => {
    if (!document.hidden && !qs("#productModal")?.classList.contains("open")) showSlide(idx + 1);
  }, 5500);
}

// ---------- Categories ----------
function renderCategories() {
  const strip = qs("#catStrip");
  const sidebar = qs("#sidebarCats");
  const visualGrid = qs("#catVisualGrid");

  const cats = [{ id: "all", label: "All Furniture", count: allProducts.length }, ...(catalogData.categories || []).filter(c => c.count > 0)];

  if (strip) {
    strip.innerHTML = cats.map(c =>
      `<button type="button" class="cat-pill ${state.category === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>`
    ).join("");
    qsa(".cat-pill", strip).forEach(btn => btn.addEventListener("click", () => {
      setCategory(btn.dataset.cat);
      qs("#catalogue")?.scrollIntoView({ behavior: "smooth" });
    }));
  }

  if (sidebar) {
    sidebar.innerHTML = cats.map(c =>
      `<button type="button" class="filter-opt ${state.category === c.id ? "active" : ""}" data-cat="${c.id}">
        <b>${c.label}</b><span>${c.count}</span>
      </button>`
    ).join("");
    qsa(".filter-opt", sidebar).forEach(btn => btn.addEventListener("click", () => setCategory(btn.dataset.cat)));
  }

  if (visualGrid) {
    const pickThumb = catId => {
      const f = allProducts.find(p => p.category === catId && p.featured) || allProducts.find(p => p.category === catId);
      return f ? f.thumb : "";
    };
    const topCats = (catalogData.categories || []).filter(c => c.count > 0).slice(0, 8);
    visualGrid.innerHTML = topCats.map(c => `
      <button type="button" class="cat-tile" data-cat="${c.id}">
        <img src="${pickThumb(c.id)}" alt="${c.label} in Butwal" loading="lazy">
        <div class="cat-tile-title">${c.label}</div>
        <div class="cat-tile-count">${c.count} items</div>
      </button>
    `).join("");
    qsa(".cat-tile", visualGrid).forEach(tile => tile.addEventListener("click", () => {
      setCategory(tile.dataset.cat);
      qs("#catalogue")?.scrollIntoView({ behavior: "smooth" });
    }));
  }
}

function setCategory(catId) {
  state.category = catId;
  visibleCount = PAGE_SIZE;
  qsa("[data-cat]").forEach(el => el.classList.toggle("active", el.dataset.cat === catId));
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

  const sortSel = qs("#sortSelect");
  if (sortSel) {
    sortSel.addEventListener("change", () => {
      state.sort = sortSel.value;
      applyFilters();
    });
  }

  const filterToggle = qs("#filterToggleBtn");
  const filterPanel = qs("#filterPanel");
  if (filterToggle && filterPanel) {
    filterToggle.addEventListener("click", () => filterPanel.classList.toggle("open"));
  }

  const loadMoreBtn = qs("#loadMoreBtn");
  if (loadMoreBtn) {
    loadMoreBtn.addEventListener("click", () => {
      visibleCount += PAGE_SIZE;
      renderGrid();
    });
  }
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

// ---------- Product Grid ----------
function renderGrid() {
  const grid = qs("#productGrid");
  const countEl = qs("#resultCount");
  const loadMoreWrap = qs("#loadMoreWrap");
  if (!grid) return;

  const shown = filtered.slice(0, visibleCount);
  if (countEl) {
    countEl.textContent = `Showing ${shown.length} of ${filtered.length} products`;
  }

  if (!shown.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;padding:36px;text-align:center;color:var(--muted);background:var(--surface);border-radius:14px;">No matching furniture found. Try clearing filters or search terms.</div>`;
    if (loadMoreWrap) loadMoreWrap.style.display = "none";
    return;
  }

  grid.innerHTML = shown.map(p => {
    const activeColor = state.cardColors.get(p.id) || "original";
    const swatchesHtml = p.supportsColor ? `
      <div class="p-swatches" aria-label="Color options">
        ${COLOR_SWATCHES.map(sw => `
          <button type="button"
            class="sw-dot ${activeColor === sw.key ? "active" : ""}"
            data-pid="${p.id}"
            data-color="${sw.key}"
            title="${sw.label}"
            aria-label="${sw.label}"
            style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}">
          </button>
        `).join("")}
      </div>` : "";

    return `
      <article class="p-card" data-pid="${p.id}">
        <div class="p-media" data-open-id="${p.id}">
          <img src="${p.thumb}" alt="${p.name} (${p.code}) — Bhattarai Furniture Butwal" loading="lazy">
          <div class="p-badges">
            <span class="badge-code">${p.code}</span>
            <span class="badge-3d">3D</span>
          </div>
          <button type="button" class="p-room-btn" data-room-id="${p.id}">In Room</button>
        </div>
        <div class="p-body">
          <h3 class="p-title" data-open-id="${p.id}">${p.name}</h3>
          ${swatchesHtml}
          <div class="p-foot">
            <span class="p-price">${p.priceLabel}</span>
            <a class="btn btn-sm btn-outline" href="${waUrl(`Namaste Bhattarai Furniture! I am interested in ${p.code} - ${p.name} (${p.priceLabel}).`)}" target="_blank" rel="noopener">Order</a>
          </div>
        </div>
      </article>
    `;
  }).join("");

  // Re-apply cached color swatches on re-rendered cards
  shown.forEach(p => {
    const activeColor = state.cardColors.get(p.id);
    if (activeColor && activeColor !== "original") {
      const img = qs(`.p-card[data-pid="${p.id}"] .p-media img`, grid);
      if (img) getRecoloredImage(p.thumb, activeColor, 460).then(u => { img.src = u; });
    }
  });

  // 3D Card Tilt on pointer move
  qsa(".p-media", grid).forEach(media => {
    media.addEventListener("pointermove", e => {
      if (e.pointerType === "touch") return;
      const r = media.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      media.style.transform = `rotateY(${(nx * 14).toFixed(1)}deg) rotateX(${(-ny * 12).toFixed(1)}deg)`;
    });
    media.addEventListener("pointerleave", () => {
      media.style.transform = "rotateY(0deg) rotateX(0deg)";
    });
  });

  // Card clicks
  qsa("[data-open-id]", grid).forEach(el => {
    el.addEventListener("click", e => {
      if (e.target.closest("[data-room-id]")) return;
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

  // Inline Color Swatches on Cards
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
      const img = qs(".p-media img", card);
      if (img) {
        img.style.opacity = "0.65";
        const newSrc = await getRecoloredImage(prod.thumb, colorKey, 460);
        img.src = newSrc;
        img.style.opacity = "1";
      }
    });
  });

  if (loadMoreWrap) {
    loadMoreWrap.style.display = visibleCount < filtered.length ? "block" : "none";
  }
}

// ---------- Interactive 3D Product Viewer Modal ----------
let orbitTimer = null;
function setupModal() {
  const modal = qs("#productModal");
  if (!modal) return;

  qs("#modalCloseBtn")?.addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

  const frame = qs("#viewer3dFrame");
  const stage = qs("#viewerStage");
  let dragging = false, startX = 0, startY = 0, baseRotY = 0, baseRotX = 0;

  if (stage && frame) {
    stage.addEventListener("pointerdown", e => {
      dragging = true;
      state.modalAutoOrbit = false;
      updateAutoBtn();
      startX = e.clientX;
      startY = e.clientY;
      baseRotY = state.modalRotY;
      baseRotX = state.modalRotX;
      stage.setPointerCapture(e.pointerId);
    });
    stage.addEventListener("pointermove", e => {
      if (!dragging) return;
      state.modalRotY = Math.max(-36, Math.min(36, baseRotY + (e.clientX - startX) * 0.25));
      state.modalRotX = Math.max(-22, Math.min(22, baseRotX - (e.clientY - startY) * 0.2));
      apply3dTransform();
    });
    const endDrag = () => { dragging = false; };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
  }

  qs("#modalZoom")?.addEventListener("input", e => {
    state.modalZoom = parseFloat(e.target.value);
    apply3dTransform();
  });

  qs("#modalReset3d")?.addEventListener("click", () => {
    state.modalRotX = 0;
    state.modalRotY = 0;
    state.modalZoom = 1;
    state.modalAutoOrbit = false;
    const z = qs("#modalZoom"); if (z) z.value = "1";
    updateAutoBtn();
    apply3dTransform();
  });

  qs("#modalAuto3d")?.addEventListener("click", () => {
    state.modalAutoOrbit = !state.modalAutoOrbit;
    updateAutoBtn();
  });

  qs("#modalTryRoom")?.addEventListener("click", () => {
    if (!state.modalProduct) return;
    const p = state.modalProduct;
    const c = state.modalColor;
    closeModal();
    sendProductToRoom(p, c);
  });

  let tick = 0;
  orbitTimer = setInterval(() => {
    if (state.modalAutoOrbit && modal.classList.contains("open")) {
      tick += 0.06;
      state.modalRotY = Math.sin(tick) * 20;
      state.modalRotX = Math.cos(tick * 0.7) * 6;
      apply3dTransform();
    }
  }, 30);
}

function updateAutoBtn() {
  const b = qs("#modalAuto3d");
  if (b) b.textContent = state.modalAutoOrbit ? "Pause 3D Spin" : "3D Auto View";
}

function apply3dTransform() {
  const frame = qs("#viewer3dFrame");
  if (!frame) return;
  frame.style.transform = `scale(${state.modalZoom}) rotateY(${state.modalRotY.toFixed(2)}deg) rotateX(${state.modalRotX.toFixed(2)}deg)`;
}

async function openModal(product) {
  const modal = qs("#productModal");
  if (!modal) return;
  state.modalProduct = product;
  state.modalColor = state.cardColors.get(product.id) || "original";
  state.modalRotX = 3;
  state.modalRotY = -6;
  state.modalZoom = 1;
  state.modalAutoOrbit = false;
  updateAutoBtn();
  const z = qs("#modalZoom"); if (z) z.value = "1";

  qs("#modalTitle").textContent = product.name;
  qs("#modalPrice").textContent = product.priceLabel;

  const specs = [
    `Model: ${product.code}`,
    product.subcategory || product.category,
    product.dimensions ? `Size: ${product.dimensions}` : "",
    product.warranty ? product.warranty : ""
  ].filter(Boolean);
  qs("#modalSpecs").innerHTML = specs.map(s => `<span class="spec-pill">${s}</span>`).join("");

  const swWrap = qs("#modalSwatchWrap");
  const swContainer = qs("#modalSwatches");
  if (product.supportsColor && swWrap && swContainer) {
    swWrap.style.display = "block";
    swContainer.innerHTML = COLOR_SWATCHES.map(sw => `
      <button type="button" class="swatch-pill ${state.modalColor === sw.key ? "active" : ""}" data-mcolor="${sw.key}">
        <i style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}"></i>${sw.label}
      </button>
    `).join("");
    qsa("[data-mcolor]", swContainer).forEach(btn => {
      btn.addEventListener("click", () => setModalColor(btn.dataset.mcolor));
    });
  } else if (swWrap) {
    swWrap.style.display = "none";
  }

  await refreshModalImageAndLinks();
  apply3dTransform();
  modal.classList.add("open");
}

async function setModalColor(colorKey) {
  state.modalColor = colorKey;
  if (state.modalProduct) state.cardColors.set(state.modalProduct.id, colorKey);
  qsa("#modalSwatches .swatch-pill").forEach(b => b.classList.toggle("active", b.dataset.mcolor === colorKey));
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
  const msg = `Namaste Bhattarai Furniture! Please share details for ${p.code} - ${p.name} (${colorLabel} finish, ${p.priceLabel}).`;
  const waBtn = qs("#modalWaBtn");
  if (waBtn) waBtn.href = waUrl(msg);
}

function closeModal() {
  qs("#productModal")?.classList.remove("open");
  state.modalAutoOrbit = false;
}

// ---------- Interactive Room & Hall Visualizer ----------
function setupRoomStudio() {
  const stage = qs("#roomStage");
  if (!stage) return;

  // Scene buttons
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

  // Wall & floor pickers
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

  // Quick product selector in Room Studio
  const roomProdSel = qs("#roomProductSelect");
  if (roomProdSel) {
    const picks = [
      ...allProducts.filter(p => p.category === "sofas").slice(0, 12),
      ...allProducts.filter(p => p.category === "beds").slice(0, 8),
      ...allProducts.filter(p => p.category === "wardrobes").slice(0, 8),
      ...allProducts.filter(p => p.category === "dining").slice(0, 6),
      ...allProducts.filter(p => p.category === "tables").slice(0, 6),
      ...allProducts.filter(p => p.category === "decor").slice(0, 6)
    ];
    roomProdSel.innerHTML = picks.map(p => `<option value="${p.id}">${p.code} — ${p.name} (${p.priceLabel})</option>`).join("");
  }

  qs("#roomReplaceBtn")?.addEventListener("click", () => {
    const pid = qs("#roomProductSelect")?.value;
    const prod = allProducts.find(p => p.id === pid);
    if (!prod) return;
    const sel = getSelectedRoomItem();
    if (sel) {
      sel.product = prod;
      sel.color = prod.supportsColor ? sel.color : "original";
      renderRoomItems();
    } else {
      addRoomItem(prod, "original", 50, 65);
    }
  });

  qs("#roomAddBtn")?.addEventListener("click", () => {
    const pid = qs("#roomProductSelect")?.value;
    const prod = allProducts.find(p => p.id === pid);
    if (prod) addRoomItem(prod, "original", 65, 72, 26);
  });

  // Item controls: Size, 3D Angle, Flip, Color, Remove
  qs("#roomSize")?.addEventListener("input", e => {
    const sel = getSelectedRoomItem();
    if (!sel) return;
    sel.sizePct = parseInt(e.target.value, 10);
    qs("#roomSizeVal").textContent = sel.sizePct + "%";
    updateSelectedRoomItemStyle();
  });

  qs("#roomAngle")?.addEventListener("input", e => {
    const sel = getSelectedRoomItem();
    if (!sel) return;
    sel.angleDeg = parseInt(e.target.value, 10);
    qs("#roomAngleVal").textContent = sel.angleDeg + "°";
    updateSelectedRoomItemStyle();
  });

  qs("#roomFlipBtn")?.addEventListener("click", () => {
    const sel = getSelectedRoomItem();
    if (!sel) return;
    sel.flip = !sel.flip;
    updateSelectedRoomItemStyle();
  });

  qs("#roomRemoveBtn")?.addEventListener("click", () => {
    if (state.room.items.length <= 1) return;
    state.room.items = state.room.items.filter(it => it.uid !== state.room.selectedUid);
    state.room.selectedUid = state.room.items[0]?.uid || null;
    renderRoomItems();
  });

  // Room color swatches
  const rSw = qs("#roomSwatches");
  if (rSw) {
    rSw.innerHTML = COLOR_SWATCHES.map(sw => `
      <button type="button" class="sw-dot" data-rcolor="${sw.key}" title="${sw.label}" style="${sw.swatchStyle ? sw.swatchStyle : `background:${sw.hex}`}"></button>
    `).join("");
    qsa("[data-rcolor]", rSw).forEach(dot => {
      dot.addEventListener("click", () => {
        const sel = getSelectedRoomItem();
        if (!sel || !sel.product.supportsColor) return;
        sel.color = dot.dataset.rcolor;
        renderRoomItems();
      });
    });
  }

  qs("#roomDownloadBtn")?.addEventListener("click", downloadRoomPreview);

  // Load initial piece matching default category
  const initialProd = allProducts.find(p => p.featured && (state.category === "all" || p.category === state.category))
    || allProducts.find(p => p.category === "sofas")
    || allProducts[0];
  if (initialProd) {
    addRoomItem(initialProd, "original", 50, 64, 46);
  }
  renderRoomBackdrop();
}

function sendProductToRoom(product, colorKey = "original") {
  const sel = getSelectedRoomItem();
  if (sel) {
    sel.product = product;
    sel.color = product.supportsColor ? colorKey : "original";
    renderRoomItems();
  } else {
    addRoomItem(product, colorKey, 50, 64, 46);
  }
  const selBox = qs("#roomProductSelect");
  if (selBox && [...selBox.options].some(o => o.value === product.id)) selBox.value = product.id;
  qs("#room-studio")?.scrollIntoView({ behavior: "smooth" });
}

function addRoomItem(product, color = "original", xPct = 50, yPct = 64, sizePct = 44) {
  const uid = "ri_" + Math.random().toString(36).slice(2, 8);
  state.room.items.push({ uid, product, color, xPct, yPct, sizePct, angleDeg: 0, flip: false });
  state.room.selectedUid = uid;
  renderRoomItems();
}

function getSelectedRoomItem() {
  return state.room.items.find(it => it.uid === state.room.selectedUid) || state.room.items[0] || null;
}

function renderRoomBackdrop() {
  const svg = qs("#roomBgSvg");
  const photo = qs("#roomPhotoBg");
  const customCtrl = qs("#roomCustomColors");
  if (!svg || !photo) return;

  if (state.room.scene === "upload" && state.room.uploadedUrl) {
    photo.src = state.room.uploadedUrl;
    photo.style.display = "block";
    svg.style.display = "none";
    if (customCtrl) customCtrl.style.display = "none";
    return;
  }

  photo.style.display = "none";
  svg.style.display = "block";
  if (customCtrl) customCtrl.style.display = "block";

  const wall = state.room.wall;
  const floor = state.room.floor;
  const scene = state.room.scene;

  // Clean architectural room perspective SVG (zero AI images!)
  const windowSvg = scene === "hall"
    ? `<rect x="640" y="65" width="240" height="230" fill="#e8f1f7" stroke="#ffffff" stroke-width="10"/>
       <line x1="760" y1="65" x2="760" y2="295" stroke="#ffffff" stroke-width="6"/>
       <line x1="640" y1="180" x2="880" y2="180" stroke="#ffffff" stroke-width="6"/>
       <polygon points="640,295 880,295 790,625 480,625" fill="rgba(255,255,255,0.16)"/>`
    : scene === "bedroom"
    ? `<rect x="260" y="75" width="480" height="220" fill="none" stroke="rgba(0,0,0,0.06)" stroke-width="4" rx="4"/>
       <rect x="60" y="95" width="130" height="190" fill="none" stroke="rgba(0,0,0,0.05)" stroke-width="3"/>
       <rect x="810" y="95" width="130" height="190" fill="none" stroke="rgba(0,0,0,0.05)" stroke-width="3"/>`
    : `<rect x="180" y="75" width="640" height="230" fill="none" stroke="rgba(0,0,0,0.06)" stroke-width="4"/>
       <circle cx="500" cy="140" r="32" fill="rgba(255,250,235,0.65)"/>`;

  svg.innerHTML = `
    <defs>
      <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${wall}" stop-opacity="1"/>
        <stop offset="100%" stop-color="${wall}" stop-opacity="0.88"/>
      </linearGradient>
      <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${floor}" stop-opacity="0.92"/>
        <stop offset="100%" stop-color="${floor}" stop-opacity="1"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="1000" height="405" fill="url(#wallGrad)"/>
    <polygon points="0,0 90,50 90,395 0,430" fill="rgba(0,0,0,0.045)"/>
    <polygon points="1000,0 910,50 910,395 1000,430" fill="rgba(0,0,0,0.045)"/>
    ${windowSvg}
    <rect x="0" y="395" width="1000" height="14" fill="#ffffff" opacity="0.85"/>
    <rect x="0" y="409" width="1000" height="216" fill="url(#floorGrad)"/>
    <line x1="0" y1="409" x2="1000" y2="409" stroke="rgba(0,0,0,0.12)" stroke-width="2"/>
    <line x1="240" y1="409" x2="40" y2="625" stroke="rgba(0,0,0,0.05)" stroke-width="2"/>
    <line x1="500" y1="409" x2="500" y2="625" stroke="rgba(0,0,0,0.05)" stroke-width="2"/>
    <line x1="760" y1="409" x2="960" y2="625" stroke="rgba(0,0,0,0.05)" stroke-width="2"/>
  `;
}

async function renderRoomItems() {
  const layer = qs("#roomItemsLayer");
  if (!layer) return;

  layer.innerHTML = state.room.items.map(it => `
    <div class="room-item ${it.uid === state.room.selectedUid ? "selected" : ""}" data-uid="${it.uid}" style="left:${it.xPct}%;top:${it.yPct}%;width:${it.sizePct}%;">
      <img alt="${it.product.name}" draggable="false"/>
    </div>
  `).join("");

  // Populate transparent cutouts + attach drag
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
      qsa(".room-item", layer).forEach(node => node.classList.toggle("selected", node.dataset.uid === it.uid));
      syncRoomControls();
      drag = true;
      sx = e.clientX;
      sy = e.clientY;
      ox = it.xPct;
      oy = it.yPct;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener("pointermove", e => {
      if (!drag) return;
      const stageRect = qs("#roomStage").getBoundingClientRect();
      it.xPct = Math.max(8, Math.min(92, ox + ((e.clientX - sx) / stageRect.width) * 100));
      it.yPct = Math.max(20, Math.min(90, oy + ((e.clientY - sy) / stageRect.height) * 100));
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
  el.style.transform = `translate(-50%, -50%) perspective(800px) rotateY(${it.angleDeg}deg) scaleX(${scaleX})`;
}

function updateSelectedRoomItemStyle() {
  const sel = getSelectedRoomItem();
  if (!sel) return;
  const el = qs(`.room-item[data-uid="${sel.uid}"]`);
  applyItemTransform(el, sel);
  syncRoomWaLink();
}

function syncRoomControls() {
  const sel = getSelectedRoomItem();
  if (!sel) return;
  const sizeInp = qs("#roomSize");
  const angleInp = qs("#roomAngle");
  if (sizeInp) { sizeInp.value = sel.sizePct; qs("#roomSizeVal").textContent = sel.sizePct + "%"; }
  if (angleInp) { angleInp.value = sel.angleDeg; qs("#roomAngleVal").textContent = sel.angleDeg + "°"; }
  const swWrap = qs("#roomColorBlock");
  if (swWrap) swWrap.style.display = sel.product.supportsColor ? "block" : "none";
  qsa("#roomSwatches .sw-dot").forEach(d => d.classList.toggle("active", d.dataset.rcolor === sel.color));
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
  btn.href = waUrl(`Namaste Bhattarai Furniture! I tried these in the Room Visualizer: ${summary}. Please share best price & delivery in Butwal.`);
}

async function downloadRoomPreview() {
  const stage = qs("#roomStage");
  if (!stage) return;
  const w = 1200, h = 750;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (state.room.scene === "upload" && state.room.uploadedUrl) {
    const bgImg = new Image();
    bgImg.src = state.room.uploadedUrl;
    await new Promise(r => { bgImg.onload = r; });
    ctx.drawImage(bgImg, 0, 0, w, h);
  } else {
    const svg = qs("#roomBgSvg");
    const svgStr = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 625" width="1200" height="750">${svg.innerHTML}</svg>`], { type: "image/svg+xml" });
    const url = URL.createObjectURL(svgBlob);
    const bgImg = new Image();
    bgImg.src = url;
    await new Promise(r => { bgImg.onload = r; });
    ctx.drawImage(bgImg, 0, 0, w, h);
    URL.revokeObjectURL(url);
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
    ctx.shadowColor = "rgba(0,0,0,0.28)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 12;
    ctx.drawImage(im, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // Stamp Bhattarai Furniture logo cleanly
  const logo = new Image();
  logo.src = "assets/bf-logo.png";
  await new Promise(r => { logo.onload = r; logo.onerror = r; });
  if (logo.naturalWidth) {
    const lw = 210, lh = lw * (logo.naturalHeight / logo.naturalWidth);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.fillRect(16, 16, lw + 18, lh + 12);
    ctx.drawImage(logo, 25, 22, lw, lh);
  }

  const a = document.createElement("a");
  a.download = "bhattarai-furniture-room-preview.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
}

init();
