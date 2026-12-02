// ============================================================
//  МАГАЗИН
// ============================================================
const tg = window.Telegram.WebApp;
const CFG = window.APP_CONFIG || {};
const CURRENCY = CFG.currency || 'BYN';
const ADMIN_IDS = (CFG.adminIds || []).map(Number);
const CART_KEY = 'vape_cart_v1';
const FAV_KEY = 'vape_favorites_v1';

const CATEGORY_META = {
    pod:        { label: 'POD-системы',   emoji: '💨', upperLabel: 'ПОД-СИСТЕМЫ',  subLabel: 'Под-система',  optionPrefix: 'ЦВЕТ' },
    disposable: { label: 'Одноразки',     emoji: '🚬', upperLabel: 'ОДНОРАЗКИ',     subLabel: 'Одноразка',    optionPrefix: 'ЦВЕТ' },
    liquid:     { label: 'Жидкости',      emoji: '🧪', upperLabel: 'ЖИДКОСТИ',      subLabel: 'Жидкость',     optionPrefix: 'ВКУС' },
    coils:      { label: 'Карики/Испары', emoji: '🔩', upperLabel: 'КАРИКИ/ИСПАРЫ', subLabel: 'Комплектующее',optionPrefix: 'ВАРИАНТ',
                  categories: ['cartrige', 'espresso'] },
    snus:       { label: 'Снюс',          emoji: '🟢', upperLabel: 'СНЮС',          subLabel: 'Снюс',         optionPrefix: 'ВКУС' }
};

const PICKUP_SLOTS = (CFG.pickup && CFG.pickup.slots) || ["12:00", "14:00", "16:00", "17:30", "21:00"];
const CANCELABLE = ['new', 'confirmed'];

try {
    tg.expand();
    tg.setHeaderColor('#000000');
    tg.setBackgroundColor('#000000');
    tg.ready();
} catch (e) { }

let cart = [];
let allProducts = [];
let favorites = [];
let categoryImages = {};
let brandImages = {};
let currentCategory = null;
let currentBrand = null;
let searchQuery = '';
let toastTimer = null;
let isCheckingOut = false;
let currentHomeTab = 'popular';

let previousPageId = 'page-catalog';
let activeProductId = null;
let selectedVariantIdx = 0;
let selectedQty = 1;
let inlineRating = 5;

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function formatPrice(value) {
    return `${Number(value) || 0} ${CURRENCY}`;
}

function haptic(kind, style) {
    const hf = tg && tg.HapticFeedback;
    if (!hf) return;
    try {
        if (kind === 'impact') hf.impactOccurred(style || 'light');
        else if (kind === 'notification') hf.notificationOccurred(style || 'success');
        else hf.selectionChanged();
    } catch (e) { }
}

function toast(text) {
    const el = $('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function isTelegramEnv() {
    return Boolean(tg && tg.initDataUnsafe && tg.initDataUnsafe.user);
}

function showAlert(text) {
    if (isTelegramEnv() && tg.showAlert) {
        try { tg.showAlert(text); return; } catch (e) { }
    }
    toast(text);
}

function hasVariants(product) {
    return Array.isArray(product.variants) && product.variants.length > 0;
}

function stockOf(product, variantIdx = null) {
    if (hasVariants(product)) {
        if (variantIdx !== null && product.variants[variantIdx]) {
            return Number(product.variants[variantIdx].stock) || 0;
        }
        return product.variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
    }
    return (product.stock === undefined || product.stock === null) ? null : Number(product.stock);
}

function inStock(product, variantIdx = null) {
    const stock = stockOf(product, variantIdx);
    return stock === null || stock > 0;
}

function loadCart() {
    try {
        const saved = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
        cart = Array.isArray(saved) ? saved : [];
    } catch (e) { cart = []; }
}

function saveCart() {
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { }
}

function loadFavorites() {
    try {
        const saved = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
        favorites = Array.isArray(saved) ? saved : [];
    } catch (e) { favorites = []; }
}

function saveFavorites() {
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch (e) { }
}

function switchPage(pageId) {
    document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
    document.getElementById(pageId).classList.add('active');

    document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
    if (pageId === 'page-home') $('nav-home').classList.add('active');
    if (pageId === 'page-catalog') { $('nav-cat').classList.add('active'); backToCategories(); }
    if (pageId === 'page-cart') { $('nav-cart').classList.add('active'); renderCart(); }
    if (pageId === 'page-profile') { $('nav-prof').classList.add('active'); loadMyOrders(); }

    window.scrollTo({ top: 0, behavior: 'instant' });
    haptic('selection');
}

async function loadProducts() {
    try {
        const { collection, getDocs } = window.firebaseFuncs;
        const snap = await getDocs(collection(window.db, 'products'));

        allProducts = [];
        snap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.active === false) return;
            allProducts.push({ id: docSnap.id, ...data });
        });

        renderCatalogPage();
        renderHomeContent();
    } catch (error) { console.error('Ошибка товаров:', error); }
}

