import { createMap } from './map.js';
import { createCouponsUI } from './coupons.js';
import { createFoodUI } from './food.js';
import { passwordPolicy, portals } from './portals.js';
import { createPushSettings } from './customer-push.js';
import { createDeliveryLocations, createOrderLocation } from './ride-location.js';

const portal = portals[location.pathname.replace(/\/$/, '') || '/'];
const apiPrefix = portal.path === '/' ? '' : portal.path;

const main = document.querySelector('#main');
const sidebar = document.querySelector('#sidebar');
const topbar = document.querySelector('#topbar');
const dialog = document.querySelector('#dialog');
const toast = document.querySelector('#toast');
const format = new Intl.NumberFormat('id-ID');
const rupiah = n => 'Rp' + format.format(n);
const km = n => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(n / 1000) + ' km';
const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const icons = {
  rider: '<circle cx="5" cy="18.5" r="3"/><circle cx="19" cy="18.5" r="3"/><circle cx="13" cy="4" r="2"/><path d="M2 16h6l2.5 2h4l2.5-5h2m-5-5.5-4 4 3.5 2 1 3m-.5-9 2 3h2.2l.8 8M3.5 13.5H8"/>',
  back: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  spinningClock: '<circle cx="12" cy="12" r="9"/><path class="ride-clock-hand" d="M12 6v6l3 2"/>',
  phone: '<path d="M7 3H4.5A1.5 1.5 0 0 0 3 4.6a16.6 16.6 0 0 0 16.4 16.4A1.5 1.5 0 0 0 21 19.5V17l-5-2-1.5 2a13.2 13.2 0 0 1-7.5-7.5L9 8 7 3Z"/>',
  box: '<path d="m12 3 8.5 4.8v8.4L12 21l-8.5-4.8V7.8L12 3Z"/><path d="m3.5 7.8 8.5 4.9 8.5-4.9M12 12.7V21M8 5.3l8.5 4.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4Z"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2m6 2V2M8.5 10H16m-7.5 4H16m-7.5 4H13"/>',
  bike: '<circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="m9 6 3 5h4l2.5 6.5M5.5 17.5 12 11m-3-5H6m12 1h-2"/>',
  motorcycle: '<circle cx="5.5" cy="17.5" r="3"/><circle cx="18.5" cy="17.5" r="3"/><path d="M2.5 16v-2a3 3 0 0 1 3-3H10l1.5 4H15l1-5.5-1.5-4H18m-6.5 9.5V18H8.5m7-10 3 9.5M5.5 14.5h4"/>',
  food: '<path d="M4 3v5a3 3 0 0 0 6 0V3M7 3v18M19 21V3c-3 1-5 4-5 8v2h5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  sliders: '<path d="M4 7h5m4 0h7M4 17h8m4 0h4"/><circle cx="11" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  pin: '<path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h7a3 3 0 1 0 0-6H9a3 3 0 1 1 0-6h7"/>',
  cash: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chat: '<path d="M20 11.5a6.5 6.5 0 0 1-6.5 6.5H7l-4 3v-9.5A6.5 6.5 0 0 1 9.5 5h4a6.5 6.5 0 0 1 6.5 6.5Z"/><path d="M8 11.5h7"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5-4 4-2-2-7 7"/>',
  tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82ZM7 7h.01"/>',
  logout: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5m-1-8h12m-4-4 4 4-4 4"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>'
};
const icon = (name, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const pages = {
  beranda: ['pemesan', 'Beranda', 'home'],
  ride: ['pemesan', 'NerapakRide', 'motorcycle'],
  perjalanan: ['pemesan', 'Perjalanan NerapakRide', 'motorcycle'],
  pengiriman: ['pemesan', 'Pengiriman NerapakSend', 'box'],
  pesan: ['pemesan', 'NerapakSend', 'send'],
  food: ['pemesan', 'NerapakFood', 'food'],
  makanan: ['pemesan', 'Pesanan NerapakFood', 'food'],
  chat: ['pemesan', 'Chat', 'chat'],
  riwayat: ['pemesan', 'Pesanan saya', 'list'],
  akun: ['pemesan', 'Akun', 'user'],
  kurir: ['kurir', 'Dasbor driver', 'bike'],
  restoMenu: ['resto', 'Kelola Menu', 'food'],
  restoOrders: ['resto', 'Pesanan Masuk', 'list'],
  restoProfile: ['resto', 'Profil Resto', 'user'],
  admin: ['admin', 'Manajemen Pesanan', 'grid'],
  resto: ['admin', 'Mitra Resto', 'food'],
  promo: ['admin', 'Banner Promo', 'image'],
  kupon: ['admin', 'Kupon', 'tag'],
  pembayaran: ['admin', 'Metode Pembayaran', 'cash'],
  tarif: ['admin', 'Pengaturan Tarif', 'sliders'],
  mitra: ['admin', 'Driver', 'user'],
  pelanggan: ['admin', 'Customer', 'user']
};
const landing = { pemesan: 'beranda', kurir: 'kurir', admin: 'admin', resto: 'restoMenu' };
const roleLabels = { pemesan: 'Pemesan', kurir: 'Driver', admin: 'Admin', resto: 'Pengelola Resto' };
const loginPages = {
  pemesan: {
    title: 'Masuk ke NerapakYou',
    help: 'Masuk untuk membuat dan melacak pengiriman.',
    story: 'Kirim barang.<br>Pantau sampai tujuan.',
    detail: 'Atur penjemputan dan lihat status pengiriman dalam satu tempat.',
    symbol: 'box'
  },
  kurir: {
    title: 'Masuk sebagai driver',
    help: 'Gunakan akun driver yang dibuat oleh admin.',
    story: 'Siap menjemput.<br>Siap mengantar.',
    detail: 'Ambil pesanan dan perbarui status pengantaran dari dasbor driver.',
    symbol: 'bike'
  },
  admin: {
    title: 'Masuk sebagai admin',
    help: 'Gunakan akun admin untuk mengakses panel manajemen.',
    story: 'Kelola operasional<br>pengiriman.',
    detail: 'Pantau pesanan, penugasan driver, dan tarif NerapakYou.',
    symbol: 'grid'
  },
  resto: {
    title: 'Masuk sebagai pengelola resto',
    help: 'Gunakan username dan kata sandi resto dari admin NerapakYou.',
    story: 'Kelola menu.<br>Terima pesanan.',
    detail: 'Atur daftar menu, harga, ketersediaan, dan pantau pesanan masuk NerapakFood.',
    symbol: 'food'
  }
};
const status = { waiting: 'Menunggu driver', assigned: 'Driver menuju penjemputan', delivering: 'Dalam pengantaran', finished: 'Selesai', issue: 'Terkendala', returning: 'Dalam pengembalian', returned: 'Dikembalikan', cancelled: 'Dibatalkan' };
const rideStatus = { waiting: 'Menunggu driver', assigned: 'Driver menuju penjemputan', delivering: 'Dalam perjalanan' };
const foodStatus = { waiting: 'Menunggu driver', assigned: 'Driver menuju resto', delivering: 'Pesanan sedang diantar' };
const orderStatus = order => (order.service === 'ride' ? rideStatus[order.status] : order.service === 'food' ? foodStatus[order.status] : null) ?? status[order.status];
const finalStates = ['finished', 'returned', 'cancelled'];
const trackingPages = ['perjalanan', 'pengiriman', 'makanan'];
const trackingHash = order => `#${order.service === 'ride' ? 'perjalanan' : order.service === 'food' ? 'makanan' : 'pengiriman'}/${order.id}`;
const trackingEndpoint = (service, id) => `/api/${service === 'ride' ? 'rides' : service === 'food' ? 'foods' : 'deliveries'}/${id}`;
const serviceLabel = service => service === 'ride' ? pages.ride[1] : service === 'food' ? pages.food[1] : pages.pesan[1];
const serviceIcon = service => service === 'ride' ? 'motorcycle' : service === 'food' ? 'food' : 'box';
let user;
const emptyDraft = { from: null, to: null, pickupNote: '', destinationNote: '', senderName: null, senderPhone: null, recipientName: '', recipientPhone: '', passengerName: null, passengerPhone: null, item: '', note: '' };
const drafts = { delivery: { ...emptyDraft }, ride: { ...emptyDraft } };
const submittingBookings = new Set();
let draft = drafts.delivery;
let config;
let page;
let state;
let map;
let quote;
let bookingCoupon = null;
let quoteSeq = 0;
let mapTarget;
const locationRequests = { from: null, to: null };
let toastTimer;
let navSeq = 0;
let refreshing;
let listFilter = 'all';
let paintedState;
let chatRefresh;
let chatThreadId;
let stopOrderTracking;
let stopDriverTracking;
let chatInbox = null;
let inboxVersion = 0;
let inboxPending = false;
let chatAudio;
const chatBadge = '<span class="chat-unread" data-chat-unread hidden></span>';
const pushSettings = createPushSettings(api, paintCustomerPush);
const deliveryLocations = createDeliveryLocations(api, paintAutomaticLocation);
const rideDriverLocation = createOrderLocation(api, paintAutomaticLocation);
const passengerLocation = createOrderLocation(api, paintAutomaticLocation, { customer: true });
const foodUI = createFoodUI({
  api, getConfig: () => config, getUser: () => user, main, dialog, notify, createMap, icon, esc, rupiah, km,
  openOrderTracking, getState: () => state, transitionView, passwordPolicy
});
const couponsUI = createCouponsUI({ api, main, dialog, notify, icon, esc, rupiah });
let checkingAutomaticLocation = false;
let signingOut = false;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let viewAnimation;

function transitionView(update, animate = true) {
  viewAnimation?.cancel();
  main.classList.remove('view-enter');
  update();
  if (!animate || reduceMotion.matches || document.visibilityState !== 'visible') return;
  void main.offsetWidth;
  main.classList.add('view-enter');
  viewAnimation = main.animate?.([
    { opacity: 0.72, transform: 'translateY(6px)' },
    { opacity: 1, transform: 'translateY(0)' }
  ], { duration: 220, easing: 'cubic-bezier(.2,.65,.3,1)' });
}

async function api(path, { data, authentication = true, signal } = {}) {
  const requestUser = user;
  const response = await fetch(apiPrefix + path, { signal, method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined,
    headers: data ? { 'Content-Type': 'application/json' } : {} });
  const result = await response.json();
  if (response.status === 401 && authentication && requestUser && requestUser === user) {
    clearUser();
    void navigate();
  }
  if (!response.ok) throw Object.assign(new Error(result.error || 'Permintaan gagal.'), { status: response.status });
  return result;
}

function clearUser(explicitLogout = false) {
  foodUI.cleanup();
  if (portal.role === 'pemesan') {
    pushSettings.reset(explicitLogout);
    void passengerLocation.stop(false);
  }
  if (portal.role === 'kurir') {
    void deliveryLocations.stop(false);
    void rideDriverLocation.stop(false);
  }
  user = null;
  state = null;
  paintedState = null;
  quote = null;
  quoteSeq++;
  chatInbox = null;
  inboxVersion++;
  inboxPending = false;
  for (const savedDraft of Object.values(drafts)) Object.assign(savedDraft, emptyDraft);
}

async function signOut(button) {
  button.disabled = true;
  signingOut = true;
  try {
    if (portal.role === 'kurir') await Promise.all([deliveryLocations.stop(), rideDriverLocation.stop()]);
    if (portal.role === 'pemesan') await passengerLocation.stop();
    await api('/api/logout', { data: {} });
    clearUser(true);
    history.replaceState(null, '', portal.path);
    await navigate();
  } catch (error) {
    button.disabled = false;
    notify(error.message, true);
  } finally {
    signingOut = false;
  }
}

function notify(message, error = false) {
  toast.hidden = false;
  toast.classList.toggle('error', error);
  toast.classList.remove('is-visible');
  void toast.offsetWidth;
  toast.classList.add('is-visible');
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
    toast.classList.remove('is-visible');
  }, 4900);
}

function sizeCustomerChat() {
  const viewport = window.visualViewport;
  if (!viewport || !document.body.classList.contains('customer-chat-thread')) return;
  const { height, offsetTop } = viewport;
  document.body.style.setProperty('--chat-viewport-height', `${height}px`);
  document.body.style.setProperty('--chat-viewport-top', `${offsetTop}px`);
  document.body.style.setProperty('--chat-viewport-bottom', `${Math.max(0, window.innerHeight - offsetTop - height)}px`);
}

function shell() {
  const role = user.role;
  const [, title] = pages[page];
  const tracking = trackingPages.includes(page);
  document.body.className = role === 'pemesan' ? (tracking ? 'customer ride-tracking' : 'customer') : 'operations';
  document.body.classList.toggle('customer-chat-thread', role === 'pemesan' && page === 'chat' && Boolean(chatThreadId));
  sizeCustomerChat();
  sidebar.hidden = role === 'pemesan';
  if (tracking) {
    topbar.hidden = true;
    topbar.replaceChildren();
    return;
  }
  topbar.hidden = false;
  const initials = esc(user.name.split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join('').toUpperCase());
  const brand = `<a href="${role === 'pemesan' ? '#beranda' : portal.path}" class="brand"><span class="brand-icon">${icon('box', 24)}</span><span>Nerapak<span>You</span></span></a>`;
  if (role === 'pemesan') {
    const firstName = esc(user.name.split(/\s+/)[0]);
    sidebar.innerHTML = '';
    topbar.innerHTML = `<div class="customer-top">${brand}
      <div class="customer-user"><span class="customer-greeting">Halo, ${firstName}</span><a class="avatar customer-avatar" href="#akun" aria-label="Akun ${esc(user.name)}">${initials}</a></div></div>
      <div class="customer-bottom">
        ${page === 'beranda' ? `<section class="home-order-carousel" aria-label="Pesanan aktif" hidden>
          <div class="home-order-track" data-home-orders></div>
          <div class="home-order-pager" hidden>
            <button type="button" data-home-order-step="-1" aria-label="Pesanan sebelumnya">${icon('back', 15)}</button>
            <span data-home-order-position></span>
            <button type="button" data-home-order-step="1" aria-label="Pesanan berikutnya">${icon('arrow', 15)}</button>
          </div></section>` : ''}
        <nav class="customer-nav" aria-label="Navigasi pemesan">${['beranda', 'chat', 'riwayat', 'akun'].map(key => `<a href="#${key}"${page === key ? ' aria-current="page"' : ''}${key === 'chat' ? ' data-chat-link' : ''}>${icon(pages[key][2], 22)}<span>${{ beranda: 'Beranda', chat: 'Chat', riwayat: 'Pesanan', akun: 'Akun' }[key]}</span>${key === 'chat' ? chatBadge : ''}</a>`).join('')}</nav>
      </div>`;
    paintChatBadge();
    return;
  }
  const nav = (key) => `<a href="${key === landing[role] ? portal.path : '#' + key}" class="nav-item ${page === key ? 'active' : ''}" ${page === key ? 'aria-current="page"' : ''}>${icon(pages[key][2], 18)}<span>${pages[key][1]}</span>${page === key ? '<i></i>' : ''}</a>`;
  sidebar.innerHTML = `${brand}<nav aria-label="Navigasi operasional"><div class="nav-group"><p>${roleLabels[role].toUpperCase()}</p>
    ${Object.keys(pages).filter(key => pages[key][0] === role).map(nav).join('')}</div></nav>`;
  topbar.innerHTML = `<div class="crumb"><span>${roleLabels[role]}</span>${icon('right', 15)}<strong>${title}</strong></div>
    <div class="profile"><span class="avatar">${initials}</span><span class="profile-label">${esc(user.name)}</span><button type="button" class="icon-button" data-change-password aria-label="Ganti kata sandi" title="Ganti kata sandi">${icon('lock', 18)}</button><button class="icon-button" id="logout" aria-label="Keluar" title="Keluar">${icon('logout')}</button></div>
    ${role === 'kurir' && page !== 'chat' ? `<a href="#chat" class="driver-chat-fab" data-chat-link aria-label="Chat" title="Chat">${icon('chat', 26)}${chatBadge}</a>` : ''}`;
  topbar.querySelector('#logout').onclick = event => signOut(event.currentTarget);
  topbar.querySelector('[data-change-password]').onclick = openPasswordDialog;
  paintChatBadge();
}

const heading = (title, description, action = '') => `<section class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${action}</section>`;
const cardTitle = (symbol, title, help = '') => `<header class="card-title"><span class="card-icon">${icon(symbol, 19)}</span><div><h2>${title}</h2>${help ? `<p>${help}</p>` : ''}</div></header>`;
const mobileField = '<label class="field"><span>Nomor ponsel</span><input name="phone" type="tel" autocomplete="tel" placeholder="081234567890" maxlength="28" required></label>';
const newPasswordLimits = `minlength="${passwordPolicy.minLength}" maxlength="${passwordPolicy.maxLength}"`;
const existingPasswordLimit = `maxlength="${passwordPolicy.existingMaxLength}"`;
const passwordHint = `Gunakan ${passwordPolicy.minLength}–${passwordPolicy.maxLength} karakter.`;
const captchaField = () => `<div class="captcha-field">
  <div class="captcha-row"><div class="captcha-box" data-captcha-svg aria-label="Gambar kode captcha">Memuat…</div>
  <button type="button" class="secondary captcha-refresh" data-captcha-refresh aria-label="Muat ulang captcha" title="Muat ulang captcha">↻</button></div>
  <label class="field"><span>Kode captcha</span><input name="captchaAnswer" autocomplete="off" maxlength="10" placeholder="Masukkan kode di atas" required></label>
  <input type="hidden" name="captchaId">
</div>`;

