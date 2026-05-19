/**
 * pages/subscribe.js — Subscription and payment
 */
function updatePlanCards() {
    var user = UserSystem.getUser();
    var currentPlan = (user && user.plan) || 'free';
    var cards = document.querySelectorAll('.plan-card');
    cards.forEach(function(card) {
        var badge = card.querySelector('.plan-badge');
        var btn = card.querySelector('.plan-btn');
        if (!badge || !btn) return;
        var planName = badge.textContent.trim().toLowerCase();
        if (planName === currentPlan || (currentPlan === 'free' && planName === I18n.t('subscribe.plan_free').toLowerCase())) {
            btn.textContent = I18n.t('subscribe.current_plan');
            btn.disabled = true;
            btn.classList.add('current');
        }
    });
}

async function handleCheckout(plan) {
    if (!UserSystem.isLoggedIn()) {
        showToast(I18n.t('toast.not_logged_in'), 'error');
        go('login');
        return;
    }
    var user = UserSystem.getUser();
    if (!user) {
        showToast(I18n.t('toast.not_logged_in'), 'error');
        go('login');
        return;
    }
    if (API._token) {
        try {
            var raw = await API.post('/api/pay/checkout', { plan: plan });
            if (raw.ok) {
                var data = await raw.json();
                if (data && data.url) {
                    window.location.href = data.url;
                    return;
                }
            }
        } catch (e) { /* offline or Stripe not configured */ }
    }
    user.plan = plan;
    localStorage.setItem('starwish_user', JSON.stringify(user));
    showToast(I18n.t('subscribe.upgraded') || '升级成功！', 'success');
    haptic('success');
    if (API._token) {
        try { await API.put('/api/user/profile', { plan: plan }); } catch (e) {}
    }
    await refreshDriftQuota();
    renderProfile();
    updatePlanCards();
    celebrateUpgrade();
    go('profile');
}

function celebrateUpgrade() {
    var colors = ['#a78bfa', '#6366f1', '#fbbf24', '#34d399', '#f87171'];
    for (var i = 0; i < 30; i++) {
        (function(idx) {
            var particle = document.createElement('div');
            particle.style.cssText = 'position:fixed;width:8px;height:8px;border-radius:50%;pointer-events:none;z-index:9999;' +
                'left:' + (Math.random() * 100) + 'vw;top:-10px;' +
                'background:' + colors[idx % colors.length] + ';' +
                'animation:celebFall ' + (1.5 + Math.random() * 2) + 's ease-out forwards;';
            document.body.appendChild(particle);
            setTimeout(function() { particle.remove(); }, 4000);
        })(i);
    }
    if (!document.getElementById('celeb-style')) {
        var style = document.createElement('style');
        style.id = 'celeb-style';
        style.textContent = '@keyframes celebFall { 0% { transform: translateY(0) rotate(0deg); opacity:1; } 100% { transform: translateY(100vh) rotate(720deg); opacity:0; } }';
        document.head.appendChild(style);
    }
}

(function() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('payment') === 'success') {
        showToast(I18n.t('subscribe.title') + ' ✓', 'success');
        window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('payment') === 'cancel') {
        showToast(I18n.t('subscribe.pay_cancelled'), '');
        window.history.replaceState({}, '', window.location.pathname);
    }
})();
