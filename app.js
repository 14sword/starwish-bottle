/**
 * 星愿瓶 — 深夜情绪出口
 * v4.5.0: Modular architecture — 15+ modules loaded via script tags
 */

// ═══════════════════════════════════════════
// Events
// ═══════════════════════════════════════════
function initEvents() {
    // Home CTA
    $('#btn-pour').addEventListener('click', function() {
        if (!UserSystem.isLoggedIn()) {
            go('login');
            return;
        }
        state.inputText = '';
        state.mood = null;
        go('pour');
        API.get('/api/user/quota').then(function(res) {
            if (res.ok) res.json().then(function(data) {
                var el = $('#pour-quota');
                if (el && data.letters) {
                    el.textContent = data.letters.limit >= 999999 ? I18n.t('plus.letter_unlimited') : I18n.t('pour.quota', {remaining: data.letters.remaining, limit: data.letters.limit}) || '';
                }
            });
        }).catch(function() {});
    });

    // Pour back
    $('#btn-back-pour').addEventListener('click', function() { go('home'); });

    // Bottom nav
    $$('.nav-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var page = btn.dataset.page;
            if (!UserSystem.isLoggedIn() && page !== 'home') {
                go('login');
                return;
            }
            if (page === 'drift') {
                refreshDriftQuota();
                go('drift');
            }
            else if (page === 'letterbox') {
                renderLetterbox();
                go('letterbox');
            }
            else if (page === 'mood') {
                renderMoodPage();
                go('mood');
            }
            else if (page === 'profile') {
                renderProfile();
                go('profile');
            }
            else go('home');
        });
    });

    // Sound toggle
    $('#sound-btn').addEventListener('click', function() {
        if (!window.audioEngine) return;
        if (!state.soundOn) {
            window.audioEngine.start(state.mood || 'reassure');
            state.soundOn = true;
            startBottleBreathing();
        } else {
            window.audioEngine.stop();
            state.soundOn = false;
            stopBottleBreathing();
        }
        $('#sound-btn').classList.toggle('active', state.soundOn);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            if (state.page === 'pour') go('home');
            else if (state.page === 'letter') {
                var replySec = $('#reply-section');
                if (replySec && !replySec.classList.contains('reply-hidden')) {
                    replySec.classList.add('reply-hidden');
                } else {
                    go('home');
                }
            }
            else if (state.page === 'letterbox' || state.page === 'profile' || state.page === 'mood' || state.page === 'safety' || state.page === 'privacy') go('home');
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            if (state.page === 'pour' && !$('#btn-submit-pour').disabled && !document.activeElement.classList.contains('mood-chip')) {
                $('#btn-submit-pour').click();
            }
        }
    });

    // Safety & Privacy back buttons
    $('#btn-back-safety').addEventListener('click', function() { go('profile'); });
    $('#btn-back-privacy').addEventListener('click', function() { go('profile'); });
    $('#btn-back-mood').addEventListener('click', function() { go('home'); });
    $('#btn-mood-export').addEventListener('click', exportMoodData);

    // 3AM Easter egg
    checkEasterEgg();

    // Micro-interaction hover sounds
    var _lastHoverTime = 0;
    document.addEventListener('mouseover', function(e) {
        var btn = e.target.closest('button, .nav-btn, .example-chip, .mood-chip, .cal-day.active, .profile-action-btn, .letter-action-btn, .lang-picker-item');
        if (!btn) return;
        var now = Date.now();
        if (now - _lastHoverTime < 80) return;
        _lastHoverTime = now;
        if (state.soundOn && window.audioEngine) window.audioEngine.playHover();
    });
}

function checkEasterEgg() {
    var h = new Date().getHours();
    var m = new Date().getMinutes();
    if (h === 3 && m < 5) {
        document.body.classList.add('easter-egg-nightowl');
        var existing = document.querySelector('.easter-egg-nightowl-badge');
        if (!existing) {
            var badge = document.createElement('div');
            badge.className = 'easter-egg-nightowl-badge';
            badge.style.cssText = 'position:fixed;top:60px;right:16px;background:rgba(255,215,0,0.15);border:1px solid rgba(255,215,0,0.3);border-radius:20px;padding:6px 14px;font-size:0.75rem;color:rgba(255,215,0,0.8);z-index:50;animation:fadeUp 0.5s ease both;font-family:var(--font-body);';
            badge.textContent = I18n.t('profile.badge_nightowl');
            document.body.appendChild(badge);
        }
        setTimeout(function() {
            document.body.classList.remove('easter-egg-nightowl');
            var b = document.querySelector('.easter-egg-nightowl-badge');
            if (b) b.remove();
        }, 5 * 60 * 1000);
    } else {
        document.body.classList.remove('easter-egg-nightowl');
        var b = document.querySelector('.easter-egg-nightowl-badge');
        if (b) b.remove();
    }
}

// ═══════════════════════════════════════════
// Push Notifications
// ═══════════════════════════════════════════
async function subscribePush() {
    try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
        var vapidKey = CONFIG && CONFIG.VAPID_PUBLIC_KEY;
        if (!vapidKey) return;
        var reg = await navigator.serviceWorker.ready;
        var sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey)
        });
        API.post('/api/notifications/subscribe', sub.toJSON());
    } catch (e) { /* user denied or unsupported */ }
}

function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - base64String.length % 4) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
}