function wireCaptcha(form) {
  const box = form.querySelector('[data-captcha-svg]');
  const refreshBtn = form.querySelector('[data-captcha-refresh]');
  const idInput = form.elements.captchaId;
  const answerInput = form.elements.captchaAnswer;
  let seq = 0;
  async function reload() {
    const id = ++seq;
    if (refreshBtn) refreshBtn.disabled = true;
    try {
      const data = await api('/api/captcha', { authentication: false });
      if (seq !== id || !form.isConnected) return;
      box.innerHTML = data.svg;
      idInput.value = data.id;
      if (answerInput) answerInput.value = '';
    } catch {
      if (seq === id && form.isConnected) box.textContent = 'Gagal memuat';
    } finally {
      if (seq === id && refreshBtn) refreshBtn.disabled = false;
    }
  }
  refreshBtn?.addEventListener('click', reload);
  void reload();
  return reload;
}

function openPasswordDialog() {
  dialog.innerHTML = `<form id="password-form" class="password-form">
    <div class="dialog-heading"><h2 id="password-title">Ganti kata sandi</h2><button type="button" class="icon-button" data-close-password aria-label="Tutup">${icon('close')}</button></div>
    <label class="field"><span>Kata sandi saat ini</span><input name="currentPassword" type="password" autocomplete="current-password" ${existingPasswordLimit} required></label>
    <label class="field"><span>Kata sandi baru</span><input name="newPassword" type="password" autocomplete="new-password" ${newPasswordLimits} aria-describedby="password-hint" required></label>
    <p id="password-hint" class="password-hint">${passwordHint}</p>
    <label class="field"><span>Konfirmasi kata sandi baru</span><input name="confirmPassword" type="password" autocomplete="new-password" ${newPasswordLimits} required></label>
    ${captchaField()}
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button class="primary" type="submit">Simpan kata sandi</button></div>
  </form>`;
  const form = dialog.querySelector('#password-form');
  const reloadCaptcha = wireCaptcha(form);
  const close = form.querySelector('[data-close-password]');
  dialog.setAttribute('aria-labelledby', 'password-title');
  dialog.addEventListener('close', () => {
    if (dialog.getAttribute('aria-labelledby') === 'password-title') dialog.removeAttribute('aria-labelledby');
    form.reset();
  }, { once: true });
  close.onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
  form.elements.currentPassword.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const errorBox = form.querySelector('.form-error');
    const data = Object.fromEntries(new FormData(form));
    submit.disabled = close.disabled = true;
    errorBox.hidden = true;
    try {
      await api('/api/password', { data });
      if (!form.isConnected || !dialog.open) return;
      dialog.innerHTML = `<div class="password-success-alert" role="status">
        <span class="success-check-circle" aria-hidden="true">${icon('check', 24)}</span>
        <h2 id="password-title">Password Berhasil Diganti</h2>
        <button type="button" class="primary" data-close-success>OK</button>
      </div>`;
      const okBtn = dialog.querySelector('[data-close-success]');
      okBtn.onclick = () => dialog.close();
      okBtn.focus();
    } catch (error) {
      if (!form.isConnected || !dialog.open) return;
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      submit.disabled = close.disabled = false;
      void reloadCaptcha();
    }
  };
}

function renderAuth(register = false) {
  const { role } = portal;
  const copy = loginPages[role];
  const canRegister = role === 'pemesan';
  document.body.className = `signed-out login-${role}`;
  sidebar.hidden = true;
  sidebar.innerHTML = '';
  topbar.hidden = true;
  topbar.innerHTML = '';
  const title = register ? 'Daftar / Register' : copy.title;
  document.title = `${title} · NerapakYou`;
  const customerLogin = role === 'pemesan' && !register;
  main.innerHTML = `<div class="auth-layout"><section class="auth-story"><div class="brand"><span class="brand-icon">${icon(copy.symbol, 24)}</span><span>Nerapak<span>You</span></span></div>
    ${role === 'pemesan' ? '' : `<div><h2>${copy.story}</h2><p>${copy.detail}</p></div>${role === 'admin' ? `<span class="admin-login-mark">${icon('grid', 96)}</span>` : '<img src="/delivery-hero.png" alt="" width="390" height="390">'}`}</section>
    <section class="auth-panel">${customerLogin ? '' : `<h1>${title}</h1><p>${register ? 'Lengkapi data untuk menyelesaikan registrasi.' : copy.help}</p>`}
    <form id="account-access">${register ? '<label class="field"><span>Nama</span><input name="name" autocomplete="name" maxlength="100" required></label>' : ''}
    ${role === 'resto'
      ? '<label class="field"><span>Username</span><input name="username" autocomplete="username" maxlength="40" required></label>'
      : '<label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" maxlength="254" required></label>'}
    ${register ? mobileField : ''}
    <label class="field"><span>Kata sandi</span><input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" ${register ? `${newPasswordLimits} aria-describedby="register-password-hint"` : existingPasswordLimit} required></label>
    ${register ? `<label class="field"><span>Konfirmasi kata sandi</span><input name="confirmPassword" type="password" autocomplete="new-password" ${newPasswordLimits} required></label><p id="register-password-hint" class="password-hint">${passwordHint}</p>` : '<hr class="auth-divider">'}
    ${role === 'admin' ? captchaField() : ''}
    <p class="form-error" role="alert" hidden></p><button class="primary wide" type="submit">${register ? 'Buat akun' : customerLogin ? 'Masuk/Login' : 'Masuk'} ${icon('arrow', 17)}</button></form>
    ${canRegister ? register
      ? '<button class="text-button auth-switch" type="button">Sudah punya akun? Masuk</button>'
      : `<button class="primary wide auth-switch auth-register" type="button">Daftar/Register ${icon('arrow', 17)}</button>` : ''}</section></div>`;
  const form = main.querySelector('form');
  const reloadCaptcha = role === 'admin' ? wireCaptcha(form) : null;
  if (canRegister) main.querySelector('.auth-switch').onclick = () => {
    transitionView(() => {
      if (!form.isConnected) return;
      renderAuth(!register);
      main.focus({ preventScroll: true });
    });
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const errorBox = form.querySelector('.form-error');
    errorBox.hidden = true;
    const data = Object.fromEntries(new FormData(form));
    if (register && data.password !== data.confirmPassword) {
      errorBox.textContent = 'Ulangi masukkan kata sandi.';
      errorBox.hidden = false;
      form.elements.confirmPassword.focus();
      return;
    }
    button.disabled = true;
    try {
      user = await api(register ? '/api/register' : '/api/login', { data, authentication: false });
      await navigate();
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = false;
      reloadCaptcha?.();
    }
  };
}

const homeHeroArt = {
  ride: `<svg class="hero-art" viewBox="0 0 320 260" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rideBody" x1="60" y1="60" x2="270" y2="230" gradientUnits="userSpaceOnUse"><stop stop-color="#6ee7b7"/><stop offset="1" stop-color="#059669"/></linearGradient>
      <linearGradient id="rideSeat" x1="120" y1="120" x2="210" y2="160" gradientUnits="userSpaceOnUse"><stop stop-color="#1e293b"/><stop offset="1" stop-color="#0f172a"/></linearGradient>
      <linearGradient id="ridePin" x1="175" y1="22" x2="235" y2="95" gradientUnits="userSpaceOnUse"><stop stop-color="#a7f3d0"/><stop offset="1" stop-color="#10b981"/></linearGradient>
    </defs>
    <ellipse cx="164" cy="232" rx="108" ry="16" fill="#022c22" opacity=".35"/>
    <path d="M206 24c-20 0-36 16-36 36 0 26 36 56 36 56s36-30 36-56c0-20-16-36-36-36Z" fill="url(#ridePin)"/>
    <circle cx="206" cy="58" r="13" fill="#ecfdf5"/>
    <circle cx="96" cy="196" r="34" fill="#0f172a"/><circle cx="96" cy="196" r="19" fill="#cbd5e1"/><circle cx="96" cy="196" r="8" fill="#475569"/>
    <circle cx="242" cy="196" r="34" fill="#0f172a"/><circle cx="242" cy="196" r="19" fill="#cbd5e1"/><circle cx="242" cy="196" r="8" fill="#475569"/>
    <path d="M74 176c10-26 34-44 64-44h54l16-42c3-8 11-12 19-10l24 6-4 15-18-4-16 44 38 14c12 5 20 17 20 30v7h-38c-2-18-17-32-35-32s-33 14-35 32h-50c-2-18-17-32-35-32-11 0-21 5-28 13l-16-27Z" fill="url(#rideBody)"/>
    <path d="M110 132c0-10 8-17 18-17h52c10 0 18 7 18 15 0 9-8 16-18 16h-54c-9 0-16-6-16-14Z" fill="url(#rideSeat)"/>
    <rect x="206" y="70" width="26" height="10" rx="5" transform="rotate(-14 206 70)" fill="#d1fae5"/>
    <circle cx="250" cy="136" r="13" fill="#fef08a"/><circle cx="250" cy="136" r="7" fill="#fffbeb"/>
    <path d="M70 154h38" stroke="#a7f3d0" stroke-width="6" stroke-linecap="round"/>
  </svg>`,
  food: `<svg class="hero-art" viewBox="0 0 320 260" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="foodDome" x1="70" y1="60" x2="250" y2="195" gradientUnits="userSpaceOnUse"><stop stop-color="#fed7aa"/><stop offset="1" stop-color="#f97316"/></linearGradient>
      <linearGradient id="foodTray" x1="48" y1="184" x2="274" y2="212" gradientUnits="userSpaceOnUse"><stop stop-color="#fff7ed"/><stop offset="1" stop-color="#fdba74"/></linearGradient>
      <linearGradient id="foodSteam" x1="160" y1="22" x2="160" y2="75" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#ffedd5" stop-opacity=".25"/></linearGradient>
    </defs>
    <ellipse cx="160" cy="230" rx="112" ry="16" fill="#431407" opacity=".32"/>
    <path d="M126 70c-6-12 4-22 0-34M160 62c-6-14 6-24 0-38M194 70c-6-12 4-22 0-34" stroke="url(#foodSteam)" stroke-width="6" stroke-linecap="round"/>
    <circle cx="160" cy="84" r="14" fill="#fff7ed"/>
    <path d="M68 186c0-51 41-92 92-92s92 41 92 92H68Z" fill="url(#foodDome)"/>
    <path d="M98 158c8-24 28-40 52-44" stroke="#fff7ed" stroke-width="8" stroke-linecap="round" opacity=".65"/>
    <rect x="48" y="184" width="224" height="22" rx="11" fill="url(#foodTray)"/>
    <rect x="74" y="206" width="172" height="10" rx="5" fill="#9a3412" opacity=".45"/>
    <circle cx="242" cy="112" r="24" fill="#fef3c7" opacity=".92"/>
    <path d="M232 106h20M232 114h14" stroke="#ea580c" stroke-width="4" stroke-linecap="round"/>
  </svg>`
};

function renderHome() {
  const slides = [
    {
      cls: 'customer-hero-ride',
      title: 'Pergi<br>kemana saja.',
      copy: 'Pilih titik jemput dan tujuan, cek tarif sebelum berangkat.',
      cta: 'Pesan Sekarang',
      href: '#ride',
      art: homeHeroArt.ride
    },
    {
      cls: 'customer-hero-food',
      title: 'Lapar? Pesan<br>makananmu.',
      copy: 'Pilih resto favoritmu, atur lokasi antar, dan selamat makan!',
      cta: 'Pesan Sekarang',
      href: '#food',
      art: homeHeroArt.food
    },
    {
      cls: 'customer-hero-send',
      title: 'Kirim barang<br>lebih mudah.',
      copy: 'Pilih tujuan, cek ongkir, dan kirimanmu berangkat!',
      cta: 'Kirim Sekarang',
      href: '#pesan',
      art: '<img src="/delivery-hero.png" alt="" width="430" height="430" fetchpriority="high">'
    }
  ];
  main.innerHTML = `<section class="customer-hero-carousel" aria-label="Layanan utama NerapakYou">
      <div class="customer-hero-track">${slides.map(slide => `<article class="customer-hero ${slide.cls}"><div><h1>${slide.title}</h1><p class="hero-copy">${slide.copy}</p><a href="${slide.href}" class="hero-button">${slide.cta} ${icon('arrow', 17)}</a></div>${slide.art}</article>`).join('')}</div>
      <div class="customer-hero-dots" aria-label="Pilih banner layanan">${slides.map((_, i) => `<button type="button" class="food-hero-dot${i === 0 ? ' active' : ''}" data-hero-dot="${i}" aria-label="Banner ${i + 1}"></button>`).join('')}</div>
    </section>
    <nav class="customer-services" aria-label="Layanan NerapakYou">
      <a href="#ride" class="shortcut"><span class="shortcut-icon mint">${icon(pages.ride[2], 25)}</span><strong>${pages.ride[1]}</strong></a>
      <a href="#food" class="shortcut"><span class="shortcut-icon peach">${icon(pages.food[2], 25)}</span><strong>${pages.food[1]}</strong></a>
      <a href="#pesan" class="shortcut"><span class="shortcut-icon violet">${icon(pages.pesan[2], 25)}</span><strong>${pages.pesan[1]}</strong></a>
    </nav>`;
  const carousel = main.querySelector('.customer-hero-carousel');
  const heroTrack = carousel.querySelector('.customer-hero-track');
  const dots = [...carousel.querySelectorAll('[data-hero-dot]')];
  let slideIndex = 0;
  let heroTimer;
  function showSlide(next) {
    slideIndex = (next + slides.length) % slides.length;
    heroTrack.style.transform = `translateX(-${slideIndex * 100}%)`;
    dots.forEach((dot, i) => dot.classList.toggle('active', i === slideIndex));
  }
  function startAutoSlide() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => {
      if (!carousel.isConnected) { clearInterval(heroTimer); return; }
      showSlide(slideIndex + 1);
    }, 5000);
  }
  dots.forEach(dot => {
    dot.onclick = () => { showSlide(Number(dot.dataset.heroDot)); startAutoSlide(); };
  });
  let swipeX = null;
  carousel.addEventListener('pointerdown', e => { if (!e.target.closest('a,button')) swipeX = e.clientX; });
  carousel.addEventListener('pointerup', e => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX;
    swipeX = null;
    if (Math.abs(dx) > 40) { showSlide(slideIndex + (dx < 0 ? 1 : -1)); startAutoSlide(); }
  });
  carousel.addEventListener('pointercancel', () => { swipeX = null; });
  startAutoSlide();
  const track = topbar.querySelector('[data-home-orders]');
  const pager = topbar.querySelector('.home-order-pager');
  wireHomeOrderSwipe(track);
  track.addEventListener('scroll', () => paintHomeOrderPager(track, pager), { passive: true });
  pager.addEventListener('click', event => {
    const step = event.target.closest('[data-home-order-step]');
    if (!step) return;
    scrollHomeOrders(track, homeOrderIndex(track) + Number(step.dataset.homeOrderStep));
  });
  void refresh().catch(() => {});
}

const homeOrderIndex = track => Math.max(0, Math.min(track.childElementCount - 1, Math.round(track.scrollLeft / (track.clientWidth || 1))));

function scrollHomeOrders(track, index) {
  track.scrollTo({ left: index * track.clientWidth, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
}

function wireHomeOrderSwipe(track) {
  let gesture;
  let suppressClick = false;
  track.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || track.childElementCount < 2) return;
    suppressClick = false;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, left: track.scrollLeft, index: homeOrderIndex(track) };
  });
  track.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    if (!gesture.swiping) {
      const dy = Math.abs(event.clientY - gesture.y);
      if (dy > 8 && dy > Math.abs(dx)) gesture = undefined;
      if (!gesture || Math.abs(dx) < 8) return;
      gesture.swiping = true;
      suppressClick = true;
      track.setPointerCapture(event.pointerId);
      track.classList.add('is-swiping');
    }
    track.scrollLeft = gesture.left - dx;
  });
  function settle(event, cancelled = false) {
    if (gesture?.id !== event.pointerId) return;
    const { swiping, x, index } = gesture;
    gesture = undefined;
    if (!swiping) return;
    const dx = event.clientX - x;
    const next = !cancelled && Math.abs(dx) >= 35 ? index - Math.sign(dx) : index;
    track.scrollLeft = next * track.clientWidth;
    track.classList.remove('is-swiping');
  }
  track.addEventListener('pointerup', settle);
  track.addEventListener('pointercancel', event => settle(event, true));
  track.addEventListener('lostpointercapture', event => {
    if (event.target === track) settle(event, true);
  });
  track.addEventListener('click', event => {
    if (suppressClick && event.detail > 0) event.preventDefault();
    suppressClick = false;
  }, true);
}

function paintHomeOrderPager(track, pager) {
  const index = homeOrderIndex(track);
  const count = track.childElementCount;
  pager.hidden = count < 2;
  pager.querySelector('[data-home-order-position]').textContent = `${index + 1}/${count}`;
  pager.querySelector('[data-home-order-step="-1"]').disabled = index === 0;
  pager.querySelector('[data-home-order-step="1"]').disabled = index >= count - 1;
}

