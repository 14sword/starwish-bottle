/**
 * 星愿瓶 — API 客户端
 * 统一 fetch 封装 + 错误处理 + Token 管理 + 离线降级
 */
const API = {
    _token: null,
    _refreshToken: null,
    _refreshPromise: null,
    base: '',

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

        const controller = new AbortController();
        const timeout = setTimeout(function () { controller.abort(); }, 30000);
        var reqOptions = { ...options, headers, signal: controller.signal };

        try {
            const res = await fetch(url, reqOptions);
            clearTimeout(timeout);

            if (res.status === 401 && this._refreshToken) {
                if (!this._refreshPromise) {
                    this._refreshPromise = this._refreshAccessToken();
                }
                try {
                    const ok = await this._refreshPromise;
                    if (ok) {
                        headers['Authorization'] = `Bearer ${this._token}`;
                        const retryController = new AbortController();
                        return fetch(url, { ...options, headers, signal: retryController.signal });
                    }
                } finally {
                    this._refreshPromise = null;
                }
            } else if (res.status === 401 && !this._refreshToken && typeof UserSystem !== 'undefined' && UserSystem.isLoggedIn()) {
                // No refresh token but user is logged in — try token recovery
                var recovered = await UserSystem.recoverTokens().catch(function() { return false; });
                if (recovered && this._token) {
                    headers['Authorization'] = `Bearer ${this._token}`;
                    const retryController2 = new AbortController();
                    return fetch(url, { ...options, headers, signal: retryController2.signal });
                }
            }

            return res;
        } catch (e) {
            clearTimeout(timeout);
            var errMsg = e.name === 'AbortError'
                ? ((typeof I18n !== 'undefined' && I18n.t('error.timeout')) || '请求超时')
                : ((typeof I18n !== 'undefined' && I18n.t('error.offline')) || '网络离线');
            var errStatus = e.name === 'AbortError' ? 408 : 503;
            var errBody = { error: errMsg };
            return {
                ok: false, status: errStatus, statusText: errMsg,
                headers: new Headers({ 'content-type': 'application/json' }),
                json: async function () { return errBody; },
                text: async function () { return JSON.stringify(errBody); },
                clone: function () { return this; }
            };
        }
    },

    get(url) { return this.request(url); },
    post(url, body) { return this.request(url, { method: 'POST', body: JSON.stringify(body) }); },
    put(url, body) { return this.request(url, { method: 'PUT', body: JSON.stringify(body) }); },
    del(url) { return this.request(url, { method: 'DELETE' }); }
};

API.init();