async function loadCategoryAndBrandImages() {
    try {
        const { collection, getDocs } = window.firebaseFuncs;
        const snap = await getDocs(collection(window.db, 'categories'));
        categoryImages = {};
        snap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data && data.image) categoryImages[docSnap.id] = data.image;
        });

        const brandSnap = await getDocs(collection(window.db, 'brands'));
        brandImages = {};
        brandSnap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data && data.image && data.name) {
                brandImages[data.name.toLowerCase()] = data.image;
            }
        });
    } catch (error) { console.error('Ошибка картинок:', error); }
}

async function loadHeroBanner() {
    try {
        const { doc, getDoc } = window.firebaseFuncs;
        const snap = await getDoc(doc(window.db, 'settings', 'hero'));
        if (!snap.exists()) return;
        const data = snap.data();
        
        const banner = $('mainHeroBanner');
        if (data.image) banner.style.backgroundImage = `url('${data.image}')`;
        if (data.badge) $('heroBadge').textContent = data.badge;
        if (data.title) $('heroTitle').innerHTML = data.title.replace(/\n/g, '<br>');
        if (data.subtitle) $('heroSubtitle').innerHTML = data.subtitle.replace(/\n/g, '<br>');
    } catch (e) { console.error('Ошибка баннера:', e); }
}

function getTileImage(key) {
    return (categoryImages && categoryImages[key]) ||
           (CFG.categoryImages && CFG.categoryImages[key]) ||
           '';
}

function productsOfTile(tileKey) {
    const meta = CATEGORY_META[tileKey];
    if (!meta) return [];
    const list = meta.categories || [tileKey];
    return allProducts.filter((p) => list.includes(p.category));
}

function onSearchInput(value) {
    searchQuery = value || '';
    if (searchQuery.trim()) {
        currentCategory = null;
        currentBrand = null;
    }
    renderCatalogPage();
}

function backToCategories() {
    currentCategory = null;
    currentBrand = null;
    searchQuery = '';
    if ($('searchInput')) $('searchInput').value = '';
    renderCatalogPage();
}

function backToBrands() {
    currentBrand = null;
    renderCatalogPage();
}

function switchHomeTab(tab) {
    currentHomeTab = tab;
    $('tabHomePopular').classList.toggle('active', tab === 'popular');
    $('tabHomeFav').classList.toggle('active', tab === 'favorites');
    renderHomeContent();
}

function toggleFavorite(id, event) {
    if (event) event.stopPropagation();
    const idx = favorites.indexOf(id);
    if (idx > -1) {
        favorites.splice(idx, 1);
    } else {
        favorites.push(id);
        haptic('success');
    }
    saveFavorites();
    
    if (document.querySelector('.page.active').id === 'page-home') {
        renderHomeContent();
    }
    renderCatalogPage();
}

function isFavorite(id) {
    return favorites.includes(id);
}

function productCardHtml(product, searchQuery = '') {
    const available = inStock(product);
    const coverImg = product.image || (hasVariants(product) && product.variants[0].image) || '';
    const image = coverImg
        ? `<img src="${escapeHtml(coverImg)}" alt="" style="width: 100%; height: 100%; object-fit: cover;">`
        : `<span style="font-size: 32px;">${escapeHtml(product.emoji || '📦')}</span>`;

    const safeQuery = escapeHtml(searchQuery);
    const fav = isFavorite(product.id);

    return `
        <div class="product-card ${available ? '' : 'out-of-stock'}" onclick="openProduct('${product.id}', '${safeQuery}')">
            <button class="like-btn ${fav ? 'active' : ''}" onclick="toggleFavorite('${product.id}', event)">
                <svg viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
            </button>
            <div class="product-img">${image}</div>
            <div class="product-title">${escapeHtml(product.name || 'Без названия')}</div>
            <div class="product-price">${formatPrice(product.price)}</div>
            ${available ? '' : '<div class="stock-badge">Нет в наличии</div>'}
        </div>`;
}

function renderHomeContent() {
    const grid = $('popularGrid');
    if (!grid) return;

    if (currentHomeTab === 'favorites') {
        const favItems = allProducts.filter(p => favorites.includes(p.id));
        grid.innerHTML = favItems.length 
            ? favItems.map(p => productCardHtml(p, '')).join('') 
            : '<div class="loader-text">Вы еще ничего не добавили в избранное ❤️</div>';
    } else {
        // ИСПРАВЛЕНИЕ: Не фильтруем по избранному, показываем все товары в наличии
        let popular = allProducts.filter(inStock);
        popular = popular.sort(() => Math.random() - 0.5).slice(0, 4);
        grid.innerHTML = popular.length 
            ? popular.map(p => productCardHtml(p, '')).join('') 
            : '<div class="loader-text">Скоро появятся хиты</div>';
    }
}