function paintHomeActiveOrders(orders) {
  const track = topbar.querySelector('[data-home-orders]');
  if (!track || track.classList.contains('is-swiping')) return;
  const key = JSON.stringify(orders);
  if (track.dataset.orders === key) return;
  track.dataset.orders = key;
  const previousIndex = homeOrderIndex(track);
  const visibleOrder = track.children[previousIndex]?.dataset.orderId;
  const focusedOrder = track.contains(document.activeElement) && document.activeElement.dataset.orderId;
  const carousel = track.closest('.home-order-carousel');
  carousel.hidden = !orders.length;
  carousel.classList.toggle('has-order-pager', orders.length > 1);
  document.body.classList.toggle('has-home-active-order', orders.length > 0);
  track.innerHTML = orders.map(order => `<a class="home-active-order" href="${esc(trackingHash(order))}" data-order-id="${esc(order.id)}" draggable="false">
      <span class="home-active-icon">${icon(serviceIcon(order.service), 20)}</span>
      <span class="home-active-copy"><small>${serviceLabel(order.service)} · ${esc(order.id)}</small>
        <strong>${esc(orderStatus(order))}</strong></span>${icon('right', 18)}</a>`).join('');
  const index = orders.findIndex(order => order.id === visibleOrder);
  track.scrollLeft = (index >= 0 ? index : Math.max(0, Math.min(previousIndex, orders.length - 1))) * track.clientWidth;
  const focusIndex = orders.findIndex(order => order.id === focusedOrder);
  if (focusIndex >= 0) track.children[focusIndex].focus({ preventScroll: true });
  paintHomeOrderPager(track, carousel.querySelector('.home-order-pager'));
}

function paintCustomerPush() {
  const panel = main.querySelector('#customer-push-settings');
  if (!panel) return;
  const states = {
    loading: ['Menyiapkan notifikasi…', null],
    working: ['Menyimpan pengaturan…', null],
    ready: ['Terima pemberitahuan pesan driver saat tab ditutup.', 'Aktifkan notifikasi chat'],
    enabled: ['Notifikasi aktif di perangkat ini. Bunyi mengikuti pengaturan perangkat.', 'Matikan notifikasi chat'],
    blocked: ['Izin notifikasi diblokir. Buka pengaturan situs di browser, izinkan notifikasi, lalu muat ulang NerapakYou.', null],
    unavailable: ['Web Push membutuhkan browser yang mendukung notifikasi. Di iPhone atau iPad, buka NerapakYou dari Layar Utama.', null],
    error: ['Pengaturan notifikasi belum bisa dimuat.', 'Coba lagi']
  };
  const current = pushSettings.state;
  const [message, label] = states[current];
  panel.innerHTML = `${cardTitle('chat', 'Notifikasi chat')}<p class="push-status" role="status">${message}</p>
    ${pushSettings.error ? `<p class="form-error" role="alert">${esc(pushSettings.error)}</p>` : ''}
    ${label ? `<button type="button" class="${current === 'ready' ? 'primary' : 'secondary'} push-action">${label}</button>` : ''}`;
  const button = panel.querySelector('button');
  if (button) button.onclick = () => {
    if (current === 'ready') void pushSettings.enable();
    if (current === 'enabled') void pushSettings.disable();
    if (current === 'error') void pushSettings.prepare(user.id, true);
  };
}

function renderAccount(editing = false, focusEdit = false) {
  const profile = user;
  main.innerHTML = `${heading('Akun saya', 'Informasi akun pemesan Anda.')}
    <section class="card account-card">${editing ? `${cardTitle('user', 'Edit profil')}
      <form class="profile-form">
        <label class="field"><span>Nama</span><input name="name" autocomplete="name" maxlength="100" required></label>
        <label class="field"><span>Email</span><input name="email" type="email" autocomplete="email" maxlength="254" required></label>
        ${mobileField}
        <p class="form-error" role="alert" hidden></p>
        <div class="account-actions"><button type="submit" class="primary">Simpan perubahan</button><button type="button" class="secondary" id="cancel-profile">Batal</button></div>
      </form>` : `${cardTitle('user', esc(profile.name), esc(profile.email))}
      <div class="account-phone"><span>Nomor ponsel</span><strong>${esc(profile.phone || 'Belum diisi')}</strong></div>
      <div class="account-actions"><button type="button" id="edit-profile" class="primary">Edit profil</button><button type="button" class="secondary" data-change-password>${icon('lock', 18)} Ganti kata sandi</button><button type="button" id="logout" class="secondary">${icon('logout', 18)} Keluar</button></div>`}</section>
      <section class="card account-card customer-push-card" id="customer-push-settings"></section>`;
  paintCustomerPush();
  if (!editing) {
    const edit = main.querySelector('#edit-profile');
    edit.onclick = () => { transitionView(() => renderAccount(true)); };
    if (focusEdit) edit.focus();
    main.querySelector('[data-change-password]').onclick = openPasswordDialog;
    main.querySelector('#logout').onclick = event => signOut(event.currentTarget);
    return;
  }
  const form = main.querySelector('form');
  const cancel = form.querySelector('#cancel-profile');
  form.elements.name.value = profile.name;
  form.elements.email.value = profile.email;
  form.elements.phone.value = profile.phone ?? '';
  form.elements.name.focus();
  cancel.onclick = () => { transitionView(() => renderAccount(false, true)); };
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const errorBox = form.querySelector('.form-error');
    button.disabled = cancel.disabled = true;
    errorBox.hidden = true;
    try {
      const updated = await api('/api/profile', { data: Object.fromEntries(new FormData(form)) });
      if (user !== profile) return;
      user = updated;
      shell();
      if (page === 'akun' && form.isConnected) {
        transitionView(() => renderAccount(false, true));
      }
      if (page === 'pesan') {
        const booking = main.querySelector('#booking');
        if (draft.senderName === null) booking.elements.senderName.value = user.name;
        if (draft.senderPhone === null) booking.elements.senderPhone.value = user.phone;
      }
      notify('Profil disimpan.');
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = cancel.disabled = false;
    }
  };
}

function input(name, label, placeholder, extra = '', defaultValue = '') {
  return `<label class="field"><span>${label}</span><input name="${name}" value="${esc(draft[name] ?? defaultValue)}" placeholder="${placeholder}" ${extra}></label>`;
}

function locationField(kind, label, placeholder, marker) {
  const point = draft[kind];
  return `<div class="location-field"><label for="${kind}">${label}</label><div class="location-control"><div class="loc-input"><span class="loc-marker ${kind}">${marker}</span><input id="${kind}" placeholder="${placeholder}" value="${esc(point?.name)}" autocomplete="off" aria-controls="${kind}-results" aria-describedby="${kind}-address ${kind}-status" maxlength="200"><button type="button" class="icon-button map-select" aria-label="Pilih ${label.toLowerCase()} dari peta" data-point="${kind}">${icon('pin', 17)}</button>
    ${kind === 'from' ? `<button type="button" id="pickup-gps" class="gps-button" aria-label="Gunakan lokasi GPS">${icon('locate', 17)} GPS</button>` : ''}</div><div class="suggestions" id="${kind}-results" hidden></div></div>
    <p class="loc-address" id="${kind}-address" hidden></p><p class="loc-status" role="status" id="${kind}-status" hidden></p>
    <div class="loc-note">${kind === 'from'
      ? input('pickupNote', 'Catatan alamat jemput (opsional)', 'Contoh: No. 12, pagar biru', 'maxlength="250"')
      : input('destinationNote', 'Catatan alamat tujuan (opsional)', 'Contoh: Rumah di samping apotek', 'maxlength="250"')}</div></div>`;
}

function renderBooking() {
  const ride = page === 'ride';
  const service = ride ? 'ride' : 'delivery';
  const bookingDraft = drafts[service];
  if (draft !== bookingDraft) { quote = null; bookingCoupon = null; }
  draft = bookingDraft;
  main.innerHTML = `<div class="booking-page">
    <div class="food-topbar-head"><a class="secondary food-back-home food-back-icon" href="#beranda" aria-label="Kembali ke beranda">${icon('back', 18)}</a><h1>${pages[page][1]}</h1>${config.routing ? '' : `<button type="button" id="sample" class="secondary booking-sample-btn">${icon('route', 17)} Coba rute contoh</button>`}</div>
    <section class="food-hero-fallback service-hero ${ride ? 'service-hero-ride' : 'service-hero-send'}">
      <span class="food-hero-badge">${icon(pages[page][2], 16)} ${pages[page][1]}</span>
      <h2 class="service-hero-title">${ride ? 'Mau ke mana? Pesan ojek cepat.' : 'Kirim barang lebih mudah.'}</h2>
      <p>${ride ? 'Pilih titik jemput dan tujuan, cek tarif perjalanan sebelum berangkat, dan bayar tunai saat tiba.' : 'Atur titik jemput dan penerima, lihat ongkir sebelum memesan, dan bayar tunai saat driver menjemput.'}</p>
    </section>
    <div class="booking-grid">
      <form id="booking" class="booking-form">
        <section class="card">
          ${cardTitle('route', ride ? 'Rute perjalanan' : 'Rute pengiriman', 'Tentukan titik jemput dan titik tujuan.')}
          <div class="location-list">
            ${locationField('from', 'Titik jemput', 'Cari alamat atau pilih di peta', 'A')}
            ${locationField('to', 'Titik tujuan', 'Cari alamat atau pilih di peta', 'B')}
          </div>
        </section>
        <section class="card map-card">
          ${cardTitle('pin', ride ? 'Peta perjalanan' : 'Peta pengiriman', 'Cubit untuk mengubah zoom. Geser pin A atau B untuk memindahkan titik.')}
          <div class="map-frame"><div id="booking-map" class="map"></div><div class="map-instruction" id="map-instruction">${icon('locate', 16)} Klik peta untuk memilih lokasi</div></div>
        </section>
        ${ride ? `<section class="card">
          ${cardTitle('user', 'Penumpang')}
          <div class="field-grid">
            ${input('passengerName', 'Nama penumpang', 'Nama penumpang', 'required maxlength="100"', user.name)}
            ${input('passengerPhone', 'Nomor penumpang', '08xx xxxx xxxx', 'required type="tel" maxlength="28"', user.phone)}
          </div>
        </section>` : `<section class="card">
          ${cardTitle('box', 'Detail pengiriman')}
          <div class="field-grid">
            ${input('senderName', 'Pengirim', 'Nama pengirim', 'required maxlength="100"', user.name)}
            ${input('senderPhone', 'Nomor pengirim', '08xx xxxx xxxx', 'required type="tel" maxlength="28"', user.phone)}
            ${input('recipientName', 'Penerima', 'Nama penerima', 'required maxlength="100"')}
            ${input('recipientPhone', 'Nomor penerima', '08xx xxxx xxxx', 'required type="tel" maxlength="28"')}
            ${input('item', 'Jenis barang', 'Contoh: dokumen, pakaian', 'required maxlength="80"')}
            ${input('note', 'Catatan (opsional)', 'Contoh: titip ke satpam', 'maxlength="300"')}
          </div>
        </section>`}
        <section class="card">
          ${cardTitle('cash', 'Pilih Metode Pembayaran')}
          <div class="payment-method-picker" id="booking-payment-picker" role="radiogroup" aria-label="Pilih Metode Pembayaran"></div>
        </section>
      </form>
      <div class="booking-overview">
        <section class="card summary">
          <div class="summary-head"><h2>${ride ? 'Ringkasan tarif' : 'Ringkasan ongkir'}</h2><span class="cash-pill" id="booking-payment-pill">${icon('cash', 16)} Tunai</span></div>
          <div class="coupon-box">
            <div class="coupon-input-row">
              <input id="booking-coupon-code" type="text" placeholder="Kode kupon" maxlength="32" autocomplete="off">
              <button type="button" class="secondary" id="booking-apply-coupon">Pakai</button>
            </div>
            <p class="coupon-feedback" id="booking-coupon-status" hidden></p>
          </div>
          <div id="quote"></div>
          <div class="payment-note" id="booking-payment-note">${icon('cash', 17)} <span>${ride ? 'Bayar tunai ke driver saat tiba di tujuan.' : 'Bayar tunai ke driver saat barang dijemput.'}</span></div>
          <button type="submit" form="booking" id="create-order" class="primary wide tracking-book-button${ride ? ' ride-book-button' : ''}">${ride ? 'Pesan ojek' : 'Buat pesanan'} ${icon('arrow', 18)}</button>
        </section>
      </div>
    </div>
  </div>`;
  map = createMap(document.querySelector('#booking-map'), {
    tileKey: config.tileKey,
    onPoint(coords) {
      const target = mapTarget || (!draft.from && !locationRequests.from ? 'from' : 'to');
      mapTarget = null;
      void resolveMapPoint(target, coords);
    },
    onMovePoint(kind, coords) {
      void resolveMapPoint(kind, coords, { fit: false });
    }
  });
  mapTarget = null;
  if (quote?.expires <= Date.now()) { quote = null; bookingCoupon = null; }
  let selectedPayment = (config.paymentMethods?.cash ?? true) ? 'cash' : 'qris';
  const paymentPicker = document.querySelector('#booking-payment-picker');
  const paymentPill = document.querySelector('#booking-payment-pill');
  const paymentNoteEl = document.querySelector('#booking-payment-note span');
  function paintPaymentPicker() {
    const methods = config.paymentMethods || { cash: true, qris: true };
    const options = [
      ...(methods.cash ? [['cash', 'Tunai']] : []),
      ...(methods.qris ? [['qris', 'QRIS']] : [])
    ];
    if (!options.some(([id]) => id === selectedPayment)) selectedPayment = options[0]?.[0] || 'cash';
    paymentPicker.innerHTML = options.map(([id, label]) => `<button type="button" class="payment-method-btn${selectedPayment === id ? ' active' : ''}" role="radio" aria-checked="${selectedPayment === id}" data-pay-method="${id}">${label}</button>`).join('');
    paymentPill.innerHTML = `${icon('cash', 16)} ${selectedPayment === 'qris' ? 'QRIS' : 'Tunai'}`;
    paymentNoteEl.textContent = selectedPayment === 'qris'
      ? 'Pembayaran menggunakan QRIS.'
      : ride ? 'Bayar tunai ke driver saat tiba di tujuan.' : 'Bayar tunai ke driver saat barang dijemput.';
  }
  paymentPicker.onclick = event => {
    const btn = event.target.closest('[data-pay-method]');
    if (!btn) return;
    selectedPayment = btn.dataset.payMethod;
    paintPaymentPicker();
  };
  paintPaymentPicker();
  void api('/api/config', { authentication: false }).then(latest => {
    if (!paymentPicker.isConnected) return;
    config = latest;
    paintPaymentPicker();
  }).catch(() => {});
  map.update({ from: draft.from, to: draft.to }, quote, true);
  updateQuotePanel();
  if (!quote && draft.from && draft.to) void calculate();
  const couponInput = document.querySelector('#booking-coupon-code');
  const couponBtn = document.querySelector('#booking-apply-coupon');
  const couponStatus = document.querySelector('#booking-coupon-status');
  function paintCouponStatus(message = '', isError = false) {
    couponStatus.hidden = !message;
    couponStatus.className = `coupon-feedback${isError ? ' is-error' : bookingCoupon ? ' is-valid' : ''}`;
    couponStatus.innerHTML = message ? `<span>${esc(message)}</span>${bookingCoupon ? ' <button type="button" class="text-button" id="booking-remove-coupon">Hapus</button>' : ''}` : '';
    couponStatus.querySelector('#booking-remove-coupon')?.addEventListener('click', () => {
      bookingCoupon = null;
      couponInput.value = '';
      paintCouponStatus();
      updateQuotePanel();
    });
  }
  async function applyBookingCoupon() {
    const code = couponInput.value.trim().toUpperCase();
    if (!code) {
      bookingCoupon = null;
      paintCouponStatus();
      updateQuotePanel();
      return;
    }
    if (!quote) {
      paintCouponStatus('Pilih titik jemput dan tujuan terlebih dahulu.', true);
      return;
    }
    couponBtn.disabled = true;
    try {
      const checked = await api('/api/coupons/check', { data: { code, quoteId: quote.id } });
      bookingCoupon = checked;
      couponInput.value = checked.code;
      paintCouponStatus(`Kupon ${checked.code} dipakai (−${rupiah(checked.discountAmount)})`);
      updateQuotePanel();
    } catch (error) {
      bookingCoupon = null;
      paintCouponStatus(error.message, true);
      updateQuotePanel();
    } finally {
      couponBtn.disabled = false;
    }
  }
  couponBtn.onclick = applyBookingCoupon;
  couponInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void applyBookingCoupon(); } });
  for (const kind of ['from', 'to']) {
    wireSearch(kind);
    showLocationAddress(kind, draft[kind]);
  }
  const gpsButton = document.querySelector('#pickup-gps');
  gpsButton.onclick = locatePickup;
  if (!draft.from && navigator.geolocation && window.isSecureContext) {
    const startAutoGps = () => {
      if (gpsButton.isConnected && !locationRequests.from && !document.querySelector('#from').value) locatePickup();
    };
    if (navigator.permissions?.query) {
      void navigator.permissions.query({ name: 'geolocation' })
        .then(permission => { if (permission.state !== 'denied') startAutoGps(); })
        .catch(startAutoGps);
    } else {
      startAutoGps();
    }
  }
  const sample = document.querySelector('#sample');
  if (sample) sample.onclick = () => {
    selectPoint('from', config.places[0], { recalculate: false });
    selectPoint('to', config.places[1]);
  };
  document.querySelectorAll('[data-point]').forEach(button => button.onclick = () => {
    mapTarget = button.dataset.point;
    document.querySelector('#map-instruction').innerHTML = `${icon('locate', 16)} Pilih titik ${mapTarget === 'from' ? 'jemput' : 'tujuan'} di peta`;
    document.querySelector('#booking-map').focus();
  });
  const form = document.querySelector('#booking');
  form.addEventListener('input', event => {
    if (event.target.name && Object.hasOwn(draft, event.target.name)) draft[event.target.name] = event.target.value;
  });
  form.onsubmit = async event => {
    event.preventDefault();
    if (!quote || !draft.from || !draft.to || locationRequests.from || locationRequests.to || submittingBookings.has(bookingDraft)) return;
    const button = document.querySelector('#create-order');
    const owner = user.id;
    const orderQuote = quote;
    button.disabled = true;
    submittingBookings.add(bookingDraft);
    const { senderName, senderPhone, recipientName, recipientPhone, passengerName, passengerPhone, pickupNote, destinationNote, item, note } = Object.fromEntries(new FormData(form));
    const details = ride ? { passenger: { name: passengerName, phone: passengerPhone } } : {
      sender: { name: senderName, phone: senderPhone }, recipient: { name: recipientName, phone: recipientPhone }, item, note
    };
    try {
      const result = await api('/api/orders', { data: { quoteId: orderQuote.id, service, pickupNote, destinationNote, paymentMethod: selectedPayment, couponCode: bookingCoupon?.code || '', ...details } });
      if (user?.id !== owner) return;
      if (quote === orderQuote) { quote = null; bookingCoupon = null; }
      if (form.isConnected || draft !== bookingDraft || (page !== 'pesan' && page !== 'ride')) Object.assign(bookingDraft, emptyDraft);
      if (state && !state.orders.some(order => order.id === result.id)) state.orders.unshift(result);
      const bookingVisible = form.isConnected;
      if (bookingVisible) openOrderTracking(result, button);
      else if (page === 'riwayat') void refresh(true).catch(() => {});
      if (!bookingVisible) notify(`Pesanan ${result.id} berhasil dibuat.`);
    } catch (error) {
      if (form.isConnected && (orderQuote.expires <= Date.now() || error.status === 409)) {
        if (quote === orderQuote) quote = null;
        bookingCoupon = null;
        document.querySelector('#booking-coupon-status')?.setAttribute('hidden', '');
        void calculate();
      }
      if (user?.id === owner) notify(error.message, true);
    } finally {
      submittingBookings.delete(bookingDraft);
      if (draft === bookingDraft) updateBookingSubmit();
    }
  };
}

