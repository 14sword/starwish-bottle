/**
 * 星愿瓶 — 用户系统模块
 * 多用户存储，支持注册、登录、切换
 * 后端 API 优先，localStorage 作为离线降级
 */
const UserSystem = (function() {
    const USERS_KEY = 'starwish_users';
    const USER_KEY = 'starwish_user';
    const LAST_USER_KEY = 'starwish_last_user';
    var cloudKey = 'starwish_cloud';

    function setCloudKey(key) { cloudKey = key; }

    function hashPassword(pw) {
        // SubtleCrypto SHA-256 — browser-native, not reversible
        // Falls back to basic hash for very old browsers
        if (typeof crypto !== 'undefined' && crypto.subtle) {
            return crypto.subtle.digest('SHA-256', new TextEncoder().encode(pw))
                .then(function(buf) {
                    return Array.from(new Uint8Array(buf)).map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
                });
        }
        // Fallback: DJB2 + FNV-1a hybrid (non-crypto, but better than XOR)
        var h1 = 5381, h2 = 2166136261;
        for (var i = 0; i < pw.length; i++) {
            var c = pw.charCodeAt(i);
            h1 = ((h1 << 5) + h1 + c) | 0;
            h2 = (h2 ^ c) | 0;
            h2 = (h2 + (h2 << 1)) | 0;
        }
        return Promise.resolve(((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')));
    }

    // ── Users Registry (localStorage) ──
    function getAllUsers() {
        try { return JSON.parse(localStorage.getItem(USERS_KEY) || '{}'); }
        catch (e) { return {}; }
    }

    function saveAllUsers(users) {
        localStorage.setItem(USERS_KEY, JSON.stringify(users));
    }

    function sanitizeNickname(name) {
        if (typeof name !== 'string') return '';
        return name.replace(/&/g, '&amp;').replace(/<[^>]*>/g, '').trim().slice(0, 20);
    }

    // ── Current User ──
    function getUser() {
        try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); }
        catch (e) { return null; }
    }

    function saveUser(user) {
        localStorage.setItem(USER_KEY, JSON.stringify(user));
        localStorage.setItem(LAST_USER_KEY, user.id);
        // Also persist to users registry so autoLogin can find this user
        if (user.id) {
            var all = getAllUsers();
            all[user.id] = user;
            saveAllUsers(all);
        }
    }

    // ── Avatar Generation ──
    function generateAvatar(name) {
        var hue = 0;
        for (var i = 0; i < name.length; i++) {
            hue = ((hue << 5) - hue + name.charCodeAt(i)) | 0;
        }
        hue = Math.abs(hue) % 360;
        return 'hsl(' + hue + ', 50%, 60%)';
    }

    // ── Local signup (offline fallback) ──
    function localSignup(nickname, hashedPw) {
        var all = getAllUsers();
        if (Object.keys(all).length >= 5) return null;
        var ids = Object.keys(all);
        for (var i = 0; i < ids.length; i++) {
            if (all[ids[i]].nickname === nickname) return all[ids[i]];
        }
        var user = {
            id: 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
            nickname: nickname,
            pwHash: hashedPw || '',
            avatar: generateAvatar(nickname),
            plan: 'free',
            createdAt: new Date().toISOString()
        };
        all[user.id] = user;
        saveAllUsers(all);
        saveUser(user);
        return user;
    }

    // ── Signup: API first, localStorage fallback ──
    async function signup(nickname, password) {
        nickname = sanitizeNickname(nickname);
        if (!nickname) return null;
        if (!password) return null;
        var hashed = await hashPassword(password);

        try {
            var res = await API.post('/api/auth/signup', { nickname: nickname, password: password });
            if (res.ok) {
                var data = await res.json();
                if (data.accessToken) {
                    API.setTokens(data.accessToken, data.refreshToken);
                    var srvUser = data.user || {};
                    var user = { id: srvUser.id || data.userId || data._id, nickname: srvUser.nickname || nickname, avatar: srvUser.avatar || generateAvatar(nickname), plan: srvUser.plan || 'free', createdAt: srvUser.createdAt || data.createdAt || new Date().toISOString() };
                    saveUser(user);
                    return user;
                }
            }
            // API failed — fallback to local
        } catch (e) { /* offline */ }

        return localSignup(nickname, hashed);
    }

    // ── Login: API first, localStorage fallback ──
    async function login(nickname, password) {
        nickname = sanitizeNickname(nickname);
        if (!nickname) return null;
        if (!password) return null;
        var hashed = await hashPassword(password);

        try {
            var res = await API.post('/api/auth/login', { nickname: nickname, password: password });
            if (res.ok) {
                var data = await res.json();
                if (data.accessToken) {
                    // Clear old tokens only after successful server login
                    API.clearTokens();
                    API.setTokens(data.accessToken, data.refreshToken);
                    var srvUser = data.user || {};
                    var user = { id: srvUser.id || data.userId || data._id, nickname: srvUser.nickname || nickname, avatar: srvUser.avatar || generateAvatar(nickname), plan: srvUser.plan || 'free', createdAt: srvUser.createdAt || data.createdAt || new Date().toISOString() };
                    saveUser(user);
                    return user;
                }
            }
        } catch (e) { /* offline */ }

        // Fallback: check local registry
        var all = getAllUsers();
        var ids = Object.keys(all);
        for (var i = 0; i < ids.length; i++) {
            var u = all[ids[i]];
            if (u.nickname === nickname && u.pwHash === hashed) {
                saveUser(u);
                return u;
            }
        }
        return localSignup(nickname, hashed);
    }

    function switchUser(userId) {
        var all = getAllUsers();
        if (all[userId]) {
            API.clearTokens();
            saveUser(all[userId]);
            return all[userId];
        }
        return null;
    }

    function changePassword(newHash) {
        var user = getUser();
        if (!user) return;
        user.pwHash = newHash;
        saveUser(user);
        var all = getAllUsers();
        if (all[user.id]) {
            all[user.id].pwHash = newHash;
            saveAllUsers(all);
        }
    }

    function logout() {
        localStorage.removeItem(USER_KEY);
        localStorage.removeItem(LAST_USER_KEY);
        API.clearTokens();
    }

    function isLoggedIn() {
        return !!getUser() || !!API._token;
    }

    async function autoLogin() {
        // Try refresh token first
        if (API._refreshToken) {
            try {
                var ok = await API._refreshAccessToken();
                if (ok) {
                    var lastId = localStorage.getItem(LAST_USER_KEY);
                    if (lastId) {
                        var all = getAllUsers();
                        if (all[lastId]) { saveUser(all[lastId]); return all[lastId]; }
                    }
                    // Token refreshed but no local user — fetch real profile from server
                    try {
                        var profileRes = await API.get('/api/user/profile');
                        if (profileRes.ok) {
                            var profileData = await profileRes.json();
                            var user = { id: profileData.id || profileData._id, nickname: profileData.nickname || '用户', avatar: profileData.avatar || generateAvatar(profileData.nickname || '用户'), plan: profileData.plan || 'free', createdAt: profileData.createdAt || new Date().toISOString() };
                            saveUser(user);
                            return user;
                        }
                    } catch (e) { /* profile fetch failed */ }
                    return null;
                }
            } catch (e) { /* refresh failed */ }
        }
        // Fallback: local auto-login
        var lastId = localStorage.getItem(LAST_USER_KEY);
        if (lastId) {
            var all = getAllUsers();
            if (all[lastId]) {
                saveUser(all[lastId]);
                return all[lastId];
            }
        }
        return null;
    }

    // Try to recover API tokens when server becomes available
    // Called after offline login when server is back
    async function recoverTokens() {
        if (API._token) return true; // Already have a token
        if (API._refreshToken) {
            var ok = await API._refreshAccessToken();
            if (ok) return true;
        }
        // No tokens — try re-login with stored credentials
        var user = getUser();
        if (!user || !user.pwHash) return false;
        // We can't re-login without the plaintext password
        // Signal the caller to prompt re-login
        return false;
    }

    // Try to register local user on server (for offline-created accounts)
    async function tryServerRegister(nickname, password) {
        if (API._token) return true; // Already have a token
        try {
            var res = await API.post('/api/auth/signup', { nickname: nickname, password: password });
            if (res.ok) {
                var data = await res.json();
                if (data.accessToken) {
                    API.setTokens(data.accessToken, data.refreshToken);
                    var srvUser = data.user || {};
                    var user = getUser();
                    if (user) {
                        user.id = srvUser.id || data.userId || data._id;
                        saveUser(user);
                        // Update users registry with new server ID
                        var all = getAllUsers();
                        delete all[user.id];
                        all[user.id] = user;
                        saveAllUsers(all);
                    }
                    return true;
                }
            }
        } catch (e) { /* offline */ }
        return false;
    }

    function getUserList() {
        var all = getAllUsers();
        return Object.values(all);
    }

    // ── Cloud Sync ──
    function getCloudLetters() {
        try { return JSON.parse(localStorage.getItem(cloudKey) || '[]'); }
        catch (e) { return []; }
    }

    function syncToCloud(localLetters) {
        var cloud = getCloudLetters();
        var existingKeys = new Set(cloud.map(function(l) {
            return (l.input || '').slice(0, 100) + '|' + (l.date || '');
        }));
        localLetters.forEach(function(l) {
            var key = (l.input || '').slice(0, 100) + '|' + (l.date || '');
            if (!existingKeys.has(key)) {
                cloud.push(l);
                existingKeys.add(key);
            }
        });
        cloud.sort(function(a, b) { return new Date(b.date) - new Date(a.date); });
        if (cloud.length > 100) cloud = cloud.slice(0, 100);
        try {
            localStorage.setItem(cloudKey, JSON.stringify(cloud));
        } catch (e) {
            console.warn('[UserSystem] syncToCloud storage error:', e.name);
        }
        return cloud;
    }

    function getStats() {
        var user = getUser();
        var letters = getCloudLetters();
        return {
            user: user,
            totalLetters: letters.length,
            totalDays: calculateActiveDays(letters)
        };
    }

    function calculateActiveDays(letters) {
        var days = new Set();
        letters.forEach(function(l) {
            var d = new Date(l.date);
            var m = d.getMonth() + 1;
            var day = d.getDate();
            days.add(d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day));
        });
        return days.size;
    }

    async function deleteAccount() {
        var user = getUser();
        if (!user) return;
        // Try API first
        try {
            await API.del('/api/user/account');
        } catch (e) { /* offline — proceed with local delete */ }
        // Local cleanup
        var all = getAllUsers();
        delete all[user.id];
        saveAllUsers(all);
        var prefix = 'starwish_' + user.id + '_';
        ['letters', 'moods', 'history', 'last_visit', 'drift_submissions', 'drift_saved', 'daily'].forEach(function(k) {
            localStorage.removeItem(prefix + k);
        });
        logout();
    }

    function exportData() {
        var user = getUser();
        if (!user) return null;
        var prefix = 'starwish_' + user.id + '_';
        var moods = [];
        var letters = [];
        try { moods = JSON.parse(localStorage.getItem(prefix + 'moods') || '[]'); } catch (e) {}
        try { letters = JSON.parse(localStorage.getItem(prefix + 'letters') || '[]'); } catch (e) {}
        return {
            user: user,
            letters: letters,
            moods: moods,
            exportDate: new Date().toISOString()
        };
    }

    return {
        getUser: getUser,
        signup: signup,
        login: login,
        switchUser: switchUser,
        logout: logout,
        isLoggedIn: isLoggedIn,
        autoLogin: autoLogin,
        getUserList: getUserList,
        setCloudKey: setCloudKey,
        getCloudLetters: getCloudLetters,
        syncToCloud: syncToCloud,
        getStats: getStats,
        changePassword: changePassword,
        recoverTokens: recoverTokens,
        tryServerRegister: tryServerRegister,
        deleteAccount: deleteAccount,
        exportData: exportData
    };
})();