// ═══════════════════════════════════════════
// Init
// ═══════════════════════════════════════════
async function init() {
    try {
        var cfgRes = await fetch('/api/config');
        if (cfgRes.ok) {
            var cfg = await cfgRes.json();
            if (cfg.vapidPublicKey) CONFIG.VAPID_PUBLIC_KEY = cfg.vapidPublicKey;
        }
    } catch (e) { /* offline or no server */ }

    updateGreeting();
    trackedInterval(updateGreeting, 60000);
    trackedInterval(updateOceanCycle, 300000);
    setLastVisit();

    var inits = [initBottle, initPour, initWait, initLetter, initDrift, initLetterbox, initLogin, initOnboard, initProfile];
    inits.forEach(function(fn) {
        try { fn(); } catch (e) { /* init error */ }
    });

    try { initEvents(); } catch (e) { /* init error */ }

    if (window.visualViewport) {
        var _scrollY = 0;
        window.visualViewport.addEventListener('resize', function() {
            var keyboardOpen = window.visualViewport.height < window.innerHeight * 0.75;
            if (keyboardOpen) {
                _scrollY = window.scrollY;
                document.body.classList.add('keyboard-open');
            } else if (_scrollY > 0) {
                window.scrollTo({ top: _scrollY });
                _scrollY = 0;
                document.body.classList.remove('keyboard-open');
            } else {
                document.body.classList.remove('keyboard-open');
            }
        });
    }

    var uid = getCurrentUserId();
    MoodTracker.setStorageKey('starwish_' + uid + '_moods');
    UserSystem.setCloudKey('starwish_' + uid + '_cloud');

    if (!UserSystem.isLoggedIn()) {
        await UserSystem.autoLogin();
        uid = getCurrentUserId();
        MoodTracker.setStorageKey('starwish_' + uid + '_moods');
        UserSystem.setCloudKey('starwish_' + uid + '_cloud');
    }

    if (UserSystem.isLoggedIn() && API._token) {
        try {
            var profileRes = await API.get('/api/user/profile');
            if (!profileRes.ok) {
                API.clearTokens();
            }
        } catch (e) { /* offline — keep local state */ }
    }

    syncPlanFromServer().then(function() { refreshDriftQuota(); });

    if (!isOnboarded()) {
        var hasAppData = localStorage.getItem('starwish_lang') ||
                         localStorage.getItem('starwish_user') ||
                         localStorage.getItem('starwish_page') ||
                         localStorage.getItem('starwish_sound') ||
                         localStorage.getItem('starwish_theme');
        if (hasAppData) {
            localStorage.setItem('starwish_onboarded', '1');
        }
    }

    if (!UserSystem.isLoggedIn()) {
        if (!isOnboarded()) {
            var onboardEl = $('#page-onboard');
            if (onboardEl) {
                onboardEl.classList.add('active');
                onboardEl.style.animation = 'pageIn 0.6s var(--ease) both';
            }
            state.page = 'onboard';
        } else {
            go('login');
        }
    } else {
        go('home');
    }
    updateProfileNav();

    var offlineBar = document.createElement('div');
    offlineBar.id = 'offline-bar';
    offlineBar.textContent = I18n.t('error.offline_bar');
    offlineBar.style.cssText = 'display:none;position:fixed;top:0;left:0;right:0;z-index:9999;padding:8px;text-align:center;font-size:0.75rem;background:rgba(255,100,100,0.15);color:rgba(255,150,150,0.8);border-bottom:1px solid rgba(255,100,100,0.1);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
    document.body.appendChild(offlineBar);

    window.addEventListener('offline', function() {
        offlineBar.style.display = '';
        showToast(I18n.t('toast.offline'), '');
    });
    window.addEventListener('online', function() {
        offlineBar.style.display = 'none';
        showToast(I18n.t('toast.online'), 'success');
        if (UserSystem.isLoggedIn()) {
            MoodTracker.syncFromServer();
            loadLettersFromServer().then(function(letters) {
                if (letters) saveLettersLocal(letters);
            });
        }
    });

    try {
        var savedPage = sessionStorage.getItem('starwish_page');
        var validPages = ['home', 'drift', 'mood', 'letterbox', 'profile'];
        if (savedPage && validPages.indexOf(savedPage) !== -1 && savedPage !== state.page && UserSystem.isLoggedIn()) {
            go(savedPage);
        }
    } catch (e) {}

    if ('Notification' in window && 'serviceWorker' in navigator && UserSystem.isLoggedIn()) {
        if (Notification.permission === 'default') {
            // Don't auto-request
        } else if (Notification.permission === 'granted') {
            subscribePush();
        }
    }
}

document.addEventListener('DOMContentLoaded', init);

// Global error handler
window.onerror = function(msg, url, line, col, err) {
    console.error('[Global]', msg, url, line);
    if (typeof showToast === 'function') showToast(I18n.t('toast.error_refresh'), 'error');
};
window.addEventListener('unhandledrejection', function(e) {
    console.error('[Unhandled]', e.reason);
    if (typeof showToast === 'function') showToast(I18n.t('toast.error_retry'), 'error');
});

// localStorage quota warning
if (navigator.storage && navigator.storage.estimate) {
    navigator.storage.estimate().then(function(est) {
        var used = est.usage || 0;
        var quota = est.quota || 0;
        if (quota > 0 && used / quota > 0.8) {
            console.warn('[Storage] 使用率已超过 80%:', (used / 1024 / 1024).toFixed(1) + 'MB / ' + (quota / 1024 / 1024).toFixed(0) + 'MB');
            if (typeof showToast === 'function') showToast(I18n.t('toast.quota_warning'), '');
        }
    }).catch(function() {});
}