function openOrderTracking(order, button) {
  const sequence = navSeq;
  const show = () => {
    if (sequence !== navSeq || !button.isConnected) return;
    history.pushState(null, '', trackingHash(order));
    return navigate(order);
  };
  if (reduceMotion.matches || document.visibilityState !== 'visible') return void show();
  if (document.startViewTransition) {
    const transition = document.startViewTransition(show);
    void transition.finished.catch(() => {});
    return;
  }
  const rect = button.getBoundingClientRect();
  void show();
  main.querySelector('.ride-search')?.animate?.([
    { clipPath: `inset(${Math.max(0, rect.top)}px ${Math.max(0, innerWidth - rect.right)}px ${Math.max(0, innerHeight - rect.bottom)}px ${Math.max(0, rect.left)}px round 9px)` },
    { clipPath: 'inset(0px round 0px)' }
  ], { duration: 440, easing: 'cubic-bezier(.2,.75,.25,1)' });
}

const trackingHeader = (service, fixed = false) => `<header class="ride-header${fixed ? ' ride-header-fixed' : ''}"><a href="#beranda" aria-label="Kembali ke beranda">${icon('back', 21)}</a>
  <strong>${serviceLabel(service)}</strong></header>`;

function rideStops(order) {
  return `<ol class="ride-stops"><li><span class="loc-marker from">A</span><div><small>Titik jemput</small><strong>${esc(order.from.name)}</strong></div></li>
    <li><span class="loc-marker to">B</span><div><small>Tujuan</small><strong>${esc(order.to.name)}</strong></div></li></ol>`;
}

function trackingFarewell() {
  return `<div class="ride-farewell">
    <div class="wave-driver" aria-hidden="true">
      <span class="wave-driver-jacket"></span>
      <span class="wave-driver-arm"><i class="wave-driver-hand"></i></span>
      <span class="wave-driver-face"></span>
      <span class="wave-driver-helmet"></span>
    </div></div>`;
}

function trackingMapPoints(order, position) {
  return order.status === 'assigned' ? { from: order.from, driver: position } : { to: order.to, driver: position };
}

function liveRouteLabel(order, route) {
  const label = order.status === 'assigned' ? 'Rute ke titik jemput' : 'Rute ke tujuan';
  if (!route) return `${label} · menunggu GPS`;
  const accuracy = route.lowAccuracy ? ' · GPS kurang akurat' : '';
  if (route.status === 'calculating') return `${label} · garis lurus sementara${accuracy}`;
  if (route.status === 'unavailable') return `${label} · garis lurus, rute jalan belum tersedia${accuracy}`;
  if (route.status === 'nearby') return `${label} · garis lurus jarak dekat${accuracy}`;
  if (route.mode === 'demo') return `${label} · garis lurus (demo)${accuracy}`;
  return label + accuracy;
}

function paintAutomaticLocation() {
  const customer = portal.role === 'pemesan';
  const status = (customer ? main : dialog).querySelector('[data-auto-location-status]');
  if (!status) return;
  const location = customer ? passengerLocation : status.dataset.autoLocationService === 'delivery' ? deliveryLocations : rideDriverLocation;
  const message = location.status(status.dataset.autoLocationStatus) || 'GPS aktif otomatis jika akses lokasi diizinkan.';
  if (status.textContent !== message) status.textContent = message;
}

async function refreshAutomaticLocation() {
  const account = user;
  if (!account || !['pemesan', 'kurir'].includes(account.role) || signingOut || checkingAutomaticLocation) return;
  checkingAutomaticLocation = true;
  async function sync(service, location) {
    try {
      const orders = await api(`/api/${service}/location-session`, { signal: AbortSignal.timeout(7000) });
      if (user === account && !signingOut) location.syncAutomatic(orders);
    } catch { /* A temporary network error does not end an active tracking session. */ }
  }
  try {
    if (account.role === 'pemesan') await sync('rides', passengerLocation);
    else await Promise.all([sync('rides', rideDriverLocation), sync('deliveries', deliveryLocations)]);
  } finally { checkingAutomaticLocation = false; }
}

function paintTracking(service, order, message = '', initialView) {
  if (order) document.title = `${serviceLabel(service)} · ${order.id} · NerapakYou`;
  map?.destroy();
  map = null;
  const ride = service === 'ride';
  const isFood = service === 'food';
  const operator = 'driver';
  const payment = ride || isFood ? 'Tunai saat tiba' : 'Tunai saat dijemput';
  const details = '<button type="button" class="ride-cancel" data-tracking-details>Detail pesanan</button>';
  if (!order || order.status === 'waiting') {
    main.innerHTML = `<section class="ride-screen ride-search${ride ? '' : isFood ? ' food-search' : ' send-search'}">${trackingHeader(service)}
      <div class="ride-search-content">
        <div class="ride-animation" aria-hidden="true"><div class="ride-art"><span class="ride-rider">${icon(ride ? 'rider' : isFood ? 'food' : 'box', 94)}</span></div>
          <span class="ride-clock">${icon('spinningClock', 30)}</span></div>
        <h1>${order ? `Mencari ${operator}` : message ? 'Pesanan tidak tersedia' : 'Memuat pesanan'}</h1>
        <p>${order ? (isFood ? 'Pesanan makananmu sedang menunggu driver.' : `Pesananmu sedang menunggu ${operator}.`) : esc(message)}</p>
        <p class="ride-connection" data-ride-connection role="status" hidden></p>
      </div>
      ${order ? `<footer class="ride-search-footer">${rideStops(order)}
        <div class="ride-search-payment"><span>${payment}</span><strong>${rupiah(order.total)}</strong></div>
        <div class="tracking-actions">${details}<button type="button" class="ride-cancel" data-cancel-tracking>Batalkan pesanan</button></div></footer>` : ''}
    </section>`;
  } else {
    const { driver } = order;
    const activeTracking = ['assigned', 'delivering'].includes(order.status);
    const passengerPhase = ride && order.status === 'delivering';
    const finished = order.status === 'finished';
    const telephone = driver?.phone?.replace(/[^+\d]/g, '');
    main.innerHTML = `<section class="ride-screen ride-accepted">
      ${activeTracking ? trackingHeader(service, true) : ''}
      ${finished ? trackingFarewell() : `<div class="ride-map-stage ride-map-square"><div id="ride-route-map" class="map"></div>${activeTracking ? '' : trackingHeader(service)}
        <div class="ride-map-label">${icon('route', 16)} <span data-live-ride-label>${activeTracking ? liveRouteLabel(order, null) : `Rute ${ride ? 'perjalanan' : isFood ? 'pengantaran' : 'pengiriman'}${order.mode === 'demo' ? ' · Demo' : ''}`}</span></div>
        <button type="button" class="ride-map-recenter" data-recenter-ride aria-label="Ikuti lokasi GPS" hidden>${icon('locate', 20)}</button>
      </div>`}
      <section class="ride-sheet">
        ${finished ? '' : `<h1>${orderStatus(order)}</h1>`}
        <p class="ride-connection" data-ride-connection role="status" hidden></p>
        ${driver ? `<div class="ride-driver">
          ${driver.hasPhoto ? `<img class="ride-driver-photo" src="${trackingEndpoint(service, order.id)}/photo" alt="" width="54" height="54">` : `<span class="ride-driver-photo ride-driver-placeholder">${icon('user', 26)}</span>`}
          <div class="ride-driver-info"><strong>${esc(driver.name)}</strong>
            <span class="ride-driver-vehicle">${esc(driver.plateNumber || 'Plat belum diisi')} | ${esc(driver.motorcycleType || 'Jenis motor belum diisi')}</span></div>
        </div>
        ${activeTracking ? `<div class="ride-gps"><span class="ride-gps-icon">${icon('locate', 19)}</span><div><strong data-ride-distance>Menunggu ${passengerPhase ? 'lokasi Anda' : `lokasi ${operator}`}</strong>
          <small data-ride-gps-detail>Menunggu perangkat mengirim posisi GPS.</small></div></div>` : ''}
        ${passengerPhase ? `<div class="driver-location-panel passenger-location-panel"><p data-auto-location-status="${order.id}" role="status"></p></div>` : ''}
        ${ride && order.status === 'assigned' ? '<p class="cancellation-note">Saat perjalanan dimulai, GPS Anda akan dibagikan kepada pengemudi jika akses lokasi diizinkan.</p>' : ''}
        <div class="ride-contact">
          ${telephone ? `<a class="secondary" href="tel:${esc(telephone)}">${icon('phone', 17)} Telepon</a>` : ''}
          <a class="primary" href="#chat/${order.id}">${icon('chat', 18)} Chat</a>
        </div>` : ''}
        ${driver && order.status !== 'returning' ? `<p class="cancellation-note">Jika perlu membatalkan, hubungi ${operator} lewat chat.</p>` : ''}
        ${finished ? `<div class="ride-finished-top"><a class="secondary ride-finished-back" href="#beranda" aria-label="Kembali">${icon('back', 18)}</a><strong class="ride-finished-service">${serviceLabel(service)}</strong></div>
          <h1 class="ride-finished-title">Pesanan Selesai</h1>
          ${isFood ? '' : '<button type="button" class="ride-cancel ride-finished-details" data-tracking-details>Detail pesanan</button>'}` : ''}
        ${foodUI.renderOrderItemsBlock(order)}
        ${finished && isFood ? '<button type="button" class="ride-cancel ride-finished-details" data-tracking-details>Detail pesanan</button>' : ''}
        ${rideStops(order)}
        <div class="ride-sheet-payment"><span>${order.paidAt ? esc(order.paymentMethod || 'Tunai') : order.status === 'cancelled' ? 'Dibatalkan' : payment}</span><strong>${rupiah(order.total)}</strong></div>
        ${order.cancelledByCourier ? `<p class="cancellation-note">Pesanan dibatalkan oleh ${operator}.${order.cancelReason ? ` ${esc(order.cancelReason)}` : ''}</p>` : ''}
        ${finished ? '' : details}
      </section>
    </section>`;
    if (!finished) {
      map = createMap(main.querySelector('#ride-route-map'), { tileKey: config.tileKey, driverMarker: icon(passengerPhase ? 'user' : 'motorcycle', 19), followDriver: activeTracking, initialView });
      map.update(activeTracking ? trackingMapPoints(order) : { from: order.from, to: order.to }, activeTracking ? null : order, !initialView);
    }
    paintAutomaticLocation();
  }
  const cancel = main.querySelector('[data-cancel-tracking]');
  if (cancel) cancel.onclick = () => confirmAction(order, 'cancel', 'Batalkan pesanan', () => { location.hash = 'riwayat'; });
  const orderDetails = main.querySelector('[data-tracking-details]');
  if (orderDetails) orderDetails.onclick = () => renderDetails(order);
}

function trackOrder(service, id, initialOrder) {
  const ride = service === 'ride';
  let current = initialOrder && { ...initialOrder, driver: null };
  const operator = 'driver';
  const operatorName = 'Driver';
  let position;
  let routeState;
  let seenPosition = false;
  let timer;
  let positionExpiry;
  let stopped = false;
  stopOrderTracking = () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(positionExpiry);
  };
  paintTracking(service, current);
  function renderPosition(next, route, resetMap = false) {
    const recenter = main.querySelector('[data-recenter-ride]');
    const title = main.querySelector('[data-ride-distance]');
    const detail = main.querySelector('[data-ride-gps-detail]');
    if (!map || !title || !detail || !recenter) return;
    const passengerPhase = ride && current.status === 'delivering';
    const nextRouteState = JSON.stringify(route);
    if (resetMap || position?.lat !== next?.lat || position?.lon !== next?.lon || routeState !== nextRouteState) {
      map.update(trackingMapPoints(current, next), route);
    }
    recenter.onclick = map.resumeFollowing;
    routeState = nextRouteState;
    main.querySelector('[data-live-ride-label]').textContent = liveRouteLabel(current, route);
    position = next;
    seenPosition ||= Boolean(next);
    recenter.hidden = !next;
    if (next) {
      const near = next.distanceMeters + next.accuracy <= 300;
      const distance = next.distanceMeters < 1000 ? `${format.format(next.distanceMeters)} m` : km(next.distanceMeters);
      const target = current.status === 'assigned' ? 'titik jemput' : 'tujuan';
      title.textContent = passengerPhase ? `Lokasi Anda · ${distance} ke tujuan` : near ? `${operatorName} sudah dekat` : `${operatorName} berjarak ${distance}`;
      detail.textContent = `${near ? distance + ' · ' : ''}Jarak garis lurus ke ${target}`;
    } else {
      const source = passengerPhase ? 'Anda' : operator;
      title.textContent = seenPosition ? `Lokasi ${source} belum diperbarui` : `Menunggu lokasi ${source}`;
      detail.textContent = 'Menunggu posisi GPS terbaru.';
    }
  }
  async function update() {
    try {
      const { driverLocation: driver, passengerLocation: passenger, liveRoute, ...order } = await api(trackingEndpoint(service, id), { signal: AbortSignal.timeout(7000) });
      if (stopped) return;
      const nextLocation = ride && order.status === 'delivering' ? passenger : driver;
      const changed = JSON.stringify(order) !== JSON.stringify(current);
      if (changed) {
        const statusChanged = current && current.status !== order.status;
        const initialView = current?.status === 'assigned' && order.status === 'delivering' ? map?.view : undefined;
        current = order;
        paintTracking(service, current, '', initialView);
        if (statusChanged && dialog.open) {
          if (dialog.querySelector('[data-order-detail]')?.dataset.orderDetail === order.id) renderDetails(order);
          else dialog.close();
        }
        if (statusChanged) {
          position = undefined;
          seenPosition = false;
          routeState = undefined;
        }
        if (statusChanged && !dialog.open) main.focus({ preventScroll: true });
      }
      if (ride && order.status === 'delivering' && changed) void refreshAutomaticLocation();
      renderPosition(nextLocation, liveRoute, changed);
      clearTimeout(positionExpiry);
      if (nextLocation) positionExpiry = setTimeout(() => renderPosition(null, null), nextLocation.expiresInMs);
      const connection = main.querySelector('[data-ride-connection]');
      if (connection) connection.hidden = true;
    } catch (error) {
      if (stopped) return;
      if (error.status === 404) {
        if (passengerLocation.orderId === id) void passengerLocation.stop(false);
        paintTracking(service, null, 'Buka Pesanan saya untuk melihat pesanan Anda.');
        stopOrderTracking();
        return;
      }
      const connection = main.querySelector('[data-ride-connection]');
      if (connection) {
        connection.textContent = 'Status belum bisa diperbarui. Mencoba lagi…';
        connection.hidden = false;
      }
    }
    if (!stopped && !finalStates.includes(current?.status)) timer = setTimeout(update, 2000);
  }
  if (initialOrder) timer = setTimeout(update, 1100);
  else void update();
}

