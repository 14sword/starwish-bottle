/**
 * pages/home.js — Home page, bottle animation, greeting
 */
function updateGreeting() {
    var h = new Date().getHours();
    var text = '';

    var recentMoods = MoodTracker.getRecentMoods(7);
    var moodHint = '';
    if (recentMoods.length > 0) {
        var freq = {};
        recentMoods.forEach(function(m) { freq[m.mood] = (freq[m.mood] || 0) + 1; });
        var top = Object.keys(freq).sort(function(a, b) { return freq[b] - freq[a]; })[0];
        if (top === 'vent' || top === 'overthink') moodHint = I18n.t('time.hint_1');
        else if (top === 'fear') moodHint = I18n.t('time.hint_2');
        else if (top === 'push') moodHint = I18n.t('time.hint_3');
        else if (top === 'reassure') moodHint = I18n.t('time.hint_4');
        else if (top === 'curious') moodHint = I18n.t('time.hint_5');
    }

    if (h >= 0 && h < 1) text = I18n.t('time.greeting_0');
    else if (h >= 1 && h < 5) text = I18n.t('time.greeting_3');
    else if (h >= 5 && h < 8) text = I18n.t('time.greeting_6');
    else if (h >= 8 && h < 12) text = I18n.t('time.greeting_9');
    else if (h >= 12 && h < 14) text = I18n.t('time.greeting_12');
    else if (h >= 14 && h < 18) text = I18n.t('time.greeting_14');
    else if (h >= 18 && h < 22) text = I18n.t('time.greeting_18');
    else text = I18n.t('time.greeting_21');

    if (moodHint) text += ' — ' + moodHint;
    var greetEl = $('#greeting');
    if (greetEl) {
        var user = UserSystem.getUser();
        var isPlus = user && user.plan === 'plus';
        greetEl.innerHTML = text + (isPlus ? ' <span class="plan-tag plus">' + I18n.t('plus.badge') + '</span>' : '');
    }

    updateBottleGlow(h);
}

function updateBottleGlow(hour) {
    var glow = $('.bottle-glow');
    if (!glow) return;
    if (hour >= 22 || hour < 1) {
        glow.style.background = 'radial-gradient(circle, rgba(255,215,0,0.12) 0%, transparent 70%)';
    } else if (hour >= 1 && hour < 4) {
        glow.style.background = 'radial-gradient(circle, rgba(79,195,247,0.10) 0%, transparent 70%)';
    } else if (hour >= 4 && hour < 6) {
        glow.style.background = 'radial-gradient(circle, rgba(248,187,208,0.10) 0%, transparent 70%)';
    } else {
        glow.style.background = '';
    }
}

function initBottle() {
    var scene = $('#bottle-scene');
    var particles = $('#bottle-particles');
    var glow = $('.bottle-glow');
    var svg = $('.bottle-svg');

    for (var i = 0; i < 6; i++) {
        var p = document.createElement('div');
        p.className = 'particle';
        p.style.left = (Math.random() * 80 + 10) + '%';
        p.style.top = (Math.random() * 60 + 20) + '%';
        p.style.animationDelay = Math.random() * 3 + 's';
        p.style.animationDuration = (3 + Math.random() * 2) + 's';
        p.style.background = ['var(--warm)', 'var(--peach)', 'var(--sky)', 'var(--mint)'][Math.floor(Math.random() * 4)];
        p.style.width = (2 + Math.random() * 3) + 'px';
        p.style.height = p.style.width;
        particles.appendChild(p);
    }

    scene.addEventListener('click', function() {
        scene.style.animation = 'none';
        scene.offsetHeight;
        scene.style.animation = 'bottleFloat 5s ease-in-out infinite, bottleWobble 0.5s ease';
        setTimeout(function() {
            scene.style.animation = 'bottleFloat 5s ease-in-out infinite';
        }, 500);
        if (state.soundOn && window.audioEngine) window.audioEngine.playCorkPop();
    });

    function applyParallax(gx, gy) {
        if (glow) glow.style.transform = 'translate(calc(-50% + ' + (gx * 1.5) + 'px), calc(-50% + ' + (gy * 1.5) + 'px))';
        if (svg) svg.style.transform = 'rotateY(' + (gx * 0.4) + 'deg) rotateX(' + (-gy * 0.3) + 'deg)';
        particles.style.transform = 'translate(' + (gx * -0.2) + 'px, ' + (gy * -0.2) + 'px)';
    }

    if (window.DeviceOrientationEvent) {
        window.addEventListener('deviceorientation', function(e) {
            if (state.page !== 'home') return;
            var x = Math.max(-15, Math.min(15, (e.gamma || 0) * 0.3));
            var y = Math.max(-10, Math.min(10, (e.beta || 0) * 0.2));
            applyParallax(x, y);
        });
    }
    document.addEventListener('mousemove', function(e) {
        if (state.page !== 'home') return;
        var cx = window.innerWidth / 2;
        var cy = window.innerHeight / 2;
        var x = ((e.clientX - cx) / cx) * 8;
        var y = ((e.clientY - cy) / cy) * 5;
        applyParallax(x, y);
    });
}
