/**
 * pages/drift.js — Drift bottles, ocean animation, quota
 */
var _driftInterval = null;
var _driftInitDone = false;
var _driftDailyLimit = 10;

function setDriftLimit(limit) {
    _driftDailyLimit = limit;
    var el = $('#drift-daily-count');
    if (!el) return;
    var dailyWrap = el.closest('.drift-daily');
    if (_driftDailyLimit < 0) {
        el.innerHTML = '<span class="drift-unlimited">' + I18n.t('plus.drift_unlimited') + '</span>';
        if (dailyWrap) dailyWrap.classList.add('drift-daily-plus');
    } else {
        var key = getUserStorageKey('drift_daily');
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch(e) {}
        var count = (saved && saved.date === new Date().toDateString()) ? saved.count : 0;
        var remaining = _driftDailyLimit - count;
        el.textContent = remaining > 0 ? I18n.t('drift.count', {count: remaining}) : I18n.t('drift.count_done');
        if (dailyWrap) dailyWrap.classList.remove('drift-daily-plus');
    }
}

function updateOceanCycle() {
    var ocean = $('#drift-ocean');
    if (!ocean) return;
    var h = new Date().getHours();
    ocean.classList.remove('night', 'dawn', 'day', 'dusk');
    if (h >= 0 && h < 5) ocean.classList.add('night');
    else if (h >= 5 && h < 7) ocean.classList.add('dawn');
    else if (h >= 7 && h < 17) ocean.classList.add('day');
    else if (h >= 17 && h < 20) ocean.classList.add('dusk');
    else ocean.classList.add('night');
    var moon = $('#drift-moon');
    if (moon) moon.style.display = (h >= 18 || h < 6) ? '' : 'none';
}