function wireSearch(kind) {
  const field = document.querySelector('#' + kind);
  const results = document.querySelector('#' + kind + '-results');
  let timer;
  let seq = 0;
  function show(list, message) {
    results.hidden = false;
    results.innerHTML = list.length ? list.map((place, i) => `<button type="button" data-index="${i}">${icon('pin', 16)}<span><strong>${esc(place.name)}</strong><small>${esc(place.address)}</small></span></button>`).join('') : `<p>${esc(message)}</p>`;
    results.querySelectorAll('button').forEach(button => {
      button.onmousedown = event => event.preventDefault();
      button.onclick = () => { selectPoint(kind, list[button.dataset.index]); results.hidden = true; };
    });
  }
  field.addEventListener('focus', () => {
    if (!field.value && !config.routing) show(config.places, '');
  });
  field.addEventListener('input', () => {
    setLocationRequest(kind, null);
    showLocationAddress(kind, null);
    draft[kind] = null;
    quote = null;
    quoteSeq++;
    map.update({ from: draft.from, to: draft.to }, null);
    updateQuotePanel();
    clearTimeout(timer);
    const request = ++seq;
    const q = field.value.trim();
    if (q.length < 3 || q.length > 160) { results.hidden = true; return; }
    timer = setTimeout(async () => {
      try {
        const list = await api('/api/search?q=' + encodeURIComponent(q));
        if (request === seq && field.value.trim() === q && (document.activeElement === field || results.contains(document.activeElement))) show(list, 'Alamat tidak ditemukan. Pilih titik pada peta.');
      } catch (error) {
        if (request === seq && field.value.trim() === q && document.activeElement === field) show([], error.message);
      }
    }, 320);
  });
  field.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' && !results.hidden) { event.preventDefault(); results.querySelector('button')?.focus(); }
    if (event.key === 'Escape') { results.hidden = true; }
  });
  field.parentElement.parentElement.addEventListener('focusout', event => {
    if (!event.currentTarget.contains(event.relatedTarget)) results.hidden = true;
  });
}

function setLocationRequest(kind, request, message = '') {
  locationRequests[kind] = request;
  document.querySelector('#pickup-gps').disabled = Boolean(locationRequests.from);
  updateBookingSubmit();
  const status = document.querySelector('#' + kind + '-status');
  status.hidden = !message;
  status.textContent = message;
}

function showLocationAddress(kind, point) {
  const line = document.querySelector('#' + kind + '-address');
  line.hidden = !point?.address;
  line.textContent = point?.address ?? '';
  if (point && Object.hasOwn(point, 'hasStreet')) {
    line.insertAdjacentHTML('beforeend', ' · <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a>');
  }
}

const coordinatesText = ({ lat, lon }) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

async function resolveMapPoint(kind, coords, { gpsRequest, fit = true } = {}) {
  const request = gpsRequest ?? {};
  const label = kind === 'from' ? 'jemput' : 'tujuan';
  const fallback = { ...coords, name: gpsRequest ? 'Lokasi GPS' : `Pin ${label}`, address: coordinatesText(coords) };
  let address;
  let message = 'Nama jalan belum tersedia untuk titik ini.';
  if (config.routing) {
    if (!fit) selectPoint(kind, fallback, { recalculate: false, fit });
    quote = null;
    quoteSeq++;
    setLocationRequest(kind, request, 'Mencari nama jalan…');
    updateQuotePanel();
    try {
      address = await api('/api/reverse-geocode', { data: coords });
    } catch {
      message = `Alamat detail belum bisa dimuat. Titik ${label} tetap terisi.`;
    }
    if (locationRequests[kind] !== request) return;
  } else {
    message = 'Alamat detail tersedia setelah Geoapify diaktifkan.';
  }
  selectPoint(kind, address || fallback, { fit });
  if (!address?.hasStreet) setLocationRequest(kind, null, message);
}

function locatePickup() {
  if (!navigator.geolocation) {
    setLocationRequest('from', null, 'GPS tidak tersedia di browser ini. Cari alamat atau pilih titik di peta.');
    return;
  }
  const request = {};
  setLocationRequest('from', request, 'Mendeteksi lokasi…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    if (locationRequests.from === request) {
      void resolveMapPoint('from', { lat: coords.latitude, lon: coords.longitude }, { gpsRequest: request });
    }
  }, error => {
    if (locationRequests.from !== request) return;
    const message = error.code === 1 ? 'Izin lokasi belum diberikan. Izinkan akses lokasi atau pilih titik di peta.'
      : 'Lokasi belum ditemukan. Coba GPS lagi atau pilih titik di peta.';
    setLocationRequest('from', null, message);
    if (!quote && draft.from && draft.to) void calculate();
  }, { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
}

function selectPoint(kind, point, { recalculate = true, fit = true } = {}) {
  setLocationRequest(kind, null);
  showLocationAddress(kind, point);
  draft[kind] = point;
  document.querySelector('#' + kind).value = point.name;
  document.querySelector('#' + kind + '-results').hidden = true;
  if (mapTarget === kind) mapTarget = null;
  const next = mapTarget || (!draft.from && !locationRequests.from ? 'from' : 'to');
  const label = next === 'from' ? 'jemput' : 'tujuan';
  document.querySelector('#map-instruction').innerHTML = `${icon('locate', 16)} ${mapTarget || !draft[next] ? `Pilih titik ${label} di peta` : `Klik peta untuk mengubah titik ${label}`}`;
  quote = null;
  map.update({ from: draft.from, to: draft.to }, null, fit);
  if (recalculate) void calculate({ fit });
}

function updateQuotePanel(message = '') {
  const panel = document.querySelector('#quote');
  if (!panel) return;
  const ride = page === 'ride';
  const gross = quote ? quote.total : null;
  let discount = 0;
  if (quote && bookingCoupon) {
    discount = bookingCoupon.discountType === 'percent'
      ? Math.round(gross * bookingCoupon.discountValue / 100)
      : bookingCoupon.discountValue;
    if (bookingCoupon.discountType === 'percent' && bookingCoupon.maxDiscount !== null) {
      discount = Math.min(discount, bookingCoupon.maxDiscount);
    }
    discount = Math.max(0, Math.min(gross, discount));
  }
  const finalTotal = gross !== null ? Math.max(0, gross - discount) : null;
  panel.classList.toggle('has-quote', Boolean(quote));
  panel.innerHTML = `<div class="quote-row"><span>${ride ? 'Jarak perjalanan' : 'Jarak pengiriman'}</span><strong>${quote ? km(quote.meters) : '—'}</strong></div>
    ${discount > 0 ? `<div class="quote-row coupon-discount-row"><span>Potongan kupon (${esc(bookingCoupon.code)})</span><strong>−${rupiah(discount)}</strong></div>` : ''}
    <div class="quote-row total"><span>${ride ? 'Total tarif' : 'Total ongkir'}</span><strong>${finalTotal !== null ? (finalTotal === 0 ? 'Gratis (Rp0)' : rupiah(finalTotal)) : '—'}</strong></div>
    ${message ? `<div class="quote-hint" aria-live="polite">${esc(message)}</div>` : !config.routing ? '<div class="quote-hint">Demo · estimasi jarak garis lurus</div>' : ''}`;
  updateBookingSubmit();
}

function updateBookingSubmit() {
  const button = document.querySelector('#create-order');
  if (button) button.disabled = !quote || submittingBookings.has(draft) || Boolean(locationRequests.from || locationRequests.to);
}

async function calculate({ fit = true } = {}) {
  const request = ++quoteSeq;
  if (!draft.from || !draft.to || locationRequests.from || locationRequests.to) { updateQuotePanel(); return; }
  const viewRevision = map.viewRevision;
  const service = page === 'ride' ? 'ride' : 'delivery';
  updateQuotePanel(service === 'ride' ? 'Menghitung tarif…' : 'Menghitung ongkir…');
  try {
    const result = await api('/api/quote', { data: { service, from: draft.from, to: draft.to } });
    if (request !== quoteSeq) return;
    quote = result;
    map.update({ from: draft.from, to: draft.to }, quote, fit && map.viewRevision === viewRevision);
    updateQuotePanel();
  } catch (error) {
    if (request === quoteSeq) {
      updateQuotePanel(error.message);
      const retry = document.createElement('button');
      retry.className = 'text-button';
      retry.textContent = 'Hitung ulang';
      retry.onclick = () => void calculate({ fit });
      document.querySelector('#quote').append(retry);
    }
  }
}

function orderRows(orders) {
  if (!orders.length) return `<div class="empty"><span>${icon('box', 27)}</span><h3>Belum ada pesanan</h3><p>Pesanan yang sesuai akan muncul di sini.</p></div>`;
  return orders.map(order => `<button type="button" class="order-row" data-order="${order.id}">
    <span class="order-icon">${icon(serviceIcon(order.service), 21)}</span><span class="order-main"><strong>${order.service === 'food' && page === 'restoOrders' ? esc(order.items?.map(i => `${i.quantity}× ${i.name}`).join(', ') || pages.food[1]) : serviceLabel(order.service)}</strong><small>${order.id} · ${order.from ? `${esc(order.from.name)} → ${esc(order.to.name)}` : order.destinationName ? `Tujuan: ${esc(order.destinationName)}` : km(order.meters)}</small></span>
    <span class="badge ${order.status}">${orderStatus(order)}</span><span class="order-price">${rupiah(page === 'restoOrders' ? (order.foodSubtotal ?? order.total) : order.total)}<small>${order.paidAt ? 'Tunai lunas' : 'Belum dibayar'}</small></span>${icon('right', 17)}</button>`).join('');
}

function wireOrderRows() {
  main.querySelectorAll('[data-order]').forEach(button => button.onclick = () => {
    const order = state.orders.find(item => item.id === button.dataset.order);
    if (!order) return;
    if (page === 'riwayat' && !finalStates.includes(order.status)) location.hash = trackingHash(order);
    else renderDetails(order);
  });
}

function paintList(first = false, animateRows = first) {
  paintedState = JSON.stringify(state);
  const { orders, settings } = state;
  const summary = (symbol, label, value) => `<article class="card stat"><span class="card-icon">${icon(symbol)}</span><div><p>${label}</p><strong>${value}</strong></div></article>`;
  let title = 'Pesanan saya';
  let help = 'Pantau perjalanan ojek dan pengiriman barang Anda.';
  let action = '';
  let stats = '';
  if (page === 'kurir') {
    title = 'Dasbor driver';
    help = 'Ambil pesanan ojek atau pengiriman barang dan perbarui statusnya.';
    action = `<button class="secondary online" id="online" role="switch" aria-checked="${Boolean(settings.online)}"><i></i> ${settings.online ? 'Sedang online' : 'Sedang offline'}</button>`;
    stats = summary('clock', 'Antrean driver', orders.filter(o => o.status === 'waiting').length) + summary('bike', 'Sedang ditangani', orders.filter(o => o.courier && !finalStates.includes(o.status)).length) + summary('check', 'Selesai', orders.filter(o => o.status === 'finished').length);
  }
  if (page === 'admin') {
    title = 'Manajemen Pesanan';
    help = 'Pantau pesanan ojek, pengiriman barang, dan pembayaran tunai.';
    action = `<a class="secondary" href="#tarif">${icon('sliders', 18)} Pengaturan Tarif</a>`;
    stats = summary('clock', 'Menunggu driver', orders.filter(o => o.status === 'waiting').length) + summary('bike', 'Pesanan aktif', orders.filter(o => !finalStates.includes(o.status)).length) + summary('cash', 'Tunai diterima', rupiah(orders.reduce((total, o) => total + (o.paidAt ? o.total : 0), 0)));
  }
  if (page === 'restoOrders') {
    title = 'Pesanan Masuk';
    help = 'Pantau pesanan NerapakFood yang masuk untuk resto Anda.';
    action = `<a class="secondary" href="#restoMenu">${icon('food', 18)} Kelola menu</a>`;
    stats = summary('clock', 'Menunggu driver', orders.filter(o => o.status === 'waiting').length) + summary('bike', 'Sedang diproses', orders.filter(o => ['assigned', 'delivering', 'issue'].includes(o.status)).length) + summary('cash', 'Subtotal selesai', rupiah(orders.filter(o => o.status === 'finished').reduce((total, o) => total + (o.foodSubtotal ?? 0), 0)));
  }
  const filtered = orders.filter(o => listFilter === 'all' || (listFilter === 'active' && !finalStates.includes(o.status)) || (listFilter === 'done' && finalStates.includes(o.status)) || (listFilter === 'waiting' && o.status === 'waiting'));
  if (page === 'restoOrders') {
    let query = '';
    let currentPage = 1;
    let pageSize = 5;
    main.innerHTML = `${heading(title, help, action)}${stats ? `<div class="stats">${stats}</div>` : ''}
      <section class="card orders-card food-datatable-card${animateRows ? ' list-enter' : ''}">
        <div class="datatable-toolbar">
          <h2>Daftar pesanan (<span data-resto-order-total>${filtered.length}</span>)</h2>
          <div class="datatable-controls">
            <input id="resto-order-search" type="search" placeholder="Cari ID, menu, penerima…" maxlength="80">
            <label class="filter"><span>Status</span><select id="filter"><option value="all">Semua</option><option value="waiting">Antrean</option><option value="active">Aktif</option><option value="done">Riwayat</option></select></label>
            <label class="filter"><span>Tampil</span><select id="resto-order-size"><option value="5" selected>5</option><option value="10">10</option><option value="25">25</option></select></label>
          </div>
        </div>
        <div class="table-wrap">
          <table class="food-datatable">
            <thead><tr><th>ID &amp; Waktu</th><th>Pesanan</th><th>Penerima</th><th>Subtotal</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody data-resto-order-tbody></tbody>
          </table>
        </div>
        <div class="datatable-footer">
          <span class="datatable-info" data-resto-order-info></span>
          <div class="datatable-pagination" data-resto-order-pager></div>
        </div>
      </section>`;
    const filter = document.querySelector('#filter');
    filter.value = listFilter;
    filter.onchange = () => { listFilter = filter.value; paintList(false, true); document.querySelector('#filter').focus(); };
    const tbody = main.querySelector('[data-resto-order-tbody]');
    const info = main.querySelector('[data-resto-order-info]');
    const pager = main.querySelector('[data-resto-order-pager]');
    const totalEl = main.querySelector('[data-resto-order-total]');

    function paintOrdersTable() {
      const q = query.trim().toLowerCase();
      const matched = q
        ? filtered.filter(o => `${o.id} ${o.item || ''} ${o.recipient?.name ?? o.recipientName ?? ''} ${o.destinationName || ''}`.toLowerCase().includes(q))
        : filtered;
      const total = matched.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      currentPage = Math.min(currentPage, totalPages);
      const start = (currentPage - 1) * pageSize;
      const slice = matched.slice(start, start + pageSize);
      totalEl.textContent = String(filtered.length);
      info.textContent = total ? `Menampilkan ${start + 1}–${start + slice.length} dari ${total} pesanan` : 'Tidak ada pesanan';
      tbody.innerHTML = slice.length ? slice.map(o => `<tr>
        <td><div class="datatable-address"><strong>${esc(o.id)}</strong><small>${date.format(new Date(o.createdAt))}</small></div></td>
        <td><div class="datatable-address"><span>${esc(o.item || 'NerapakFood')}</span>${o.courier ? `<small>Driver: ${esc(o.courier)}</small>` : ''}</div></td>
        <td><div class="datatable-address"><span>${esc(o.recipient?.name ?? o.recipientName ?? '—')}</span>${o.destinationName ? `<small>${esc(o.destinationName)}</small>` : ''}</div></td>
        <td><strong>${rupiah(o.foodSubtotal ?? o.total)}</strong></td>
        <td><span class="badge ${o.status}">${orderStatus(o)}</span></td>
        <td><div class="datatable-actions"><button class="secondary" type="button" data-open-resto-order="${o.id}">Detail</button></div></td>
      </tr>`).join('') : `<tr><td colspan="6" class="datatable-empty">Belum ada pesanan yang cocok.</td></tr>`;
      pager.innerHTML = totalPages > 1 ? Array.from({ length: totalPages }, (_, i) => i + 1)
        .map(p => `<button type="button" class="datatable-page${p === currentPage ? ' active' : ''}" data-resto-order-page="${p}">${p}</button>`).join('') : '';
    }

    tbody.onclick = event => {
      const btn = event.target.closest('[data-open-resto-order]');
      if (!btn) return;
      const order = state?.orders.find(o => o.id === btn.dataset.openRestoOrder);
      if (order) renderDetails(order);
    };
    pager.onclick = event => {
      const btn = event.target.closest('[data-resto-order-page]');
      if (!btn) return;
      currentPage = Number(btn.dataset.restoOrderPage);
      paintOrdersTable();
    };
    main.querySelector('#resto-order-search').addEventListener('input', e => {
      query = e.target.value;
      currentPage = 1;
      paintOrdersTable();
    });
    main.querySelector('#resto-order-size').addEventListener('change', e => {
      pageSize = Number(e.target.value);
      currentPage = 1;
      paintOrdersTable();
    });
    paintOrdersTable();
    if (first) main.focus({ preventScroll: true });
    return;
  }
  main.innerHTML = `${heading(title, help, action)}${stats ? `<div class="stats">${stats}</div>` : ''}
    <section class="card orders-card${animateRows ? ' list-enter' : ''}"><div class="orders-head"><h2>Daftar pesanan</h2><label class="filter"><span>Status</span><select id="filter"><option value="all">Semua</option><option value="waiting">Antrean</option><option value="active">Aktif</option><option value="done">Riwayat</option></select></label></div><div>${orderRows(filtered)}</div></section>`;
  const filter = document.querySelector('#filter');
  filter.value = listFilter;
  filter.onchange = () => { listFilter = filter.value; paintList(false, true); document.querySelector('#filter').focus(); };
  wireOrderRows();
  const online = document.querySelector('#online');
  if (online) online.onclick = async () => {
    online.disabled = true;
    try { await api('/api/online', { data: { online: !state.settings.online } }); await refresh(true); }
    catch (error) { notify(error.message, true); online.disabled = false; }
  };
  if (first) main.focus({ preventScroll: true });
}