function renderCatalogPage() {
    const catBox = $('catalogCategories');
    const brandBox = $('catalogBrands');
    const prodBox = $('catalogProducts');
    if (!catBox || !brandBox || !prodBox) return;

    const query = searchQuery.trim().toLowerCase();

    if (query) {
        const found = allProducts.filter((p) => {
            const matchMain = String(p.name || '').toLowerCase().includes(query) ||
                              String(p.brand || '').toLowerCase().includes(query);
            const matchVariant = hasVariants(p) && p.variants.some(v => String(v.name || '').toLowerCase().includes(query));
            return matchMain || matchVariant;
        });
        catBox.style.display = 'none';
        brandBox.style.display = 'none';
        prodBox.style.display = 'block';
        $('catalogProductsTitle').textContent = `Поиск: ${found.length}`;
        $('catalogGrid').innerHTML = found.length ? found.map(p => productCardHtml(p, query)).join('') : '<div class="loader-text">Ничего не найдено</div>';
        return;
    }

    if (currentBrand) {
        const items = productsOfTile(currentCategory).filter((p) => p.brand === currentBrand);
        catBox.style.display = 'none';
        brandBox.style.display = 'none';
        prodBox.style.display = 'block';
        $('catalogProductsTitle').textContent = currentBrand;
        $('catalogGrid').innerHTML = items.length ? items.map(p => productCardHtml(p, '')).join('') : '<div class="loader-text">Нет товаров</div>';
        return;
    }

    if (currentCategory) {
        const items = productsOfTile(currentCategory);
        const brands = [...new Set(items.map(p => p.brand).filter(Boolean))];

        catBox.style.display = 'none';
        brandBox.style.display = 'block';
        prodBox.style.display = 'none';

        const meta = CATEGORY_META[currentCategory] || { label: 'Товары' };
        $('catalogBrandsTitle').textContent = meta.label;

        $('brandsGrid').innerHTML = brands.length ? brands.map(brand => {
            const brandImg = brandImages[brand.toLowerCase()];
            const visual = brandImg 
                ? `<img src="${escapeHtml(brandImg)}" alt="">` 
                : `<span>${meta.emoji}</span>`;

            return `
            <div class="category-tile" onclick="currentBrand='${escapeHtml(brand)}'; renderCatalogPage();">
                <div class="tile-img">${visual}</div>
                <h3>${escapeHtml(brand)}</h3>
                <p>${items.filter(p => p.brand === brand).length} шт.</p>
            </div>`;
        }).join('') : '<div class="loader-text">В этой категории пока нет товаров</div>';
        return;
    }

    catBox.style.display = 'grid';
    brandBox.style.display = 'none';
    prodBox.style.display = 'none';

    const tiles = Object.keys(CATEGORY_META).map((key) => {
        const items = productsOfTile(key);
        const meta = CATEGORY_META[key];
        const img = getTileImage(key);
        const visual = img
            ? `<img src="${escapeHtml(img)}" alt="">`
            : `<span>${meta.emoji}</span>`;
        return `
            <div class="category-tile" onclick="currentCategory='${key}'; renderCatalogPage();">
                <div class="tile-img">${visual}</div>
                <h3>${escapeHtml(meta.label)}</h3>
                <p>${items.length} шт.</p>
            </div>`;
    }).join('');

    catBox.innerHTML = tiles;
}

function openProduct(id, searchQuery = '') {
    const product = allProducts.find((p) => p.id === id);
    if (!product) return;

    const currentActive = document.querySelector('.page.active');
    if (currentActive && currentActive.id !== 'page-product') {
        previousPageId = currentActive.id;
    }

    activeProductId = id;
    selectedQty = 1;

    if (hasVariants(product)) {
        let targetIdx = -1;
        if (searchQuery) {
            targetIdx = product.variants.findIndex(v => 
                String(v.name || '').toLowerCase().includes(searchQuery.toLowerCase())
            );
        }
        if (targetIdx !== -1) {
            selectedVariantIdx = targetIdx;
        } else {
            const firstInStock = product.variants.findIndex(v => (Number(v.stock) || 0) > 0);
            selectedVariantIdx = firstInStock >= 0 ? firstInStock : 0;
        }
    } else {
        selectedVariantIdx = 0;
    }

    document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
    $('page-product').classList.add('active');
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderProductDetail();
    haptic('selection');
}

function closeProductPage() {
    document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
    const target = $(previousPageId) || $('page-catalog');
    target.classList.add('active');
    haptic('selection');
}

function selectProductVariant(idx) {
    selectedVariantIdx = idx;
    selectedQty = 1;
    renderProductDetail();
    haptic('selection');
}

function changeDetailQty(delta) {
    const product = allProducts.find((p) => p.id === activeProductId);
    if (!product) return;

    const maxStock = hasVariants(product) ? stockOf(product, selectedVariantIdx) : stockOf(product);
    const limit = maxStock === null ? 99 : Math.max(1, maxStock);
    const next = selectedQty + delta;

    if (next > limit) {
        showAlert(`К сожалению, больше нет в наличии`);
        return;
    }
    selectedQty = next;
    const valEl = $('pdQtyVal');
    if (valEl) valEl.textContent = selectedQty;
    haptic('impact', 'light');
}

