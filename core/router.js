/**
 * core/router.js — Page navigation
 */
let navigating = false;

function rerenderCurrentPage() {
    I18n.applyToDOM();
    var p = state.page;
    if (p === 'profile') renderProfile();
    else if (p === 'home') { updateGreeting(); startBottleBreathing(); }
    else if (p === 'mood') renderMoodPage();
    else if (p === 'drift') { if (typeof refreshDriftQuota === 'function') refreshDriftQuota(); }
    else if (p === 'subscribe') updatePlanCards();
    else if (p === 'letterbox') renderLetterbox();
    updateProfileNav();
}

function go(page) {
    if (navigating || state.page === page) return;
    navigating = true;

    const oldPage = state.page;
    const oldEl = $('#page-' + oldPage);
    const newEl = $('#page-' + page);
    if (!newEl) { navigating = false; return; }

    if (oldEl) {
        oldEl.style.opacity = '0';
        oldEl.style.transform = 'translateY(-20px)';
        oldEl.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    }

    var hasOldActive = oldEl && oldEl.classList.contains('active');

    function _applyNav() {
        try {
            if (oldPage === 'wait' && _waitInterval) {
                clearInterval(_waitInterval);
                _waitInterval = null;
            }
            if (oldPage === 'drift' && _driftInterval) {
                clearInterval(_driftInterval);
                _driftInterval = null;
            }

            if (oldEl) {
                oldEl.classList.remove('active');
                oldEl.style.cssText = '';
            }
            newEl.classList.add('active');
            newEl.style.animation = 'pageIn 0.5s var(--ease) both';
            state.page = page;

            $$('.nav-btn').forEach(function(b) { b.classList.toggle('active', b.dataset.page === page); });

            var nav = $('#bottom-nav');
            if (page === 'pour' || page === 'wait' || page === 'letter' || page === 'login' || page === 'onboard') {
                nav.style.display = 'none';
            } else {
                nav.style.display = '';
            }

            if (state.soundOn && window.audioEngine) {
                window.audioEngine.sceneAdjust(page);
            }

            if (page === 'drift') {
                updateOceanCycle();
                refreshDriftQuota();
            }

            if (oldPage === 'letter' && page !== 'letter') {
                if (window.speechSynthesis && window.speechSynthesis.speaking) {
                    window.speechSynthesis.cancel();
                    var readBtn = $('#btn-read-aloud');
                    if (readBtn) readBtn.classList.remove('reading');
                }
            }

            window.scrollTo({ top: 0 });
            try { sessionStorage.setItem('starwish_page', page); } catch (e) {}
        } finally {
            navigating = false;
        }
    }

    if (hasOldActive) {
        setTimeout(_applyNav, 150);
    } else {
        _applyNav();
    }
}