function renderOrderStop(place, kind, note, navigation) {
  const pickup = kind === 'from';
  const label = pickup ? 'jemput' : 'tujuan';
  const destination = encodeURIComponent(`${place.lat},${place.lon}`);
  return `<div${navigation ? ' class="driver-stop"' : ''}><span class="loc-marker ${kind}">${pickup ? 'A' : 'B'}</span>
    <div><strong>${esc(place.name)}</strong><small>${esc(place.address)}</small>
      ${note ? `<p class="detail-stop-note"><strong>Catatan alamat ${label}</strong><span>${esc(note)}</span></p>` : ''}
      ${navigation ? `<a class="secondary stop-directions" href="https://www.google.com/maps/dir/?api=1&amp;destination=${destination}&amp;travelmode=two-wheeler&amp;dir_action=navigate" target="_blank" rel="noopener noreferrer">${icon('route', 17)} Navigasi ke titik ${label}</a>` : ''}
    </div>${navigation ? '' : `<a class="icon-button" href="https://www.openstreetmap.org/?mlat=${place.lat}&amp;mlon=${place.lon}#map=17/${place.lat}/${place.lon}" target="_blank" rel="noopener" aria-label="Buka titik ${label} di OpenStreetMap">${icon('pin', 17)}</a>`}</div>`;
}

function renderOrderDetails(order, ride) {
  const isFood = order.service === 'food';
  const fields = ride ? [
    ['Nama penumpang', order.passenger?.name],
    ['Nomor ponsel penumpang', order.passenger?.phone]
  ] : isFood ? [
    ['Resto', order.restaurant?.name],
    ['Telepon resto', order.restaurant?.phone],
    ['Nama penerima', order.recipient?.name ?? order.recipientName],
    ...(order.recipient?.phone ? [['Nomor penerima', order.recipient.phone]] : []),
    ...(order.destinationName ? [['Tujuan antar', order.destinationName]] : [])
  ] : [
    ['Nama pengirim', order.sender?.name],
    ['Nomor pengirim', order.sender?.phone],
    ['Nama penerima', order.recipient?.name],
    ['Nomor penerima', order.recipient?.phone],
    ['Jenis barang', order.item]
  ];
  fields.push(['Catatan', order.note]);
  return `${foodUI.renderOrderItemsBlock(order)}<dl class="detail-contacts">${fields.map(([label, value]) =>
    `<div><dt>${label}</dt><dd>${esc(String(value ?? '').trim() || '-')}</dd></div>`).join('')}</dl>`;
}

function trackDriverOrder(order, root, initialView) {
  const label = dialog.querySelector('[data-driver-route-label]');
  const recenter = dialog.querySelector('[data-driver-recenter]');
  const ride = order.service === 'ride';
  const service = order.service || 'delivery';
  const passengerPhase = ride && order.status === 'delivering';
  const driverMap = createMap(root, { tileKey: config.tileKey, driverMarker: icon(passengerPhase ? 'user' : 'motorcycle', 19), followDriver: true, initialView });
  recenter.onclick = driverMap.resumeFollowing;
  let timer;
  let expiry;
  let stopped = false;
  stopDriverTracking = () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(expiry);
    driverMap.destroy();
    return { id: order.id, status: order.status, view: driverMap.view };
  };
  function paint(next, route, fit = false) {
    driverMap.update(trackingMapPoints(order, next), route, fit);
    label.textContent = liveRouteLabel(order, route);
    recenter.hidden = !next;
  }
  async function update() {
    if (stopped) return;
    if (!root.isConnected || !dialog.open) return stopDriverTracking();
    try {
      const tracking = await api(trackingEndpoint(service, order.id), { signal: AbortSignal.timeout(7000) });
      if (stopped || !root.isConnected || !dialog.open) return;
      if (tracking.status !== order.status) {
        paint(null, null);
        return;
      }
      const next = passengerPhase ? tracking.passengerLocation : tracking.driverLocation;
      paint(next, tracking.liveRoute);
      clearTimeout(expiry);
      if (next) expiry = setTimeout(() => paint(null, null), next.expiresInMs);
    } catch (error) {
      if (stopped || !root.isConnected || !dialog.open) return;
      if ([401, 404].includes(error.status)) {
        paint(null, null);
        return;
      }
      label.textContent = 'Rute belum diperbarui · mencoba lagi';
    }
    timer = setTimeout(update, 2000);
  }
  paint(null, null, !initialView);
  void update();
}

function renderDetails(order) {
  const previousTracking = stopDriverTracking?.();
  stopDriverTracking = undefined;
  const role = pages[page][0];
  const ride = order.service === 'ride';
  const isFood = order.service === 'food';
  const driverLabel = 'driver';
  const buttons = [];
  const { status: progress } = order;
  const showTracking = role === 'kurir' && order.chatAvailable && ['assigned', 'delivering'].includes(progress);
  const add = (action, label, primary = false) => buttons.push(`<button type="button" class="${primary ? 'primary' : 'secondary'}" data-action="${action}">${label}</button>`);
  if (role === 'pemesan' && progress === 'waiting') add('cancel', 'Batalkan pesanan');
  if (role === 'kurir') {
    if (progress === 'waiting' && state.settings.online) add('accept', 'Terima pesanan', true);
    if (progress === 'assigned') add('pickup', ride ? 'Mulai perjalanan' : isFood ? 'Ambil pesanan dari resto' : 'Konfirmasi penjemputan', true);
    if (progress === 'delivering') { add('issue', 'Laporkan kendala'); add('complete', ride ? 'Selesaikan perjalanan' : 'Selesaikan pengantaran', true); }
    if (['assigned', 'delivering', 'issue'].includes(progress)) add('courierCancel', 'Batalkan pesanan');
    if (progress === 'returning') add('returned', 'Konfirmasi pengembalian', true);
  }
  if (role === 'admin') {
    if (progress === 'waiting' || ((ride || isFood) && ['assigned', 'issue'].includes(progress))) add('adminCancel', 'Batalkan pesanan');
    if (progress === 'waiting' && state.couriers.some(courier => courier.online)) add('assign', `Tugaskan ${driverLabel}`, true);
    if (progress === 'assigned') add('release', 'Kembalikan ke antrean');
    if (progress === 'issue') {
      if (!ride && !isFood) add('return', 'Kembalikan barang');
      add('retry', ride ? 'Lanjutkan perjalanan' : 'Coba antar kembali', true);
    }
  }
  dialog.innerHTML = `<div class="dialog-heading" data-order-detail="${order.id}"><div><p>${order.id}</p><h2>${serviceLabel(order.service)}</h2></div><button type="button" class="icon-button" id="close-dialog" aria-label="Tutup">${icon('close')}</button></div>
    <div class="detail-meta"><span class="badge ${progress}">${orderStatus(order)}</span><strong>${rupiah(order.total)} · ${km(order.meters)}</strong></div>
    ${order.from ? `<div class="detail-route">
      ${renderOrderStop(order.from, 'from', order.pickupNote, role === 'kurir')}
      ${renderOrderStop(order.to, 'to', order.destinationNote, role === 'kurir')}
    </div>${renderOrderDetails(order, ride)}` : role === 'resto' ? renderOrderDetails(order, ride) : '<p class="queue-privacy">Alamat dan kontak akan terlihat setelah pesanan ditugaskan kepada Anda.</p>'}
    ${showTracking ? `<div class="detail-live-ride"><p data-driver-route-label></p><div class="driver-map-stage"><div class="map" data-driver-live-map></div>
      <button type="button" class="ride-map-recenter" data-driver-recenter aria-label="Ikuti lokasi GPS" hidden>${icon('locate', 20)}</button></div>
      ${ride && progress === 'delivering' ? '<small>Posisi mengikuti GPS pemesan.</small>' : ''}</div>` : ''}
    <div class="detail-facts"><div><span>Pembayaran</span><strong>${order.paidAt ? 'Tunai lunas' : ride || isFood ? 'Tunai saat tiba' : 'Tunai saat dijemput'}</strong></div>${order.courier ? `<div><span>${ride ? 'Pengemudi' : 'Kurir'}</span><strong>${esc(order.courier)}</strong></div>` : ''}${order.mode === 'demo' ? '<div><span>Jarak</span><strong>Estimasi garis lurus (demo)</strong></div>' : ''}</div>
    ${showTracking && (!ride || progress === 'assigned') ? `<div class="driver-location-panel"><p data-auto-location-status="${order.id}" data-auto-location-service="${ride ? 'ride' : 'delivery'}" role="status"></p></div>` : ''}
    ${order.chatAvailable ? `<button type="button" class="secondary order-chat" id="open-chat">${icon('chat', 18)} Chat dengan ${role === 'kurir' ? 'pemesan' : driverLabel}</button>` : ''}
    ${role === 'pemesan' && order.chatAvailable && ['assigned', 'delivering', 'issue'].includes(progress) ? `<p class="cancellation-note">Jika perlu membatalkan, hubungi ${driverLabel} lewat chat.</p>` : ''}
    ${role === 'kurir' && (ride || isFood) && progress === 'delivering' ? `<p class="queue-privacy">Selesaikan ${ride ? 'perjalanan' : 'pengantaran'} setelah pembayaran tunai diterima.</p>` : ''}
    ${buttons.length ? `<div class="dialog-actions">${buttons.join('')}</div>` : ''}`;
  if (!dialog.open) dialog.showModal();
  if (showTracking) paintAutomaticLocation();
  const trackingRoot = dialog.querySelector('[data-driver-live-map]');
  if (trackingRoot) {
    const initialView = previousTracking?.id === order.id && previousTracking.status === 'assigned' && progress === 'delivering'
      ? previousTracking.view : undefined;
    trackDriverOrder(order, trackingRoot, initialView);
  }
  dialog.querySelector('#close-dialog').onclick = () => dialog.close();
  const chat = dialog.querySelector('#open-chat');
  if (chat) chat.onclick = () => { location.hash = 'chat/' + order.id; };
  const actions = dialog.querySelectorAll('[data-action]');
  actions.forEach(button => button.onclick = () => {
    if (button.dataset.action === 'complete') void completeOrder(order, button, actions);
    else confirmAction(order, button.dataset.action, button.textContent);
  });
}

async function completeOrder(order, button, actions) {
  if (button.disabled) return;
  actions.forEach(action => action.disabled = true);
  const sequence = navSeq;
  try {
    const updated = await api('/api/orders/' + order.id, { data: { action: 'complete' } });
    if (sequence !== navSeq) return;
    state.orders = state.orders.map(item => item.id === updated.id ? updated : item);
    if (user?.role === 'kurir') void refreshAutomaticLocation();
    paintList();
    if (dialog.open && button.isConnected) renderDetails(updated);
    notify('Pesanan selesai.');
  } catch (error) {
    if (sequence !== navSeq) return;
    actions.forEach(action => action.disabled = false);
    notify(error.message, true);
  }
}

const badgeCount = count => count > 99 ? '99+' : String(count);

function paintChatBadge() {
  const unread = chatInbox?.unread ?? 0;
  const link = topbar.querySelector('[data-chat-link]');
  if (!link) return;
  const badge = link.querySelector('[data-chat-unread]');
  badge.hidden = !unread;
  badge.textContent = unread ? badgeCount(unread) : '';
  badge.setAttribute('aria-hidden', 'true');
  link.setAttribute('aria-label', unread ? `Chat, ${unread} pesan belum dibaca` : 'Chat');
}

function unlockChatAudio(event) {
  if (!event.isTrusted || !['pemesan', 'kurir'].includes(portal.role) || !window.AudioContext) return;
  try {
    chatAudio ??= new AudioContext();
    if (chatAudio.state !== 'running') void chatAudio.resume().catch(() => {});
  } catch { /* Message badges still work when audio is unavailable. */ }
}

function playChatNotification() {
  if (chatAudio?.state !== 'running') return;
  const at = chatAudio.currentTime;
  const gain = chatAudio.createGain();
  const tone = chatAudio.createOscillator();
  tone.frequency.setValueAtTime(659.25, at);
  tone.frequency.setValueAtTime(880, at + 0.13);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.12, at + 0.02);
  gain.gain.linearRampToValueAtTime(0, at + 0.12);
  gain.gain.setValueAtTime(0, at + 0.13);
  gain.gain.linearRampToValueAtTime(0.10, at + 0.15);
  gain.gain.linearRampToValueAtTime(0, at + 0.32);
  tone.connect(gain).connect(chatAudio.destination);
  tone.onended = () => { tone.disconnect(); gain.disconnect(); };
  tone.start(at);
  tone.stop(at + 0.32);
}

async function refreshInbox(force = false) {
  if (!user || !['pemesan', 'kurir'].includes(user.role) || (inboxPending && !force)) return;
  const id = user.id;
  const version = ++inboxVersion;
  inboxPending = true;
  try {
    const next = await api('/api/chats');
    if (user?.id !== id || version !== inboxVersion) return;
    const changed = JSON.stringify(chatInbox) !== JSON.stringify(next);
    const hasNewIncoming = chatInbox && next.latestIncomingId > chatInbox.incomingCursor;
    chatInbox = next;
    paintChatBadge();
    if (page === 'chat' && (changed || !main.querySelector('.chat-list')?.dataset.loaded)) paintInbox();
    if (hasNewIncoming && !pushSettings.active) playChatNotification();
  } catch {
    const list = page === 'chat' && main.querySelector('.chat-list');
    if (!chatInbox && list && version === inboxVersion) list.textContent = 'Percakapan belum bisa dimuat. Mencoba lagi…';
  } finally {
    if (version === inboxVersion) inboxPending = false;
  }
}

function renderInbox() {
  main.innerHTML = `<section class="inbox${chatThreadId ? ' thread-selected' : ''}">
    <aside class="inbox-sidebar" aria-label="Daftar percakapan"><header class="inbox-heading"><h1>Chat</h1>${user.role === 'kurir' ? '<a class="text-button" href="/driver">Dasbor kurir</a>' : ''}</header><div class="chat-list">Memuat percakapan…</div></aside>
    <section class="chat-panel" aria-label="Percakapan"></section></section>`;
  paintInbox();
}

function paintInbox() {
  const list = main.querySelector('.chat-list');
  const panel = main.querySelector('.chat-panel');
  if (!list || !panel) return;
  const threads = chatInbox?.threads ?? [];
  const selected = threads.find(thread => thread.orderId === chatThreadId);
  const focused = list.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
  if (chatInbox) {
    list.dataset.loaded = 'true';
    list.innerHTML = threads.length ? threads.map(thread => {
      const name = esc(thread.peerName);
      const initial = esc(Array.from(thread.peerName)[0]?.toUpperCase());
      const preview = thread.lastText ? (thread.lastSenderId === user.id ? 'Anda: ' : '') + thread.lastText : 'Belum ada pesan';
      return `<a class="chat-thread" href="#chat/${thread.orderId}"${selected === thread ? ' aria-current="page"' : ''}>
        <span class="avatar">${initial}</span><span class="chat-thread-copy"><strong>${name}</strong>
          <small>${esc(thread.item)} · ${thread.orderId}</small><span>${esc(preview)}</span></span>
        ${thread.unread ? `<span class="chat-unread thread-unread" aria-label="${thread.unread} pesan belum dibaca">${badgeCount(thread.unread)}</span>` : ''}
      </a>`;
    }).join('') : '<p class="inbox-empty">Percakapan akan muncul setelah pesanan diambil driver.</p>';
    if (focused) [...list.querySelectorAll('a')].find(link => link.getAttribute('href') === focused)?.focus();
  }
  if (selected) {
    if (panel.dataset.courierId !== selected.courierId || panel.dataset.orderId !== selected.orderId) renderChat(selected, panel);
    const service = serviceLabel(selected.service);
    panel.querySelector('.chat-header h2').textContent = selected.plateNumber ? `${selected.peerName} | ${selected.plateNumber}` : selected.peerName;
    panel.querySelector('.chat-header p').textContent = `${service} · ${selected.orderId}`;
  } else {
    clearInterval(chatRefresh);
    delete panel.dataset.courierId;
    delete panel.dataset.orderId;
    panel.innerHTML = chatThreadId ? `<a class="secondary food-back-home food-back-icon" href="#chat" aria-label="Kembali ke chat">${icon('back', 18)}</a>
      <p class="inbox-empty">${chatInbox ? 'Percakapan tidak tersedia.' : 'Memuat percakapan…'}</p>`
      : '<p class="inbox-empty">Pilih percakapan untuk membuka pesan.</p>';
  }
}

