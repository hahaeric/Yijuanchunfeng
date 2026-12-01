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
function createSessionStore({ secureStore, asyncStorage, web }) {
  return {
    async load() {
      const raw = web
        ? await asyncStorage.getItem(SESSION_KEY)
        : await secureStore.getItemAsync(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    },
    async save(value) {
      if (value) {
        const encoded = JSON.stringify(value);
        if (web) await asyncStorage.setItem(SESSION_KEY, encoded);
        else await secureStore.setItemAsync(SESSION_KEY, encoded);
        return;
      }
      if (web) await asyncStorage.removeItem(SESSION_KEY);
      else await secureStore.deleteItemAsync(SESSION_KEY);
    }
  };
}
module.exports = { guestAfterLogout, createRememberedLogin, createSessionStore, SESSION_KEY };
