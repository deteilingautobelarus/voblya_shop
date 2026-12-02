// ============================================================
//  АДМИН-ПАНЕЛЬ
// ============================================================
const tg = window.Telegram.WebApp;
const CFG = window.APP_CONFIG || {};
const CURRENCY = CFG.currency || 'BYN';
const ADMIN_IDS = (CFG.adminIds || []).map(Number);
const GATE_KEY = 'vape_admin_gate';

const IMGBB_API_KEY = '88b9fbd720cf9ba903ae0044405b71b0';

const CATEGORY_OPTIONS = [
    ['pod',        'POD-система (дудка)'],
    ['disposable', 'Одноразка'],
    ['liquid',     'Жидкость'],
    ['cartrige',   'Карик'],
    ['espresso',   'Испар'],
    ['snus',       'Снюс']
];

const STATUS_OPTIONS = [
    ['new',       'Новый'],
    ['confirmed', 'Подтверждён'],
    ['done',      'Выполнен'],
    ['cancelled', 'Отменён'],
    ['no_show',   'Не пришёл (самовывоз)']
];

const TILE_OPTIONS = [
    { key: 'pod',        label: 'POD-системы',  emoji: '💨' },
    { key: 'disposable', label: 'Одноразки',    emoji: '🚬' },
    { key: 'liquid',     label: 'Жидкости',     emoji: '🧪' },
    { key: 'coils',      label: 'Карики/Испары',emoji: '🔩' },
    { key: 'snus',       label: 'Снюс',         emoji: '🟢' }
];

try {
    tg.expand();
    tg.setHeaderColor('#000000');
    tg.setBackgroundColor('#000000');
    tg.ready();
} catch (e) { }

let products = [];
let orders = [];
let reviews = []; // Новое
let categoryImages = {};
let brandsData = [];

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function haptic(style) {
    try {
        if (tg && tg.HapticFeedback) tg.HapticFeedback.notificationOccurred(style || 'success');
    } catch (e) { }
}

function showAlert(text, callback) {
    if (telegramUser() && tg.showAlert) {
        try { tg.showAlert(text, callback); return; } catch (e) { }
    }
    window.alert(text);
    if (callback) callback();
}

function confirmAction(text) {
    return new Promise((resolve) => {
        if (telegramUser() && tg.showConfirm) {
            try { tg.showConfirm(text, (ok) => resolve(Boolean(ok))); return; } catch (e) { }
        }
        resolve(window.confirm(text));
    });
}