function renderChat(thread, panel) {
  clearInterval(chatRefresh);
  document.title = `Chat · ${thread.orderId} · NerapakYou`;
  const peer = user.role === 'kurir' ? 'pemesan' : 'kurir';
  const path = '/api/orders/' + thread.orderId + '/messages';
  const userId = user.id;
  panel.dataset.courierId = thread.courierId;
  panel.dataset.orderId = thread.orderId;
  panel.innerHTML = `<header class="chat-header"><a class="secondary chat-back food-back-home food-back-icon" href="#chat" aria-label="Kembali ke daftar percakapan">${icon('back', 18)}</a>
    <div><h2></h2><p></p></div></header>
    <div class="chat-messages" role="log" aria-label="Pesan pesanan" tabindex="0"></div>
    <p class="chat-status" role="status">Memuat percakapan…</p>
    <p class="form-error" role="alert" hidden></p>
    <form class="chat-compose"><label class="field"><span>Pesan</span>
    <textarea name="text" placeholder="Tulis pesan" maxlength="500" rows="2" required disabled></textarea></label>
    <button type="submit" class="primary" disabled>Kirim ${icon('arrow', 16)}</button></form>`;

  const form = panel.querySelector('form');
  const textarea = form.elements.text;
  const submit = form.querySelector('button');
  const log = panel.querySelector('.chat-messages');
  const statusLine = panel.querySelector('.chat-status');
  const errorLine = panel.querySelector('.form-error');
  const active = () => form.isConnected;
  const courierId = thread.courierId;
  let canSend = false;
  let syncing = false;
  let sending = false;
  let lastId = null;
  let lastIncomingId = 0;
  let readId = 0;
  let markingRead = false;
  let attempt;

  function setComposer() {
    textarea.disabled = !canSend;
    submit.disabled = !canSend || sending;
  }
  submit.onpointerdown = submit.onmousedown = event => {
    if (document.activeElement === textarea) event.preventDefault();
  };
  function endChat(message) {
    clearInterval(chatRefresh);
    canSend = false;
    log.replaceChildren();
    textarea.value = '';
    errorLine.hidden = true;
    statusLine.textContent = message;
    setComposer();
  }
  async function markVisibleMessages() {
    if (!active() || document.visibilityState !== 'visible' || markingRead || lastIncomingId <= readId ||
        log.scrollHeight - log.scrollTop - log.clientHeight >= 48) return;
    markingRead = true;
    try {
      const result = await api(path + '/read', { data: { courierId, lastReadId: lastIncomingId } });
      readId = result.lastReadId;
      void refreshInbox(true);
    } catch { /* Retry when the visible conversation refreshes. */ }
    finally { markingRead = false; }
  }
  log.addEventListener('scroll', () => { void markVisibleMessages(); });

  async function load() {
    if (!active() || syncing) return;
    syncing = true;
    try {
      const thread = await api(path);
      if (!active()) return;
      if (courierId !== thread.courierId) {
        endChat('Driver pesanan berubah.');
        void refreshInbox(true);
        return;
      }
      canSend = thread.canSend;
      const newest = thread.messages.at(-1)?.id ?? 0;
      if (newest > (lastId ?? 0)) {
        const follow = lastId === null || log.scrollHeight - log.scrollTop - log.clientHeight < 48;
        const added = thread.messages.filter(message => message.id > (lastId ?? 0));
        const animateAdded = lastId !== null;
        lastIncomingId = added.findLast(message => message.senderId !== userId)?.id ?? lastIncomingId;
        log.insertAdjacentHTML('beforeend', added.map(message => {
          const own = message.senderId === userId;
          return `<article class="chat-bubble${own ? ' own' : ''}${animateAdded ? ' is-new' : ''}"><p>${esc(message.text)}</p>
            <small>${own ? 'Anda' : roleLabels[peer]} · ${date.format(new Date(message.createdAt))}</small></article>`;
        }).join(''));
        lastId = newest;
        if (follow) log.scrollTop = log.scrollHeight;
      }
      statusLine.textContent = canSend ? (newest ? '' : 'Belum ada pesan.')
        : thread.chatExpiresAt ? 'Sesi telah berakhir, riwayat chat ini akan otomatis terhapus dalam tiga (3) hari sejak pesanan selesai.'
          : 'Pesanan sudah berakhir. Riwayat chat masih dapat dibaca.';
      setComposer();
      void markVisibleMessages();
    } catch (error) {
      if (!active()) return;
      if ([404, 409].includes(error.status)) endChat(error.message);
      else statusLine.textContent = 'Chat belum bisa dimuat. Mencoba lagi…';
    } finally { syncing = false; }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const text = textarea.value.trim();
    if (!canSend || sending) return;
    if (!text) {
      errorLine.textContent = 'Tulis pesan sebelum mengirim.';
      errorLine.hidden = false;
      textarea.focus();
      return;
    }
    if (attempt?.text !== text) attempt = { text, courierId, clientId: crypto.randomUUID() };
    sending = true;
    errorLine.hidden = true;
    setComposer();
    try {
      await api(path, { data: attempt });
      if (!active()) return;
      textarea.value = '';
      attempt = null;
      log.scrollTop = log.scrollHeight;
    } catch (error) {
      if (!active()) return;
      errorLine.textContent = error.message;
      errorLine.hidden = false;
    } finally {
      if (active()) {
        sending = false;
        setComposer();
        if (canSend) textarea.focus();
        void load();
      }
    }
  };
  void load();
  chatRefresh = setInterval(load, 2500);
}

function confirmAction(order, action, label, onUpdate) {
  const ride = order.service === 'ride';
  const isFood = order.service === 'food';
  const driverLabel = 'driver';
  const cash = `Saya sudah menerima ${rupiah(order.total)} tunai`;
  const checkbox = (name, text) => `<label class="check-field"><input required name="${name}" type="checkbox"> ${text}</label>`;
  const fields = {
    pickup: ride ? checkbox('boarded', 'Penumpang sudah naik dan perjalanan dimulai.')
      : isFood ? checkbox('pickedUp', 'Pesanan makanan sudah diambil dari resto dan siap diantar.')
      : checkbox('cash', `${cash} dan menjemput barang.`),
    issue: '<label class="field"><span>Alasan kendala</span><textarea name="reason" maxlength="300" required></textarea></label>',
    courierCancel: `${!ride && !isFood && ['delivering', 'issue'].includes(order.status) ? '<p>Setelah membatalkan pengiriman, kembalikan barang ke pengirim dan pilih Konfirmasi pengembalian.</p>' : ''}
      <label class="field"><span>Alasan pembatalan (opsional)</span><textarea name="reason" maxlength="300"></textarea></label>`,
    assign: action === 'assign' ? `<label class="field"><span>Driver online</span><select required name="courierId"><option value="">Pilih ${driverLabel}</option>${state.couriers.filter(courier => courier.online).map(courier => `<option value="${courier.id}">${esc(courier.name)} · ${esc(courier.email)}</option>`).join('')}</select></label>` : ''
  };
  dialog.innerHTML = `<form id="action-form"><div class="dialog-heading"><div><p>${order.id}</p><h2>${esc(label)}</h2></div></div>${fields[action] || '<p>Konfirmasi untuk memperbarui status pesanan.</p>'}<div class="dialog-actions"><button type="button" class="secondary food-back-home food-back-icon" id="back-detail" aria-label="Kembali ke detail pesanan">${icon('back', 18)}</button><button class="primary" type="submit">Konfirmasi</button></div><p class="form-error" role="alert" hidden></p></form>`;
  dialog.querySelector('#back-detail').onclick = () => onUpdate ? dialog.close() : renderDetails(order);
  const form = dialog.querySelector('form');
  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    if (data.cash) data.cash = true;
    if (data.boarded) data.boarded = true;
    if (data.pickedUp) data.pickedUp = true;
    try {
      const updated = await api('/api/orders/' + order.id, { data: { action, ...data } });
      if (user?.role === 'kurir') void refreshAutomaticLocation();
      if (onUpdate) {
        if (form.isConnected) onUpdate(updated);
      } else {
        await refresh(true);
        if (form.isConnected && dialog.open && (page !== 'kurir' || updated.courier || updated.status === 'waiting')) renderDetails(updated);
      }
      notify('Status pesanan diperbarui.');
    } catch (error) {
      const errorBox = form.querySelector('.form-error');
      errorBox.hidden = false;
      errorBox.textContent = error.message;
      submit.disabled = false;
    }
  };
}

function courierVehicleFields(courier) {
  return `<label class="field"><span>Nomor plat</span><input name="plateNumber" value="${esc(courier?.plateNumber)}" placeholder="KB 1234 AB" autocapitalize="characters" maxlength="20" required></label>
    <label class="field"><span>Jenis motor</span><input name="motorcycleType" value="${esc(courier?.motorcycleType)}" placeholder="Contoh: Honda Beat" maxlength="80" required></label>`;
}

function courierPhoto(courier, lazy = false) {
  return courier?.hasPhoto ? `<img class="courier-photo" src="${apiPrefix}/api/couriers/${courier.id}/photo" alt="Foto ${esc(courier.name)}" width="48" height="48"${lazy ? ' loading="lazy"' : ''}>` : '';
}

function courierPhotoField(courier) {
  const helpId = courier ? 'edit-courier-photo-format' : 'add-courier-photo-format';
  return `<div class="courier-photo-field"><label class="field"><span>Foto driver (opsional)</span>
    <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" aria-describedby="${helpId}"></label>
    <p id="${helpId}" class="courier-photo-format">JPG, PNG, atau WebP. Maksimal 2 MB.</p>
    ${courier?.hasPhoto ? `<div class="courier-photo-current">${courierPhoto(courier)}<label class="check-field"><input type="checkbox" name="removePhoto"> Hapus foto saat ini</label></div>` : ''}</div>`;
}

async function courierFormData(form) {
  const { photo, removePhoto, ...data } = Object.fromEntries(new FormData(form));
  if (photo?.name) {
    if (!photo.size) throw new Error('File foto kosong.');
    if (photo.size > 2 * 1024 * 1024) throw new Error('Ukuran foto maksimal 2 MB.');
    data.photo = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(new Error('Foto tidak dapat dibaca.'));
      reader.readAsDataURL(photo);
    });
  } else if (removePhoto) {
    data.photo = null;
  }
  if (!data.password) delete data.password;
  return data;
}

function courierRow(courier) {
  const vehicle = [courier.plateNumber, courier.motorcycleType].filter(Boolean).join(' · ');
  return `<div><div class="courier-info">${courierPhoto(courier, true)}<div><strong>${esc(courier.name)}</strong><small>${esc(courier.email)}</small>
    <small>${esc(courier.phone || 'Nomor ponsel belum diisi')}</small><small>${esc(vehicle || 'Data motor belum diisi')}</small></div></div>
    <span class="courier-actions"><span class="badge ${courier.online ? 'finished' : ''}">${courier.online ? 'Online' : 'Offline'}</span>
    <button class="secondary" type="button" data-edit-courier="${courier.id}" aria-label="Edit driver ${esc(courier.name)}">Edit</button></span></div>`;
}

function renderCouriers() {
  let query = '';
  let currentPage = 1;
  let pageSize = 5;

  function paint() {
    main.innerHTML = `${heading('Driver', 'Kelola akun driver, kendaraan, dan lihat siapa yang sedang online.', `<button type="button" class="primary" id="open-add-driver">${icon('plus', 17)} Tambah Driver</button>`)}
      <section class="card orders-card food-datatable-card">
        <div class="datatable-toolbar">
          <h2>Daftar driver (<span data-driver-total>${state.couriers.length}</span>)</h2>
          <div class="datatable-controls">
            <input id="driver-table-search" type="search" value="${esc(query)}" placeholder="Cari nama, email, plat, motor…" maxlength="80">
            <label class="filter"><span>Tampil</span>
              <select id="driver-table-size"><option value="5"${pageSize === 5 ? ' selected' : ''}>5</option><option value="10"${pageSize === 10 ? ' selected' : ''}>10</option><option value="25"${pageSize === 25 ? ' selected' : ''}>25</option></select>
            </label>
          </div>
        </div>
        <div class="table-wrap">
          <table class="food-datatable">
            <thead><tr><th>Driver</th><th>Email &amp; Ponsel</th><th>Kendaraan</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody data-driver-tbody></tbody>
          </table>
        </div>
        <div class="datatable-footer">
          <span class="datatable-info" data-driver-info></span>
          <div class="datatable-pagination" data-driver-pager></div>
        </div>
      </section>`;

    const tbody = main.querySelector('[data-driver-tbody]');
    const info = main.querySelector('[data-driver-info]');
    const pager = main.querySelector('[data-driver-pager]');
    const totalEl = main.querySelector('[data-driver-total]');

    function paintTable() {
      const q = query.trim().toLowerCase();
      const filtered = q
        ? state.couriers.filter(c => `${c.name} ${c.email} ${c.phone || ''} ${c.plateNumber || ''} ${c.motorcycleType || ''}`.toLowerCase().includes(q))
        : state.couriers;
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      currentPage = Math.min(currentPage, totalPages);
      const start = (currentPage - 1) * pageSize;
      const slice = filtered.slice(start, start + pageSize);
      totalEl.textContent = String(state.couriers.length);
      info.textContent = total ? `Menampilkan ${start + 1}–${start + slice.length} dari ${total} driver` : 'Tidak ada driver';

      tbody.innerHTML = slice.length ? slice.map(c => `<tr>
        <td><div class="datatable-resto">${courierPhoto(c, true)}<div><strong>${esc(c.name)}</strong></div></div></td>
        <td><div class="datatable-address"><span>${esc(c.email)}</span><small>${esc(c.phone || 'Nomor ponsel belum diisi')}</small></div></td>
        <td><div class="datatable-address"><span>${esc(c.plateNumber || '—')}</span><small>${esc(c.motorcycleType || 'Data motor belum diisi')}</small></div></td>
        <td><span class="badge ${c.online ? 'finished' : ''}">${c.online ? 'Online' : 'Offline'}</span></td>
        <td><div class="datatable-actions"><button class="secondary" type="button" data-edit-courier="${c.id}" aria-label="Edit driver ${esc(c.name)}">Edit</button></div></td>
      </tr>`).join('') : `<tr><td colspan="5" class="datatable-empty">${state.couriers.length ? 'Tidak ada driver yang cocok dengan pencarian.' : 'Belum ada akun driver.'}</td></tr>`;

      pager.innerHTML = totalPages > 1 ? Array.from({ length: totalPages }, (_, i) => i + 1)
        .map(p => `<button type="button" class="datatable-page${p === currentPage ? ' active' : ''}" data-driver-page="${p}">${p}</button>`).join('') : '';
    }

    tbody.onclick = event => {
      const button = event.target.closest('[data-edit-courier]');
      if (!button) return;
      const courier = state.couriers.find(item => item.id === button.dataset.editCourier);
      editCourier(courier, paintTable);
    };
    pager.onclick = event => {
      const btn = event.target.closest('[data-driver-page]');
      if (!btn) return;
      currentPage = Number(btn.dataset.driverPage);
      paintTable();
    };
    main.querySelector('#driver-table-search').addEventListener('input', e => {
      query = e.target.value;
      currentPage = 1;
      paintTable();
    });
    main.querySelector('#driver-table-size').addEventListener('change', e => {
      pageSize = Number(e.target.value);
      currentPage = 1;
      paintTable();
    });
    main.querySelector('#open-add-driver').onclick = openAddCourierDialog;
    paintTable();
  }

  function openAddCourierDialog() {
    dialog.innerHTML = `<form id="courier-form">
      <div class="dialog-heading"><div><p>Manajemen Driver</p><h2 id="courier-add-title">Tambah Driver</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
      <div class="field-grid"><label class="field"><span>Nama</span><input name="name" maxlength="100" required></label>
      <label class="field"><span>Email</span><input name="email" type="email" maxlength="254" required></label>
      ${mobileField}
      <label class="field"><span>Kata sandi</span><input name="password" type="password" autocomplete="new-password" ${newPasswordLimits} aria-describedby="courier-password-hint" required><small id="courier-password-hint" class="password-hint">${passwordHint}</small></label>
      ${courierVehicleFields()}</div>
      ${courierPhotoField()}
      <p class="form-error" role="alert" hidden></p>
      <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button class="primary" type="submit">Buat akun driver ${icon('plus', 17)}</button></div>
    </form>`;
    dialog.setAttribute('aria-labelledby', 'courier-add-title');
    dialog.addEventListener('close', () => dialog.removeAttribute('aria-labelledby'), { once: true });
    dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
    dialog.showModal();
    const form = dialog.querySelector('#courier-form');
    form.elements.name.focus();
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('[type="submit"]');
      const errorBox = form.querySelector('.form-error');
      errorBox.hidden = true;
      button.disabled = true;
      try {
        const courier = await api('/api/couriers', { data: await courierFormData(form) });
        if (page === 'mitra' && user?.role === 'admin') {
          state.couriers.unshift(courier);
          currentPage = 1;
          dialog.close();
          paint();
          notify('Akun driver dibuat.');
        }
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
        button.disabled = false;
      }
    };
  }

  paint();
}

