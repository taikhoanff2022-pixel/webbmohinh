const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

function escapeHtml(input) {
  return String(input)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttr(input) {
  return escapeHtml(input);
}

function slugify(input) {
  return String(input)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("READ_FAILED"));
    reader.onload = () => resolve(String(reader.result || ""));
    reader.readAsDataURL(file);
  });
}

let PRODUCTS = [
  {
    id: "goku-ssj",
    name: "Mô hình Goku Super Saiyan",
    price: 329000,
    rating: 4.9,
    inStock: true,
    img: "./goku-super-saiyan.jpg",
    fallbackImg: "https://images.unsplash.com/photo-1626111255200-7e5ae049631b?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "kid-goku-pole",
    name: "Mô hình Kid Goku Gậy Như Ý",
    price: 229000,
    rating: 4.8,
    inStock: true,
    img: "./kid-goku-gay-nhu-y.png",
    fallbackImg: "https://images.unsplash.com/photo-1526401485004-2aa7b75d32d9?auto=format&fit=crop&w=1200&q=80",
  },
  {
    id: "mini-goku-set",
    name: "Bộ sưu tập Mini Goku",
    price: 149000,
    rating: 4.7,
    inStock: false,
    img: "./bo-mini-goku.png",
    fallbackImg: "https://images.unsplash.com/photo-1612197527762-0f6b9a07f66f?auto=format&fit=crop&w=1200&q=80",
  },
];

const BASE_PRODUCTS = PRODUCTS;
const BASE_PRODUCT_IDS = new Set(BASE_PRODUCTS.map((p) => p.id));
PRODUCTS = [...BASE_PRODUCTS];

const PAYMENT = {
  bankCode: "MB",
  bankName: "MB Bank",
  accountNumber: "0904956291",
  accountName: "LE VAN MANH",
};

const SHOP_NAME = "Mô hình in 3D — Mô Hình in 3D Cao Cấp";
const SELLER_EMAIL = "taikhoanff2022@gmail.com";
const ADMIN_EMAIL = SELLER_EMAIL;

const STORAGE_KEY = "saiyan_figure_cart_v1";
const AUTH_USERS_KEY = "saiyan_figure_users_v1";
const AUTH_SESSION_KEY = "saiyan_figure_session_v1";
const PRODUCTS_KEY = "saiyan_figure_products_v1";

const SUPABASE_URL = "https://fovxxvgtxcauwmchblaw.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_MQ5r0bS4fqm9BRS5XqoN7g_-DTIaeYa";
const SUPABASE_TABLE = "products";
const SUPABASE_BUCKET = "product-images";

let supabaseClient = null;
let cloudStoreCache = null;
let cloudSchemaCache = null;

function isUuidLike(input) {
  const s = String(input || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
}

function isSupabaseConfigured() {
  return Boolean(String(SUPABASE_URL || "").trim()) && Boolean(String(SUPABASE_ANON_KEY || "").trim());
}

function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (supabaseClient) return supabaseClient;
  const lib = window.supabase;
  if (!lib?.createClient) return null;
  supabaseClient = lib.createClient(String(SUPABASE_URL).trim(), String(SUPABASE_ANON_KEY).trim());
  return supabaseClient;
}

async function getCloudSession() {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data?.session ?? null;
}

async function detectCloudColumn(sb, column) {
  try {
    const { error } = await sb.from(SUPABASE_TABLE).select(String(column)).limit(1);
    if (!error) return true;
    const msg = String(error.message || "").toLowerCase();
    if (msg.includes("does not exist") && msg.includes("column")) return false;
    if (msg.includes("permission") || msg.includes("row level security") || msg.includes("rls") || msg.includes("jwt")) return null;
    return false;
  } catch {
    return null;
  }
}

async function getCloudSchema() {
  if (cloudSchemaCache) return cloudSchemaCache;
  const sb = getSupabaseClient();
  if (!sb) {
    cloudSchemaCache = {
      keyColumn: "id",
      hasClientId: false,
      hasImg: false,
      hasImageUrl: false,
      hasRating: false,
      hasInStock: false,
      hasFallbackImg: false,
    };
    return cloudSchemaCache;
  }
  const hasClientId = await detectCloudColumn(sb, "client_id");
  if (hasClientId === null) {
    return {
      keyColumn: "id",
      hasClientId: false,
      hasImg: false,
      hasImageUrl: false,
      hasRating: false,
      hasInStock: false,
      hasFallbackImg: false,
    };
  }
  const hasImg = (await detectCloudColumn(sb, "img")) === true;
  const hasImageUrl = (await detectCloudColumn(sb, "image_url")) === true;
  const hasRating = (await detectCloudColumn(sb, "rating")) === true;
  const hasInStock = (await detectCloudColumn(sb, "in_stock")) === true;
  const hasFallbackImg = (await detectCloudColumn(sb, "fallback_img")) === true;
  cloudSchemaCache = {
    keyColumn: hasClientId ? "client_id" : "id",
    hasClientId: hasClientId === true,
    hasImg,
    hasImageUrl,
    hasRating,
    hasInStock,
    hasFallbackImg,
  };
  return cloudSchemaCache;
}

function cloudRowToProduct(row) {
  const id = row?.client_id ?? row?.id;
  const img = row?.img ?? row?.image_url ?? "";
  const rating = Number.isFinite(Number(row?.rating)) ? Number(row.rating) : 4.8;
  const inStock = typeof row?.in_stock === "boolean" ? row.in_stock : true;
  const p = normalizeProduct(
    {
      id,
      name: row?.name,
      price: row?.price,
      rating,
      inStock,
      img,
      fallbackImg: row?.fallback_img,
      createdAt: row?.created_at ? new Date(row.created_at).getTime() : Date.now(),
    },
    { allowCustom: true, allowBase: true },
  );
  return p;
}

function productToCloudRow(p, schema) {
  const s = schema || {
    keyColumn: "id",
    hasClientId: false,
    hasImg: true,
    hasImageUrl: false,
    hasRating: true,
    hasInStock: true,
    hasFallbackImg: true,
  };
  const row = { name: p.name, price: p.price };
  if (s.keyColumn === "id") row.id = p.id;
  else row.client_id = p.id;
  if (s.hasRating) row.rating = p.rating;
  if (s.hasInStock) row.in_stock = Boolean(p.inStock);
  if (s.hasImg) row.img = p.img;
  if (s.hasImageUrl) row.image_url = p.img;
  if (s.hasFallbackImg) row.fallback_img = p.fallbackImg;
  return row;
}

async function reloadCloudStore({ silent = false } = {}) {
  const sb = getSupabaseClient();
  if (!sb) return false;
  const { data, error } = await sb.from(SUPABASE_TABLE).select("*");
  if (error) {
    if (!silent) toast({ title: "Lỗi cloud", text: "Không tải được sản phẩm từ cloud.", icon: "fa-triangle-exclamation" });
    return false;
  }
  const rows = Array.isArray(data) ? data : [];
  const custom = [];
  const overrides = {};
  for (const row of rows) {
    const p = cloudRowToProduct(row);
    if (!p) continue;
    if (BASE_PRODUCT_IDS.has(p.id)) overrides[p.id] = p;
    else custom.push(p);
  }
  custom.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  cloudStoreCache = { custom, overrides };
  return true;
}

async function cloudUpsertProduct(p) {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, reason: "NOT_CONFIGURED" };
  const session = await getCloudSession();
  if (!session) return { ok: false, reason: "NOT_LOGGED_IN" };
  const schema = await getCloudSchema();
  const { error } = await sb.from(SUPABASE_TABLE).upsert(productToCloudRow(p, schema), { onConflict: schema.keyColumn });
  if (error) return { ok: false, reason: "ERROR" };
  await reloadCloudStore({ silent: true });
  return { ok: true };
}

async function cloudDeleteProduct(id) {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, reason: "NOT_CONFIGURED" };
  const session = await getCloudSession();
  if (!session) return { ok: false, reason: "NOT_LOGGED_IN" };
  const schema = await getCloudSchema();
  const { error } = await sb.from(SUPABASE_TABLE).delete().eq(schema.keyColumn, id);
  if (error) return { ok: false, reason: "ERROR" };
  await reloadCloudStore({ silent: true });
  return { ok: true };
}

async function cloudResetAll() {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, reason: "NOT_CONFIGURED" };
  const session = await getCloudSession();
  if (!session) return { ok: false, reason: "NOT_LOGGED_IN" };
  const schema = await getCloudSchema();
  const key = schema.keyColumn;
  const { data, error } = await sb.from(SUPABASE_TABLE).select(String(key)).limit(5000);
  if (error) return { ok: false, reason: "ERROR" };
  const ids = (Array.isArray(data) ? data : []).map((r) => r?.[key]).filter(Boolean);
  if (ids.length) {
    const { error: delErr } = await sb.from(SUPABASE_TABLE).delete().in(String(key), ids);
    if (delErr) return { ok: false, reason: "ERROR" };
  }
  cloudStoreCache = { custom: [], overrides: {} };
  return { ok: true };
}

async function cloudUploadImage(file, productId) {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, reason: "NOT_CONFIGURED" };
  const session = await getCloudSession();
  if (!session) return { ok: false, reason: "NOT_LOGGED_IN" };
  const safeName = slugify(file?.name || "anh") || "anh";
  const path = `products/${productId}/${Date.now()}-${safeName}`;
  const { data, error } = await sb.storage.from(SUPABASE_BUCKET).upload(path, file, {
    upsert: true,
    contentType: file?.type || "image/*",
  });
  if (error || !data?.path) return { ok: false, reason: "ERROR" };
  const pub = sb.storage.from(SUPABASE_BUCKET).getPublicUrl(data.path);
  const url = pub?.data?.publicUrl || "";
  if (!url) return { ok: false, reason: "ERROR" };
  return { ok: true, url };
}

function loadCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    return new Map(
      parsed
        .filter((x) => x && typeof x.id === "string" && Number.isFinite(x.qty))
        .map((x) => [x.id, Math.max(0, Math.floor(x.qty))])
        .filter(([, qty]) => qty > 0),
    );
  } catch {
    return new Map();
  }
}

function saveCart(cart) {
  const payload = Array.from(cart.entries()).map(([id, qty]) => ({ id, qty }));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function cartCount(cart) {
  let count = 0;
  for (const qty of cart.values()) count += qty;
  return count;
}

function cartTotal(cart) {
  let total = 0;
  for (const [id, qty] of cart.entries()) {
    const p = PRODUCTS.find((x) => x.id === id);
    if (p) total += p.price * qty;
  }
  return total;
}

function loadUsers() {
  try {
    const raw = localStorage.getItem(AUTH_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (u) =>
          u &&
          typeof u.email === "string" &&
          typeof u.name === "string" &&
          typeof u.salt === "string" &&
          typeof u.hash === "string",
      )
      .map((u) => ({
        email: String(u.email).toLowerCase(),
        name: String(u.name),
        salt: String(u.salt),
        hash: String(u.hash),
        createdAt: typeof u.createdAt === "number" ? u.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

function normalizeProduct(p, { allowCustom = true, allowBase = false } = {}) {
  if (!p || typeof p !== "object") return null;
  const id = String(p.id || "").trim();
  const name = String(p.name || "").trim();
  const price = Number(p.price);
  const rating = Number(p.rating);
  const inStock = Boolean(p.inStock);
  const img = String(p.img || "").trim();
  const fallbackImg = String(p.fallbackImg || "").trim();
  if (!id || !name) return null;
  const isCustomSlug = id.startsWith("custom-");
  const isCustomUuid = isUuidLike(id);
  if (isCustomSlug || isCustomUuid) {
    if (!allowCustom) return null;
    if (isCustomSlug && !/^custom-[a-z0-9-]{3,80}$/.test(id)) return null;
  } else {
    if (!allowBase) return null;
    if (!/^[a-z0-9-]{2,80}$/.test(id)) return null;
  }
  if (!Number.isFinite(price) || price <= 0) return null;
  if (!Number.isFinite(rating) || rating < 0 || rating > 5) return null;
  if (!img) return null;
  return {
    id,
    name,
    price: Math.round(price),
    rating: Math.round(rating * 10) / 10,
    inStock,
    img,
    fallbackImg:
      fallbackImg ||
      "https://images.unsplash.com/photo-1612197527762-0f6b9a07f66f?auto=format&fit=crop&w=1200&q=80",
    createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
  };
}

function loadProductsStore() {
  try {
    const raw = localStorage.getItem(PRODUCTS_KEY);
    if (!raw) return { custom: [], overrides: {} };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return { custom: parsed, overrides: {} };
    if (!parsed || typeof parsed !== "object") return { custom: [], overrides: {} };
    const custom = Array.isArray(parsed.custom) ? parsed.custom : [];
    const overrides = parsed.overrides && typeof parsed.overrides === "object" ? parsed.overrides : {};
    return { custom, overrides };
  } catch {
    return { custom: [], overrides: {} };
  }
}

function saveProductsStore(store) {
  try {
    localStorage.setItem(PRODUCTS_KEY, JSON.stringify(store));
    return true;
  } catch {
    toast({
      title: "Không lưu được",
      text: "Bộ nhớ trình duyệt có thể đã đầy (ảnh upload quá lớn). Hãy dùng ảnh dung lượng nhỏ hơn.",
      icon: "fa-triangle-exclamation",
    });
    return false;
  }
}

function normalizeStorePayload(input) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!raw) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  let store = null;
  if (Array.isArray(parsed)) store = { custom: parsed, overrides: {} };
  else if (parsed && typeof parsed === "object" && parsed.custom) store = parsed;
  else if (parsed && typeof parsed === "object" && parsed.store) store = parsed.store;
  else if (parsed && typeof parsed === "object") store = parsed;
  if (!store || typeof store !== "object") return null;

  const customRaw = Array.isArray(store.custom) ? store.custom : [];
  const overridesRaw = store.overrides && typeof store.overrides === "object" ? store.overrides : {};

  const custom = customRaw.map((p) => normalizeProduct(p, { allowCustom: true, allowBase: false })).filter(Boolean);

  const overrides = {};
  for (const [id, val] of Object.entries(overridesRaw)) {
    if (!BASE_PRODUCT_IDS.has(id)) continue;
    const normalized = normalizeProduct(val, { allowCustom: false, allowBase: true });
    if (!normalized) continue;
    overrides[id] = normalized;
  }

  return { custom, overrides };
}

function loadCustomProducts() {
  const store = loadProductsStore();
  return store.custom.map((p) => normalizeProduct(p, { allowCustom: true, allowBase: false })).filter(Boolean);
}

function saveCustomProducts(items) {
  const store = loadProductsStore();
  store.custom = items;
  return saveProductsStore(store);
}

function loadProductOverrides() {
  const store = loadProductsStore();
  const out = {};
  const src = store.overrides;
  if (!src || typeof src !== "object") return out;
  for (const [id, val] of Object.entries(src)) {
    if (!BASE_PRODUCT_IDS.has(id)) continue;
    const normalized = normalizeProduct(val, { allowCustom: false, allowBase: true });
    if (!normalized) continue;
    out[id] = normalized;
  }
  return out;
}

function saveProductOverrides(overrides) {
  const store = loadProductsStore();
  store.overrides = overrides;
  return saveProductsStore(store);
}

function getAllProducts() {
  if (isSupabaseConfigured() && cloudStoreCache) {
    const base = BASE_PRODUCTS.map((p) => cloudStoreCache.overrides?.[p.id] ?? p);
    const custom = Array.isArray(cloudStoreCache.custom) ? cloudStoreCache.custom : [];
    return [...base, ...custom];
  }
  const overrides = loadProductOverrides();
  const base = BASE_PRODUCTS.map((p) => overrides[p.id] ?? p);
  const custom = loadCustomProducts();
  return [...base, ...custom];
}

function isAdminUser(user) {
  const email = String(user?.email || "").toLowerCase();
  return email && email === String(ADMIN_EMAIL).toLowerCase();
}

function purgeCartMissing(cart) {
  const ids = new Set(PRODUCTS.map((p) => p.id));
  let changed = false;
  const next = new Map();
  for (const [id, qty] of cart.entries()) {
    if (!ids.has(id)) {
      changed = true;
      continue;
    }
    next.set(id, qty);
  }
  if (changed) saveCart(next);
  return next;
}

function loadSession() {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.email !== "string") return null;
    return { email: String(parsed.email).toLowerCase() };
  } catch {
    return null;
  }
}

function saveSession(email) {
  localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({ email: String(email).toLowerCase() }));
}

function clearSession() {
  localStorage.removeItem(AUTH_SESSION_KEY);
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password, salt) {
  return sha256Hex(`${salt}:${password}`);
}

async function registerUser({ name, email, password }) {
  const users = loadUsers();
  const key = String(email).trim().toLowerCase();
  if (users.some((u) => u.email === key)) {
    return { ok: false, reason: "EMAIL_TAKEN" };
  }
  const salt = randomSalt();
  const hash = await hashPassword(password, salt);
  const user = { email: key, name: String(name).trim(), salt, hash, createdAt: Date.now() };
  saveUsers([user, ...users]);
  saveSession(user.email);
  return { ok: true, user };
}

async function loginUser({ email, password }) {
  const users = loadUsers();
  const key = String(email).trim().toLowerCase();
  const user = users.find((u) => u.email === key);
  if (!user) return { ok: false };
  const hash = await hashPassword(password, user.salt);
  if (hash !== user.hash) return { ok: false };
  saveSession(user.email);
  return { ok: true, user };
}

function ensureMobileMenu() {
  let el = $("#mobileMenu");
  if (el) return el;

  el = document.createElement("div");
  el.id = "mobileMenu";
  el.className = "mobile-menu";
  el.innerHTML = `
    <a href="#home">Trang chủ <i class="fa-solid fa-angle-right"></i></a>
    <a href="#figures">Mô hình <i class="fa-solid fa-angle-right"></i></a>
    <a href="#contact">Liên hệ <i class="fa-solid fa-angle-right"></i></a>
    <div class="mobile-menu__sep"></div>
    <button type="button" data-open-cart>Giỏ hàng <i class="fa-solid fa-bag-shopping"></i></button>
    <button type="button" data-login>Đăng nhập <i class="fa-solid fa-user"></i></button>
    <button type="button" data-register>Đăng ký <i class="fa-solid fa-user-plus"></i></button>
    <button type="button" class="is-hidden" data-open-admin>Admin <i class="fa-solid fa-screwdriver-wrench"></i></button>
  `;
  document.body.appendChild(el);
  return el;
}

function scrollToHash(hash) {
  const id = hash?.replace("#", "");
  if (!id) return;
  const target = document.getElementById(id);
  if (!target) return;
  const nav = $(".nav");
  const navH = nav ? nav.getBoundingClientRect().height : 0;
  const top = window.scrollY + target.getBoundingClientRect().top - navH - 14;
  window.scrollTo({ top, behavior: "smooth" });
}

function createStars(rating) {
  const full = Math.floor(rating);
  const half = rating - full >= 0.45;
  const stars = [];
  for (let i = 0; i < 5; i += 1) {
    if (i < full) stars.push(`<i class="fa-solid fa-star"></i>`);
    else if (i === full && half) stars.push(`<i class="fa-solid fa-star-half-stroke"></i>`);
    else stars.push(`<i class="fa-regular fa-star"></i>`);
  }
  return stars.join("");
}

const catalogState = {
  view: "grid",
  stock: "all",
  sort: "default",
  perPage: 3,
};

function applyCatalogView() {
  const grid = $("#productGrid");
  if (!grid) return;
  grid.classList.toggle("is-list", catalogState.view === "list");
  $$("[data-view]").forEach((btn) => {
    const v = btn.getAttribute("data-view");
    btn.classList.toggle("is-active", v === catalogState.view);
  });
}

function applyCatalog() {
  let items = [...PRODUCTS];

  if (catalogState.stock === "in") items = items.filter((p) => p.inStock);

  if (catalogState.sort === "price_asc") items.sort((a, b) => a.price - b.price);
  if (catalogState.sort === "price_desc") items.sort((a, b) => b.price - a.price);
  if (catalogState.sort === "rating_desc") items.sort((a, b) => b.rating - a.rating);

  const total = items.length;
  const countEl = $("[data-catalog-count]");
  if (countEl) countEl.textContent = String(total);

  const perControl = $("[data-per-page]");
  if (perControl) {
    const per = Number(catalogState.perPage);
    if (Number.isFinite(per) && per > 0) items = items.slice(0, per);
  }

  renderProducts(items);
  applyCatalogView();
  setupReveal();
}

function renderProducts(list) {
  const grid = $("#productGrid");
  if (!grid) return;

  grid.innerHTML = list.map(
    (p) => {
      const name = escapeHtml(p.name);
      const img = escapeAttr(p.img);
      const fallbackImg = escapeAttr(p.fallbackImg);
      return `
      <article class="card product" data-reveal>
        <div class="product__media">
          <button class="product__mediaBtn" type="button" data-view-image="${p.id}" aria-label="Xem ảnh ${name}">
            <img class="product__img" src="${img}" alt="${name}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackImg}'" />
          </button>
        </div>
        <div class="product__body">
          <h3 class="product__name">${name}</h3>
          <div class="product__meta">
            <div class="price">${currency.format(p.price)}</div>
            <div class="rating" aria-label="Đánh giá ${p.rating} trên 5">
              <span class="rating__stars">${createStars(p.rating)}</span>
              <span>${p.rating.toFixed(1)}</span>
            </div>
          </div>
          <div class="product__actions">
            <button class="btn btn--primary btn--mini" type="button" data-add-to-cart="${p.id}">
              Thêm vào giỏ
              <i class="fa-solid fa-plus"></i>
            </button>
            <button class="btn btn--outline btn--mini" type="button" data-buy-now="${p.id}">
              Mua ngay
              <i class="fa-solid fa-bolt"></i>
            </button>
          </div>
        </div>
      </article>
    `;
    },
  ).join("");
}

function setCartOpen(open) {
  const cartEl = $("#cart");
  if (!cartEl) return;
  cartEl.classList.toggle("is-open", open);
  cartEl.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function setAuthOpen(open) {
  const authEl = $("#auth");
  if (!authEl) return;
  authEl.classList.toggle("is-open", open);
  authEl.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function setNoticeOpen(open) {
  const el = $("#notice");
  if (!el) return;
  el.classList.toggle("is-open", open);
  el.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function setLightboxOpen(open) {
  const el = $("#lightbox");
  if (!el) return;
  el.classList.toggle("is-open", open);
  el.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function setPaymentOpen(open) {
  const el = $("#payment");
  if (!el) return;
  el.classList.toggle("is-open", open);
  el.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function setAdminOpen(open) {
  const el = $("#admin");
  if (!el) return;
  el.classList.toggle("is-open", open);
  el.setAttribute("aria-hidden", open ? "false" : "true");
  syncBodyLock();
}

function syncBodyLock() {
  const locked = ["#cart", "#auth", "#notice", "#lightbox", "#payment", "#admin"].some((sel) => {
    const el = $(sel);
    return el?.classList.contains("is-open");
  });
  document.body.style.overflow = locked ? "hidden" : "";
}

function getCartItems(cart) {
  return Array.from(cart.entries())
    .map(([id, qty]) => {
      const p = PRODUCTS.find((x) => x.id === id);
      if (!p) return null;
      return { p, qty };
    })
    .filter(Boolean);
}

function calcCartTotal(cart) {
  let total = 0;
  for (const [id, qty] of cart.entries()) {
    const p = PRODUCTS.find((x) => x.id === id);
    if (!p) continue;
    total += p.price * qty;
  }
  return total;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function createOrderCode() {
  const d = new Date();
  const y = String(d.getFullYear()).slice(-2);
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SF-${y}${m}${day}-${rnd}`;
}

function buildTransferNote(items) {
  const names = items.map((x) => x.p.name).filter(Boolean);
  if (names.length === 0) return "THANH TOAN";
  if (names.length === 1) return names[0];
  return `${names[0]} +${names.length - 1}`;
}

function orderItemsText(items) {
  return items
    .map(({ p, qty }) => `${p.name} × ${qty} = ${currency.format(p.price * qty)}`)
    .join("\n");
}

function ensureOrderIframe() {
  let f = document.querySelector('iframe[name="order_iframe"]');
  if (f instanceof HTMLIFrameElement) return f;
  f = document.createElement("iframe");
  f.name = "order_iframe";
  f.title = "Đơn hàng";
  f.style.display = "none";
  document.body.appendChild(f);
  return f;
}

function sendOrderToSeller(payload) {
  if (location.protocol === "file:") {
    toast({
      title: "Chưa gửi được cho shop",
      text: "Website đang mở dạng file (offline). Hãy mở bằng web server/hosting để gửi đơn tự động.",
      icon: "fa-triangle-exclamation",
    });
    return false;
  }

  ensureOrderIframe();
  const form = document.createElement("form");
  form.action = `https://formsubmit.co/${encodeURIComponent(SELLER_EMAIL)}`;
  form.method = "POST";
  form.target = "order_iframe";
  form.style.display = "none";

  const add = (name, value) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = String(value ?? "");
    form.appendChild(input);
  };

  add("_subject", `${SHOP_NAME} • Đơn hàng mới • ${payload.method === "cash" ? "COD" : "Chuyển khoản"}`);
  add("_captcha", "false");
  add("_template", "table");
  add("_url", location.href);
  if (payload.customerEmail) add("_replyto", payload.customerEmail);

  add("Phương thức", payload.method === "cash" ? "Tiền mặt (COD)" : "Chuyển khoản (QR)");
  add("Khách hàng", payload.customerName);
  add("Email", payload.customerEmail);
  add("Số điện thoại", payload.customerPhone);
  add("Địa chỉ", payload.customerAddress);
  add("Nội dung chuyển khoản", payload.transferNote);
  add("Tổng tiền", currency.format(payload.total));
  add("Sản phẩm", payload.itemsText);
  add("Ghi chú", payload.customerNote);
  add("Thời gian", new Date().toLocaleString("vi-VN"));

  document.body.appendChild(form);
  form.submit();
  window.setTimeout(() => form.remove(), 400);
  return true;
}

function setPaymentMethod(method) {
  const payEl = $("#payment");
  if (!payEl) return;
  payEl.dataset.method = method;

  const methodBtns = $$("[data-pay-method]");
  methodBtns.forEach((b) => {
    const m = b.getAttribute("data-pay-method");
    const isActive = m === method;
    b.classList.toggle("is-active", isActive);
    b.setAttribute("aria-selected", isActive ? "true" : "false");
  });

  $("#paymentTransferBox")?.classList.toggle("is-hidden", method !== "transfer");
  $("#paymentCashBox")?.classList.toggle("is-hidden", method !== "cash");
  $("#paymentTransferInfo")?.classList.toggle("is-hidden", method !== "transfer");
  $("#paymentCashInfo")?.classList.toggle("is-hidden", method !== "cash");

  const titleEl = $("#paymentInfoTitle");
  if (titleEl) titleEl.textContent = method === "cash" ? "Thanh toán tiền mặt (COD)" : "Thông tin chuyển khoản";

  const fineEl = $("#paymentFineprint");
  if (fineEl) {
    fineEl.textContent =
      method === "cash"
        ? "Thanh toán khi nhận hàng. Shop sẽ gọi xác nhận trước khi giao."
        : "Sau khi chuyển khoản, vui lòng liên hệ để xác nhận đơn.";
  }

  const paidBtn = document.querySelector("[data-paid]");
  if (paidBtn) paidBtn.classList.toggle("is-hidden", method !== "transfer");
  const codBtn = document.querySelector("[data-cod-place]");
  if (codBtn) codBtn.classList.toggle("is-hidden", method !== "cash");
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "true");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function openPayment(cart) {
  const items = getCartItems(cart);
  if (items.length === 0) {
    toast({ title: "Giỏ hàng trống", text: "Thêm sản phẩm trước khi thanh toán.", icon: "fa-star" });
    return;
  }
  const out = items.find((x) => !x.p.inStock);
  if (out) {
    toast({ title: "Có sản phẩm hết hàng", text: "Vui lòng xóa sản phẩm hết hàng trước khi thanh toán.", icon: "fa-circle-xmark" });
    return;
  }

  const total = calcCartTotal(cart);
  const note = buildTransferNote(items);

  const bankEl = $("#payBank");
  const accEl = $("#payAcc");
  const nameEl = $("#payName");
  const amountEl = $("#payAmount");
  const noteEl = $("#payNote");
  const totalEl = $("#paymentTotal");
  const itemsEl = $("#paymentItems");

  if (bankEl) bankEl.textContent = PAYMENT.bankName;
  if (accEl) accEl.textContent = PAYMENT.accountNumber;
  if (nameEl) nameEl.textContent = PAYMENT.accountName;
  if (amountEl) amountEl.textContent = currency.format(total);
  if (noteEl) noteEl.textContent = note;
  if (totalEl) totalEl.textContent = currency.format(total);

  const transferPhone = document.getElementById("transferPhone");
  if (transferPhone instanceof HTMLInputElement) transferPhone.value = "";
  const transferAddress = document.getElementById("transferAddress");
  if (transferAddress instanceof HTMLInputElement) transferAddress.value = "";

  if (itemsEl) {
    itemsEl.innerHTML = items
      .map(
        ({ p, qty }) => {
          const name = escapeHtml(p.name);
          const img = escapeAttr(p.img);
          const fallbackImg = escapeAttr(p.fallbackImg);
          return `
        <div class="pay-item">
          <img class="pay-item__img" src="${img}" alt="${name}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackImg}'" />
          <div>
            <div class="pay-item__name">${name}</div>
            <div class="pay-item__meta">${qty} × ${currency.format(p.price)}</div>
          </div>
          <div class="pay-item__meta">${currency.format(p.price * qty)}</div>
        </div>
      `;
        },
      )
      .join("");
  }

  const qrImg = $("#paymentQrImg");
  if (qrImg instanceof HTMLImageElement) {
    const addInfo = encodeURIComponent(note);
    const accName = encodeURIComponent(PAYMENT.accountName);
    const url = `https://img.vietqr.io/image/${encodeURIComponent(PAYMENT.bankCode)}-${encodeURIComponent(PAYMENT.accountNumber)}-compact2.png?amount=${encodeURIComponent(String(total))}&addInfo=${addInfo}&accountName=${accName}`;
    qrImg.onerror = () => {
      qrImg.onerror = null;
      qrImg.removeAttribute("src");
    };
    qrImg.src = url;
  }

  const payEl = $("#payment");
  if (payEl) payEl.dataset.note = note;
  setPaymentMethod("transfer");
  setPaymentOpen(true);
}

function setAuthError(key, message) {
  const el = document.querySelector(`[data-auth-error-for="${CSS.escape(key)}"]`);
  if (el) el.textContent = message || "";
}

function clearAuthErrors() {
  $$("[data-auth-error-for]").forEach((el) => {
    el.textContent = "";
  });
}

function setAuthTab(tab) {
  const tabs = $$("[data-auth-tab]");
  const loginForm = $("#loginForm");
  const registerForm = $("#registerForm");
  if (!loginForm || !registerForm) return;

  tabs.forEach((t) => {
    const isActive = t.getAttribute("data-auth-tab") === tab;
    t.classList.toggle("is-active", isActive);
    t.setAttribute("aria-selected", isActive ? "true" : "false");
  });

  clearAuthErrors();
  loginForm.classList.toggle("is-hidden", tab !== "login");
  registerForm.classList.toggle("is-hidden", tab !== "register");
}

function getCurrentUser() {
  const session = loadSession();
  if (!session) return null;
  const users = loadUsers();
  return users.find((u) => u.email === session.email) ?? null;
}

function updateAuthButtons(user) {
  const buttons = $$("[data-login]");
  buttons.forEach((btn) => {
    const isNavBtn = btn.classList.contains("btn");
    if (user) {
      btn.textContent = "Đăng xuất";
      if (isNavBtn) btn.classList.add("is-logged");
    } else {
      btn.textContent = "Đăng nhập";
      if (isNavBtn) btn.classList.remove("is-logged");
    }
  });

  const registerButtons = $$("[data-register]");
  registerButtons.forEach((btn) => {
    btn.hidden = Boolean(user);
  });

  const adminOk = isAdminUser(user);
  $$("[data-open-admin]").forEach((btn) => {
    btn.classList.toggle("is-hidden", !adminOk);
  });
  if (!adminOk) setAdminOpen(false);
}

function toast({ title, text, icon = "fa-star", tone = "accent", duration = 2600 }) {
  const root = $("#toast");
  if (!root) return;

  const item = document.createElement("div");
  item.className = "toast__item";
  item.innerHTML = `
    <div class="toast__icon" data-tone="${tone}"><i class="fa-solid ${icon}"></i></div>
    <div>
      <div class="toast__title">${title}</div>
      <div class="toast__text">${text}</div>
    </div>
    <button class="toast__close" type="button" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
  `;
  root.prepend(item);
  requestAnimationFrame(() => item.classList.add("is-show"));

  const close = () => {
    item.classList.remove("is-show");
    window.setTimeout(() => item.remove(), 240);
  };
  $(".toast__close", item)?.addEventListener("click", close);
  window.setTimeout(close, Math.max(800, Number(duration) || 2600));
}

function updateCartUI(cart) {
  const countEl = $("[data-cart-count]");
  if (countEl) countEl.textContent = String(cartCount(cart));

  const emptyEl = $("#cartEmpty");
  const itemsEl = $("#cartItems");
  const totalEl = $("#cartTotal");
  if (!itemsEl || !emptyEl || !totalEl) return;

  const hasItems = cart.size > 0;
  emptyEl.style.display = hasItems ? "none" : "block";
  itemsEl.style.display = hasItems ? "flex" : "none";
  totalEl.textContent = currency.format(cartTotal(cart));

  if (!hasItems) {
    itemsEl.innerHTML = "";
    return;
  }

  itemsEl.innerHTML = Array.from(cart.entries())
    .map(([id, qty]) => {
      const p = PRODUCTS.find((x) => x.id === id);
      if (!p) return "";
      const name = escapeHtml(p.name);
      const img = escapeAttr(p.img);
      const fallbackImg = escapeAttr(p.fallbackImg);
      return `
        <div class="cart-item" data-cart-item="${id}">
          <img class="cart-item__img" src="${img}" alt="${name}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackImg}'" />
          <div>
            <div class="cart-item__name">${name}</div>
            <div class="cart-item__price">${currency.format(p.price)}</div>
            <div class="qty" aria-label="Số lượng">
              <button class="qty__btn" type="button" data-qty-dec="${id}" aria-label="Giảm"><i class="fa-solid fa-minus"></i></button>
              <div class="qty__val" data-qty-val="${id}">${qty}</div>
              <button class="qty__btn" type="button" data-qty-inc="${id}" aria-label="Tăng"><i class="fa-solid fa-plus"></i></button>
            </div>
          </div>
          <button class="cart-item__remove" type="button" data-remove="${id}" aria-label="Xóa">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      `;
    })
    .join("");
}

function renderAdminProducts() {
  const root = $("#adminProducts");
  if (!root) return;
  const overrides = isSupabaseConfigured()
    ? cloudStoreCache?.overrides ?? {}
    : loadProductOverrides();
  const overridden = new Set(Object.keys(overrides));

  const base = BASE_PRODUCTS.map((p) => ({
    p: overrides[p.id] ?? p,
    kind: "base",
    isOverridden: overridden.has(p.id),
  }));
  const customSrc = isSupabaseConfigured()
    ? Array.isArray(cloudStoreCache?.custom) ? cloudStoreCache.custom : []
    : loadCustomProducts().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const custom = customSrc.map((p) => ({ p, kind: "custom", isOverridden: false }));
  const items = [...base, ...custom];

  root.innerHTML = items
    .map(({ p, kind, isOverridden }) => {
      const name = escapeHtml(p.name);
      const img = escapeAttr(p.img);
      const fallbackImg = escapeAttr(p.fallbackImg);
      const meta = `${currency.format(p.price)} • ${p.rating.toFixed(1)} ★ • ${p.inStock ? "Còn hàng" : "Hết hàng"} • ${
        kind === "custom" ? "Tự thêm" : isOverridden ? "Mặc định (đã sửa)" : "Mặc định"
      }`;
      return `
        <div class="admin-item" data-admin-item="${p.id}">
          <img class="admin-item__img" src="${img}" alt="${name}" loading="lazy" onerror="this.onerror=null;this.src='${fallbackImg}'" />
          <div>
            <div class="admin-item__name">${name}</div>
            <div class="admin-item__meta">${meta}</div>
          </div>
          <div class="admin-item__actions">
            <button class="admin-item__btn" type="button" data-admin-edit="${p.id}" aria-label="Sửa">
              <i class="fa-solid fa-pen"></i>
            </button>
            ${
              kind === "custom"
                ? `<button class="admin-item__btn" type="button" data-admin-delete="${p.id}" aria-label="Xóa"><i class="fa-solid fa-trash"></i></button>`
                : isOverridden
                  ? `<button class="admin-item__btn" type="button" data-admin-reset-one="${p.id}" aria-label="Reset"><i class="fa-solid fa-rotate-left"></i></button>`
                  : ""
            }
          </div>
        </div>
      `;
    })
    .join("");
}

function addToCart(cart, id, qty = 1) {
  const next = new Map(cart);
  const current = next.get(id) ?? 0;
  next.set(id, Math.max(0, current + qty));
  if ((next.get(id) ?? 0) <= 0) next.delete(id);
  saveCart(next);
  return next;
}

function setQty(cart, id, qty) {
  const next = new Map(cart);
  const q = Math.max(0, Math.floor(qty));
  if (q <= 0) next.delete(id);
  else next.set(id, q);
  saveCart(next);
  return next;
}

function setupReveal() {
  const els = $$("[data-reveal]");
  if (!("IntersectionObserver" in window)) {
    els.forEach((el) => el.classList.add("is-visible"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-visible");
        io.unobserve(e.target);
      }
    },
    { threshold: 0.12 },
  );
  els.forEach((el) => io.observe(el));
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email).trim());
}

function setFieldError(name, message) {
  const el = document.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
  if (el) el.textContent = message || "";
}

function validateContactForm(form) {
  const fullName = form.fullName?.value?.trim() ?? "";
  const email = form.email?.value?.trim() ?? "";
  const message = form.message?.value?.trim() ?? "";

  const errors = {};
  if (fullName.length < 2) errors.fullName = "Vui lòng nhập họ tên (tối thiểu 2 ký tự).";
  if (!validateEmail(email)) errors.email = "Email chưa hợp lệ.";
  if (message.length < 10) errors.message = "Tin nhắn quá ngắn (tối thiểu 10 ký tự).";
  if (message.length > 900) errors.message = "Tin nhắn quá dài (tối đa 900 ký tự).";

  setFieldError("fullName", errors.fullName);
  setFieldError("email", errors.email);
  setFieldError("message", errors.message);

  return { ok: Object.keys(errors).length === 0, values: { fullName, email, message } };
}

async function main() {
  const HOME_NOTICE_SESSION_KEY = "shop_home_notice_seen_v1";
  const HOME_NOTICE_TEXT =
    "Khi quý khách đặt hàng xong, vui lòng gọi hoặc nhắn tin để shop xác nhận đơn trong thời gian sớm nhất nhé.<br>Cảm ơn quý khách đã tin tưởng và ủng hộ Shop.<br>Chúc quý khách 1 ngày tốt lành.";
  let lastHomeNoticeAt = 0;
  const showHomeNotice = (force = false) => {
    const now = Date.now();
    if (!force && sessionStorage.getItem(HOME_NOTICE_SESSION_KEY) === "1") return;
    if (now - lastHomeNoticeAt < 1200) return;
    lastHomeNoticeAt = now;
    sessionStorage.setItem(HOME_NOTICE_SESSION_KEY, "1");
    const textEl = document.getElementById("noticeText");
    if (textEl) textEl.innerHTML = HOME_NOTICE_TEXT;
    setNoticeOpen(true);
  };

  if (isSupabaseConfigured()) {
    const sb = getSupabaseClient();
    if (sb) await reloadCloudStore({ silent: true });
  }

  PRODUCTS = getAllProducts();
  applyCatalog();

  $("#year").textContent = String(new Date().getFullYear());
  showHomeNotice(false);

  let cart = loadCart();
  cart = purgeCartMissing(cart);
  updateCartUI(cart);

  $("[data-filter-stock]")?.addEventListener("change", (e) => {
    const t = e.currentTarget;
    if (!(t instanceof HTMLSelectElement)) return;
    catalogState.stock = t.value;
    applyCatalog();
  });

  $("[data-sort]")?.addEventListener("change", (e) => {
    const t = e.currentTarget;
    if (!(t instanceof HTMLSelectElement)) return;
    catalogState.sort = t.value;
    applyCatalog();
  });

  $("[data-per-page]")?.addEventListener("change", (e) => {
    const t = e.currentTarget;
    if (!(t instanceof HTMLSelectElement)) return;
    catalogState.perPage = Number(t.value) || 3;
    applyCatalog();
  });

  $$("[data-view]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const v = btn.getAttribute("data-view");
      if (v !== "grid" && v !== "list") return;
      catalogState.view = v;
      applyCatalogView();
    }),
  );

  const mobileMenu = ensureMobileMenu();

  const burger = $("[data-burger]");
  const toggleMobileMenu = (open) => {
    const isOpen = open ?? !mobileMenu.classList.contains("is-open");
    mobileMenu.classList.toggle("is-open", isOpen);
    burger?.setAttribute("aria-expanded", isOpen ? "true" : "false");
  };

  burger?.addEventListener("click", () => toggleMobileMenu());
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest("[data-burger]")) return;
    if (t.closest("#mobileMenu")) return;
    toggleMobileMenu(false);
  });

  const handleNavClick = (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute("href");
    if (!href || href === "#") return;
    e.preventDefault();
    toggleMobileMenu(false);
    if (href === "#home") showHomeNotice(true);
    scrollToHash(href);
  };

  document.addEventListener("click", handleNavClick);
  window.addEventListener("hashchange", () => {
    if (location.hash === "#home") showHomeNotice(true);
  });

  if (location.hash) {
    window.setTimeout(() => scrollToHash(location.hash), 50);
  }

  const openCartButtons = $$("[data-open-cart]");
  const closeCartButtons = $$("[data-close-cart]");

  openCartButtons.forEach((b) =>
    b.addEventListener("click", () => {
      setCartOpen(true);
      toggleMobileMenu(false);
    }),
  );
  closeCartButtons.forEach((b) => b.addEventListener("click", () => setCartOpen(false)));

  const authCloseButtons = $$("[data-close-auth]");
  authCloseButtons.forEach((b) =>
    b.addEventListener("click", () => {
      setAuthOpen(false);
    }),
  );

  const lightboxCloseButtons = $$("[data-close-lightbox]");
  lightboxCloseButtons.forEach((b) => b.addEventListener("click", () => setLightboxOpen(false)));

  const paymentCloseButtons = $$("[data-close-payment]");
  paymentCloseButtons.forEach((b) => b.addEventListener("click", () => setPaymentOpen(false)));

  const noticeCloseButtons = $$("[data-close-notice]");
  noticeCloseButtons.forEach((b) => b.addEventListener("click", () => setNoticeOpen(false)));

  const adminCloseButtons = $$("[data-close-admin]");
  adminCloseButtons.forEach((b) => b.addEventListener("click", () => setAdminOpen(false)));

  const authTabs = $$("[data-auth-tab]");
  authTabs.forEach((b) =>
    b.addEventListener("click", () => {
      const tab = b.getAttribute("data-auth-tab");
      if (tab) setAuthTab(tab);
    }),
  );

  let currentUser = getCurrentUser();
  updateAuthButtons(currentUser);
  renderAdminProducts();

  const sbEmail = $("#sbEmail");
  const sbPassword = $("#sbPassword");
  const sbStatus = $("#sbStatus");
  const setSbStatus = (text) => {
    if (sbStatus) sbStatus.textContent = text;
  };
  const updateSbStatus = async () => {
    if (!isSupabaseConfigured()) {
      setSbStatus("Cloud: Chưa cấu hình");
      return;
    }
    const sb = getSupabaseClient();
    if (!sb) {
      setSbStatus("Cloud: Thiếu thư viện");
      return;
    }
    const session = await getCloudSession();
    setSbStatus(session?.user?.email ? `Cloud: Đã đăng nhập (${session.user.email})` : "Cloud: Chưa đăng nhập");
  };
  if (sbEmail instanceof HTMLInputElement) sbEmail.value = currentUser?.email || ADMIN_EMAIL;
  await updateSbStatus();

  $("[data-sb-login]")?.addEventListener("click", async () => {
    const sb = getSupabaseClient();
    if (!sb) {
      toast({ title: "Chưa cấu hình", text: "Chưa cấu hình SUPABASE_URL/SUPABASE_ANON_KEY.", icon: "fa-triangle-exclamation" });
      return;
    }
    const email = (sbEmail instanceof HTMLInputElement ? sbEmail.value : "").trim().toLowerCase();
    const password = sbPassword instanceof HTMLInputElement ? sbPassword.value : "";
    if (!validateEmail(email) || String(password).length < 6) {
      toast({ title: "Thiếu thông tin", text: "Vui lòng nhập email và mật khẩu Supabase.", icon: "fa-triangle-exclamation" });
      return;
    }
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      toast({ title: "Đăng nhập cloud thất bại", text: "Email hoặc mật khẩu không đúng.", icon: "fa-triangle-exclamation" });
      return;
    }
    await reloadCloudStore({ silent: true });
    PRODUCTS = getAllProducts();
    applyCatalog();
    renderAdminProducts();
    await updateSbStatus();
    toast({ title: "Đã kết nối cloud", text: "Bạn có thể thêm/sửa sản phẩm để mọi người cùng thấy.", icon: "fa-circle-check" });
  });

  $("[data-sb-logout]")?.addEventListener("click", async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    await sb.auth.signOut();
    await updateSbStatus();
    toast({ title: "Đã đăng xuất cloud", text: "Đã ngắt kết nối cloud.", icon: "fa-circle-check" });
  });

  let adminEditingId = null;

  const adminForm = $("#adminProductForm");
  const adminFormTitle = $("#adminFormTitle");
  const adminPreviewWrap = $("#adminImgPreviewWrap");
  const adminPreviewImg = $("#adminImgPreview");
  let adminSelectedFile = null;
  let adminSelectedPreviewUrl = "";

  const setAdminPreview = (src) => {
    const val = String(src || "").trim();
    if (adminPreviewWrap) adminPreviewWrap.classList.toggle("is-hidden", !val);
    if (adminSelectedPreviewUrl && adminSelectedPreviewUrl.startsWith("blob:") && adminSelectedPreviewUrl !== val) {
      try {
        URL.revokeObjectURL(adminSelectedPreviewUrl);
      } catch {}
      adminSelectedPreviewUrl = "";
    }
    if (adminPreviewImg instanceof HTMLImageElement) {
      if (!val) {
        adminPreviewImg.removeAttribute("src");
      } else {
        adminPreviewImg.onerror = () => {
          adminPreviewImg.onerror = null;
          adminPreviewImg.removeAttribute("src");
        };
        adminPreviewImg.src = val;
      }
    }
    if (val.startsWith("blob:")) adminSelectedPreviewUrl = val;
  };

  const setAdminMode = (mode, product) => {
    if (!adminForm) return;
    const submitBtn = adminForm.querySelector('button[type="submit"]');
    const cancelBtn = adminForm.querySelector("[data-admin-cancel]");
    const fileEl = adminForm.elements.namedItem("imageFile");
    if (fileEl instanceof HTMLInputElement) fileEl.value = "";
    adminSelectedFile = null;
    if (adminSelectedPreviewUrl && adminSelectedPreviewUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(adminSelectedPreviewUrl);
      } catch {}
      adminSelectedPreviewUrl = "";
    }

    if (mode === "edit" && product) {
      adminEditingId = product.id;
      if (adminFormTitle) adminFormTitle.textContent = "Sửa sản phẩm";
      if (submitBtn instanceof HTMLButtonElement) {
        submitBtn.innerHTML = `Lưu thay đổi <i class="fa-solid fa-floppy-disk"></i>`;
      }
      if (cancelBtn instanceof HTMLButtonElement) cancelBtn.classList.remove("is-hidden");

      const nameEl = adminForm.elements.namedItem("name");
      const priceEl = adminForm.elements.namedItem("price");
      const ratingEl = adminForm.elements.namedItem("rating");
      const imgEl = adminForm.elements.namedItem("img");
      const fallbackEl = adminForm.elements.namedItem("fallbackImg");
      const stockEl = adminForm.elements.namedItem("inStock");

      if (nameEl instanceof HTMLInputElement) nameEl.value = product.name || "";
      if (priceEl instanceof HTMLInputElement) priceEl.value = String(product.price || "");
      if (ratingEl instanceof HTMLInputElement) ratingEl.value = String(product.rating ?? "");
      if (imgEl instanceof HTMLInputElement) imgEl.value = product.img || "";
      if (fallbackEl instanceof HTMLInputElement) fallbackEl.value = product.fallbackImg || "";
      if (stockEl instanceof HTMLInputElement) stockEl.checked = Boolean(product.inStock);

      setAdminPreview(product.img || "");
      return;
    }

    adminEditingId = null;
    if (adminFormTitle) adminFormTitle.textContent = "Thêm sản phẩm";
    if (submitBtn instanceof HTMLButtonElement) {
      submitBtn.innerHTML = `Thêm sản phẩm <i class="fa-solid fa-plus"></i>`;
    }
    if (cancelBtn instanceof HTMLButtonElement) cancelBtn.classList.add("is-hidden");
    adminForm.reset();
    setAdminPreview("");
  };

  const resetAdminForm = () => setAdminMode("add");

  const refreshAll = () => {
    PRODUCTS = getAllProducts();
    cart = purgeCartMissing(cart);
    updateCartUI(cart);
    applyCatalog();
    renderAdminProducts();
  };

  $("[data-admin-export]")?.addEventListener("click", async () => {
    if (!isAdminUser(currentUser)) return;
    const store = loadProductsStore();
    const payload = JSON.stringify({ store }, null, 2);
    const ok = await copyText(payload);
    toast({
      title: ok ? "Đã sao chép" : "Không sao chép được",
      text: ok
        ? "Đã sao chép dữ liệu sản phẩm. Bạn có thể dán sang trình duyệt/máy khác để hiển thị cho người dùng."
        : "Trình duyệt không cho phép sao chép. Hãy thử lại.",
      icon: ok ? "fa-copy" : "fa-triangle-exclamation",
    });
  });

  $("[data-admin-import]")?.addEventListener("click", () => {
    if (!isAdminUser(currentUser)) return;
    const fileEl = document.getElementById("adminImportFile");
    if (fileEl instanceof HTMLInputElement) fileEl.click();
  });

  document.getElementById("adminImportFile")?.addEventListener("change", async (e) => {
    if (!isAdminUser(currentUser)) return;
    const t = e.currentTarget;
    if (!(t instanceof HTMLInputElement)) return;
    const file = t.files?.[0];
    t.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const normalized = normalizeStorePayload(text);
      if (!normalized) {
        toast({ title: "Nhập thất bại", text: "File không đúng định dạng dữ liệu sản phẩm.", icon: "fa-triangle-exclamation" });
        return;
      }
      const ok = saveProductsStore(normalized);
      if (!ok) return;
      resetAdminForm();
      refreshAll();
      toast({ title: "Đã nhập dữ liệu", text: "Danh sách sản phẩm đã được cập nhật.", icon: "fa-circle-check" });
    } catch {
      toast({ title: "Nhập thất bại", text: "Không đọc được file. Vui lòng thử lại.", icon: "fa-triangle-exclamation" });
    }
  });

  $$("[data-open-admin]").forEach((b) =>
    b.addEventListener("click", () => {
      if (!isAdminUser(currentUser)) {
        toast({ title: "Không có quyền", text: "Bạn cần đăng nhập tài khoản admin để mở trang quản trị.", icon: "fa-triangle-exclamation" });
        return;
      }
      setAdminOpen(true);
      if (!adminEditingId) resetAdminForm();
      toggleMobileMenu(false);
    }),
  );

  $$("[data-close-admin]").forEach((b) =>
    b.addEventListener("click", () => {
      setAdminOpen(false);
      resetAdminForm();
    }),
  );

  adminForm?.querySelector("[data-admin-cancel]")?.addEventListener("click", () => {
    resetAdminForm();
  });

  adminForm?.elements?.namedItem("img")?.addEventListener?.("input", () => {
    const imgEl = adminForm?.elements?.namedItem("img");
    adminSelectedFile = null;
    if (imgEl instanceof HTMLInputElement) setAdminPreview(imgEl.value);
  });

  adminForm?.elements?.namedItem("imageFile")?.addEventListener?.("change", () => {
    if (!adminForm) return;
    const fileEl = adminForm.elements.namedItem("imageFile");
    if (!(fileEl instanceof HTMLInputElement)) return;
    const file = fileEl.files?.[0] ?? null;
    adminSelectedFile = file;
    if (!file) return;
    if (file.size > 2_000_000) {
      toast({ title: "Ảnh hơi lớn", text: "Ảnh > 2MB có thể không lưu được. Nên dùng ảnh nhỏ hơn.", icon: "fa-triangle-exclamation" });
    }
    try {
      const url = URL.createObjectURL(file);
      setAdminPreview(url);
    } catch {
      toast({ title: "Không xem được ảnh", text: "Vui lòng thử lại hoặc chọn ảnh khác.", icon: "fa-triangle-exclamation" });
    }
  });

  $("#adminProductForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!isAdminUser(currentUser)) {
      toast({ title: "Không có quyền", text: "Chỉ admin mới được thao tác sản phẩm.", icon: "fa-triangle-exclamation" });
      return;
    }
    const form = e.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;

    const nameEl = form.elements.namedItem("name");
    const priceEl = form.elements.namedItem("price");
    const ratingEl = form.elements.namedItem("rating");
    const imgEl = form.elements.namedItem("img");
    const fallbackEl = form.elements.namedItem("fallbackImg");
    const stockEl = form.elements.namedItem("inStock");

    const name = (nameEl instanceof HTMLInputElement ? nameEl.value : "").trim();
    const price = Number(priceEl instanceof HTMLInputElement ? priceEl.value : "");
    const ratingRaw = String(ratingEl instanceof HTMLInputElement ? ratingEl.value : "").trim();
    const rating = ratingRaw ? Number(ratingRaw) : 4.8;
    let img = (imgEl instanceof HTMLInputElement ? imgEl.value : "").trim();
    const fallbackImg = (fallbackEl instanceof HTMLInputElement ? fallbackEl.value : "").trim();
    const inStock = Boolean(stockEl instanceof HTMLInputElement ? stockEl.checked : true);

    if (name.length < 2) {
      toast({ title: "Thiếu thông tin", text: "Vui lòng nhập tên sản phẩm.", icon: "fa-triangle-exclamation" });
      (nameEl instanceof HTMLInputElement ? nameEl : null)?.focus?.();
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      toast({ title: "Giá chưa hợp lệ", text: "Vui lòng nhập giá VND > 0.", icon: "fa-triangle-exclamation" });
      (priceEl instanceof HTMLInputElement ? priceEl : null)?.focus?.();
      return;
    }
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      toast({ title: "Rating chưa hợp lệ", text: "Rating phải nằm trong khoảng 0–5.", icon: "fa-triangle-exclamation" });
      (ratingEl instanceof HTMLInputElement ? ratingEl : null)?.focus?.();
      return;
    }
    if (!img && !adminSelectedFile) {
      toast({ title: "Thiếu ảnh", text: "Vui lòng nhập link ảnh hoặc upload ảnh trực tiếp.", icon: "fa-triangle-exclamation" });
      (imgEl instanceof HTMLInputElement ? imgEl : null)?.focus?.();
      return;
    }

    let id = adminEditingId || "";
    let useCloud = isSupabaseConfigured();
    const cloudSchema = useCloud ? await getCloudSchema() : null;
    if (useCloud && cloudSchema?.keyColumn === "id" && BASE_PRODUCT_IDS.has(id)) {
      useCloud = false;
      toast({
        title: "Cloud không hỗ trợ sửa mặc định",
        text: "Bảng products của bạn đang dùng id dạng UUID, nên chỉ đồng bộ được sản phẩm admin tự thêm. Sản phẩm mặc định sẽ được lưu cục bộ trên máy này.",
        icon: "fa-triangle-exclamation",
      });
    }
    if (!id) {
      if (useCloud && cloudSchema?.keyColumn === "id") {
        id = typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `custom-${slugify(name) || "san-pham"}-${Date.now()}`;
      } else {
        const baseSlug = slugify(name) || "san-pham";
        const existing = new Set(getAllProducts().map((p) => p.id));
        id = `custom-${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
        while (existing.has(id)) id = `custom-${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
      }
    }

    const prevAny = getAllProducts().find((p) => p.id === id);
    const createdAt = typeof prevAny?.createdAt === "number" ? prevAny.createdAt : Date.now();

    if (adminSelectedFile) {
      if (useCloud) {
        const up = await cloudUploadImage(adminSelectedFile, id);
        if (!up.ok) {
          toast({ title: "Upload ảnh thất bại", text: "Hãy kiểm tra bucket Storage và đăng nhập Cloud.", icon: "fa-triangle-exclamation" });
          return;
        }
        img = up.url;
        if (imgEl instanceof HTMLInputElement) imgEl.value = img;
      } else {
        try {
          img = await readFileAsDataUrl(adminSelectedFile);
          if (imgEl instanceof HTMLInputElement) imgEl.value = img;
        } catch {
          toast({ title: "Không đọc được ảnh", text: "Vui lòng thử lại hoặc chọn ảnh khác.", icon: "fa-triangle-exclamation" });
          return;
        }
      }
    }

    const next = normalizeProduct(
      { id, name, price, rating, inStock, img, fallbackImg, createdAt },
      { allowCustom: true, allowBase: true },
    );
    if (!next) {
      toast({ title: "Không lưu được", text: "Dữ liệu sản phẩm chưa đúng. Vui lòng kiểm tra lại.", icon: "fa-triangle-exclamation" });
      return;
    }

    if (useCloud) {
      const res = await cloudUpsertProduct(next);
      if (!res.ok) {
        toast({
          title: "Chưa lưu lên cloud",
          text: res.reason === "NOT_LOGGED_IN" ? "Vui lòng đăng nhập Cloud Supabase trước." : "Không lưu được lên cloud.",
          icon: "fa-triangle-exclamation",
        });
        return;
      }
      adminSelectedFile = null;
      resetAdminForm();
      refreshAll();
      toast({ title: "Đã lưu", text: next.name, icon: "fa-circle-check" });
      return;
    }

    if (adminEditingId) {
      if (String(id).startsWith("custom-")) {
        const items = loadCustomProducts();
        const updated = items.map((p) => (p.id === id ? next : p));
        if (!saveCustomProducts(updated)) return;
      } else {
        const overrides = loadProductOverrides();
        overrides[id] = next;
        if (!saveProductOverrides(overrides)) return;
      }
      adminSelectedFile = null;
      resetAdminForm();
      refreshAll();
      toast({ title: "Đã lưu thay đổi", text: name, icon: "fa-circle-check" });
      return;
    }

    const items = loadCustomProducts();
    if (!saveCustomProducts([next, ...items])) return;
    adminSelectedFile = null;
    resetAdminForm();
    refreshAll();
    toast({ title: "Đã thêm sản phẩm", text: next.name, icon: "fa-circle-check" });
  });

  $("#adminProducts")?.addEventListener("click", async (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;

    const editBtn = t.closest("[data-admin-edit]");
    if (editBtn) {
      if (!isAdminUser(currentUser)) return;
      const id = editBtn.getAttribute("data-admin-edit");
      if (!id) return;
      const p = getAllProducts().find((x) => x.id === id);
      if (!p) return;
      setAdminMode("edit", p);
      setAdminOpen(true);
      (adminForm?.elements?.namedItem("name") instanceof HTMLInputElement ? adminForm.elements.namedItem("name") : null)?.focus?.();
      return;
    }

    const resetOne = t.closest("[data-admin-reset-one]");
    if (resetOne) {
      if (!isAdminUser(currentUser)) return;
      const id = resetOne.getAttribute("data-admin-reset-one");
      if (!id) return;
      const ok = window.confirm("Reset sản phẩm này về mặc định?");
      if (!ok) return;
      if (isSupabaseConfigured()) {
        const schema = await getCloudSchema();
        if (schema.keyColumn === "id" && BASE_PRODUCT_IDS.has(id)) {
          const overrides = loadProductOverrides();
          delete overrides[id];
          if (!saveProductOverrides(overrides)) return;
        } else {
          const res = await cloudDeleteProduct(id);
          if (!res.ok) {
            toast({
              title: "Không reset được",
              text: res.reason === "NOT_LOGGED_IN" ? "Vui lòng đăng nhập Cloud Supabase trước." : "Không reset được trên cloud.",
              icon: "fa-triangle-exclamation",
            });
            return;
          }
        }
      } else {
        const overrides = loadProductOverrides();
        delete overrides[id];
        if (!saveProductOverrides(overrides)) return;
      }
      if (adminEditingId === id) resetAdminForm();
      refreshAll();
      toast({ title: "Đã reset", text: "Đã khôi phục sản phẩm về mặc định.", icon: "fa-rotate-left" });
      return;
    }

    const del = t.closest("[data-admin-delete]");
    if (del) {
      if (!isAdminUser(currentUser)) return;
      const id = del.getAttribute("data-admin-delete");
      if (!id) return;
      const ok = window.confirm("Xóa sản phẩm này?");
      if (!ok) return;
      if (isSupabaseConfigured()) {
        const res = await cloudDeleteProduct(id);
        if (!res.ok) {
          toast({
            title: "Không xóa được",
            text: res.reason === "NOT_LOGGED_IN" ? "Vui lòng đăng nhập Cloud Supabase trước." : "Không xóa được trên cloud.",
            icon: "fa-triangle-exclamation",
          });
          return;
        }
      } else {
        const items = loadCustomProducts().filter((p) => p.id !== id);
        if (!saveCustomProducts(items)) return;
      }
      if (adminEditingId === id) resetAdminForm();
      refreshAll();
      toast({ title: "Đã xóa", text: "Đã xóa sản phẩm.", icon: "fa-trash" });
    }
  });

  $("[data-admin-reset]")?.addEventListener("click", async () => {
    if (!isAdminUser(currentUser)) return;
    const ok = window.confirm("Reset tất cả sản phẩm về mặc định? (xóa sản phẩm admin thêm và các chỉnh sửa)");
    if (!ok) return;
    if (isSupabaseConfigured()) {
      const res = await cloudResetAll();
      if (!res.ok) {
        toast({
          title: "Không reset được",
          text: res.reason === "NOT_LOGGED_IN" ? "Vui lòng đăng nhập Cloud Supabase trước." : "Không reset được trên cloud.",
          icon: "fa-triangle-exclamation",
        });
        return;
      }
      localStorage.removeItem(PRODUCTS_KEY);
    } else {
      localStorage.removeItem(PRODUCTS_KEY);
    }
    resetAdminForm();
    refreshAll();
    toast({ title: "Đã reset", text: "Đã khôi phục danh sách sản phẩm về mặc định.", icon: "fa-rotate-left" });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setCartOpen(false);
      setAuthOpen(false);
      setNoticeOpen(false);
      setLightboxOpen(false);
      setPaymentOpen(false);
      setAdminOpen(false);
      resetAdminForm();
      toggleMobileMenu(false);
    }
  });

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;

    const methodBtn = t.closest("[data-pay-method]");
    if (methodBtn) {
      const method = methodBtn.getAttribute("data-pay-method");
      if (method === "transfer" || method === "cash") setPaymentMethod(method);
      return;
    }

    const viewImageBtn = t.closest("[data-view-image]");
    if (viewImageBtn) {
      const id = viewImageBtn.getAttribute("data-view-image");
      if (!id) return;
      const p = PRODUCTS.find((x) => x.id === id);
      if (!p) return;
      const imgEl = $("#lightboxImg");
      const titleEl = $("#lightboxTitle");
      if (titleEl) titleEl.textContent = p.name;
      if (imgEl instanceof HTMLImageElement) {
        imgEl.alt = p.name;
        imgEl.onerror = () => {
          imgEl.onerror = null;
          imgEl.src = p.fallbackImg;
        };
        imgEl.src = p.img;
      }
      setLightboxOpen(true);
      toggleMobileMenu(false);
      return;
    }

    const addBtn = t.closest("[data-add-to-cart]");
    if (addBtn) {
      const id = addBtn.getAttribute("data-add-to-cart");
      if (!id) return;
      cart = addToCart(cart, id, 1);
      updateCartUI(cart);
      const p = PRODUCTS.find((x) => x.id === id);
      toast({
        title: "Đã thêm vào giỏ",
        text: p ? p.name : "Sản phẩm đã được thêm vào giỏ.",
        icon: "fa-bag-shopping",
      });
      return;
    }

    const buyNowBtn = t.closest("[data-buy-now]");
    if (buyNowBtn) {
      const id = buyNowBtn.getAttribute("data-buy-now");
      if (!id) return;
      const p = PRODUCTS.find((x) => x.id === id);
      if (!p?.inStock) {
        toast({ title: "Hết hàng", text: "Sản phẩm này hiện đang hết hàng.", icon: "fa-circle-xmark" });
        return;
      }
      cart = addToCart(cart, id, 1);
      updateCartUI(cart);
      setCartOpen(true);
      toggleMobileMenu(false);
      toast({
        title: "Mua ngay",
        text: p ? `Đã thêm ${p.name} vào giỏ hàng.` : "Đã thêm sản phẩm vào giỏ hàng.",
        icon: "fa-bolt",
      });
      return;
    }

    const inc = t.closest("[data-qty-inc]");
    if (inc) {
      const id = inc.getAttribute("data-qty-inc");
      const current = cart.get(id) ?? 0;
      cart = setQty(cart, id, current + 1);
      updateCartUI(cart);
      return;
    }

    const dec = t.closest("[data-qty-dec]");
    if (dec) {
      const id = dec.getAttribute("data-qty-dec");
      const current = cart.get(id) ?? 0;
      cart = setQty(cart, id, current - 1);
      updateCartUI(cart);
      return;
    }

    const rm = t.closest("[data-remove]");
    if (rm) {
      const id = rm.getAttribute("data-remove");
      cart = setQty(cart, id, 0);
      updateCartUI(cart);
      toast({ title: "Đã xóa", text: "Đã xóa khỏi giỏ hàng.", icon: "fa-trash" });
      return;
    }

    const copyBtn = t.closest("[data-copy]");
    if (copyBtn) {
      const kind = copyBtn.getAttribute("data-copy");
      if (kind === "acc") {
        copyText(PAYMENT.accountNumber).then((ok) =>
          toast({ title: ok ? "Đã sao chép" : "Không sao chép được", text: ok ? "Đã sao chép số tài khoản." : "Trình duyệt không cho phép sao chép.", icon: ok ? "fa-copy" : "fa-triangle-exclamation" }),
        );
      }
      if (kind === "note") {
        const payEl = $("#payment");
        const note = payEl?.dataset?.note || "";
        copyText(note).then((ok) =>
          toast({ title: ok ? "Đã sao chép" : "Không sao chép được", text: ok ? "Đã sao chép nội dung chuyển khoản." : "Trình duyệt không cho phép sao chép.", icon: ok ? "fa-copy" : "fa-triangle-exclamation" }),
        );
      }
      return;
    }

    const paidBtn = t.closest("[data-paid]");
    if (paidBtn) {
      const phone = (document.getElementById("transferPhone")?.value ?? "").trim();
      const address = (document.getElementById("transferAddress")?.value ?? "").trim();

      if (!phone || phone.replace(/\D/g, "").length < 9) {
        toast({ title: "Thiếu thông tin", text: "Vui lòng nhập số điện thoại hợp lệ.", icon: "fa-triangle-exclamation" });
        document.getElementById("transferPhone")?.focus?.();
        return;
      }
      if (!address) {
        toast({ title: "Thiếu thông tin", text: "Vui lòng nhập địa chỉ nhận hàng.", icon: "fa-triangle-exclamation" });
        document.getElementById("transferAddress")?.focus?.();
        return;
      }

      const items = getCartItems(cart);
      const total = calcCartTotal(cart);
      const transferNote = buildTransferNote(items);
      const payload = {
        method: "transfer",
        customerName: currentUser?.name || "",
        customerEmail: currentUser?.email || "",
        customerPhone: phone,
        customerAddress: address,
        customerNote: "",
        transferNote,
        total,
        itemsText: orderItemsText(items),
      };
      const ok = sendOrderToSeller(payload);
      setPaymentOpen(false);
      cart = new Map();
      saveCart(cart);
      updateCartUI(cart);
      toast({
        title: "Đã ghi nhận",
        text: ok ? "Shop đã nhận thông tin đơn hàng. Vui lòng chuyển khoản theo QR." : "Vui lòng mở website qua web server để shop nhận đơn tự động.",
        icon: ok ? "fa-circle-check" : "fa-triangle-exclamation",
      });
      return;
    }

    const codBtn = t.closest("[data-cod-place]");
    if (codBtn) {
      const fullName = (document.getElementById("codFullName")?.value ?? "").trim();
      const phone = (document.getElementById("codPhone")?.value ?? "").trim();
      const address = (document.getElementById("codAddress")?.value ?? "").trim();
      const note = (document.getElementById("codNote")?.value ?? "").trim();

      if (!fullName) {
        toast({ title: "Thiếu thông tin", text: "Vui lòng nhập họ và tên.", icon: "fa-triangle-exclamation" });
        document.getElementById("codFullName")?.focus?.();
        return;
      }
      if (!phone || phone.replace(/\D/g, "").length < 9) {
        toast({ title: "Thiếu thông tin", text: "Vui lòng nhập số điện thoại hợp lệ.", icon: "fa-triangle-exclamation" });
        document.getElementById("codPhone")?.focus?.();
        return;
      }
      if (!address) {
        toast({ title: "Thiếu thông tin", text: "Vui lòng nhập địa chỉ nhận hàng.", icon: "fa-triangle-exclamation" });
        document.getElementById("codAddress")?.focus?.();
        return;
      }

      const items = getCartItems(cart);
      const total = calcCartTotal(cart);
      const transferNote = buildTransferNote(items);
      const payload = {
        method: "cash",
        customerName: fullName,
        customerEmail: currentUser?.email || "",
        customerPhone: phone,
        customerAddress: address,
        customerNote: note,
        transferNote,
        total,
        itemsText: orderItemsText(items),
      };
      const ok = sendOrderToSeller(payload);
      setPaymentOpen(false);
      cart = new Map();
      saveCart(cart);
      updateCartUI(cart);
      toast({
        title: "Đặt COD thành công",
        text: ok ? `Cảm ơn ${fullName}! Shop sẽ liên hệ số ${phone} để xác nhận đơn.` : "Vui lòng mở website qua web server để shop nhận đơn tự động.",
        icon: "fa-truck-fast",
      });
      return;
    }
  });

  $("#checkoutBtn")?.addEventListener("click", () => {
    if (cart.size === 0) {
      toast({ title: "Giỏ hàng trống", text: "Thêm sản phẩm trước khi thanh toán.", icon: "fa-star" });
      return;
    }
    if (!currentUser) {
      setCartOpen(false);
      setAuthTab("login");
      setAuthOpen(true);
      toggleMobileMenu(false);
      toast({ title: "Cần đăng nhập", text: "Vui lòng đăng nhập để tiếp tục thanh toán.", icon: "fa-user" });
      return;
    }
    setCartOpen(false);
    openPayment(cart);
  });

  $("#contactForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    const res = validateContactForm(form);
    if (!res.ok) {
      toast({ title: "Thiếu thông tin", text: "Vui lòng kiểm tra lại biểu mẫu.", icon: "fa-triangle-exclamation" });
      return;
    }

    const urlField = $("#contactUrl");
    if (urlField instanceof HTMLInputElement) urlField.value = location.href;

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn instanceof HTMLButtonElement) {
      submitBtn.disabled = true;
      submitBtn.dataset.prevText = submitBtn.textContent ?? "";
      submitBtn.textContent = "Đang gửi...";
    }

    if (location.protocol === "file:") {
      const to = "taikhoanff2022@gmail.com";
      const subject = `Liên hệ từ website ${SHOP_NAME}`;
      const body = [
        `Họ tên: ${res.values.fullName}`,
        `Email: ${res.values.email}`,
        "",
        "Nội dung:",
        res.values.message,
      ].join("\n");
      const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      window.location.href = mailto;
      toast({
        title: "Mở ứng dụng email",
        text: "Bạn đang mở website dạng file (offline), trình duyệt sẽ gửi bằng email. Nếu muốn gửi tự động, hãy mở bằng web server.",
        icon: "fa-envelope",
      });
    } else {
      form.submit();
      toast({
        title: "Đã gửi",
        text: `Cảm ơn ${res.values.fullName}! Tin nhắn đã được gửi.`,
        icon: "fa-paper-plane",
      });
    }

    form.reset();
    setFieldError("fullName", "");
    setFieldError("email", "");
    setFieldError("message", "");
    window.setTimeout(() => {
      if (submitBtn instanceof HTMLButtonElement) {
        submitBtn.disabled = false;
        const prev = submitBtn.dataset.prevText ?? "";
        submitBtn.textContent = prev || "Gửi tin nhắn";
        delete submitBtn.dataset.prevText;
      }
    }, 900);
  });

  $("#newsletterForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    const email = form.newsEmail?.value?.trim() ?? "";
    if (!validateEmail(email)) {
      toast({ title: "Email chưa hợp lệ", text: "Vui lòng nhập đúng email để đăng ký.", icon: "fa-envelope" });
      return;
    }
    form.reset();
    toast({ title: "Đã đăng ký", text: "Đăng ký nhận tin thành công.", icon: "fa-check" });
  });

  $$("[data-login]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (currentUser) {
        clearSession();
        currentUser = null;
        updateAuthButtons(currentUser);
        toast({ title: "Đã đăng xuất", text: "Hẹn gặp lại bạn!", icon: "fa-right-from-bracket" });
        return;
      }
      setCartOpen(false);
      setAuthTab("login");
      setAuthOpen(true);
      toggleMobileMenu(false);
      $("#loginForm input[name='email']")?.focus();
    }),
  );

  $$("[data-register]").forEach((btn) =>
    btn.addEventListener("click", () => {
      if (currentUser) return;
      setCartOpen(false);
      setAuthTab("register");
      setAuthOpen(true);
      toggleMobileMenu(false);
      $("#registerForm input[name='fullName']")?.focus();
    }),
  );

  $("#loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    clearAuthErrors();

    const email = form.email?.value?.trim() ?? "";
    const password = form.password?.value ?? "";

    let ok = true;
    if (!validateEmail(email)) {
      ok = false;
      setAuthError("loginEmail", "Email chưa hợp lệ.");
    }
    if (String(password).length < 1) {
      ok = false;
      setAuthError("loginPassword", "Vui lòng nhập mật khẩu.");
    }
    if (!ok) return;

    const res = await loginUser({ email, password });
    if (!res.ok) {
      setAuthError("loginPassword", "Email hoặc mật khẩu không đúng.");
      toast({ title: "Đăng nhập thất bại", text: "Vui lòng kiểm tra lại thông tin.", icon: "fa-triangle-exclamation" });
      return;
    }

    currentUser = res.user;
    updateAuthButtons(currentUser);
    setAuthOpen(false);
    form.reset();
    toast({ title: "Xin chào", text: `Chào mừng ${currentUser.name}!`, icon: "fa-user" });
  });

  $("#registerForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!(form instanceof HTMLFormElement)) return;
    clearAuthErrors();

    const fullName = form.fullName?.value?.trim() ?? "";
    const email = form.email?.value?.trim() ?? "";
    const password = form.password?.value ?? "";
    const confirmPassword = form.confirmPassword?.value ?? "";

    let ok = true;
    if (fullName.length < 2) {
      ok = false;
      setAuthError("regName", "Vui lòng nhập họ tên (tối thiểu 2 ký tự).");
    }
    if (!validateEmail(email)) {
      ok = false;
      setAuthError("regEmail", "Email chưa hợp lệ.");
    }
    if (String(password).length < 6) {
      ok = false;
      setAuthError("regPassword", "Mật khẩu tối thiểu 6 ký tự.");
    }
    if (String(confirmPassword) !== String(password)) {
      ok = false;
      setAuthError("regConfirm", "Mật khẩu nhập lại không khớp.");
    }
    if (!ok) return;

    const res = await registerUser({ name: fullName, email, password });
    if (!res.ok) {
      if (res.reason === "EMAIL_TAKEN") setAuthError("regEmail", "Email đã tồn tại. Hãy đăng nhập.");
      toast({ title: "Đăng ký thất bại", text: "Vui lòng kiểm tra lại thông tin.", icon: "fa-triangle-exclamation" });
      return;
    }

    currentUser = res.user;
    updateAuthButtons(currentUser);
    setAuthOpen(false);
    form.reset();
    toast({ title: "Tạo tài khoản", text: `Tạo tài khoản thành công. Xin chào ${currentUser.name}!`, icon: "fa-user-plus" });
  });
}

const runMain = () =>
  main().catch(() => {
    toast({ title: "Lỗi", text: "Website gặp lỗi khi khởi tạo. Vui lòng tải lại trang.", icon: "fa-triangle-exclamation" });
  });

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", runMain);
} else {
  runMain();
}