function telegramUser() {
    return (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
}

function initAccess() {
    try {
        const user = telegramUser();
        if (user) {
            if (ADMIN_IDS.includes(Number(user.id)) || ADMIN_IDS.length === 0) { openPanel(); return; }
            showDenied(user.id);
            return;
        }
        if (sessionStorage.getItem(GATE_KEY) === 'ok') { openPanel(); return; }
        showGate();
    } catch (e) {
        $('appContent').innerHTML = `<div class="access-denied">Ошибка: ${e.message}</div>`;
    }
}

function showDenied(userId) {
    $('appContent').innerHTML = `
        <div class="access-denied">
            <h2>⛔ Доступ запрещён</h2>
            <p>Ваш Telegram ID: <b>${escapeHtml(userId)}</b></p>
            <p class="muted" style="margin-top:12px;">Попросите владельца добавить этот ID в adminIds (config.js).</p>
        </div>`;
}

function showGate() {
    $('appContent').innerHTML = `
        <div class="gate">
            <h2>🔐 Вход для админа</h2>
            <p>Приложение открыто вне Telegram.<br>Введите Telegram ID администратора.</p>
            <div class="form-group" style="text-align:left;">
                <label>Telegram ID</label>
                <input id="gateId" type="number" inputmode="numeric" placeholder="123456789">
            </div>
            <button class="save-btn" onclick="submitGate()">Войти</button>
            <div id="gateError" class="muted" style="color:#ff6b6b; margin-top:10px;"></div>
        </div>`;
}

function submitGate() {
    const value = Number($('gateId').value);
    const error = $('gateError');
    if (!value) { error.textContent = 'Введите Telegram ID'; return; }
    if (!ADMIN_IDS.includes(value) && ADMIN_IDS.length > 0) { error.textContent = 'Этот ID не в списке администраторов'; return; }
    sessionStorage.setItem(GATE_KEY, 'ok');
    openPanel();
}

function closePanel() {
    if (tg && tg.close) { try { tg.close(); return; } catch (e) { } }
    window.location.href = 'index.html';
}

function openPanel() {
    $('appContent').innerHTML = `
        <div class="tabs">
            <button class="tab active" id="tabBtnProducts" onclick="switchTab('products')">📦 Товары</button>
            <button class="tab" id="tabBtnOrders" onclick="switchTab('orders')">🧾 Заказы</button>
            <button class="tab" id="tabBtnTiles" onclick="switchTab('tiles')">🎨 Плитки</button>
            <button class="tab" id="tabBtnBrands" onclick="switchTab('brands')">🏷️ Бренды</button>
            <button class="tab" id="tabBtnBanner" onclick="switchTab('banner')">🖼️ Баннер</button>
            <button class="tab" id="tabBtnReviews" onclick="switchTab('reviews')">💬 Отзывы</button>
        </div>
        <div id="tab-products">
            <button class="add-btn" onclick="openNewProduct()">+ Добавить товар / модель</button>
            <div id="newProductForm"></div>
            <div id="productsList"><div class="loader">Загрузка товаров...</div></div>
        </div>
        <div id="tab-orders" style="display:none;">
            <div id="ordersList"><div class="loader">Загрузка заказов...</div></div>
        </div>
        <div id="tab-tiles" style="display:none;">
            <div id="tilesList"><div class="loader">Загрузка плиток...</div></div>
        </div>
        <div id="tab-brands" style="display:none;">
            <div id="brandsList"><div class="loader">Загрузка брендов...</div></div>
        </div>
        <div id="tab-banner" style="display:none;">
            <div id="bannerForm"><div class="loader">Загрузка настроек...</div></div>
        </div>
        <div id="tab-reviews" style="display:none;">
            <div id="reviewsList"><div class="loader">Загрузка отзывов...</div></div>
        </div>`;
    loadProducts();
    loadOrders();
    loadTiles();
    loadBrands();
    loadBannerSettings();
    loadReviews(); // Новое
}

function switchTab(tab) {
    const map = { products: 'tab-products', orders: 'tab-orders', tiles: 'tab-tiles', brands: 'tab-brands', banner: 'tab-banner', reviews: 'tab-reviews' };
    Object.keys(map).forEach((key) => {
        $(map[key]).style.display = key === tab ? 'block' : 'none';
        const btn = $('tabBtn' + key.charAt(0).toUpperCase() + key.slice(1));
        if (btn) btn.classList.toggle('active', key === tab);
    });
}

// ... (функции loadProducts, renderProducts, variantRowHtml, addVariantRow, removeVariantRow, syncTotalStock, productFormHtml, cropImageToSquare, uploadToImgBB, handleImagePick, handleVariantImagePick, readForm, saveProduct, openNewProduct, closeNewProduct, createProduct, deleteProduct остаются без изменений, как в исходном коде)

async function loadProducts() {
    try {
        const { collection, getDocs, query, orderBy } = window.firebaseFuncs;
        let snap;
        try { snap = await getDocs(query(collection(window.db, 'products'), orderBy('created_at', 'desc'))); }
        catch (e) { snap = await getDocs(collection(window.db, 'products')); }
        products = [];
        snap.forEach((docSnap) => products.push({ id: docSnap.id, ...docSnap.data() }));
        renderProducts();
    } catch (error) {
        const list = $('productsList');
        if (list) list.innerHTML = `<div class="access-denied">Ошибка: ${escapeHtml(error.message)}</div>`;
    }
}

function renderProducts() {
    const list = $('productsList');
    if (!list) return;
    if (!products.length) { list.innerHTML = '<div class="loader">Товаров нет. Добавьте первый 👆</div>'; return; }
    list.innerHTML = products.map((p) => productFormHtml(p.id, p, false)).join('');
}

function variantRowHtml(name = '', stock = 0, image = '', showImage = true) {
    return `
        <div class="variant-row">
            ${showImage ? `
            <label class="var-img-btn" title="Фото варианта">
                ${image ? `<img src="${escapeHtml(image)}" alt="">` : '📷'}
                <input type="file" accept="image/*" style="display:none;" onchange="handleVariantImagePick(this)">
            </label>` : `<div class="var-img-btn" style="opacity:0.2; cursor:default;" title="Фото не нужно">—</div>`}
            <input type="text" class="var-name" value="${escapeHtml(name)}" placeholder="Цвет / Вкус">
            <input type="number" min="0" class="var-stock" value="${Number(stock) || 0}" placeholder="Шт.">
            <input type="hidden" class="var-image" value="${escapeHtml(image)}">
            <button type="button" class="variant-del" onclick="removeVariantRow(this)">✕</button>
        </div>`;
}

function addVariantRow(id) {
    const container = $(`variants-${id}`);
    if (!container) return;
    const catEl = $(`category-${id}`);
    const isTextOnly = catEl && ['liquid', 'snus'].includes(catEl.value);
    container.insertAdjacentHTML('beforeend', variantRowHtml('', 1, '', !isTextOnly));
    syncTotalStock(id);
}

function removeVariantRow(btn) {
    const container = btn.closest('.variants-list');
    btn.closest('.variant-row').remove();
    if (container && container.dataset.prodId) syncTotalStock(container.dataset.prodId);
}

function syncTotalStock(id) {
    const container = $(`variants-${id}`);
    const stockInput = $(`stock-${id}`);
    if (!container || !stockInput) return;
    const rows = container.querySelectorAll('.variant-row');
    if (rows.length > 0) {
        let total = 0;
        rows.forEach(row => { total += Math.max(0, parseInt(row.querySelector('.var-stock').value, 10) || 0); });
        stockInput.value = total;
    }
}

function productFormHtml(id, product, isNew) {
    const image = product.image || '';
    const isActive = product.active !== false;
    const variants = Array.isArray(product.variants) ? product.variants : [];

    return `
        <div class="product-item" data-id="${escapeHtml(id)}">
            <div class="thumb" id="thumb-${id}">
                ${image ? `<img src="${escapeHtml(image)}" alt="">` : '<span>📦</span>'}
            </div>
            <div class="form-group">
                <label>Название модели / линейки</label>
                <input type="text" id="name-${id}" value="${escapeHtml(product.name || '')}" placeholder="PASITO 3">
            </div>
            <div class="row">
                <div class="form-group">
                    <label>Бренд</label>
                    <input type="text" id="brand-${id}" value="${escapeHtml(product.brand || '')}" placeholder="Smoant">
                </div>
                <div class="form-group">
                    <label>Категория</label>
                    <select id="category-${id}">
                        ${CATEGORY_OPTIONS.map(([value, label]) => `<option value="${value}" ${product.category === value ? 'selected' : ''}>${label}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="row">
                <div class="form-group">
                    <label>Цена (${CURRENCY})</label>
                    <input type="number" min="0" id="price-${id}" value="${Number(product.price) || 0}">
                </div>
                <div class="form-group">
                    <label>Общий остаток (шт.)</label>
                    <input type="number" min="0" id="stock-${id}" value="${Number(product.stock) || 0}">
                </div>
            </div>
            <div class="form-group">
                <label>Цвета / Вкусы</label>
                <div class="variants-box">
                    <div class="variants-list" id="variants-${id}" data-prod-id="${id}" oninput="syncTotalStock('${id}')">
                        ${variants.map(v => variantRowHtml(v.name, v.stock, v.image || '', !['liquid', 'snus'].includes(product.category))).join('')}
                    </div>
                    <button type="button" class="add-var-btn" onclick="addVariantRow('${id}')">+ Добавить цвет / вкус</button>
                </div>
            </div>
            <div class="form-group">
                <label>Основное фото товара (обложка)</label>
                <input type="file" id="imageFile-${id}" accept="image/*" onchange="handleImagePick('${id}')" style="font-size:13px; padding:8px;">
                <input type="hidden" id="image-${id}" value="${escapeHtml(image)}">
                <div class="muted" id="uploadStatus-${id}" style="font-size:11px; margin-top:4px;"></div>
            </div>
            <div class="form-group">
                <label>Подзаголовок / Описание</label>
                <textarea id="desc-${id}" rows="2" placeholder="Под-система">${escapeHtml(product.description || '')}</textarea>
            </div>
            <label class="check">
                <input type="checkbox" id="active-${id}" ${isActive ? 'checked' : ''}>
                Показывать в каталоге
            </label>
            ${isNew
                ? `<button class="save-btn" onclick="createProduct()">Создать товар</button>
                   <button class="cancel-btn" onclick="closeNewProduct()">Отмена</button>`
                : `<button class="save-btn" onclick="saveProduct('${id}')">Сохранить</button>
                   <button class="delete-btn" onclick="deleteProduct('${id}')">Удалить</button>`}
        </div>`;
}

function cropImageToSquare(file) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            const size = Math.min(img.width, img.height);
            const targetSize = 800;
            canvas.width = targetSize;
            canvas.height = targetSize;
            const offsetX = (img.width - size) / 2;
            const offsetY = (img.height - size) / 2;
            ctx.drawImage(img, offsetX, offsetY, size, size, 0, 0, targetSize, targetSize);
            canvas.toBlob((blob) => {
                if (blob) resolve(new File([blob], "cropped.jpg", { type: "image/jpeg" }));
                else reject(new Error('Ошибка обрезки'));
            }, 'image/jpeg', 0.85);
        };
        img.onerror = () => reject(new Error('Ошибка чтения файла'));
        img.src = URL.createObjectURL(file);
    });
}

async function uploadToImgBB(file) {
    const croppedFile = await cropImageToSquare(file);
    const formData = new FormData();
    formData.append('image', croppedFile);
    const response = await fetch(`https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`, { method: 'POST', body: formData });
    const result = await response.json();
    if (!result.success) throw new Error(result.error?.message || 'Ошибка ImgBB');
    return result.data.url;
}

async function handleImagePick(id) {
    const fileInput = $(`imageFile-${id}`);
    const status = $(`uploadStatus-${id}`);
    const hidden = $(`image-${id}`);
    const thumb = $(`thumb-${id}`);
    if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
    if (status) status.textContent = '⏳ Загрузка...';
    try {
        const imageUrl = await uploadToImgBB(fileInput.files[0]);
        if (hidden) hidden.value = imageUrl;
        if (thumb) thumb.innerHTML = `<img src="${imageUrl}" alt="">`;
        if (status) status.textContent = '✅ Фото загружено';
        haptic('success');
    } catch (error) {
        if (status) status.textContent = '❌ Ошибка';
        showAlert('❌ Ошибка: ' + error.message);
        fileInput.value = '';
    }
}

async function handleVariantImagePick(input) {
    if (!input.files || !input.files[0]) return;
    const row = input.closest('.variant-row');
    const btn = row.querySelector('.var-img-btn');
    const hidden = row.querySelector('.var-image');
    const prevHtml = btn.innerHTML;
    btn.innerHTML = '⏳';
    try {
        const url = await uploadToImgBB(input.files[0]);
        hidden.value = url;
        btn.innerHTML = `<img src="${url}" alt=""><input type="file" accept="image/*" style="display:none;" onchange="handleVariantImagePick(this)">`;
        haptic('success');
    } catch (error) {
        btn.innerHTML = prevHtml;
        showAlert('❌ Ошибка: ' + error.message);
    }
}

function readForm(id) {
    const variants = [];
    const container = $(`variants-${id}`);
    if (container) {
        container.querySelectorAll('.variant-row').forEach(row => {
            const vName = row.querySelector('.var-name').value.trim();
            const vStock = Math.max(0, parseInt(row.querySelector('.var-stock').value, 10) || 0);
            const vImage = row.querySelector('.var-image').value.trim();
            if (vName) variants.push({ name: vName, stock: vStock, image: vImage });
        });
    }
    const totalStock = variants.length > 0 ? variants.reduce((sum, v) => sum + v.stock, 0) : Math.max(0, parseInt($(`stock-${id}`).value, 10) || 0);
    return {
        name: $(`name-${id}`).value.trim(),
        brand: $(`brand-${id}`).value.trim(),
        price: Math.max(0, parseInt($(`price-${id}`).value, 10) || 0),
        stock: totalStock,
        variants,
        category: $(`category-${id}`).value,
        image: $(`image-${id}`).value.trim(),
        description: $(`desc-${id}`).value.trim(),
        active: $(`active-${id}`).checked
    };
}

async function saveProduct(id) {
    const data = readForm(id);
    if (!data.name) { showAlert('Введите название'); return; }
    try {
        const { doc, updateDoc } = window.firebaseFuncs;
        await updateDoc(doc(window.db, 'products', id), { ...data, updated_at: new Date().toISOString() });
        haptic('success');
        showAlert('✅ Сохранено');
        loadProducts();
    } catch (error) { showAlert('❌ Ошибка: ' + error.message); }
}

function openNewProduct() {
    $('newProductForm').innerHTML = productFormHtml('new', { active: true, variants: [] }, true);
    $('newProductForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeNewProduct() { $('newProductForm').innerHTML = ''; }

async function createProduct() {
    const data = readForm('new');
    if (!data.name) { showAlert('Введите название'); return; }
    try {
        const { collection, addDoc } = window.firebaseFuncs;
        await addDoc(collection(window.db, 'products'), { ...data, created_at: new Date().toISOString() });
        haptic('success');
        showAlert('✅ Товар добавлен');
        closeNewProduct();
        loadProducts();
    } catch (error) { showAlert('❌ Ошибка: ' + error.message); }
}

async function deleteProduct(id) {
    if (!await confirmAction('Удалить товар?')) return;
    try {
        const { doc, deleteDoc } = window.firebaseFuncs;
        await deleteDoc(doc(window.db, 'products', id));
        showAlert('🗑 Удалён');
        loadProducts();
    } catch (error) { showAlert('❌ Ошибка: ' + error.message); }
}

async function loadOrders() {
    try {
        const { collection, getDocs, query, orderBy } = window.firebaseFuncs;
        let snap;
        try { snap = await getDocs(query(collection(window.db, 'orders'), orderBy('created_at', 'desc'))); }
        catch (e) { snap = await getDocs(collection(window.db, 'orders')); }
        orders = [];
        snap.forEach((docSnap) => orders.push({ id: docSnap.id, ...docSnap.data() }));
        renderOrders();
    } catch (error) {
        const list = $('ordersList');
        if (list) list.innerHTML = `<div class="access-denied">Ошибка: ${escapeHtml(error.message)}</div>`;
    }
}

function statusLabel(status) {
    const found = STATUS_OPTIONS.find(([value]) => value === status);
    return found ? found[1] : status;
}

function renderOrders() {
    const list = $('ordersList');
    if (!list) return;
    if (!orders.length) { list.innerHTML = '<div class="loader">Заказов нет</div>'; return; }
    list.innerHTML = orders.map(orderCardHtml).join('');
}

function orderCardHtml(order) {
    const items = Array.isArray(order.items) ? order.items : [];
    const status = order.status || 'new';
    const date = order.created_at ? new Date(order.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    const userLine = [escapeHtml(order.user_name || 'Клиент'), order.username ? `(@${escapeHtml(order.username)})` : '', order.user_id ? `• ID ${escapeHtml(order.user_id)}` : ''].filter(Boolean).join(' ');
    const itemsHtml = items.map((item) => {
        const label = item.variant ? `${item.name} (${item.variant})` : item.name;
        return `<li>${escapeHtml(label)} × ${item.qty} — ${(Number(item.price) || 0) * (Number(item.qty) || 0)} ${CURRENCY}</li>`;
    }).join('');
    let methodLine = '';
    if (order.method === 'pickup') methodLine = `🏪 Самовывоз • ${escapeHtml(order.pickup_address || '—')} • ${escapeHtml(order.pickup_time || '—')}`;
    else if (order.method === 'delivery') {
        const eta = order.eta_at ? new Date(order.eta_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : '—';
        methodLine = `🚚 Доставка • ${escapeHtml(order.address || '—')} • ETA ${eta}`;
    }
    const commentLine = order.comment ? `<div class="muted" style="margin-top:4px;">💬 ${escapeHtml(order.comment)}</div>` : '';
    const options = STATUS_OPTIONS.map(([value, label]) => `<option value="${value}" ${status === value ? 'selected' : ''}>${label}</option>`).join('');
    return `
        <div class="order-item">
            <div class="order-head">
                <b>Заказ #${escapeHtml(String(order.id).slice(0, 6))}</b>
                <span class="status ${escapeHtml(status)}">${escapeHtml(statusLabel(status))}</span>
            </div>
            <div class="muted">${date} • ${userLine}</div>
            ${methodLine ? `<div class="muted" style="margin-top:4px;">${methodLine}</div>` : ''}
            ${commentLine}
            ${itemsHtml ? `<ul class="order-items">${itemsHtml}</ul>` : ''}
            <div class="order-total">Итого: ${Number(order.total) || 0} ${CURRENCY}</div>
            <div class="row" style="margin-bottom: 8px;">
                <select onchange="setOrderStatus('${order.id}', this.value)">${options}</select>
                ${order.username ? `<button class="contact-btn" onclick="writeToClient('${escapeHtml(order.username)}')">Написать</button>` : '<div></div>'}
            </div>
            <button class="delete-btn" onclick="deleteOrder('${order.id}')" style="margin-top: 0;">Удалить заказ</button>
        </div>`;
}

async function setOrderStatus(id, status) {
    try {
        const { doc, getDoc, updateDoc, increment } = window.firebaseFuncs;
        const orderRef = doc(window.db, 'orders', id);
        const orderSnap = await getDoc(orderRef);

        if (!orderSnap.exists()) {
            showAlert('Заказ не найден');
            return;
        }

        const orderData = orderSnap.data();
        const oldStatus = orderData.status;

        // Если статус меняется на "Отменён", возвращаем товар на склад
        if (status === 'cancelled' && oldStatus !== 'cancelled') {
            for (const item of orderData.items) {
                const productRef = doc(window.db, 'products', item.id);
                const productSnap = await getDoc(productRef);
                if (!productSnap.exists()) continue;

                const product = productSnap.data();

                if (product.variants && item.variant) {
                    // Возврат для варианта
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
                    // Возврат для обычного товара
                    await updateDoc(productRef, {
                        stock: increment(item.qty)
                    });
                }
            }
        }

        await updateDoc(orderRef, { status });
        haptic('success');
        // Перезагружаем список заказов, чтобы обновить статус
        loadOrders();
        // Перезагружаем товары, чтобы обновить остатки в админке
        loadProducts();

    } catch (error) {
        showAlert('❌ Ошибка: ' + error.message);
    }
}

async function deleteOrder(id) {
    if (!await confirmAction('Удалить заказ? (Товар не вернется на склад)')) return;
    try {
        const { doc, deleteDoc } = window.firebaseFuncs;
        await deleteDoc(doc(window.db, 'orders', id));
        haptic('success');
        loadOrders();
    } catch (error) { showAlert('❌ Ошибка: ' + error.message); }
}

function writeToClient(username) {
    const url = 'https://t.me/' + String(username).replace('@', '');
    if (tg && tg.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank');
}

async function loadTiles() {
    try {
        const { collection, getDocs } = window.firebaseFuncs;
        const snap = await getDocs(collection(window.db, 'categories'));
        categoryImages = {};
        snap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data && data.image) categoryImages[docSnap.id] = data.image;
        });
        renderTiles();
    } catch (error) {
        const list = $('tilesList');
        if (list) list.innerHTML = `<div class="access-denied">Ошибка: ${escapeHtml(error.message)}</div>`;
    }
}

function renderTiles() {
    const list = $('tilesList');
    if (!list) return;
    list.innerHTML = TILE_OPTIONS.map((t) => {
        const img = categoryImages[t.key] || '';
        return `
            <div class="product-item" data-key="${t.key}">
                <div class="cat-img-box" style="margin-bottom:12px;">
                    <div class="thumb" id="catThumb-${t.key}">
                        ${img ? `<img src="${escapeHtml(img)}" alt="">` : `<span>${escapeHtml(t.emoji)}</span>`}
                    </div>
                    <div style="flex:1;">
                        <div style="font-weight:800; text-transform:uppercase;">${escapeHtml(t.label)}</div>
                        <div class="muted" style="margin-top:4px;">${escapeHtml(t.key)}</div>
                    </div>
                </div>
                <div class="form-group">
                    <label>Фото плитки</label>
                    <input type="file" id="catFile-${t.key}" accept="image/*" onchange="handleCategoryImagePick('${t.key}')" style="font-size:13px; padding:8px;">
                    <div class="muted" id="catStatus-${t.key}" style="font-size:11px; margin-top:4px;"></div>
                </div>
                <button class="delete-btn" onclick="clearCategoryImage('${t.key}')" style="margin-top:0;">Сбросить фото</button>
            </div>`;
    }).join('');
}

async function handleCategoryImagePick(key) {
    const fileInput = $(`catFile-${key}`);
    const status = $(`catStatus-${key}`);
    const thumb = $(`catThumb-${key}`);
    if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
    if (status) status.textContent = '⏳ Загрузка...';
    try {
        const imageUrl = await uploadToImgBB(fileInput.files[0]);
        const { doc, setDoc } = window.firebaseFuncs;
        await setDoc(doc(window.db, 'categories', key), { image: imageUrl, updated_at: new Date().toISOString() }, { merge: true });
        categoryImages[key] = imageUrl;
        if (thumb) thumb.innerHTML = `<img src="${imageUrl}" alt="">`;
        if (status) status.textContent = '✅ Загружено';
        haptic('success');
    } catch (error) {
        if (status) status.textContent = '❌ Ошибка';
        showAlert('❌ Ошибка: ' + error.message);
        fileInput.value = '';
    }
}

async function clearCategoryImage(key) {
    if (!await confirmAction('Сбросить фото?')) return;
    try {
        const { doc, setDoc } = window.firebaseFuncs;
        await setDoc(doc(window.db, 'categories', key), { image: '', updated_at: new Date().toISOString() }, { merge: true });
        delete categoryImages[key];
        const thumb = $(`catThumb-${key}`);
        const tile = TILE_OPTIONS.find(t => t.key === key);
        if (thumb) thumb.innerHTML = `<span>${escapeHtml(tile ? tile.emoji : '📦')}</span>`;
        haptic('success');
    } catch (error) { showAlert('❌ Ошибка: ' + error.message); }
}

async function loadBrands() {
    try {
        const { collection, getDocs } = window.firebaseFuncs;
        const snap = await getDocs(collection(window.db, 'brands'));
        brandsData = [];
        snap.forEach((docSnap) => brandsData.push({ id: docSnap.id, ...docSnap.data() }));
        renderBrands();
    } catch (error) {
        $('brandsList').innerHTML = `<div class="access-denied">Ошибка: ${escapeHtml(error.message)}</div>`;
    }
}

function renderBrands() {
    const list = $('brandsList');
    if (!list) return;
    const uniqueBrands = [...new Set(products.map(p => p.brand).filter(Boolean))];
    if (!uniqueBrands.length) {
        list.innerHTML = '<div class="loader">Нет брендов. Сначала добавьте товар с брендом.</div>';
        return;
    }
    list.innerHTML = uniqueBrands.map(brandName => {
        const savedBrand = brandsData.find(b => b.name.toLowerCase() === brandName.toLowerCase());
        const img = savedBrand ? savedBrand.image : '';
        return `
            <div class="product-item">
                <div class="cat-img-box" style="margin-bottom:12px;">
                    <div class="thumb" id="brandThumb-${escapeHtml(brandName)}">
                        ${img ? `<img src="${escapeHtml(img)}" alt="">` : '<span>🏷️</span>'}
                    </div>
                    <div style="flex:1;">
                        <div style="font-weight:800; text-transform:uppercase;">${escapeHtml(brandName)}</div>
                    </div>
                </div>
                <div class="form-group">
                    <label>Фото бренда</label>
                    <input type="file" id="brandFile-${escapeHtml(brandName)}" accept="image/*" onchange="handleBrandImagePick('${escapeHtml(brandName)}')" style="font-size:13px; padding:8px;">
                    <div class="muted" id="brandStatus-${escapeHtml(brandName)}" style="font-size:11px; margin-top:4px;"></div>
                </div>
                <button class="delete-btn" onclick="clearBrandImage('${escapeHtml(brandName)}')" style="margin-top:0;">Сбросить фото</button>
            </div>
        `;
    }).join('');
}

async function handleBrandImagePick(brandName) {
    const fileInput = $(`brandFile-${brandName}`);
    const status = $(`brandStatus-${brandName}`);
    const thumb = $(`brandThumb-${brandName}`);
    if (!fileInput || !fileInput.files || !fileInput.files[0]) return;
    if (status) status.textContent = '⏳ Загрузка...';
    try {
        const imageUrl = await uploadToImgBB(fileInput.files[0]);
        const { doc, setDoc } = window.firebaseFuncs;
        await setDoc(doc(window.db, 'brands', brandName.toLowerCase()), { name: brandName, image: imageUrl, updated_at: new Date().toISOString() }, { merge: true });
        if (thumb) thumb.innerHTML = `<img src="${imageUrl}" alt="">`;
        if (status) status.textContent = '✅ Загружено';
        haptic('success');
        loadBrands();
    } catch (error) {
        if (status) status.textContent = '❌ Ошибка';
        showAlert('Ошибка: ' + error.message);
    }
}

async function clearBrandImage(brandName) {
    if (!await confirmAction('Сбросить фото?')) return;
    try {
        const { doc, setDoc } = window.firebaseFuncs;
        await setDoc(doc(window.db, 'brands', brandName.toLowerCase()), { image: '', updated_at: new Date().toISOString() }, { merge: true });
        loadBrands();
    } catch (e) { showAlert('Ошибка: ' + e.message); }
}

// --- БАННЕР ---
async function loadBannerSettings() {
    try {
        const { doc, getDoc } = window.firebaseFuncs;
        const snap = await getDoc(doc(window.db, 'settings', 'hero'));
        let data = { title: 'НОВЫЕ\nПОСТУПЛЕНИЯ', subtitle: 'Скидка 20% на все под-системы\nдо конца недели', image: '', badge: 'SALE -20%' };
        if (snap.exists()) {
            data = { ...data, ...snap.data() };
        }
        const form = $('bannerForm');
        form.innerHTML = `
            <div class="product-item">
                <div class="thumb" id="bannerThumb" style="height:150px;">${data.image ? `<img src="${escapeHtml(data.image)}" alt="">` : '<span>🖼️</span>'}</div>
                <div class="form-group">
                    <label>Фото баннера</label>
                    <input type="file" id="bannerFile" accept="image/*" onchange="handleBannerImagePick()" style="font-size:13px; padding:8px;">
                    <div class="muted" id="bannerStatus" style="font-size:11px; margin-top:4px;"></div>
                    <input type="hidden" id="bannerImage" value="${escapeHtml(data.image)}">
                    <button class="delete-btn" onclick="clearBannerImage()" style="margin-top:8px;">Удалить фото</button>
                </div>
                <div class="form-group">
                    <label>Заголовок</label>
                    <textarea id="bannerTitle" rows="2">${escapeHtml(data.title)}</textarea>
                </div>
                <div class="form-group">
                    <label>Подзаголовок</label>
                    <textarea id="bannerSubtitle" rows="2">${escapeHtml(data.subtitle)}</textarea>
                </div>
                <div class="form-group">
                    <label>Текст бейджа</label>
                    <input type="text" id="bannerBadge" value="${escapeHtml(data.badge)}">
                </div>
                <button class="save-btn" onclick="saveBannerSettings()">Сохранить баннер</button>
            </div>
        `;
    } catch (e) {
        $('bannerForm').innerHTML = `<div class="access-denied">Ошибка: ${e.message}</div>`;
    }
}

async function handleBannerImagePick() {
    const fileInput = $('bannerFile');
    const status = $('bannerStatus');
    const thumb = $('bannerThumb');
    const hidden = $('bannerImage');
    if (!fileInput.files[0]) return;
    status.textContent = '⏳ Загрузка...';
    try {
        const imageUrl = await uploadToImgBB(fileInput.files[0]);
        hidden.value = imageUrl;
        thumb.innerHTML = `<img src="${imageUrl}" alt="">`;
        status.textContent = '✅ Загружено';
        haptic('success');
    } catch (e) {
        status.textContent = '❌ Ошибка';
        showAlert(e.message);
    }
}

async function clearBannerImage() {
    const hidden = $('bannerImage');
    const thumb = $('bannerThumb');
    hidden.value = '';
    thumb.innerHTML = '<span>🖼️</span>';
    haptic('success');
}

async function saveBannerSettings() {
    const { doc, setDoc } = window.firebaseFuncs;
    const data = {
        title: $('bannerTitle').value.trim(),
        subtitle: $('bannerSubtitle').value.trim(),
        badge: $('bannerBadge').value.trim(),
        image: $('bannerImage').value.trim()
    };
    try {
        await setDoc(doc(window.db, 'settings', 'hero'), data, { merge: true });
        showAlert('✅ Баннер сохранён');
    } catch (e) { showAlert('❌ Ошибка: ' + e.message); }
}

// --- ОТЗЫВЫ ---
async function loadReviews() {
    try {
        const { collection, getDocs, query, orderBy } = window.firebaseFuncs;
        let snap;
        try {
            snap = await getDocs(query(collection(window.db, 'reviews'), orderBy('created_at', 'desc')));
        } catch (e) {
            snap = await getDocs(collection(window.db, 'reviews'));
        }
        reviews = [];
        snap.forEach((docSnap) => reviews.push({ id: docSnap.id, ...docSnap.data() }));
        renderReviews();
    } catch (error) {
        const list = $('reviewsList');
        if (list) list.innerHTML = `<div class="access-denied">Ошибка: ${escapeHtml(error.message)}</div>`;
    }
}

function renderReviews() {
    const list = $('reviewsList');
    if (!list) return;
    if (!reviews.length) {
        list.innerHTML = '<div class="loader">Отзывов пока нет</div>';
        return;
    }

    list.innerHTML = reviews.map((r) => {
        const product = products.find(p => p.id === r.product_id);
        const productName = product ? product.name : 'Неизвестный товар';
        const date = r.created_at ? new Date(r.created_at).toLocaleString('ru-RU') : '—';
        const stars = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);

        return `
            <div class="review-item">
                <div class="review-head">
                    <div>
                        <b>${escapeHtml(r.name || 'Аноним')}</b>
                        <div class="muted">на товар: ${escapeHtml(productName)}</div>
                    </div>
                    <span class="review-rating">${stars}</span>
                </div>
                <p style="font-size: 13px; color: #ccc; margin: 8px 0;">${escapeHtml(r.text)}</p>
                <div class="muted" style="text-align:right; margin-bottom: 8px;">${date}</div>
                <button class="delete-btn" onclick="deleteReview('${r.id}')" style="margin-top: 0;">Удалить отзыв</button>
            </div>
        `;
    }).join('');
}

async function deleteReview(id) {
    if (!await confirmAction('Удалить отзыв?')) return;
    try {
        const { doc, deleteDoc } = window.firebaseFuncs;
        await deleteDoc(doc(window.db, 'reviews', id));
        haptic('success');
        loadReviews();
    } catch (error) {
        showAlert('❌ Ошибка: ' + error.message);
    }
}

window.onload = () => {
    initAccess();
};