function editCourier(courier, onSaved) {
  dialog.innerHTML = `<form><div class="dialog-heading"><div><p>${esc(courier.name)} · ${esc(courier.email)}</p><h2 id="courier-edit-title">Edit driver</h2></div></div>
    <div class="field-grid">${mobileField}${courierVehicleFields(courier)}</div>
    <label class="field food-desc-field"><span>Reset kata sandi (opsional)</span><input name="password" type="password" placeholder="Kosongkan jika tidak diubah" ${newPasswordLimits} autocomplete="new-password"></label>
    ${courierPhotoField(courier)}
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="secondary" data-cancel>Batal</button><button type="submit" class="primary">Simpan</button></div></form>`;
  dialog.setAttribute('aria-labelledby', 'courier-edit-title');
  dialog.addEventListener('close', () => dialog.removeAttribute('aria-labelledby'), { once: true });
  const form = dialog.querySelector('form');
  form.elements.phone.value = courier.phone ?? '';
  if (form.elements.removePhoto) form.elements.photo.onchange = () => {
    if (form.elements.photo.files.length) form.elements.removePhoto.checked = false;
    form.elements.removePhoto.disabled = Boolean(form.elements.photo.files.length);
  };
  form.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.showModal();
  form.elements.phone.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const errorBox = form.querySelector('.form-error');
    button.disabled = true;
    errorBox.hidden = true;
    try {
      const updated = await api('/api/couriers/' + courier.id, { data: await courierFormData(form) });
      Object.assign(courier, updated);
      if (form.isConnected) dialog.close();
      onSaved?.();
      main.querySelector(`[data-edit-courier="${courier.id}"]`)?.focus({ preventScroll: true });
      notify('Data driver disimpan.');
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = false;
    }
  };
}

function renderCustomers(customers) {
  let query = '';
  let currentPage = 1;
  let pageSize = 5;

  main.innerHTML = `${heading('Customer', 'Lihat daftar akun customer dan reset kata sandi jika pengguna lupa.')}
    <section class="card orders-card food-datatable-card">
      <div class="datatable-toolbar">
        <h2>Daftar customer (<span data-customer-total>${customers.length}</span>)</h2>
        <div class="datatable-controls">
          <input id="customer-table-search" type="search" placeholder="Cari nama, email, nomor ponsel…" maxlength="80">
          <label class="filter"><span>Tampil</span>
            <select id="customer-table-size"><option value="5" selected>5</option><option value="10">10</option><option value="25">25</option></select>
          </label>
        </div>
      </div>
      <div class="table-wrap">
        <table class="food-datatable">
          <thead><tr><th>Nama</th><th>Email</th><th>Nomor Ponsel</th><th>Aksi</th></tr></thead>
          <tbody data-customer-tbody></tbody>
        </table>
      </div>
      <div class="datatable-footer">
        <span class="datatable-info" data-customer-info></span>
        <div class="datatable-pagination" data-customer-pager></div>
      </div>
    </section>`;

  const tbody = main.querySelector('[data-customer-tbody]');
  const info = main.querySelector('[data-customer-info]');
  const pager = main.querySelector('[data-customer-pager]');
  const totalEl = main.querySelector('[data-customer-total]');

  function paintTable() {
    const q = query.trim().toLowerCase();
    const filtered = q ? customers.filter(c => `${c.name} ${c.email} ${c.phone || ''}`.toLowerCase().includes(q)) : customers;
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    currentPage = Math.min(currentPage, totalPages);
    const start = (currentPage - 1) * pageSize;
    const slice = filtered.slice(start, start + pageSize);
    totalEl.textContent = String(customers.length);
    info.textContent = total ? `Menampilkan ${start + 1}–${start + slice.length} dari ${total} customer` : 'Tidak ada customer';

    tbody.innerHTML = slice.length ? slice.map(c => `<tr>
      <td><strong>${esc(c.name)}</strong></td>
      <td>${esc(c.email)}</td>
      <td>${esc(c.phone || '—')}</td>
      <td><div class="datatable-actions"><button class="secondary" type="button" data-reset-customer="${c.id}">Reset sandi</button></div></td>
    </tr>`).join('') : `<tr><td colspan="4" class="datatable-empty">${customers.length ? 'Tidak ada akun customer yang cocok.' : 'Belum ada akun customer.'}</td></tr>`;

    pager.innerHTML = totalPages > 1 ? Array.from({ length: totalPages }, (_, i) => i + 1)
      .map(p => `<button type="button" class="datatable-page${p === currentPage ? ' active' : ''}" data-customer-page="${p}">${p}</button>`).join('') : '';
  }

  tbody.onclick = event => {
    const btn = event.target.closest('[data-reset-customer]');
    if (!btn) return;
    openResetCustomerPasswordDialog(customers.find(c => c.id === btn.dataset.resetCustomer));
  };
  pager.onclick = event => {
    const btn = event.target.closest('[data-customer-page]');
    if (!btn) return;
    currentPage = Number(btn.dataset.customerPage);
    paintTable();
  };
  main.querySelector('#customer-table-search').addEventListener('input', e => {
    query = e.target.value;
    currentPage = 1;
    paintTable();
  });
  main.querySelector('#customer-table-size').addEventListener('change', e => {
    pageSize = Number(e.target.value);
    currentPage = 1;
    paintTable();
  });
  paintTable();
}

function openResetCustomerPasswordDialog(customer) {
  if (!customer) return;
  dialog.innerHTML = `<form id="reset-customer-form" class="password-form">
    <div class="dialog-heading"><div><p>${esc(customer.name)} · ${esc(customer.email)}</p><h2>Reset kata sandi customer</h2></div><button type="button" class="icon-button" data-close>${icon('close')}</button></div>
    <label class="field"><span>Kata sandi baru</span><input name="password" type="password" ${newPasswordLimits} autocomplete="new-password" required></label>
    <p class="password-hint">${passwordHint}</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="dialog-actions"><button type="button" class="secondary" data-close>Batal</button><button class="primary" type="submit">Simpan kata sandi</button></div>
  </form>`;
  const form = dialog.querySelector('#reset-customer-form');
  dialog.querySelectorAll('[data-close]').forEach(btn => btn.onclick = () => dialog.close());
  dialog.showModal();
  form.elements.password.focus();
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    const errorBox = form.querySelector('.form-error');
    errorBox.hidden = true;
    button.disabled = true;
    try {
      await api(`/api/customers/${customer.id}/password`, { data: { password: form.elements.password.value } });
      dialog.close();
      notify(`Kata sandi ${customer.name} berhasil direset.`);
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.hidden = false;
      button.disabled = false;
    }
  };
}

function renderPaymentMethods(initialMethods) {
  let methods = { ...initialMethods };
  function paint() {
    const items = [
      { key: 'cash', name: 'Tunai (Cash)', desc: 'Pembayaran tunai langsung kepada driver.' },
      { key: 'qris', name: 'QRIS', desc: 'Pembayaran nontunai via QRIS. Nonaktifkan sementara jika layanan QRIS sedang gangguan.' }
    ];
    main.innerHTML = `${heading('Metode Pembayaran', 'Aktifkan atau nonaktifkan metode pembayaran yang tersedia untuk pemesan.')}
      <section class="card tariff-card payment-methods-card">
        ${cardTitle('cash', 'Daftar metode pembayaran')}
        <div class="payment-methods-list">
          ${items.map(item => `<div class="payment-method-row">
            <div>
              <strong>${item.name}</strong>
              <p>${item.desc}</p>
            </div>
            <div class="payment-method-actions">
              <span class="badge ${methods[item.key] ? 'finished' : ''}">${methods[item.key] ? 'Aktif' : 'Nonaktif'}</span>
              <button type="button" class="secondary online" role="switch" aria-checked="${Boolean(methods[item.key])}" data-toggle-pay="${item.key}"><i></i> ${methods[item.key] ? 'Aktif' : 'Nonaktif'}</button>
            </div>
          </div>`).join('')}
        </div>
      </section>`;
    main.querySelectorAll('[data-toggle-pay]').forEach(btn => {
      btn.onclick = async () => {
        const key = btn.dataset.togglePay;
        const next = { ...methods, [key]: !methods[key] };
        btn.disabled = true;
        try {
          methods = await api('/api/payment-methods', { data: next });
          if (config) config.paymentMethods = methods;
          paint();
          notify(`Metode pembayaran ${key === 'qris' ? 'QRIS' : 'Tunai'} ${methods[key] ? 'diaktifkan' : 'dinonaktifkan'}.`);
        } catch (error) {
          notify(error.message, true);
          btn.disabled = false;
        }
      };
    });
  }
  paint();
}

function renderTariff() {
  const { settings } = state;
  const fields = [['base', 'Tarif dasar'], ['per_km', 'Tarif per kilometer'], ['minimum', 'Tarif minimum']];
  main.innerHTML = `${heading('Pengaturan Tarif', 'Atur tarif untuk NerapakSend dan NerapakRide.')}
    <form id="tariff" class="card tariff-card">${cardTitle('sliders', 'Tarif berdasarkan jarak', 'Total mengikuti tarif dasar dan jarak, dengan batas tarif minimum, lalu dibulatkan ke atas ke kelipatan Rp500.')}
      <div class="field-grid">${fields.map(([key, label]) => `<label class="field"><span>${label} (Rp)</span><input required name="${key}" type="number" min="${key === 'per_km' ? 1 : 0}" max="1000000" value="${settings[key]}"></label>`).join('')}</div>
      <button class="primary" type="submit">Simpan tarif ${icon('check', 18)}</button>
    </form>`;
  document.querySelector('#tariff').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, Number(value)]));
    const button = form.querySelector('button');
    button.disabled = true;
    try { await api('/api/tariff', { data }); quote = null; notify('Tarif baru disimpan.'); }
    catch (error) { notify(error.message, true); }
    finally { button.disabled = false; }
  };
}

async function refresh(force = false) {
  const seq = navSeq;
  if (!user || (!force && refreshing?.seq === seq) || !['beranda', 'riwayat', 'kurir', 'admin', 'restoOrders'].includes(page)) return;
  const request = { seq };
  refreshing = request;
  try {
    if (page === 'beranda') {
      const orders = await api('/api/orders/active', { signal: AbortSignal.timeout(7000) });
      if (seq === navSeq) paintHomeActiveOrders(orders);
      return;
    }
    const next = await api('/api/state');
    if (seq !== navSeq) return;
    const detailId = dialog.open ? dialog.querySelector('[data-order-detail]')?.dataset.orderDetail : null;
    const previousDetail = detailId && state?.orders.find(order => order.id === detailId);
    state = next;
    if (detailId) {
      const currentDetail = next.orders.find(order => order.id === detailId);
      if (!currentDetail) dialog.close();
      else if (JSON.stringify(previousDetail) !== JSON.stringify(currentDetail)) renderDetails(currentDetail);
    }
    const focus = document.activeElement;
    if (force || (JSON.stringify(next) !== paintedState && (focus === main || !main.contains(focus)))) {
      paintList();
    }
  } finally {
    if (refreshing === request) refreshing = undefined;
  }
}

async function navigate(initialOrder) {
  const seq = ++navSeq;
  clearInterval(chatRefresh);
  foodUI.cleanup();
  stopOrderTracking?.();
  stopOrderTracking = undefined;
  stopDriverTracking?.();
  stopDriverTracking = undefined;
  locationRequests.from = locationRequests.to = null;
  quoteSeq++;
  const [target, requestedParam] = location.hash.slice(1).split('/');
  const orderId = /^NY-[A-F0-9]{8}$/.test(requestedParam ?? '') ? requestedParam : null;
  const restaurantId = /^RS-[A-F0-9]{8}$/.test(requestedParam ?? '') ? requestedParam : null;
  page = null;
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  map?.destroy();
  map = null;
  if (!user) {
    return transitionView(() => { if (seq === navSeq) renderAuth(); });
  }
  const customer = user.role === 'pemesan';
  if (customer) void pushSettings.prepare(user.id);
  const allowed = Object.hasOwn(pages, target) && (target === 'chat' ? ['pemesan', 'kurir'].includes(user.role) : pages[target][0] === user.role) &&
    (!trackingPages.includes(target) || orderId);
  const destination = allowed ? target : landing[user.role];

  const show = (render, animate = true) => transitionView(() => {
    if (seq !== navSeq) return;
    const newView = page !== destination;
    page = destination;
    chatThreadId = page === 'chat' ? orderId : null;
    if (newView) {
      if (page !== target) history.replaceState(null, '', portal.path + (page === landing[user.role] ? '' : '#' + page));
      document.title = `${pages[page][1]} · NerapakYou`;
      listFilter = 'all';
      shell();
      if (customer) window.scrollTo(0, 0);
    }
    render();
    if (customer && newView) main.focus({ preventScroll: true });
    if (newView) void refreshInbox();
  }, animate);

  if (destination === 'chat') return show(renderInbox);
  if (trackingPages.includes(destination)) {
    const trackingService = destination === 'perjalanan' ? 'ride' : destination === 'makanan' ? 'food' : 'delivery';
    return show(() => trackOrder(trackingService, orderId, initialOrder?.id === orderId ? initialOrder : null), false);
  }
  if (destination === 'akun') return show(renderAccount);
  if (destination === 'pesan' || destination === 'ride') return show(renderBooking);
  if (destination === 'food') return show(() => void foodUI.renderCustomerFood(restaurantId));
  if (destination === 'promo') return show(() => void foodUI.renderAdminBanners());
  if (destination === 'kupon') return show(() => void couponsUI.renderAdminCoupons());
  if (destination === 'pembayaran') {
    show(() => { main.innerHTML = '<p role="status">Memuat metode pembayaran…</p>'; }, false);
    try {
      const methods = await api('/api/payment-methods');
      if (seq === navSeq) show(() => renderPaymentMethods(methods));
    } catch (error) {
      if (seq === navSeq) notify(error.message, true);
    }
    return;
  }
  if (destination === 'resto') return show(() => void foodUI.renderAdminRestaurants());
  if (destination === 'pelanggan') {
    show(() => { main.innerHTML = '<p role="status">Memuat akun customer…</p>'; }, false);
    try {
      const customers = await api('/api/customers');
      if (seq === navSeq) show(() => renderCustomers(customers));
    } catch (error) {
      if (seq === navSeq) notify(error.message, true);
    }
    return;
  }
  if (destination === 'restoMenu') return show(() => void foodUI.renderRestoMenus());
  if (destination === 'restoProfile') return show(() => void foodUI.renderRestoProfile());
  if (destination === 'beranda') return show(renderHome);
  if (customer && state) {
    show(() => paintList(true));
    if (seq === navSeq) void refresh().catch(() => {});
    return;
  }

  if (!customer || !main.firstElementChild) {
    show(() => { main.innerHTML = '<p role="status">Memuat halaman…</p>'; }, false);
  }
  if (seq !== navSeq) return;
  try {
    const next = await api('/api/state');
    if (seq !== navSeq) return;
    state = next;
    show(() => {
      if (destination === 'tarif') renderTariff();
      else if (destination === 'mitra') renderCouriers();
      else paintList(true);
    });
  } catch (error) {
    if (seq === navSeq) {
      show(() => {
        main.innerHTML = '<p>Halaman belum dapat dimuat.</p><button class="secondary" id="reload">Muat ulang</button>';
        document.querySelector('#reload').onclick = navigate;
      });
      notify(error.message, true);
    }
  }
}

try {
  document.addEventListener('click', unlockChatAudio, true);
  document.addEventListener('keydown', unlockChatAudio, true);
  [config, user] = await Promise.all([api('/api/config'), api('/api/me')]);
  addEventListener('hashchange', navigate);
  window.visualViewport?.addEventListener('resize', sizeCustomerChat);
  window.visualViewport?.addEventListener('scroll', sizeCustomerChat);
  if (portal.role === 'kurir') {
    addEventListener('pagehide', deliveryLocations.pagehide);
    addEventListener('pagehide', rideDriverLocation.pagehide);
  }
  if (portal.role === 'pemesan') addEventListener('pagehide', passengerLocation.pagehide);
  if (['pemesan', 'kurir'].includes(portal.role)) {
    const location = portal.role === 'pemesan' ? passengerLocation : rideDriverLocation;
    navigator.permissions?.query({ name: 'geolocation' }).then(permission => {
      permission.addEventListener('change', () => {
        if (permission.state !== 'granted' || !user || signingOut) return;
        location.retryAutomatic();
        if (portal.role === 'kurir') deliveryLocations.retryAutomatic();
      });
    }).catch(() => {});
  }
  await navigate();
  void refreshAutomaticLocation();
  setInterval(() => { void refresh().catch(() => {}); }, 4000);
  setInterval(() => { void refreshAutomaticLocation(); }, 4000);
  setInterval(() => { void refreshInbox(); }, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void refreshInbox(true);
      void refreshAutomaticLocation();
      if (page === 'beranda') void refresh().catch(() => {});
    }
  });
} catch (error) {
  main.innerHTML = '<h1>NerapakYou</h1><p>Aplikasi belum dapat dibuka. Muat ulang halaman untuk mencoba kembali.</p>';
  notify(error.message, true);
}