function renderProductDetail() {
    const product = allProducts.find((p) => p.id === activeProductId);
    if (!product) return;

    const catKey = (product.category === 'cartrige' || product.category === 'espresso') ? 'coils' : product.category;
    const meta = CATEGORY_META[catKey] || { upperLabel: 'ТОВАРЫ', subLabel: 'Товар', optionPrefix: 'ВАРИАНТ', emoji: '📦' };

    $('pdTopTitle').textContent = product.name || 'ТОВАР';

    const variantsMode = hasVariants(product);
    const activeVariant = variantsMode ? (product.variants[selectedVariantIdx] || product.variants[0]) : null;

    const isTextOnly = ['liquid', 'snus'].includes(product.category);
    const currentImage = (activeVariant && activeVariant.image && !isTextOnly) ? activeVariant.image : (product.image || '');
    const currentStock = variantsMode ? (Number(activeVariant?.stock) || 0) : stockOf(product);
    const available = currentStock === null || currentStock > 0;
    const stockText = available ? 'В НАЛИЧИИ' : 'НЕТ В НАЛИЧИИ';

    const leftMetaText = variantsMode && activeVariant
        ? `${meta.optionPrefix}: ${escapeHtml(activeVariant.name)}`
        : escapeHtml(meta.subLabel);

    let variantsStripHtml = '';
    if (variantsMode) {
        if (isTextOnly) {
            variantsStripHtml = `
                <div style="width: 100%; margin-bottom: 18px;">
                    <select id="variantSelect" onchange="selectProductVariant(Number(this.value))"
                            style="width: 100%; background: #141416; border: 1.5px solid rgba(255,255,255,0.1);
                                   color: #fff; padding: 14px; border-radius: 14px; font-size: 14px; font-weight: 700;
                                   outline: none; appearance: none; -webkit-appearance: none; cursor: pointer;">
                        ${product.variants.map((v, idx) => {
                            const vOut = (Number(v.stock) || 0) <= 0;
                            return `<option value="${idx}" ${idx === selectedVariantIdx ? 'selected' : ''} ${vOut ? 'disabled' : ''}>
                                ${escapeHtml(v.name)}${vOut ? ' (нет в наличии)' : ''}
                            </option>`;
                        }).join('')}
                    </select>
                </div>`;
        } else {
            variantsStripHtml = `
                <div class="pd-variant-strip">
                    ${product.variants.map((v, idx) => {
                        const vImg = v.image || product.image || '';
                        const vOut = (Number(v.stock) || 0) <= 0;
                        const isSel = idx === selectedVariantIdx;
                        return `
                            <div class="pd-var-card ${isSel ? 'active' : ''} ${vOut ? 'out' : ''}" onclick="selectProductVariant(${idx})">
                                ${vImg ? `<img src="${escapeHtml(vImg)}" alt="">` : `<span class="var-fallback">${escapeHtml(meta.emoji)}</span>`}
                                <div class="var-fallback-label pd-var-name">${escapeHtml(v.name)}</div>
                            </div>`;
                    }).join('')}
                </div>`;
        }
    }

    $('pdContent').innerHTML = `
        <div class="pd-hero-img">
            ${currentImage ? `<img src="${escapeHtml(currentImage)}" alt="">` : `<span style="font-size: 72px;">${escapeHtml(product.emoji || meta.emoji)}</span>`}
        </div>

        <div class="pd-cat-label">${escapeHtml(meta.upperLabel)}</div>
        <h1 class="pd-title">${escapeHtml(product.name || 'Без названия')}</h1>
        <div class="pd-price">${formatPrice(product.price)}</div>
        <div class="pd-subtitle">${escapeHtml(product.description || meta.subLabel)}</div>

        <div class="pd-meta-row">
            <span>${leftMetaText}</span>
            <span style="color: ${available ? '#fff' : '#ff6b6b'};">${stockText}</span>
        </div>

        ${variantsStripHtml}

        <div class="pd-action-box">
            <div class="pd-qty-row">
                <span class="pd-qty-label">КОЛИЧЕСТВО</span>
                <div class="pd-stepper">
                    <button class="pd-step-btn" onclick="changeDetailQty(-1)">−</button>
                    <span class="pd-step-val" id="pdQtyVal">${selectedQty}</span>
                    <button class="pd-step-btn" onclick="changeDetailQty(1)">+</button>
                </div>
            </div>
            <button class="pd-add-btn" ${available ? '' : 'disabled'} onclick="confirmAddToCart()">
                ${available ? 'В КОРЗИНУ' : 'НЕТ В НАЛИЧИИ'}
            </button>
            
            <div style="display: flex; gap: 10px; margin-top: 10px;">
                <button class="pd-share-btn" onclick="shareProduct('${product.id}', '${escapeHtml(product.name)}')">📤 Поделиться</button>
            </div>
        </div>

        <div style="width: 100%; margin-top: 30px; border-top: 1px solid #222; padding-top: 20px;">
            <h3 style="font-size: 16px; font-weight: 800; margin-bottom: 15px;">Отзывы</h3>
            
            <div style="background: #141416; border: 1px solid #222; border-radius: 14px; padding: 14px; margin-bottom: 20px;">
                <div style="display: flex; gap: 8px; margin-bottom: 10px;">
                    <span onclick="setInlineRating(1)" id="inline-star-1" style="font-size: 24px; cursor: pointer; opacity: 0.3;">★</span>
                    <span onclick="setInlineRating(2)" id="inline-star-2" style="font-size: 24px; cursor: pointer; opacity: 0.3;">★</span>
                    <span onclick="setInlineRating(3)" id="inline-star-3" style="font-size: 24px; cursor: pointer; opacity: 0.3;">★</span>
                    <span onclick="setInlineRating(4)" id="inline-star-4" style="font-size: 24px; cursor: pointer; opacity: 0.3;">★</span>
                    <span onclick="setInlineRating(5)" id="inline-star-5" style="font-size: 24px; cursor: pointer; opacity: 0.3;">★</span>
                </div>
                <input type="text" id="inlineReviewName" placeholder="Ваше имя" style="width: 100%; background: #1a1a1a; border: 1px solid #333; color: #fff; padding: 10px; border-radius: 8px; margin-bottom: 8px; font-size: 13px; box-sizing: border-box;">
                <textarea id="inlineReviewText" rows="2" placeholder="Напишите отзыв..." style="width: 100%; background: #1a1a1a; border: 1px solid #333; color: #fff; padding: 10px; border-radius: 8px; margin-bottom: 8px; font-size: 13px; resize: none; box-sizing: border-box;"></textarea>
                <button onclick="submitInlineReview('${product.id}')" style="width: 100%; background: #fff; color: #000; border: none; padding: 12px; border-radius: 8px; font-weight: 800; cursor: pointer;">Отправить отзыв</button>
            </div>

            <div id="inlineReviewsList">
                <p style="color: #888; text-align: center; font-size: 13px;">Загрузка отзывов...</p>
            </div>
        </div>
    `;

    loadInlineReviews(product.id);
    initInlineRating();
}

