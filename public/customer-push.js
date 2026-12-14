const ownerKey = 'nerapakyou.webPushOwner';

function applicationKey(key) {
  const base64 = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), char => char.charCodeAt(0));
}

export function createPushSettings(api, onChange) {
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let userId;
  let registration;
  let serverKey;
  let subscription;
  let deviceOwner;
  let changeId = 0;
  let state = 'loading';
  let error = '';
  try { deviceOwner = localStorage.getItem(ownerKey); } catch { /* Private storage may be disabled. */ }

  function setOwner(id) {
    deviceOwner = id;
    try {
      if (id) localStorage.setItem(ownerKey, id);
      else localStorage.removeItem(ownerKey);
    } catch { /* The current page can still remember the owner. */ }
  }

  function setState(next, message = '') {
    state = next;
    error = message;
    onChange();
  }

  function sync(sub) {
    return api('/api/push/subscribe', { data: sub.toJSON() });
  }

  async function prepare(id, retry = false) {
    if (id === userId && !retry) return;
    const change = ++changeId;
    userId = id;
    registration = serverKey = subscription = null;
    if (!supported) { setState('unavailable'); return; }
    setState('loading');
    try {
      const config = await api('/api/push');
      await navigator.serviceWorker.register('/sw.js');
      const ready = await navigator.serviceWorker.ready;
      if (change !== changeId) return;
      registration = ready;
      serverKey = applicationKey(config.publicKey);
      let sub = await registration.pushManager.getSubscription();
      if (change !== changeId) return;
      const subscribedKey = sub?.options?.applicationServerKey;
      const keyBytes = subscribedKey && new Uint8Array(subscribedKey);
      const oldKey = keyBytes && (keyBytes.length !== serverKey.length || serverKey.some((byte, index) => byte !== keyBytes[index]));
      if (sub && (deviceOwner !== id || oldKey)) {
        if (!(await sub.unsubscribe())) throw new Error('Langganan lama belum bisa dilepas. Coba lagi.');
        sub = null;
      }
      if (change !== changeId) return;
      if (sub && Notification.permission === 'granted') {
        await sync(sub);
        if (change !== changeId) return;
        subscription = sub;
        setState('enabled');
      } else {
        setOwner(null);
        setState(Notification.permission === 'denied' ? 'blocked' : 'ready');
      }
    } catch (err) {
      if (change === changeId) setState('error', err.message);
    }
  }

  async function enable() {
    if (state !== 'ready' || !registration || !serverKey) return;
    const change = ++changeId;
    const id = userId;
    setState('working');
    let sub;
    try {
      sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey });
      if (change !== changeId) { await sub.unsubscribe(); return; }
      await sync(sub);
      if (change !== changeId) { await sub.unsubscribe(); return; }
      subscription = sub;
      setOwner(id);
      setState('enabled');
    } catch {
      if (change !== changeId) return;
      if (sub) await sub.unsubscribe().catch(() => {});
      const denied = Notification.permission === 'denied';
      setState(denied ? 'blocked' : 'ready', denied ? '' : 'Notifikasi belum bisa diaktifkan. Coba lagi.');
    }
  }

  async function disable() {
    if (state !== 'enabled' || !subscription) return;
    const change = ++changeId;
    const sub = subscription;
    setState('working');
    try {
      await api('/api/push/unsubscribe', { data: { endpoint: sub.endpoint } });
      await sub.unsubscribe().catch(() => {});
      if (change !== changeId) return;
      subscription = null;
      setOwner(null);
      setState('ready');
    } catch (err) {
      if (change === changeId) setState('enabled', err.message);
    }
  }

  function reset(explicitLogout = false) {
    changeId++;
    if (explicitLogout && deviceOwner === userId) {
      setOwner(null);
      if (subscription) void subscription.unsubscribe().catch(() => {});
      else if (registration) void registration.pushManager.getSubscription().then(sub => sub?.unsubscribe()).catch(() => {});
    }
    userId = registration = serverKey = subscription = null;
    setState('loading');
  }

  return {
    prepare, enable, disable, reset,
    get state() { return state; },
    get error() { return error; },
    get active() { return Boolean(subscription) && Notification.permission === 'granted' && state === 'enabled'; }
  };
}
