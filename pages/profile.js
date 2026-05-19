/**
 * pages/profile.js — Profile, settings, change password
 */
function initProfile() {
    $('#btn-back-profile').addEventListener('click', function() { go('home'); });

    $('#btn-switch-user').addEventListener('click', function() {
        var users = UserSystem.getUserList();
        if (users.length <= 1) {
            showToast(I18n.t('toast.only_one'), '');
            return;
        }
        var current = UserSystem.getUser();
        var list = $('#modal-user-list');
        list.innerHTML = '';
        users.forEach(function(u) {
            var btn = document.createElement('button');
            btn.className = 'modal-user-item' + (u.id === current.id ? ' active' : '');
            btn.innerHTML = '<span class="modal-user-avatar" style="background:' + u.avatar + '">' + u.nickname.charAt(0).toUpperCase() + '</span>' +
                '<span class="modal-user-name">' + escapeHtml(u.nickname) + (u.id === current.id ? ' <small>' + I18n.t('profile.current') + '</small>' : '') + '</span>';
            if (u.id !== current.id) {
                btn.addEventListener('click', function() {
                    UserSystem.switchUser(u.id);
                    var uid = getCurrentUserId();
                    MoodTracker.setStorageKey('starwish_' + uid + '_moods');
                    UserSystem.setCloudKey('starwish_' + uid + '_cloud');
                    haptic('tap');
                    closeModal('modal-switch-user');
                    renderProfile();
                    showToast(I18n.t('toast.switched', {name: u.nickname}), 'success');
                });
            }
            list.appendChild(btn);
        });
        openModal('modal-switch-user');
    });

    $('#btn-modal-cancel').addEventListener('click', function() { closeModal('modal-switch-user'); });

    $('#btn-sync-cloud').addEventListener('click', function() {
        var data = UserSystem.exportData();
        if (!data) { showToast(I18n.t('toast.not_logged_in'), 'error'); return; }
        var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'starwish-backup-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        URL.revokeObjectURL(url);
        haptic('save');
        showToast(I18n.t('toast.backup_exported'), 'success');
        var btn = $('#btn-sync-cloud');
        btn.querySelector('span').textContent = I18n.t('misc.exported');
        setTimeout(function() { btn.querySelector('span').textContent = I18n.t('misc.export_backup'); }, 2000);
    });

    $('#btn-goto-safety').addEventListener('click', function() { go('safety'); });
    $('#btn-goto-privacy').addEventListener('click', function() { go('privacy'); });

    $('#btn-subscribe').addEventListener('click', function() { go('subscribe'); updatePlanCards(); });
    $('#btn-back-subscribe').addEventListener('click', function() { go('profile'); });
    $('#btn-buy-plus').addEventListener('click', function() { handleCheckout('plus'); });

    $('#btn-feedback').addEventListener('click', async function() {
        var msg = await showPrompt(I18n.t('modal.feedback_prompt'), { placeholder: I18n.t('modal.feedback_prompt') });
        if (!msg || msg.trim().length < 2) return;
        API.post('/api/feedback', { type: 'user', message: msg.trim(), page: state.page }).then(function() {
            showToast(I18n.t('toast.feedback_thanks'), 'success');
        }).catch(function() {
            showToast(I18n.t('toast.feedback_fail'), 'error');
        });
    });

    $('#btn-change-password').addEventListener('click', function() {
        openModal('modal-change-password');
        $('#pw-current').value = '';
        $('#pw-new').value = '';
        $('#pw-confirm').value = '';
        setTimeout(function() { $('#pw-current').focus(); }, 100);
    });

    $('#btn-pw-cancel').addEventListener('click', function() {
        closeModal('modal-change-password');
    });

    $('#btn-pw-confirm').addEventListener('click', async function() {
        var current = $('#pw-current').value;
        var newPw = $('#pw-new').value;
        var confirm = $('#pw-confirm').value;

        if (!current) { showToast(I18n.t('profile.pw_error_current'), 'error'); return; }
        if (!newPw || newPw.length < 3) { showToast(I18n.t('profile.pw_error_short'), 'error'); return; }
        if (newPw !== confirm) { showToast(I18n.t('profile.pw_error_mismatch'), 'error'); return; }

        var res = await API.put('/api/user/password', { currentPassword: current, newPassword: newPw });
        if (res.ok) {
            var hashed = await new Promise(function(resolve) {
                if (typeof crypto !== 'undefined' && crypto.subtle) {
                    crypto.subtle.digest('SHA-256', new TextEncoder().encode(newPw))
                        .then(function(buf) {
                            resolve(Array.from(new Uint8Array(buf)).map(function(b) { return b.toString(16).padStart(2, '0'); }).join(''));
                        });
                } else {
                    var h1 = 5381, h2 = 2166136261;
                    for (var i = 0; i < newPw.length; i++) {
                        var c = newPw.charCodeAt(i);
                        h1 = ((h1 << 5) + h1 + c) | 0;
                        h2 = (h2 ^ c) | 0;
                        h2 = (h2 + (h2 << 1)) | 0;
                    }
                    resolve(((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')));
                }
            });
            UserSystem.changePassword(hashed);
            closeModal('modal-change-password');
            showToast(I18n.t('profile.pw_success'), 'success');
        } else if (res.status === 401) {
            showToast(I18n.t('toast.not_logged_in'), 'error');
            closeModal('modal-change-password');
            go('login');
        } else {
            var data = await res.json().catch(function() { return {}; });
            var msg = data.error === '当前密码错误' ? I18n.t('profile.pw_error_current') : I18n.t('profile.pw_error_server');
            showToast(msg, 'error');
        }
    });

    $('#btn-logout').addEventListener('click', async function() {
        var yes = await showConfirm(I18n.t('modal.confirm_logout'), { confirmText: I18n.t('modal.confirm_logout') });
        if (yes) {
            clearAllIntervals();
            UserSystem.logout();
            haptic('tap');
            updateProfileNav();
            trackedInterval(updateGreeting, 60000);
            trackedInterval(updateOceanCycle, 300000);
            if (['profile', 'mood', 'letterbox', 'drift'].indexOf(state.page) !== -1) {
                go('home');
            }
        }
    });

    $('#btn-delete-account').addEventListener('click', function() {
        openModal('modal-delete-account');
    });
    $('#btn-modal-delete-cancel').addEventListener('click', function() { closeModal('modal-delete-account'); });
    $('#btn-modal-delete-confirm').addEventListener('click', async function() {
        await UserSystem.deleteAccount();
        closeModal('modal-delete-account');
        haptic('tap');
        showToast(I18n.t('toast.account_deleted'), 'success');
        clearAllIntervals();
        trackedInterval(updateGreeting, 60000);
        trackedInterval(updateOceanCycle, 300000);
        go('login');
    });
}

var _modal = { prevFocus: null, trapHandler: null };

function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    _modal.prevFocus = document.activeElement;
    el.classList.add('show');
    var firstBtn = el.querySelector('button, [tabindex]');
    if (firstBtn) firstBtn.focus();

    _modal.trapHandler = function(e) {
        if (e.key === 'Tab') {
            var focusable = el.querySelectorAll('button:not([disabled]), [tabindex]:not([tabindex="-1"])');
            if (focusable.length === 0) return;
            var first = focusable[0];
            var last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault(); last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault(); first.focus();
            }
        }
        if (e.key === 'Escape') { e.stopPropagation(); closeModal(id); }
    };
    el.addEventListener('keydown', _modal.trapHandler);
}

function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('show');
    if (_modal.trapHandler) { el.removeEventListener('keydown', _modal.trapHandler); _modal.trapHandler = null; }
    if (_modal.prevFocus && _modal.prevFocus.focus) { _modal.prevFocus.focus(); _modal.prevFocus = null; }
}