function confirmAddToCart() {
    const product = allProducts.find((p) => p.id === activeProductId);
    if (!product) return;

    const variantsMode = hasVariants(product);
    const activeVariant = variantsMode ? product.variants[selectedVariantIdx] : null;
    const variantName = activeVariant ? activeVariant.name : '';
    const stock = variantsMode ? (Number(activeVariant?.stock) || 0) : stockOf(product);

    if (stock !== null && stock <= 0) {
        showAlert('Этого варианта нет в наличии');
        return;
    }

    const inCart = cart.find((item) => item.id === product.id && (item.variant || '') === variantName);
    const currentCartQty = inCart ? inCart.qty : 0;

    if (stock !== null && currentCartQty + selectedQty > stock) {
        showAlert(`К сожалению, на складе недостаточно товара для этого заказа`);
        return;
    }

    const itemImage = (activeVariant && activeVariant.image) ? activeVariant.image : (product.image || '');

    if (inCart) {
        inCart.qty += selectedQty;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            variant: variantName,
            price: Number(product.price) || 0,
            image: itemImage,
            qty: selectedQty
        });
    }

    saveCart();
    updateBadges();

    const label = variantName ? `${product.name} (${variantName})` : product.name;
    toast(`✅ ${label} × ${selectedQty} — в корзине`);
    haptic('notification', 'success');
}

function updateBadges() {
    const count = cart.reduce((sum, item) => sum + item.qty, 0);
    ['badge-home', 'badge-cat', 'badge-nav'].forEach((id) => {
        const el = $(id);
        if (el) el.innerText = count;
    });
}

function changeQty(index, delta) {
    const item = cart[index];
    if (!item) return;

    const product = allProducts.find((p) => p.id === item.id);
    let stock = null;

    if (product) {
        if (hasVariants(product) && item.variant) {
            const vObj = product.variants.find(v => v.name === item.variant);
            stock = vObj ? (Number(vObj.stock) || 0) : null;
        } else {
            stock = stockOf(product);
        }
    }

    item.qty += delta;

    if (item.qty <= 0) {
        cart.splice(index, 1);
    } else if (stock !== null && item.qty > stock) {
        item.qty = stock;
        showAlert(`К сожалению, больше нет в наличии`);
    }

    saveCart();
    updateBadges();
    renderCart();
    haptic('impact', 'light');
}

function removeFromCart(index) {
    cart.splice(index, 1);
    saveCart();
    updateBadges();
    renderCart();
    haptic('impact', 'light');
}

function renderCart() {
    const list = $('cartList');
    const footer = $('cartFooter');
    if (!list || !footer) return;

    if (cart.length === 0) {
        list.innerHTML = '<div class="empty">Корзина пуста 🛒</div>';
        footer.style.display = 'none';
        return;
    }

    footer.style.display = 'block';
    let total = 0;

    list.innerHTML = cart.map((item, index) => {
        const sum = item.price * item.qty;
        total += sum;
        const variantBadge = item.variant
            ? `<div style="font-size:12px; color:#a855f7; margin-top:2px;">${escapeHtml(item.variant)}</div>`
            : '';
        return `
            <div class="cart-item">
                <div>
                    <div style="font-weight:bold;">${escapeHtml(item.name)}</div>
                    ${variantBadge}
                    <div style="font-size:12px; color:#888; margin-top:2px;">${formatPrice(item.price)} × ${item.qty}</div>
                </div>
                <div style="display:flex; align-items:center; gap:12px;">
                    <div class="cart-qty">
                        <button class="qty-btn" onclick="changeQty(${index}, -1)">−</button>
                        <span style="font-weight:bold; min-width:16px; text-align:center;">${item.qty}</span>
                        <button class="qty-btn" onclick="changeQty(${index}, 1)">+</button>
                    </div>
                    <span style="font-weight:bold; white-space:nowrap;">${formatPrice(sum)}</span>
                    <button style="background:none; border:none; color:#ff4d4d; cursor:pointer; font-size:16px;" onclick="removeFromCart(${index})">✕</button>
                </div>
            </div>`;
    }).join('');

    $('totalPrice').innerText = total;
}

