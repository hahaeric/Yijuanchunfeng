const CREDENTIALS_KEY = 'yijuan-remembered-login-v1';
const SESSION_KEY = 'yijuan-supabase-session-v1';
function guestAfterLogout(guest, current) {
  return { ...guest, textCorrections: current.textCorrections || {}, pinyinCorrections: current.pinyinCorrections || {} };
}
function createRememberedLogin(store, native) {
  return {
    async load() {
      if (!native) return null;
      const raw = await store.getItemAsync(CREDENTIALS_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      return typeof value.username === 'string' && typeof value.password === 'string' ? value : null;
    },
    async save(enabled, username, password) {
      if (!native) return;
      if (enabled) await store.setItemAsync(CREDENTIALS_KEY, JSON.stringify({ username, password }));
      else await store.deleteItemAsync(CREDENTIALS_KEY);
    },
    async clear() { if (native) await store.deleteItemAsync(CREDENTIALS_KEY); }
  };
}
function createBrowserCookieJar(doc) {
  if (!doc) return { get() { return null; }, set() { return false; }, clear() {} };
  return {
    get(key) {
      const parts = `; ${doc.cookie || ''}`.split(`; ${key}=`);
      if (parts.length < 2) return null;
      return decodeURIComponent(parts.pop().split(';').shift());
    },
    set(key, value) {
      const encoded = encodeURIComponent(value);
      if (encoded.length > 3500) return false;
      doc.cookie = `${key}=${encoded}; path=/; max-age=31536000; SameSite=Lax`;
      return true;
    },
    clear(key) {
      doc.cookie = `${key}=; path=/; max-age=0; SameSite=Lax`;
    }
  };
}
function createSessionStore({
  secureStore,
  asyncStorage,
  web,
  cookies = createBrowserCookieJar(typeof document !== 'undefined' ? document : null)
}) {
  return {
    async load() {
      if (!web) {
        const raw = await secureStore.getItemAsync(SESSION_KEY);
        return raw ? JSON.parse(raw) : null;
      }
      let raw = await asyncStorage.getItem(SESSION_KEY);
      if (!raw) {
        raw = cookies.get(SESSION_KEY);
        if (raw) {
          try { await asyncStorage.setItem(SESSION_KEY, raw); } catch {}
        }
      }
      return raw ? JSON.parse(raw) : null;
    },
    async save(value) {
      if (!value) {
        if (web) {
          await asyncStorage.removeItem(SESSION_KEY);
          cookies.clear(SESSION_KEY);
        } else await secureStore.deleteItemAsync(SESSION_KEY);
        return;
      }
      const encoded = JSON.stringify(value);
      if (web) {
        await asyncStorage.setItem(SESSION_KEY, encoded);
        cookies.set(SESSION_KEY, encoded);
        const readBack = await asyncStorage.getItem(SESSION_KEY);
        if (readBack !== encoded) throw new Error('登录状态未能保存到本机，请检查浏览器存储后重试');
        return;
      }
      await secureStore.setItemAsync(SESSION_KEY, encoded);
    }
  };
}
module.exports = {
  guestAfterLogout,
  createRememberedLogin,
  createSessionStore,
  createBrowserCookieJar,
  SESSION_KEY
};