function initDrift() {
    if (_driftInitDone) return;
    _driftInitDone = true;
    var ocean = $('#drift-ocean');
    updateOceanCycle();

    var starsEl = $('#drift-stars');
    if (starsEl) {
        starsEl.innerHTML = '';
        for (var s = 0; s < 40; s++) {
            var star = document.createElement('div');
            var r = Math.random();
            star.className = 'drift-star' + (r > 0.88 ? ' large' : r > 0.75 ? ' bright' : '');
            star.style.left = Math.random() * 100 + '%';
            star.style.top = Math.random() * 50 + '%';
            star.style.setProperty('--dur', (2 + Math.random() * 5) + 's');
            star.style.setProperty('--delay', (Math.random() * 6) + 's');
            star.style.setProperty('--min-o', (0.1 + Math.random() * 0.2).toFixed(2));
            star.style.setProperty('--max-o', (0.5 + Math.random() * 0.5).toFixed(2));
            starsEl.appendChild(star);
        }
    }

    var ambientEl = $('#drift-ambient');
    if (ambientEl) {
        ambientEl.innerHTML = '';
        var orbColors = [
            'rgba(80,160,240,0.25)', 'rgba(100,200,255,0.2)',
            'rgba(120,220,200,0.2)', 'rgba(150,180,255,0.18)',
            'rgba(80,140,200,0.22)'
        ];
        for (var a = 0; a < 6; a++) {
            var orb = document.createElement('div');
            orb.className = 'drift-ambient-orb';
            var size = 30 + Math.random() * 50;
            orb.style.width = size + 'px';
            orb.style.height = size + 'px';
            orb.style.left = (5 + Math.random() * 85) + '%';
            orb.style.top = (40 + Math.random() * 50) + '%';
            orb.style.setProperty('--orb-color', orbColors[a % orbColors.length]);
            orb.style.setProperty('--orb-dur', (5 + Math.random() * 6) + 's');
            orb.style.setProperty('--orb-delay', (Math.random() * 4) + 's');
            orb.style.setProperty('--orb-min', (0.08 + Math.random() * 0.1).toFixed(2));
            orb.style.setProperty('--orb-max', (0.25 + Math.random() * 0.2).toFixed(2));
            orb.style.setProperty('--ox1', (Math.random() * 20 - 10) + 'px');
            orb.style.setProperty('--oy1', -(5 + Math.random() * 15) + 'px');
            orb.style.setProperty('--ox2', (Math.random() * 15 - 7) + 'px');
            orb.style.setProperty('--oy2', -(10 + Math.random() * 20) + 'px');
            orb.style.setProperty('--ox3', (Math.random() * 18 - 9) + 'px');
            orb.style.setProperty('--oy3', -(3 + Math.random() * 12) + 'px');
            ambientEl.appendChild(orb);
        }
    }

    var ripplesEl = $('#drift-ripples');
    if (ripplesEl && ocean) {
        ocean.addEventListener('click', function(e) {
            if (e.target.closest('.drift-bottle')) return;
            var rect = ocean.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            var ripple = document.createElement('div');
            ripple.className = 'drift-ripple';
            ripple.style.left = (x - 60) + 'px';
            ripple.style.top = (y - 60) + 'px';
            ripplesEl.appendChild(ripple);
            setTimeout(function() { ripple.remove(); }, 1300);
        });
    }

    if (ocean) {
        var parallaxLayers = [
            { el: starsEl, depth: 0.02 },
            { el: ambientEl, depth: 0.04 }
        ];
        var ticking = false;
        ocean.addEventListener('mousemove', function(e) {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(function() {
                var rect = ocean.getBoundingClientRect();
                var cx = (e.clientX - rect.left) / rect.width - 0.5;
                var cy = (e.clientY - rect.top) / rect.height - 0.5;
                parallaxLayers.forEach(function(layer) {
                    if (layer.el) {
                        layer.el.style.transform = 'translate(' + (cx * layer.depth * 100) + 'px,' + (cy * layer.depth * 60) + 'px)';
                    }
                });
                ticking = false;
            });
        });
        ocean.addEventListener('mouseleave', function() {
            parallaxLayers.forEach(function(layer) {
                if (layer.el) layer.el.style.transform = '';
            });
        });
    }

    // Daily discovery limit
    var _user = UserSystem.getUser();
    _driftDailyLimit = (_user && _user.plan === 'plus') ? -1 : 10;
    var dailyKey = getUserStorageKey('drift_daily');
    var dailyData = { date: new Date().toDateString(), count: 0 };
    try {
        var saved = JSON.parse(localStorage.getItem(dailyKey) || 'null');
        if (saved && saved.date === new Date().toDateString()) dailyData = saved;
    } catch(e) {}
    setDriftLimit(_driftDailyLimit);

    function useDaily() {
        if (dailyData.date !== new Date().toDateString()) {
            dailyData = { date: new Date().toDateString(), count: 0 };
        }
        if (_driftDailyLimit > 0 && dailyData.count >= _driftDailyLimit) return false;
        dailyData.count++;
        try {
            localStorage.setItem(dailyKey, JSON.stringify(dailyData));
        } catch(e) {
            dailyData.count--;
            showToast(I18n.t('toast.quota_generic'), 'error');
            return false;
        }
        return true;
    }

    var moodColors = {
        warm: { bg: 'rgba(255,200,150,0.12)', border: 'rgba(255,200,150,0.25)', glow: 'rgba(255,200,150,' },
        sad: { bg: 'rgba(150,180,255,0.12)', border: 'rgba(150,180,255,0.25)', glow: 'rgba(150,180,255,' },
        heal: { bg: 'rgba(150,230,180,0.12)', border: 'rgba(150,230,180,0.25)', glow: 'rgba(150,230,180,' },
        night: { bg: 'rgba(180,160,255,0.12)', border: 'rgba(180,160,255,0.25)', glow: 'rgba(180,160,255,' },
        light: { bg: 'rgba(255,230,150,0.12)', border: 'rgba(255,230,150,0.25)', glow: 'rgba(255,230,150,' }
    };
    var moodLabels = { warm: I18n.t('drift.mood_warm'), sad: I18n.t('drift.mood_sad'), heal: I18n.t('drift.mood_heal'), night: I18n.t('drift.mood_night'), light: I18n.t('drift.mood_light') };

    var userMsgs = [];
    try { userMsgs = JSON.parse(localStorage.getItem(getUserStorageKey('drift_submissions')) || '[]'); } catch(e) {}

    var _serverDriftCache = [];
    loadDriftsFromServer().then(function(serverDrifts) {
        if (serverDrifts) _serverDriftCache = serverDrifts;
    });

    function getRandomMsg() {
        if (_serverDriftCache.length > 0 && Math.random() < 0.3) {
            return _serverDriftCache.splice(Math.floor(Math.random() * _serverDriftCache.length), 1)[0];
        }
        if (userMsgs.length > 0 && Math.random() < 0.25) {
            var um = userMsgs[Math.floor(Math.random() * userMsgs.length)];
            return { text: um, mood: 'warm', icon: '🌊', user: true };
        }
        var msgs = I18n.getDriftMessages(I18n.getLang());
        return msgs[Math.floor(Math.random() * msgs.length)];
    }

    var driftInput = $('#drift-input');
    var driftSubmitBtn = $('#btn-drift-submit');
    if (driftInput && driftSubmitBtn) {
        driftInput.addEventListener('input', function() {
            driftSubmitBtn.disabled = !driftInput.value.trim();
        });
        driftSubmitBtn.addEventListener('click', async function() {
            var text = driftInput.value.trim();
            if (!text) return;
            await submitDriftToServer(text);
            try {
                var submissions = JSON.parse(localStorage.getItem(getUserStorageKey('drift_submissions')) || '[]');
                submissions.push(text);
                if (submissions.length > 50) submissions = submissions.slice(-50);
                localStorage.setItem(getUserStorageKey('drift_submissions'), JSON.stringify(submissions));
                userMsgs = submissions;
            } catch(e) {
                showToast(I18n.t('toast.quota_drift'), 'error');
                return;
            }
            driftInput.value = '';
            driftSubmitBtn.disabled = true;
            haptic('drop');
            showToast(I18n.t('toast.drifted'), 'success');
            addDriftBottle(null, true);
        });
    }

    var bottleShapes = [
        '<path d="M11 8 Q11 12 8 15 L8 35 Q8 40 12 40 L18 40 Q22 40 22 35 L22 15 Q19 12 19 8 Z" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="11" y="5" width="8" height="4" rx="1" fill="CORK"/>',
        '<ellipse cx="15" cy="28" rx="10" ry="13" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="12" y="10" width="6" height="5" rx="1" fill="CORK"/>',
        '<path d="M12 6 Q12 10 10 14 L10 36 Q10 42 15 42 Q20 42 20 36 L20 14 Q18 10 18 6 Z" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="12" y="3" width="6" height="4" rx="1" fill="CORK"/>',
        '<path d="M8 12 Q8 16 6 20 L6 34 Q6 40 15 40 Q24 40 24 34 L24 20 Q22 16 22 12 Z" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="11" y="7" width="8" height="6" rx="2" fill="CORK"/>'
    ];

    function addDriftBottle(msgData, isNew) {
        var msg = msgData || getRandomMsg();
        var mood = msg.mood || 'warm';
        var mc = moodColors[mood] || moodColors.warm;

        var bottle = document.createElement('div');
        bottle.className = 'drift-bottle' + (isNew ? ' drift-bottle-new' : '');
        bottle.setAttribute('role', 'button');
        bottle.setAttribute('tabindex', '0');
        bottle.setAttribute('aria-label', I18n.t('drift.aria_bottle'));

        var left = 8 + Math.random() * 75;
        var top = 25 + Math.random() * 45;
        bottle.style.left = left + '%';
        bottle.style.top = top + '%';

        var floatDur = 3 + Math.random() * 3;
        bottle.style.setProperty('--float-dur', floatDur + 's');
        bottle.style.setProperty('--float-delay', (Math.random() * 2) + 's');
        bottle.style.setProperty('--glow-dur', (floatDur * 0.8 + Math.random() * 2) + 's');

        var glowOpacity = 0.12 + Math.random() * 0.18;
        bottle.style.setProperty('--bottle-glow', mc.glow + glowOpacity + ')');

        var shape = bottleShapes[Math.floor(Math.random() * bottleShapes.length)];
        var svg = shape.replace('BODY', mc.bg).replace('STROKE', mc.border).replace('CORK', 'rgba(196,149,106,0.5)');

        bottle.innerHTML = '<svg viewBox="0 0 30 45" fill="none" aria-hidden="true">' + svg +
            '<rect x="7" y="28" width="16" height="12" rx="2" fill="rgba(120,180,220,0.1)"/>' +
            '</svg>' +
            '<span class="drift-bottle-mood" aria-hidden="true">' + (msg.icon || '') + '</span>';
        bottle.style.filter = 'drop-shadow(0 0 10px ' + mc.glow + (glowOpacity * 0.8) + ')';

        bottle._driftMsg = msg;

        function showDriftPopup() {
            if (document.querySelector('.drift-popup')) return;
            if (!useDaily()) {
                showToast(I18n.t('toast.drift_done'), '');
                return;
            }
            setDriftLimit(_driftDailyLimit);
            var prevFocus = document.activeElement;
            var openedMsg = bottle._driftMsg;

            bottle.style.transition = 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1), filter 0.3s ease';
            bottle.style.transform = 'scale(1.4) rotate(-8deg)';
            bottle.style.filter = 'drop-shadow(0 0 25px ' + mc.glow + '0.6)';

            var popup = document.createElement('div');
            popup.className = 'drift-popup';
            popup.setAttribute('role', 'dialog');
            popup.setAttribute('aria-modal', 'true');

            var paper = document.createElement('div');
            paper.className = 'drift-paper';

            var header = document.createElement('div');
            header.className = 'drift-paper-header';
            var moodTag = document.createElement('span');
            moodTag.className = 'drift-mood-tag drift-mood-' + mood;
            moodTag.textContent = (openedMsg.icon || '') + ' ' + (moodLabels[mood] || I18n.t('drift.mood_night'));
            var fromText = document.createElement('span');
            fromText.className = 'drift-from';
            fromText.textContent = openedMsg.user ? I18n.t('drift.from_words') : I18n.t('drift.from_letter');
            header.appendChild(moodTag);
            header.appendChild(fromText);

            var body = document.createElement('div');
            body.className = 'drift-paper-body';
            body.textContent = openedMsg.text;

            var footer = document.createElement('div');
            footer.className = 'drift-paper-footer';
            var distSpan = document.createElement('span');
            distSpan.className = 'drift-distance';
            var hoursAgo = Math.floor(Math.random() * 168);
            var dist;
            if (hoursAgo < 1) dist = I18n.t('drift.just_now');
            else if (hoursAgo < 24) dist = I18n.t('drift.km', {km: Math.floor(50 + Math.random() * 150)});
            else if (hoursAgo < 72) dist = I18n.t('drift.km', {km: Math.floor(200 + Math.random() * 500)});
            else dist = I18n.t('drift.km', {km: Math.floor(800 + Math.random() * 1500)});
            distSpan.textContent = dist;

            var heartBtn = document.createElement('button');
            heartBtn.className = 'drift-heart-btn';
            heartBtn.setAttribute('aria-label', I18n.t('letterbox.aria_save'));
            var isSaved = getSavedDrifts().some(function(s) { return s.text === openedMsg.text; });
            heartBtn.innerHTML = isSaved ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>'
                : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
            heartBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                if (saveDrift(openedMsg)) {
                    heartBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
                    heartBtn.classList.add('saved');
                    haptic('heart');
                    showToast(I18n.t('toast.collected'), 'success');
                    if (openedMsg._id) heartDriftOnServer(openedMsg._id);
                } else {
                    showToast(I18n.t('toast.collected_already'), '');
                }
            });

            footer.appendChild(distSpan);
            footer.appendChild(heartBtn);

            var reportBtn = document.createElement('button');
            reportBtn.className = 'drift-report-btn';
            reportBtn.textContent = I18n.t('drift.report');
            reportBtn.style.cssText = 'background:none;border:none;color:rgba(255,255,255,0.3);font-size:11px;cursor:pointer;padding:4px 8px;margin-left:8px;';
            reportBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                showConfirm(I18n.t('drift.confirm_report'), { danger: true }).then(function(yes) {
                    if (yes) {
                        if (openedMsg._id) reportDriftOnServer(openedMsg._id);
                        else showToast(I18n.t('toast.reported'), 'success');
                        reportBtn.disabled = true;
                        reportBtn.style.opacity = '0.3';
                    }
                });
            });
            footer.appendChild(reportBtn);

            paper.appendChild(header);
            paper.appendChild(body);
            paper.appendChild(footer);
            popup.appendChild(paper);
            document.body.appendChild(popup);
            document.body.style.overflow = 'hidden';

            haptic('letter');

            requestAnimationFrame(function() {
                popup.classList.add('drift-popup-visible');
                heartBtn.focus();
            });

            function trapFocus(e) {
                if (e.key === 'Tab') {
                    var focusable = popup.querySelectorAll('button, [tabindex]');
                    if (focusable.length === 0) return;
                    var first = focusable[0];
                    var last = focusable[focusable.length - 1];
                    if (e.shiftKey && document.activeElement === first) {
                        e.preventDefault(); last.focus();
                    } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault(); first.focus();
                    }
                }
                if (e.key === 'Escape') closeDriftPopup();
            }
            popup.addEventListener('keydown', trapFocus);

            var dismissTimer = setTimeout(closeDriftPopup, 30000);
            function resetDismissTimer() { clearTimeout(dismissTimer); dismissTimer = setTimeout(closeDriftPopup, 30000); }
            popup.addEventListener('mousemove', resetDismissTimer);
            popup.addEventListener('touchstart', resetDismissTimer);
            popup.addEventListener('scroll', resetDismissTimer);

            function closeDriftPopup() {
                clearTimeout(dismissTimer);
                popup.classList.remove('drift-popup-visible');
                popup.removeEventListener('keydown', trapFocus);
                document.body.style.overflow = '';
                setTimeout(function() { popup.remove(); }, 400);
                if (prevFocus && prevFocus.focus) prevFocus.focus();
            }

            popup.addEventListener('click', function(e) {
                if (e.target === popup) closeDriftPopup();
            });

            setTimeout(function() {
                bottle.style.transform = '';
                bottle.style.filter = '';
            }, 300);

            setTimeout(function() {
                bottle.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
                bottle.style.opacity = '0';
                bottle.style.transform = 'translateY(-20px) scale(0.8)';
                setTimeout(function() { bottle.remove(); }, 500);
            }, 800);
        }

        bottle.addEventListener('click', showDriftPopup);
        bottle.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showDriftPopup(); }
        });

        var startX = 0;
        bottle.addEventListener('touchstart', function(e) { startX = e.touches[0].clientX; }, { passive: true });
        bottle.addEventListener('touchend', function(e) {
            var dx = e.changedTouches[0].clientX - startX;
            if (Math.abs(dx) > 80) {
                haptic('swipe');
                bottle.style.transition = 'transform 0.4s ease, opacity 0.4s ease';
                bottle.style.transform = 'translateX(' + (dx > 0 ? '100vw' : '-100vw') + ') rotate(' + (dx > 0 ? '30' : '-30') + 'deg)';
                bottle.style.opacity = '0';
                setTimeout(function() { bottle.remove(); }, 400);
            }
        });

        ocean.appendChild(bottle);
    }

    ocean.querySelectorAll('.drift-bottle').forEach(function(b) { b.remove(); });
    for (var i = 0; i < 6; i++) addDriftBottle();

    _driftInterval = trackedInterval(function() {
        if (state.page !== 'drift') return;
        var bottles = ocean.querySelectorAll('.drift-bottle');
        if (bottles.length < 8) addDriftBottle();
        while (bottles.length > 10) {
            var oldest = bottles[0];
            oldest.style.opacity = '0';
            setTimeout(function(el) { el.remove(); }.bind(null, oldest), 300);
            bottles = ocean.querySelectorAll('.drift-bottle');
        }
    }, 5000);

    var particlesEl = $('#drift-particles');
    if (particlesEl) {
        particlesEl.innerHTML = '';
        var pColors = [
            { c: 'rgba(100,210,255,0.8)', g: 'rgba(80,190,240,0.4)', g2: 'rgba(60,170,220,0.2)' },
            { c: 'rgba(80,200,240,0.7)', g: 'rgba(60,180,220,0.35)', g2: 'rgba(40,160,200,0.18)' },
            { c: 'rgba(120,230,210,0.7)', g: 'rgba(100,210,190,0.35)', g2: 'rgba(80,190,170,0.18)' },
            { c: 'rgba(140,190,255,0.65)', g: 'rgba(120,170,240,0.3)', g2: 'rgba(100,150,220,0.15)' },
            { c: 'rgba(180,200,255,0.6)', g: 'rgba(160,180,240,0.28)', g2: 'rgba(140,160,220,0.14)' }
        ];
        for (var p = 0; p < 18; p++) {
            var dot = document.createElement('div');
            dot.className = 'drift-particle';
            var pc = pColors[p % pColors.length];
            var pSize = 2 + Math.random() * 3;
            dot.style.width = pSize + 'px';
            dot.style.height = pSize + 'px';
            dot.style.left = (5 + Math.random() * 90) + '%';
            dot.style.top = (35 + Math.random() * 55) + '%';
            dot.style.setProperty('--p-color', pc.c);
            dot.style.setProperty('--p-glow', pc.g);
            dot.style.setProperty('--p-glow2', pc.g2);
            dot.style.setProperty('--p-dur', (4 + Math.random() * 5) + 's');
            dot.style.setProperty('--p-delay', (Math.random() * 6) + 's');
            dot.style.setProperty('--p-max', (0.5 + Math.random() * 0.4).toFixed(2));
            dot.style.setProperty('--px1', (Math.random() * 20 - 10) + 'px');
            dot.style.setProperty('--py1', -(8 + Math.random() * 18) + 'px');
            particlesEl.appendChild(dot);
        }
    }

    var _lastRipple = 0;
    ocean.addEventListener('touchmove', function(e) {
        var now = Date.now();
        if (now - _lastRipple < 80) return;
        _lastRipple = now;
        var touch = e.touches[0];
        var ripple = document.createElement('div');
        ripple.style.cssText = 'position:absolute;border-radius:50%;border:1px solid rgba(255,255,255,0.15);pointer-events:none;width:20px;height:20px;transform:translate(-50%,-50%);animation:rippleExpand 0.8s ease-out forwards;';
        ripple.style.left = (touch.clientX - ocean.getBoundingClientRect().left) + 'px';
        ripple.style.top = (touch.clientY - ocean.getBoundingClientRect().top) + 'px';
        ocean.appendChild(ripple);
        setTimeout(function() { ripple.remove(); }, 800);
    });
}