function goToCheckout() {
    if (!cart.length) return;
    checkoutMethod = null;
    checkoutSlot = null;
    $('deliveryAddress').value = '';
    $('orderComment').value = '';
    $('btnPickup').classList.remove('active');
    $('btnDelivery').classList.remove('active');
    $('pickupBlock').style.display = 'none';
    $('deliveryBlock').style.display = 'none';
    renderCheckout();
    switchPage('page-checkout');
}

function renderCheckout() {
    const pickupCfg = CFG.pickup || {};
    const deliveryCfg = CFG.delivery || {};

    $('pickupAddress').textContent = pickupCfg.address || 'Грин Варшавский';
    $('pickupHours').textContent = pickupCfg.workHours || '12:00 – 21:00';

    $('deliveryInfo').textContent = deliveryCfg.note
        || `Доставка ${deliveryCfg.from || '12:00'}–${deliveryCfg.to || '23:00'}. В течение ${deliveryCfg.etaHours || 2} часов. Если позже — бесплатно.`;

    $('pickupSlots').innerHTML = PICKUP_SLOTS.map((s) =>
        `<button class="slot-btn" data-slot="${s}" onclick="pickSlot('${s}')">${s}</button>`
    ).join('');

    updateConfirmState();
}

function setMethod(method) {
    checkoutMethod = method;
    checkoutSlot = null;

    $('btnPickup').classList.toggle('active', method === 'pickup');
    $('btnDelivery').classList.toggle('active', method === 'delivery');
    $('pickupBlock').style.display = method === 'pickup' ? 'block' : 'none';
    $('deliveryBlock').style.display = method === 'delivery' ? 'block' : 'none';

    document.querySelectorAll('#pickupSlots .slot-btn').forEach(b => b.classList.remove('active'));
    updateConfirmState();
    haptic('selection');
}

function pickSlot(slot) {
    checkoutSlot = slot;
    document.querySelectorAll('#pickupSlots .slot-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.slot === slot);
    });
    updateConfirmState();
    haptic('selection');
}

function updateConfirmState() {
    let ok = false;
    if (checkoutMethod === 'pickup') ok = Boolean(checkoutSlot);
    if (checkoutMethod === 'delivery') {
        const addrEl = $('deliveryAddress');
        ok = Boolean(addrEl && addrEl.value.trim());
    }
    const btn = $('confirmOrderBtn');
    if (btn) btn.disabled = !ok;
}

document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'deliveryAddress') updateConfirmState();
});

async function submitOrder() {
    if (!cart.length || isCheckingOut) return;
    if (!checkoutMethod) return;

    const address = checkoutMethod === 'delivery' ? $('deliveryAddress').value.trim() : '';
    if (checkoutMethod === 'delivery' && !address) { showAlert('Укажите адрес доставки'); return; }
    if (checkoutMethod === 'pickup' && !checkoutSlot) { showAlert('Выберите время самовывоза'); return; }

    isCheckingOut = true;
    const btn = $('confirmOrderBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Оформляем...'; }

    const total = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
    const comment = ($('orderComment').value || '').trim();
    const createdAt = new Date();
    const etaHours = (CFG.delivery && CFG.delivery.etaHours) || 2;

    const order = {
        items: cart.map((item) => ({
            id: item.id,
            name: item.name,
            variant: item.variant || null,
            price: item.price,
            qty: item.qty
        })),
        total,
        method: checkoutMethod,
        pickup_time: checkoutMethod === 'pickup' ? checkoutSlot : null,
        pickup_address: checkoutMethod === 'pickup'
            ? ((CFG.pickup && CFG.pickup.address) || 'Грин Варшавский')
            : null,
        address: checkoutMethod === 'delivery' ? address : null,
        comment,
        user_id: user ? user.id : null,
        user_name: user ? (user.first_name || 'Клиент') : 'Клиент',
        username: user ? (user.username || null) : null,
        status: 'new',
        created_at: createdAt.toISOString(),
        eta_at: checkoutMethod === 'delivery'
            ? new Date(createdAt.getTime() + etaHours * 3600 * 1000).toISOString()
            : null,
        free_delivery_if_late: checkoutMethod === 'delivery' && Boolean(CFG.delivery && CFG.delivery.freeIfLate)
    };

    try {
        const { collection, addDoc, doc, updateDoc, increment } = window.firebaseFuncs;
        const ref = await addDoc(collection(window.db, 'orders'), order);

        for (const item of cart) {
            const product = allProducts.find(p => p.id === item.id);
            if (!product) continue;

            const productRef = doc(window.db, 'products', item.id);

            if (hasVariants(product) && item.variant) {
                const updatedVariants = product.variants.map(v => {
                    if (v.name === item.variant) {
                        return { ...v, stock: Math.max(0, (Number(v.stock) || 0) - item.qty) };
                    }
                    return v;
                });
                const newTotalStock = updatedVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
                product.variants = updatedVariants;
                product.stock = newTotalStock;

                await updateDoc(productRef, {
                    variants: updatedVariants,
                    stock: newTotalStock
                });
            } else if (product.stock !== undefined && product.stock !== null) {
                await updateDoc(productRef, {
                    stock: increment(-item.qty)
                });
            }
        }

        cart = [];
        saveCart();
        updateBadges();
        renderCart();

        await loadProducts();
        switchPage('page-home');

        haptic('notification', 'success');
        showAlert(`✅ Заказ принят!\nНомер: #${ref.id.slice(0, 6)}\nМенеджер свяжется с вами.`);
    } catch (error) {
        console.error('Ошибка оформления заказа:', error);
        haptic('notification', 'error');
        showAlert('❌ Не удалось оформить заказ: ' + error.message);
    } finally {
        isCheckingOut = false;
        if (btn) { btn.disabled = false; btn.textContent = 'ПОДТВЕРДИТЬ ЗАКАЗ'; }
    }
}