async function loadProfileFromServer() {
    try {
        var res = await API.get('/api/user/profile');
        if (res.ok) {
            var data = await res.json();
            return data;
        }
    } catch (e) { /* offline */ }
    return null;
}

async function refreshDriftQuota() {
    try {
        var res = await API.get('/api/user/quota');
        if (res.ok) {
            var data = await res.json();
            if (data.drifts && data.drifts.limit && typeof setDriftLimit === 'function') {
                setDriftLimit(data.drifts.limit >= 999999 ? -1 : data.drifts.limit);
            }
        }
    } catch (e) { /* offline */ }
}

async function syncPlanFromServer() {
    var user = UserSystem.getUser();
    if (!user) return;
    var serverProfile = await loadProfileFromServer();
    if (serverProfile && serverProfile.plan) {
        if (user.plan !== serverProfile.plan) {
            if (user.plan === 'plus' && serverProfile.plan === 'free') {
                try { await API.put('/api/user/profile', { plan: 'plus' }); } catch (e) {}
            } else {
                user.plan = serverProfile.plan;
                localStorage.setItem('starwish_user', JSON.stringify(user));
            }
        }
    } else if (!serverProfile && user.plan === 'plus') {
        try { await API.put('/api/user/profile', { plan: 'plus' }); } catch (e) {}
    }
}

