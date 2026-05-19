/**
 * pages/login.js — Login, signup, and onboard
 */
function initOnboard() {
    var _onboardStep = 1;
    var steps = $$('.onboard-step');
    var dots = $$('.ob-dot');
    var nextBtn = $('#btn-onboard-next');
    var nextText = $('#onboard-next-text');
    var skipBtn = $('#btn-onboard-skip');
    var nicknameWrap = $('#onboard-nickname');
    var nameInput = $('#onboard-name-input');
    var pwInput = $('#onboard-password-input');
    var startBtn = $('#btn-onboard-start');

    if (!nextBtn || !skipBtn || !nameInput || !pwInput || !startBtn) return;

    function showStep(n) {
        var prev = $('.onboard-step.active');
        if (prev) {
            prev.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
            prev.style.opacity = '0';
            prev.style.transform = 'translateY(-10px) scale(0.97)';
        }
        setTimeout(function() {
            _onboardStep = n;
            steps.forEach(function(s) { s.classList.remove('active'); s.style.cssText = ''; });
            dots.forEach(function(d) { d.classList.remove('active'); });
            var target = $('.onboard-step[data-step="' + n + '"]');
            if (target) {
                target.style.opacity = '0';
                target.style.transform = 'translateY(16px) scale(0.97)';
                target.classList.add('active');
                target.offsetHeight;
                target.style.transition = 'opacity 0.45s var(--ease), transform 0.45s var(--ease)';
                target.style.opacity = '1';
                target.style.transform = 'translateY(0) scale(1)';
            }
            if (dots[n - 1]) dots[n - 1].classList.add('active');

            if (n === 3) {
                nextBtn.style.display = 'none';
                nicknameWrap.style.display = '';
                setTimeout(function() { focusInput(nameInput); }, 400);
            } else {
                nextBtn.style.display = '';
                nicknameWrap.style.display = 'none';
            }
        }, prev ? 200 : 0);
    }

    nextBtn.addEventListener('click', function() {
        if (_onboardStep < 3) showStep(_onboardStep + 1);
    });

    skipBtn.addEventListener('click', function() {
        localStorage.setItem('starwish_onboarded', '1');
        go('login');
    });

    nameInput.addEventListener('input', function() {
        var pwValid = pwInput && pwInput.value.trim().length >= 3;
        startBtn.disabled = !nameInput.value.trim() || !pwValid;
    });
    pwInput.addEventListener('input', function() {
        var pwValid = pwInput.value.trim().length >= 3;
        startBtn.disabled = !nameInput.value.trim() || !pwValid;
    });
    nameInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && nameInput.value.trim() && pwInput.value.trim().length >= 3) startBtn.click();
    });
    pwInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && nameInput.value.trim() && pwInput.value.trim().length >= 3) startBtn.click();
    });

    startBtn.addEventListener('click', function() {
        var name = nameInput.value.trim();
        var password = pwInput.value.trim();
        if (!name || !password || password.length < 3) return;
        finishOnboard(name, password);
    });

    async function finishOnboard(nickname, password) {
        localStorage.setItem('starwish_onboarded', '1');
        if (nickname) {
            await UserSystem.login(nickname, password);
            var uid = getCurrentUserId();
            MoodTracker.setStorageKey('starwish_' + uid + '_moods');
            UserSystem.setCloudKey('starwish_' + uid + '_cloud');
        }
        haptic('tap');
        go('home');
        updateProfileNav();
    }
}

function isOnboarded() {
    return localStorage.getItem('starwish_onboarded') === '1';
}

function initLogin() {
    var input = $('#login-nickname');
    var pwInput = $('#login-password');
    var btn = $('#btn-login');

    if (!input || !btn) return;

    input.addEventListener('input', function() {
        btn.disabled = !input.value.trim() || !(pwInput && pwInput.value.trim());
    });
    if (pwInput) pwInput.addEventListener('input', function() {
        btn.disabled = !input.value.trim() || !pwInput.value.trim();
    });

    btn.addEventListener('click', async function() {
        var name = input.value.trim();
        if (!name) return;
        var password = (pwInput && pwInput.value) || '';
        if (!password) return;
        await UserSystem.login(name, password);
        var uid = getCurrentUserId();
        MoodTracker.setStorageKey('starwish_' + uid + '_moods');
        UserSystem.setCloudKey('starwish_' + uid + '_cloud');
        haptic('tap');
        go('home');
        updateProfileNav();
    });

    input.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && input.value.trim()) btn.click();
    });
    if (pwInput) pwInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && input.value.trim() && pwInput.value.trim()) btn.click();
    });
}