async function loadMyOrders() {
    const box = $('myOrders');
    if (!box || !window.firebaseFuncs) return;

    const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
    if (!user) {
        box.innerHTML = '<p style="color:#888;font-size:13px;">Откройте через Telegram</p>';
        return;
    }

    try {
        const { collection, getDocs } = window.firebaseFuncs;
        const snap = await getDocs(collection(window.db, 'orders'));
        const list = [];
        snap.forEach((d) => {
            const o = d.data();
            if (String(o.user_id) === String(user.id)) list.push({ id: d.id, ...o });
        });
        list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

        if (!list.length) {
            box.innerHTML = '<p style="color:#888;font-size:13px;">Заказов пока нет</p>';
            return;
        }

        box.innerHTML = list.slice(0, 10).map((o) => {
            const items = (o.items || []).map(i =>
                `<li>${escapeHtml(i.name)}${i.variant ? ' (' + escapeHtml(i.variant) + ')' : ''} × ${i.qty}</li>`
            ).join('');
            const when = o.created_at ? new Date(o.created_at).toLocaleString('ru-RU') : '';
            const canCancel = CANCELABLE.includes(o.status);
            const methodLine = o.method === 'pickup'
                ? `🏪 Самовывоз • ${escapeHtml(o.pickup_time || '')}`
                : o.method === 'delivery'
                    ? `🚚 Доставка • ${escapeHtml(o.address || '')}`
                    : '';
            return `
                <div style="border-top:1px solid #222; padding:10px 0;">
                    <div style="display:flex; justify-content:space-between;">
                        <b>#${o.id.slice(0,6)}</b>
                        <span style="font-size:11px; color:#a855f7;">${escapeHtml(o.status || '')}</span>
                    </div>
                    <div style="font-size:12px; color:#888;">${when}</div>
                    <div style="font-size:12px; color:#ccc; margin:4px 0;">${methodLine}</div>
                    <ul style="font-size:13px; color:#ccc; padding-left:18px; margin:6px 0;">${items}</ul>
                    ${o.comment ? `<div style="font-size:12px; color:#888;">💬 ${escapeHtml(o.comment)}</div>` : ''}
                    <div style="font-weight:800; margin:6px 0;">Итого: ${o.total} ${CURRENCY}</div>
                    ${canCancel ? `<button class="cancel-order-btn" onclick="cancelMyOrder('${o.id}')">Отменить заказ</button>` : ''}
                </div>`;
        }).join('');
    } catch (e) {
        console.error(e);
        box.innerHTML = '<p style="color:#ff6b6b;font-size:13px;">Ошибка загрузки</p>';
    }
}

async function cancelMyOrder(id) {
    const ok = window.confirm('Отменить заказ? Товар вернется в наличие.');
    if (!ok) return;

    try {
        const { doc, getDoc, updateDoc, collection, query, where, getDocs, increment } = window.firebaseFuncs;
        
        const orderRef = doc(window.db, 'orders', id);
        const orderSnap = await getDoc(orderRef);
        if (!orderSnap.exists()) return;
        
        const orderData = orderSnap.data();

        // Возврат товара на склад
        for (const item of orderData.items) {
            const productRef = doc(window.db, 'products', item.id);
            const productSnap = await getDoc(productRef);
            if (!productSnap.exists()) continue;
            
            const product = productSnap.data();
            
            if (product.variants && item.variant) {
                const updatedVariants = product.variants.map(v => {
                    if (v.name === item.variant) {
                        return { ...v, stock: (Number(v.stock) || 0) + item.qty };
                    }
                    return v;
                });
                const newTotalStock = updatedVariants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
                
                await updateDoc(productRef, {
                    variants: updatedVariants,
                    stock: newTotalStock
                });
            } else if (product.stock !== undefined) {
                await updateDoc(productRef, {
                    stock: increment(item.qty) 
                });
            }
        }

        await updateDoc(orderRef, {
            status: 'cancelled',
            cancel_reason: 'user_cancelled',
            cancelled_at: new Date().toISOString()
        });
        
        toast('Заказ отменён, товар возвращен в наличие');
        loadMyOrders();
        loadProducts();

    } catch (e) {
        console.error(e);
        showAlert('Ошибка при отмене: ' + e.message);
    }
}

