/**
 * 星愿瓶 — API 客户端
 * 统一 fetch 封装 + 错误处理 + Token 管理 + 离线降级
 */
const API = {
    _token: null,
    _refreshToken: null,
    _refreshPromise: null,

    // API base URL: same origin on localhost, port 3000 on production
    base: (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1')
        ? (location.protocol === 'https:' ? 'https://' : 'http://') + location.hostname + ':3000'
        : '',

    init() {
        this._token = localStorage.getItem('starwish_token');
        this._refreshToken = localStorage.getItem('starwish_refresh');
    },

    setTokens(access, refresh) {
        this._token = access;
        this._refreshToken = refresh;
        if (access) localStorage.setItem('starwish_token', access);
        else localStorage.removeItem('starwish_token');
        if (refresh) localStorage.setItem('starwish_refresh', refresh);
        else localStorage.removeItem('starwish_refresh');
    },

    clearTokens() {
        this.setTokens(null, null);
    },

    async _refreshAccessToken() {
        if (!this._refreshToken) return false;
        try {
            const res = await fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refreshToken: this._refreshToken })
            });
            if (!res.ok) { this.clearTokens(); return false; }
            const data = await res.json();
            this.setTokens(data.accessToken, data.refreshToken || this._refreshToken);
            return true;
        } catch {
            return false;
        }
    },

    async request(url, options = {}) {
        const headers = { 'Content-Type': 'application/json', ...options.headers };
        if (this._token) headers['Authorization'] = `Bearer ${this._token}`;

        try {
            const res = await fetch(url, { ...options, headers });

            // Token expired → try refresh once
            if (res.status === 401 && this._refreshToken) {
                if (!this._refreshPromise) {
                    this._refreshPromise = this._refreshAccessToken();
                }
                const ok = await this._refreshPromise;
                this._refreshPromise = null;
                if (ok) {
                    headers['Authorization'] = `Bearer ${this._token}`;
                    return fetch(url, { ...options, headers });
                }
            }

            return res;
        } catch (e) {
            // Offline: return fake 503 so caller can degrade
            return { ok: false, status: 503, json: async () => ({ error: '网络离线' }) };
        }
    },

    get(url) { return this.request(url); },
    post(url, body) { return this.request(url, { method: 'POST', body: JSON.stringify(body) }); },
    put(url, body) { return this.request(url, { method: 'PUT', body: JSON.stringify(body) }); },
    del(url) { return this.request(url, { method: 'DELETE' }); }
};

API.init();