async function updateProfileOnServer(nickname) {
    try {
        var res = await API.put('/api/user/profile', { nickname: nickname });
        if (res.ok) return true;
        if (res.status === 409) { showToast(I18n.t('toast.nickname_taken'), 'error'); return false; }
    } catch (e) { /* offline */ }
    return false;
}

async function renderProfile() {
    var user = UserSystem.getUser();
    if (!user) return;

    var serverProfile = await loadProfileFromServer();
    if (serverProfile) {
        user.nickname = serverProfile.nickname || user.nickname;
        user.avatar = serverProfile.avatar || user.avatar;
        if (serverProfile.plan) user.plan = serverProfile.plan;
        localStorage.setItem('starwish_user', JSON.stringify(user));
    }

    var letters = getLetters();
    var moodStats = MoodTracker.getMoodStats();
    var streak = MoodTracker.getStreak();
    var totalMoods = Object.values(moodStats).reduce(function(a, b) { return a + b; }, 0);

    var avatar = $('#profile-avatar');
    avatar.style.background = user.avatar;
    avatar.textContent = user.nickname.charAt(0).toUpperCase();

    var isPlus = user.plan === 'plus';
    avatar.classList.toggle('plus-avatar', isPlus);
    var existingCrown = avatar.querySelector('.avatar-crown');
    if (existingCrown) existingCrown.remove();
    if (isPlus) {
        var crown = document.createElement('span');
        crown.className = 'avatar-crown';
        crown.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M2 20h20L19 8l-5 4-2-6-2 6-5-4-3 12z" fill="#fbbf24" stroke="#f59e0b" stroke-width="1.5"/><circle cx="12" cy="4" r="2" fill="#fbbf24"/></svg>';
        avatar.appendChild(crown);
    }

    var existingTag = $('#profile-plan-tag');
    if (existingTag) existingTag.remove();
    var nameEl = $('#profile-name');
    nameEl.textContent = user.nickname;
    var planTag = document.createElement('span');
    planTag.id = 'profile-plan-tag';
    planTag.className = 'plan-tag ' + (isPlus ? 'plus' : 'free');
    planTag.textContent = isPlus ? I18n.t('plus.badge') : I18n.t('plus.free');
    nameEl.appendChild(planTag);

    var subBtn = $('#btn-subscribe');
    if (subBtn) {
        if (isPlus) {
            subBtn.classList.add('btn-subscribe-current');
            subBtn.querySelector('span').textContent = I18n.t('plus.current');
        } else {
            subBtn.classList.remove('btn-subscribe-current');
            subBtn.querySelector('span').textContent = I18n.t('profile.btn_subscribe');
        }
    }
    $('#profile-id').textContent = 'ID: ' + user.id;
    $('#stat-letters').textContent = letters.length;
    $('#stat-days').textContent = streak;

    var statCards = $$('.stat-card');
    statCards.forEach(function(card) {
        card.classList.toggle('plus-stat', isPlus);
    });

    nameEl.style.cursor = 'pointer';
    nameEl.onclick = async function() {
        var newName = await showPrompt(I18n.t('profile.edit_nickname'), { default: user.nickname, placeholder: I18n.t('profile.edit_nickname') });
        if (newName && newName.trim() && newName.trim() !== user.nickname) {
            updateProfileOnServer(newName.trim()).then(function(ok) {
                if (ok) {
                    user.nickname = newName.trim();
                    UserSystem.getUser && localStorage.setItem('starwish_user', JSON.stringify(user));
                    renderProfile();
                }
            });
        }
    };
}

function updateProfileNav() {
    var navProfile = $('#nav-profile');
    if (UserSystem.isLoggedIn()) {
        navProfile.style.display = '';
        var user = UserSystem.getUser();
        var isPlus = user && user.plan === 'plus';
        navProfile.style.position = 'relative';
        var dot = navProfile.querySelector('.nav-plus-dot');
        if (dot) dot.remove();
        if (isPlus) {
            var dotEl = document.createElement('span');
            dotEl.className = 'nav-plus-dot';
            navProfile.appendChild(dotEl);
        }
    } else {
        navProfile.style.display = 'none';
    }
}