function initProfile() {
    const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;

    if (user) {
        const name = [user.first_name, user.last_name].filter(Boolean).join(' ');
        $('profileUser').innerHTML = `
            <h3>👤 ${escapeHtml(name || 'Пользователь')}</h3>
            <p>Telegram ID: ${escapeHtml(user.id)}${user.username ? ' • @' + escapeHtml(user.username) : ''}</p>`;
    }

    if (user && ADMIN_IDS.includes(Number(user.id))) {
        $('adminBlock').style.display = 'block';
    }

    const pickupCfg = CFG.pickup || {};
    const deliveryCfg = CFG.delivery || {};
    if ($('profilePickupAddr')) $('profilePickupAddr').textContent = pickupCfg.address || 'Грин Варшавский';
    if ($('profilePickupHours')) $('profilePickupHours').textContent = pickupCfg.workHours || '12:00 – 21:00';
    if ($('profileDeliveryInfo')) $('profileDeliveryInfo').textContent = deliveryCfg.note
        || `Доставка ${deliveryCfg.from || '12:00'}–${deliveryCfg.to || '23:00'}. В течение ${deliveryCfg.etaHours || 2} часов. Если позже — бесплатно.`;
}

function openManager() {
    const username = (CFG.managerUsername || '').replace('@', '');
    if (!username) { showAlert('Менеджер не указан в config.js'); return; }
    const url = 'https://t.me/' + username;
    if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
}

function openAdmin() {
    window.location.href = 'admin.html';
}

async function shareProduct(id, name) {
    const botUsername = 'vape_topshop_demo_bot'; // ЗАМЕНИ НА СВОЙ
    const deepLink = `https://t.me/${botUsername}?startapp=product_${id}`;
    const text = `Смотри, какая штука: ${name} в VOBLA SHOP!`;
    
    if (tg && tg.openTelegramLink) {
        const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(deepLink)}&text=${encodeURIComponent(text)}`;
        tg.openTelegramLink(shareUrl);
    } else {
        showAlert('Поделиться можно только через Telegram');
    }
}

function setInlineRating(rating) {
    inlineRating = rating;
    for (let i = 1; i <= 5; i++) {
        const star = $(`inline-star-${i}`);
        if (star) {
            star.style.opacity = i <= inlineRating ? '1' : '0.3';
            star.style.color = i <= inlineRating ? '#fbbf24' : '#fff';
        }
    }
}

function initInlineRating() {
    inlineRating = 5;
    setInlineRating(5);
}

async function loadInlineReviews(productId) {
    const list = $('inlineReviewsList');
    if (!list) return;

    try {
        const { collection, getDocs, query, orderBy } = window.firebaseFuncs;
        let snap;
        try {
            snap = await getDocs(query(collection(window.db, 'reviews'), orderBy('created_at', 'desc')));
        } catch (e) {
            snap = await getDocs(collection(window.db, 'reviews'));
        }
        
        const productReviews = [];
        snap.forEach(docSnap => {
            const data = docSnap.data();
            if (data.product_id === productId) {
                productReviews.push({ id: docSnap.id, ...data });
            }
        });

        if (!productReviews.length) {
            list.innerHTML = '<p style="color: #888; text-align: center; font-size: 13px;">Отзывов пока нет. Будьте первым!</p>';
            return;
        }

        list.innerHTML = productReviews.map(r => {
            const date = r.created_at ? new Date(r.created_at).toLocaleDateString('ru-RU') : '';
            const stars = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);
            return `
                <div style="background: #141416; border: 1px solid #222; border-radius: 12px; padding: 12px; margin-bottom: 10px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                        <b style="font-size: 13px; color: #fff;">${escapeHtml(r.name || 'Аноним')}</b>
                        <span style="color: #fbbf24; font-size: 14px; letter-spacing: 2px;">${stars}</span>
                    </div>
                    <p style="font-size: 13px; color: #ccc; line-height: 1.4; margin: 0 0 6px 0;">${escapeHtml(r.text)}</p>
                    <div style="font-size: 10px; color: #666; text-align: right;">${date}</div>
                </div>
            `;
        }).join('');

    } catch (e) {
        console.error(e);
        list.innerHTML = '<p style="color: #ff6b6b; text-align: center; font-size: 13px;">Ошибка загрузки отзывов</p>';
    }
}

async function submitInlineReview(productId) {
    const nameInput = $('inlineReviewName');
    const textInput = $('inlineReviewText');
    const name = nameInput.value.trim();
    const text = textInput.value.trim();

    if (!text) {
        showAlert('Напишите текст отзыва');
        return;
    }

    const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
    const finalName = name || (user ? user.first_name : 'Аноним');

    try {
        const { collection, addDoc } = window.firebaseFuncs;
        await addDoc(collection(window.db, 'reviews'), {
            product_id: productId,
            user_id: user ? user.id : null,
            name: finalName,
            text: text,
            rating: inlineRating,
            created_at: new Date().toISOString()
        });

        toast('✅ Спасибо за отзыв!');
        nameInput.value = '';
        textInput.value = '';
        haptic('notification', 'success');
        loadInlineReviews(productId);
    } catch (e) {
        console.error(e);
        showAlert('Ошибка при отправке отзыва: ' + e.message);
    }
}

// Инициализация при загрузке
window.onload = async () => {
    loadCart();
    loadFavorites();
    updateBadges();
    initProfile();
    await loadCategoryAndBrandImages();
    await loadHeroBanner();
    await loadProducts();
};