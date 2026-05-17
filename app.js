/**
 * 星愿瓶 — 孤独经济·深夜情绪出口
 * v2: 逻辑修复 + 交互升级 + 心理学设计
 *
 * 修复：
 * - streaming 文字现在在等待页可见
 * - submit/save 双击防抖
 * - AbortController + 客户端超时
 * - fallback 保留 history
 * - localStorage QuotaExceededError 捕获
 * - setInterval 清理
 * - escapeHtml 优化
 * - mood chip 单一事件绑定
 * - 键盘支持 (Enter/Escape)
 * - 输入节奏→音频联动
 * - 打字粒子效果
 * - mood 氛围切换
 * - 时间感知问候
 * - 凌晨3点彩蛋
 */

const CONFIG = {
    API_STREAM: API.base + '/api/generate-stream',
    API_FALLBACK: API.base + '/api/generate',
    API_REPLY_STREAM: API.base + '/api/reply-stream',
    API_REPLY_FALLBACK: API.base + '/api/reply',
    MAX_CHARS: 500,
    MAX_REPLY_CHARS: 200,
    TIMEOUT_MS: 45000,
    VAPID_PUBLIC_KEY: '' // Set via env VAPID_PUBLIC_KEY on server, injected here
};

function _getLocale() {
    var lang = typeof I18n !== 'undefined' ? I18n.getLang() : 'zh';
    return { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR' }[lang] || 'zh-CN';
}

// ═══════════════════════════════════════════
// Per-User Storage Keys
// ═══════════════════════════════════════════
function getCurrentUserId() {
    var user = UserSystem.getUser();
    return user ? user.id : 'guest';
}
function getUserStorageKey(suffix) {
    return 'starwish_' + getCurrentUserId() + '_' + suffix;
}

// ═══════════════════════════════════════════
// State
// ═══════════════════════════════════════════
const state = {
    page: 'onboard',
    mood: null,
    inputText: '',
    letterText: '',
    streaming: false,
    currentLetter: null,
    soundOn: false
};

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

// Interval tracking for cleanup
const _intervals = [];
function trackedInterval(fn, ms) {
    const id = setInterval(fn, ms);
    _intervals.push(id);
    return id;
}
function clearAllIntervals() {
    _intervals.forEach(function(id) { clearInterval(id); });
    _intervals.length = 0;
    _driftInitDone = false;
}

// Mobile keyboard overlap prevention
function focusInput(el) {
    el.focus();
    if (window.visualViewport) {
        var onResize = function() {
            if (window.visualViewport.height < window.innerHeight * 0.75) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                window.visualViewport.removeEventListener('resize', onResize);
            }
        };
        window.visualViewport.addEventListener('resize', onResize);
        // Fallback if keyboard is already open
        setTimeout(function() {
            window.visualViewport.removeEventListener('resize', onResize);
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 500);
    } else {
        setTimeout(function() {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 300);
    }
}

// ═══════════════════════════════════════════
// Navigation
// ═══════════════════════════════════════════
let navigating = false;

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
            // Clean up intervals when leaving pages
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

            if (page === 'drift') updateOceanCycle();

            // Cancel typewriter and speech when leaving letter page
            if (oldPage === 'letter' && page !== 'letter') {
                cancelTypewriter();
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

    // Skip transition delay on initial load (old element not active yet)
    if (hasOldActive) {
        setTimeout(_applyNav, 150);
    } else {
        _applyNav();
    }
}

// ═══════════════════════════════════════════
// Time-Aware Greeting
// ═══════════════════════════════════════════
function updateGreeting() {
    var h = new Date().getHours();
    var text = '';

    // Mood-aware greeting: check recent 7 days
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
    if (greetEl) greetEl.textContent = text;

    // Update time-of-night glow on bottle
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

// ═══════════════════════════════════════════
// Bottle Interactions
// ═══════════════════════════════════════════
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

    // Tap: wobble + cork pop
    scene.addEventListener('click', function() {
        scene.style.animation = 'none';
        scene.offsetHeight;
        scene.style.animation = 'bottleFloat 5s ease-in-out infinite, bottleWobble 0.5s ease';
        setTimeout(function() {
            scene.style.animation = 'bottleFloat 5s ease-in-out infinite';
        }, 500);
        if (state.soundOn && window.audioEngine) window.audioEngine.playCorkPop();
    });

    // Multi-layer parallax: glow moves more, bottle less, particles least
    function applyParallax(gx, gy) {
        if (glow) glow.style.transform = 'translate(calc(-50% + ' + (gx * 1.5) + 'px), calc(-50% + ' + (gy * 1.5) + 'px))';
        if (svg) svg.style.transform = 'rotateY(' + (gx * 0.4) + 'deg) rotateX(' + (-gy * 0.3) + 'deg)';
        particles.style.transform = 'translate(' + (gx * -0.2) + 'px, ' + (gy * -0.2) + 'px)';
    }

    // Gyroscope parallax
    if (window.DeviceOrientationEvent) {
        window.addEventListener('deviceorientation', function(e) {
            if (state.page !== 'home') return;
            var x = Math.max(-15, Math.min(15, (e.gamma || 0) * 0.3));
            var y = Math.max(-10, Math.min(10, (e.beta || 0) * 0.2));
            applyParallax(x, y);
        });
    }
    // Mouse parallax (desktop)
    document.addEventListener('mousemove', function(e) {
        if (state.page !== 'home') return;
        var cx = window.innerWidth / 2;
        var cy = window.innerHeight / 2;
        var x = ((e.clientX - cx) / cx) * 8;
        var y = ((e.clientY - cy) / cy) * 5;
        applyParallax(x, y);
    });
}

// ═══════════════════════════════════════════
// Pour Page
// ═══════════════════════════════════════════
function initPour() {
    var input = $('#pour-input');
    var count = $('#char-count');
    var submitBtn = $('#btn-submit-pour');
    var chips = $$('.mood-chip');
    var miniWater = $('#mini-water-rect');

    // Textarea input
    input.addEventListener('input', function() {
        state.inputText = input.value;
        count.textContent = input.value.length + '/' + CONFIG.MAX_CHARS;
        submitBtn.disabled = !input.value.trim();

        var pct = Math.min(input.value.length / CONFIG.MAX_CHARS, 1);
        miniWater.setAttribute('y', 165 - pct * 40);
        miniWater.setAttribute('height', 10 + pct * 50);

        // Mini bottle wobble
        var mini = $('.pour-bottle-mini');
        if (mini) {
            mini.style.transform = 'rotate(' + ((Math.random() - 0.5) * 3) + 'deg)';
            setTimeout(function() { mini.style.transform = ''; }, 150);
        }

        // Typing particle effect
        spawnTypingParticle(input);
    });

    // Auto-resize textarea (responsive max-height)
    input.addEventListener('input', function() {
        var maxH = window.innerWidth < 480 ? window.innerHeight * 0.3 : 160;
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, maxH) + 'px';
    });

    // Mood chip selection (single handler)
    chips.forEach(function(chip) {
        chip.addEventListener('click', function() {
            chips.forEach(function(c) {
                c.classList.remove('selected');
                c.setAttribute('aria-pressed', 'false');
            });
            chip.classList.add('selected');
            chip.setAttribute('aria-pressed', 'true');
            state.mood = chip.dataset.mood;
            haptic('tap');

            // Audio mood transition
            if (state.soundOn && window.audioEngine && state.mood) {
                window.audioEngine.transitionMood(state.mood);
            }
        });
    });

    // Example prompt chips
    $$('.example-chip').forEach(function(chip) {
        chip.addEventListener('click', function() {
            var textKey = chip.dataset.textKey;
            input.value = textKey ? I18n.t(textKey) : (chip.dataset.text || chip.textContent.trim());
            state.inputText = input.value;
            count.textContent = input.value.length + '/' + CONFIG.MAX_CHARS;
            submitBtn.disabled = false;

            var pct = Math.min(input.value.length / CONFIG.MAX_CHARS, 1);
            miniWater.setAttribute('y', 165 - pct * 40);
            miniWater.setAttribute('height', 10 + pct * 50);

            $$('.example-chip').forEach(function(c) { c.classList.remove('selected'); });
            chip.classList.add('selected');
            haptic('tap');

            input.focus();
            input.dispatchEvent(new Event('input'));
        });
    });

    // Submit (with debounce)
    var submitting = false;
    submitBtn.addEventListener('click', function() {
        if (!state.inputText.trim() || submitting) return;
        submitting = true;
        submitBtn.disabled = true;

        haptic('drop');
        if (state.soundOn && window.audioEngine) window.audioEngine.playWaterDrop();

        // Record mood
        if (state.mood) MoodTracker.recordMood(state.mood, state.inputText);

        // Dissolve animation: text breaks into particles flowing into bottle
        var inputWrap = $('.pour-input-wrap');
        var miniBottle = $('.pour-bottle-mini');
        var dropEl = $('#pour-drop');
        var particles = [];
        var inputRect = inputWrap.getBoundingClientRect();
        var bottleRect = miniBottle ? miniBottle.getBoundingClientRect() : null;
        var targetX = bottleRect ? bottleRect.left + bottleRect.width / 2 : window.innerWidth / 2;
        var targetY = bottleRect ? bottleRect.top + 20 : window.innerHeight * 0.6;

        // Create dissolve particles from the text area
        for (var i = 0; i < 12; i++) {
            var p = document.createElement('div');
            var startX = inputRect.left + Math.random() * inputRect.width;
            var startY = inputRect.top + Math.random() * inputRect.height * 0.5;
            p.style.cssText = 'position:fixed;pointer-events:none;border-radius:50%;z-index:1000;opacity:0.9;transition:all ' + (0.6 + Math.random() * 0.4) + 's cubic-bezier(0.25,0.46,0.45,0.94);';
            p.style.width = (3 + Math.random() * 4) + 'px';
            p.style.height = p.style.width;
            p.style.background = ['rgba(255,207,138,0.8)', 'rgba(120,180,220,0.7)', 'rgba(255,176,136,0.7)'][Math.floor(Math.random() * 3)];
            p.style.left = startX + 'px';
            p.style.top = startY + 'px';
            p.style.boxShadow = '0 0 6px ' + p.style.background;
            document.body.appendChild(p);
            particles.push(p);
        }

        // Fade input
        inputWrap.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        inputWrap.style.opacity = '0';
        inputWrap.style.transform = 'scale(0.95)';

        // Animate particles toward bottle
        requestAnimationFrame(function() {
            particles.forEach(function(p, idx) {
                setTimeout(function() {
                    p.style.left = (targetX + (Math.random() - 0.5) * 20) + 'px';
                    p.style.top = (targetY + Math.random() * 10) + 'px';
                    p.style.opacity = '0';
                    p.style.transform = 'scale(0.2)';
                }, idx * 40);
            });
        });

        // Bottle glow pulse
        if (miniBottle) {
            miniBottle.style.transition = 'filter 0.5s ease';
            miniBottle.style.filter = 'drop-shadow(0 0 12px rgba(255,207,138,0.5))';
        }

        setTimeout(function() {
            // Clean up particles
            particles.forEach(function(p) { if (p.parentNode) p.parentNode.removeChild(p); });
            if (miniBottle) miniBottle.style.filter = '';
            inputWrap.style.opacity = '';
            inputWrap.style.transform = '';
            inputWrap.style.transition = '';
            if (dropEl) { dropEl.classList.remove('dropping'); }
            go('wait');
            startStreaming();
            submitting = false;
        }, 900);
    });
}

// Typing particle effect (with memory limit)
var _particleCount = 0;
var MAX_PARTICLES = 30;
var _lastParticleTime = 0;
function spawnTypingParticle(input) {
    var now = Date.now();
    if (now - _lastParticleTime < 60) return;
    _lastParticleTime = now;
    if (_particleCount >= MAX_PARTICLES) return;
    var rect = input.getBoundingClientRect();
    var particle = document.createElement('div');
    particle.style.cssText = 'position:fixed;pointer-events:none;width:4px;height:4px;border-radius:50%;z-index:999;transition:all 0.8s ease-out;opacity:1;';

    var moodColors = {
        vent: '#5c7cfa', overthink: '#748ffc', fear: '#9775fa',
        push: '#ffa94d', reassure: '#ffd43b', curious: '#69db7c'
    };
    particle.style.background = moodColors[state.mood] || 'var(--warm)';

    particle.style.left = (rect.left + rect.width * 0.3 + Math.random() * rect.width * 0.4) + 'px';
    particle.style.top = (rect.top + 10) + 'px';
    document.body.appendChild(particle);
    _particleCount++;

    requestAnimationFrame(function() {
        particle.style.transform = 'translateY(-' + (40 + Math.random() * 30) + 'px) scale(0)';
        particle.style.opacity = '0';
    });
    setTimeout(function() { particle.remove(); _particleCount--; }, 800);
}

// ═══════════════════════════════════════════
// Wait Page
// ═══════════════════════════════════════════
var _waitInterval = null;

function initWait() {
    var texts = [
        I18n.t('wait.text_1'),
        I18n.t('wait.text_2'),
        I18n.t('wait.text_3'),
        I18n.t('wait.text_4')
    ];
    var idx = 0;
    _waitInterval = trackedInterval(function() {
        if (state.page === 'wait') {
            idx = (idx + 1) % texts.length;
            $('#wait-text').textContent = texts[idx];
        }
    }, 3000);
}

// ═══════════════════════════════════════════
// Streaming API
// ═══════════════════════════════════════════
var _streamAbort = null;

async function startStreaming() {
    if (location.hostname === 'localhost') performance.mark('stream-start');
    state.letterText = '';
    state.streaming = true;

    var letterTextEl = $('#letter-text');
    var waitStreamEl = $('#wait-stream-text');
    var letterDate = $('#letter-date');
    letterTextEl.textContent = '';
    letterTextEl.classList.add('streaming');
    if (waitStreamEl) waitStreamEl.textContent = '';

    var now = new Date();
    var dateStr = now.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' }) + ' ' +
        now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    letterDate.textContent = dateStr;

    _streamAbort = new AbortController();
    var timeoutId = setTimeout(function() { _streamAbort.abort(); }, CONFIG.TIMEOUT_MS);

    try {
        var history = state.currentLetter ? state.currentLetter.history || [] : [];
        var lastVisit = getLastVisit();
        var response = await fetch(CONFIG.API_STREAM, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                decision: state.inputText,
                mood: state.mood,
                history: history.slice(-6),
                lastVisit: lastVisit,
                lang: I18n.getLang()
            }),
            signal: _streamAbort.signal
        });

        if (!response.ok) throw new Error('HTTP ' + response.status);

        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var sseBuffer = '';

        while (true) {
            var result = await reader.read();
            if (result.done) break;
            sseBuffer += decoder.decode(result.value, { stream: true });
            var lines = sseBuffer.split('\n');
            sseBuffer = lines.pop();

            for (var i = 0; i < lines.length; i++) {
                var trimmed = lines[i].trim();
                if (!trimmed || trimmed.startsWith(':') || trimmed === 'data: [DONE]' || !trimmed.startsWith('data: ')) continue;
                try {
                    var msg = JSON.parse(trimmed.slice(6));
                    if (msg.error) throw new Error(msg.error);
                    if (msg.token) {
                        state.letterText += msg.token;
                        letterTextEl.textContent = state.letterText;
                        if (waitStreamEl) waitStreamEl.textContent = state.letterText;
                    }
                } catch (e) { if (e.message && e.message.indexOf('JSON') === -1) throw e; }
            }
        }
    } catch (e) {
        if (e.name === 'AbortError') {
            state.letterText = I18n.t('error.timeout');
        } else {
            console.warn('流式失败，尝试普通请求:', e.message);
            try {
                var fbCtrl = new AbortController();
                var fbTimer = setTimeout(function() { fbCtrl.abort(); }, 45000);
                var res = await fetch(CONFIG.API_FALLBACK, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        decision: state.inputText,
                        mood: state.mood,
                        history: history ? history.slice(-6) : [],
                        lastVisit: lastVisit,
                        lang: I18n.getLang()
                    }),
                    signal: fbCtrl.signal
                });
                clearTimeout(fbTimer);
                var data = await res.json();
                if (!res.ok || data.error) throw new Error(data.error || I18n.t('error.request'));
                state.letterText = data.content;
                letterTextEl.textContent = state.letterText;
                if (waitStreamEl) waitStreamEl.textContent = state.letterText;
            } catch (e2) {
                state.letterText = I18n.t('error.server');
                letterTextEl.textContent = state.letterText;
                if (waitStreamEl) waitStreamEl.textContent = state.letterText;
                // Remove any existing retry button first
                var oldRetry = letterTextEl.parentNode.querySelector('.retry-btn');
                if (oldRetry) oldRetry.remove();
                var retryBtn = document.createElement('button');
                retryBtn.className = 'retry-btn';
                retryBtn.textContent = I18n.t('letter.retry');
                retryBtn.addEventListener('click', function() {
                    retryBtn.remove();
                    startStreaming();
                });
                letterTextEl.parentNode.insertBefore(retryBtn, letterTextEl.nextSibling);
            }
        }
    } finally {
        clearTimeout(timeoutId);
        if (location.hostname === 'localhost') {
            performance.mark('stream-end');
            try { performance.measure('stream', 'stream-start', 'stream-end'); } catch (e) {}
        }
        _streamAbort = null;
        state.streaming = false;
        letterTextEl.classList.remove('streaming');
        // Clean up any stale retry buttons
        var staleRetry = letterTextEl.parentNode.querySelector('.retry-btn');
        if (staleRetry) staleRetry.remove();
        state.currentLetter = {
            text: state.letterText,
            input: state.inputText,
            mood: state.mood,
            date: new Date().toISOString(),
            history: [
                { role: 'user', content: state.inputText },
                { role: 'ai', content: state.letterText }
            ]
        };

        // Persist history for emotional continuity
        persistHistory(state.currentLetter.history);
        setLastVisit();

        if (state.soundOn && window.audioEngine) window.audioEngine.playLetterChime();

        // Announce streaming completion once
        var announceEl = document.getElementById('stream-announce');
        if (announceEl && state.letterText) {
            announceEl.textContent = I18n.t('letter.announce');
        }

        setTimeout(function() {
            go('letter');
            // Typewriter reveal after page transition
            setTimeout(function() {
                typewriterReveal(state.letterText, letterTextEl, function() {
                    addReadingParticles();
                });
            }, 400);
        }, 800);
    }
}

// ═══════════════════════════════════════════
// Letter Page
// ═══════════════════════════════════════════
function initLetter() {
    // Save button (with debounce)
    var saving = false;
    $('#btn-save-letter').addEventListener('click', async function() {
        if (!state.currentLetter || saving) return;
        saving = true;

        try {
            // Try server first
            var serverOk = await saveLetterToServer(state.currentLetter);
            // Always save locally too (for offline + fast UI)
            var letters = getLetters();
            letters.unshift(state.currentLetter);
            if (letters.length > 30) letters.pop();
            saveLettersLocal(letters);

            var btn = $('#btn-save-letter');
            btn.classList.add('saved');
            btn.disabled = true;
            btn.querySelector('span').textContent = I18n.t('letter.saved');
            haptic('save');
            showToast(I18n.t('toast.saved'), 'success');
            if (state.soundOn && window.audioEngine) window.audioEngine.playSaveChime();
        } catch (e) {
            console.warn('保存失败:', e.message);
            if (e.name === 'QuotaExceededError') {
                showToast(I18n.t('toast.quota_letters'), 'error');
            } else {
                showToast(I18n.t('toast.save_fail'), 'error');
            }
        }
        saving = false;
    });

    // Share button
    $('#btn-share-letter').addEventListener('click', shareLetter);

    // Read aloud button — Web Speech API
    $('#btn-read-aloud').addEventListener('click', function() {
        if (!state.currentLetter) return;
        var btn = this;
        if (window.speechSynthesis && window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
            btn.classList.remove('reading');
            return;
        }
        haptic('tap');
        var text = state.currentLetter.text || '';
        if (!text) return;
        var utterance = new SpeechSynthesisUtterance(text);
        var langMap = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR' };
        utterance.lang = langMap[I18n.getLang()] || 'zh-CN';
        utterance.rate = 0.9;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        btn.classList.add('reading');
        utterance.onend = function() { btn.classList.remove('reading'); };
        utterance.onerror = function() { btn.classList.remove('reading'); };
        window.speechSynthesis.speak(utterance);
    });

    // Reply button — show reply input
    $('#btn-reply').addEventListener('click', function() {
        var section = $('#reply-section');
        var isHidden = section.classList.contains('reply-hidden');
        section.classList.remove('reply-hidden');
        if (!isHidden) {
            section.classList.add('reply-hidden');
        } else {
            var replyInput = $('#reply-input');
            focusInput(replyInput);
        }
    });

    // Reply input handling
    var replyInput = $('#reply-input');
    var replyCount = $('#reply-char-count');
    var sendReplyBtn = $('#btn-send-reply');

    if (replyInput) {
        replyInput.addEventListener('input', function() {
            replyCount.textContent = replyInput.value.length + '/' + CONFIG.MAX_REPLY_CHARS;
            sendReplyBtn.disabled = !replyInput.value.trim();
        });
        replyInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey && !sendReplyBtn.disabled) {
                e.preventDefault();
                sendReplyBtn.click();
            }
        });
    }

    // Send reply
    if (sendReplyBtn) {
        sendReplyBtn.addEventListener('click', function() {
            if (!replyInput.value.trim() || _replying) return;
            _replying = true;
            sendReplyBtn.disabled = true;

            var userReply = replyInput.value.trim();
            _lastUserReply = userReply;
            replyInput.value = '';
            replyCount.textContent = '0/' + CONFIG.MAX_REPLY_CHARS;

            // Add user message to thread
            appendToThread('user', userReply);

            // Build conversation history for API (server adds the user message)
            var history = state.currentLetter ? (state.currentLetter.history || []) : [];

            // Start streaming reply
            startReplyStream(userReply, history);
        });
    }

    $('#btn-again').addEventListener('click', function() {
        state.inputText = '';
        state.mood = null;
        state.currentLetter = null;
        var input = $('#pour-input');
        if (input) {
            input.value = '';
            input.style.height = '';
            $('#char-count').textContent = '0/' + CONFIG.MAX_CHARS;
            $('#btn-submit-pour').disabled = true;
            $$('.mood-chip').forEach(function(c) {
                c.classList.remove('selected');
                c.setAttribute('aria-pressed', 'false');
            });
            var miniWater = $('#mini-water-rect');
            if (miniWater) {
                miniWater.setAttribute('y', 165);
                miniWater.setAttribute('height', 10);
            }
        }
        // Reset save & reply
        if (_replyAbort) { _replyAbort.abort(); _replyAbort = null; }
        _replying = false;
        var saveBtn = $('#btn-save-letter');
        saveBtn.classList.remove('saved');
        saveBtn.disabled = false;
        saveBtn.querySelector('span').textContent = I18n.t('letter.save');
        var replySection = $('#reply-section');
        if (replySection) replySection.classList.add('reply-hidden');
        var thread = $('#reply-thread');
        if (thread) thread.innerHTML = '';
        go('pour');
    });

    $('#btn-back-letter').addEventListener('click', function() { go('home'); });
}

// ═══════════════════════════════════════════
// Reply Thread & Streaming
// ═══════════════════════════════════════════
function appendToThread(role, text) {
    var thread = $('#reply-thread');
    if (!thread) return;

    var msg = document.createElement('div');
    msg.className = 'thread-msg thread-' + role;

    var bubble = document.createElement('div');
    bubble.className = 'thread-bubble';
    bubble.textContent = text;

    var label = document.createElement('span');
    label.className = 'thread-label';
    label.textContent = role === 'user' ? I18n.t('letter.role_you') : I18n.t('letter.role_stranger');

    msg.appendChild(label);
    msg.appendChild(bubble);
    thread.appendChild(msg);

    // Scroll to bottom
    msg.scrollIntoView({ behavior: 'smooth', block: 'end' });
}

function appendToThreadStreaming(role) {
    var thread = $('#reply-thread');
    if (!thread) return null;

    var msg = document.createElement('div');
    msg.className = 'thread-msg thread-' + role + ' thread-streaming';

    var label = document.createElement('span');
    label.className = 'thread-label';
    label.textContent = I18n.t('letter.role_stranger');

    var bubble = document.createElement('div');
    bubble.className = 'thread-bubble';

    msg.appendChild(label);
    msg.appendChild(bubble);
    thread.appendChild(msg);

    return bubble;
}

var _replyAbort = null;
var _replying = false;
var _lastUserReply = '';

async function startReplyStream(userReply, history) {
    if (location.hostname === 'localhost') performance.mark('reply-start');
    var sendReplyBtn = $('#btn-send-reply');
    var replyInput = $('#reply-input');

    // Create streaming bubble
    var streamBubble = appendToThreadStreaming('ai');
    var fullText = '';

    _replyAbort = new AbortController();
    var timeoutId = setTimeout(function() { _replyAbort.abort(); }, CONFIG.TIMEOUT_MS);

    try {
        var response = await fetch(CONFIG.API_REPLY_STREAM, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                reply: userReply,
                history: history.slice(-8),
                lang: I18n.getLang()
            }),
            signal: _replyAbort.signal
        });

        if (!response.ok) throw new Error('HTTP ' + response.status);

        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var sseBuffer = '';

        while (true) {
            var result = await reader.read();
            if (result.done) break;
            sseBuffer += decoder.decode(result.value, { stream: true });
            var lines = sseBuffer.split('\n');
            sseBuffer = lines.pop();

            for (var i = 0; i < lines.length; i++) {
                var trimmed = lines[i].trim();
                if (!trimmed || trimmed.startsWith(':') || trimmed === 'data: [DONE]' || !trimmed.startsWith('data: ')) continue;
                try {
                    var msg = JSON.parse(trimmed.slice(6));
                    if (msg.error) throw new Error(msg.error);
                    if (msg.token) {
                        fullText += msg.token;
                        if (streamBubble) streamBubble.textContent = fullText;
                    }
                } catch (e) { if (e.message && e.message.indexOf('JSON') === -1) throw e; }
            }
        }
    } catch (e) {
        console.warn('[Reply] 流式失败:', e.name, e.message);
        // Try non-streaming fallback for ALL errors (timeout, network, parse)
        try {
            var fbController = new AbortController();
            var fbTimeout = setTimeout(function() { fbController.abort(); }, 45000);
            var res = await fetch(CONFIG.API_REPLY_FALLBACK, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    reply: userReply,
                    history: history ? history.slice(-8) : [],
                    lang: I18n.getLang()
                }),
                signal: fbController.signal
            });
            clearTimeout(fbTimeout);
            var data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || I18n.t('error.request'));
            fullText = data.content || I18n.t('error.thinking');
        } catch (e2) {
            console.error('[Reply] 所有方式失败:', e2.message);
            if (e2.name === 'AbortError') {
                fullText = I18n.t('error.network');
            } else {
                fullText = I18n.t('error.general');
            }
        }
        if (streamBubble) {
            streamBubble.textContent = fullText;
            var retryBtn = document.createElement('button');
            retryBtn.className = 'retry-btn';
            retryBtn.textContent = I18n.t('letter.retry');
            retryBtn.addEventListener('click', function() {
                retryBtn.remove();
                _replying = true;
                var sendBtn = $('#btn-send-reply');
                if (sendBtn) sendBtn.disabled = true;
                var hist = state.currentLetter ? (state.currentLetter.history || []) : [];
                startReplyStream(userReply, hist);
            });
            streamBubble.parentNode.insertBefore(retryBtn, streamBubble.nextSibling);
        }
    } finally {
        clearTimeout(timeoutId);
        if (location.hostname === 'localhost') {
            try { performance.mark('reply-end'); performance.measure('reply', 'reply-start', 'reply-end'); } catch (e) {}
        }
        _replyAbort = null;
        _replying = false;

        // Remove streaming marker
        var streamingMsg = document.querySelector('.thread-streaming');
        if (streamingMsg) streamingMsg.classList.remove('thread-streaming');

        // Only add to history if we got a real reply (not retry placeholder)
        // and the user message isn't already the last entry (prevents duplicates on retry)
        if (state.currentLetter && _lastUserReply && fullText && fullText !== I18n.t('error.general') && fullText !== I18n.t('error.network')) {
            if (!state.currentLetter.history) state.currentLetter.history = [];
            var lastHist = state.currentLetter.history;
            var lastUserEntry = lastHist.length > 0 ? lastHist[lastHist.length - 1] : null;
            // Only add user message if it's not already the last entry
            if (!lastUserEntry || lastUserEntry.content !== _lastUserReply) {
                lastHist.push({ role: 'user', content: _lastUserReply });
            }
            lastHist.push({ role: 'ai', content: fullText });
            // Update letter text to latest AI reply for saved letters
            state.currentLetter.text = fullText;
            // Persist for emotional continuity
            persistHistory(state.currentLetter.history);
        }

        // Re-enable reply
        if (sendReplyBtn) sendReplyBtn.disabled = !replyInput.value.trim();
        if (replyInput) {
            replyInput.disabled = false;
            focusInput(replyInput);
        }

        if (state.soundOn && window.audioEngine) window.audioEngine.playLetterChime();

        // Client-side safety: check for crisis keywords in AI response
        if (fullText && streamBubble) {
            var crisisPattern = /自杀|自残|自杀s?|割腕|跳楼|不想活|活不下去|死掉|结束生命|suicide|self[-\s]?harm|cut\s?myself/i;
            if (crisisPattern.test(fullText)) {
                var crisisEl = document.createElement('div');
                crisisEl.className = 'crisis-notice';
                crisisEl.style.cssText = 'margin-top:8px;padding:10px 14px;border-radius:8px;background:rgba(255,200,100,0.12);border:1px solid rgba(255,200,100,0.25);font-size:13px;color:rgba(255,220,150,0.9);line-height:1.5;';
                crisisEl.textContent = I18n.t('crisis.notice');
                streamBubble.parentNode.insertBefore(crisisEl, streamBubble.nextSibling);
            }
        }

        // Feedback buttons (thumbs up/down) after streaming completes
        if (fullText && streamBubble && fullText !== I18n.t('error.general') && fullText !== I18n.t('error.network')) {
            var feedbackRow = document.createElement('div');
            feedbackRow.className = 'feedback-row';
            feedbackRow.style.cssText = 'display:flex;gap:8px;margin-top:8px;';
            var thumbsUp = document.createElement('button');
            thumbsUp.className = 'feedback-btn feedback-up';
            thumbsUp.textContent = '👍';
            thumbsUp.style.cssText = 'background:none;border:1px solid rgba(255,255,255,0.15);border-radius:6px;padding:4px 10px;font-size:16px;cursor:pointer;transition:all 0.2s;';
            var thumbsDown = document.createElement('button');
            thumbsDown.className = 'feedback-btn feedback-down';
            thumbsDown.textContent = '👎';
            thumbsDown.style.cssText = thumbsUp.style.cssText;

            function submitFeedback(type) {
                API.post('/api/feedback', {
                    type: type,
                    message: fullText.slice(0, 200),
                    page: 'reply'
                });
                feedbackRow.innerHTML = '<span style="font-size:12px;color:rgba(255,255,255,0.3);">' + I18n.t('feedback.thanks') + '</span>';
            }
            thumbsUp.addEventListener('click', function() { submitFeedback('positive'); });
            thumbsDown.addEventListener('click', function() { submitFeedback('negative'); });
            feedbackRow.appendChild(thumbsUp);
            feedbackRow.appendChild(thumbsDown);
            streamBubble.parentNode.insertBefore(feedbackRow, streamBubble.nextSibling);
        }
    }
}

// ═══════════════════════════════════════════
// Drift Page — Ocean with Day/Night Cycle
// ═══════════════════════════════════════════
var _driftInterval = null;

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
    // Moon visibility
    var moon = $('#drift-moon');
    if (moon) moon.style.display = (h >= 18 || h < 6) ? '' : 'none';
}

var _driftInitDone = false;
function initDrift() {
    if (_driftInitDone) return;
    _driftInitDone = true;
    var ocean = $('#drift-ocean');
    updateOceanCycle();

    // ── Generate stars (game-quality: varied sizes, brightness, colors) ──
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

    // ── Ambient light orbs (underwater glow) ──
    var ambientEl = $('#drift-ambient');
    if (ambientEl) {
        ambientEl.innerHTML = '';
        var orbColors = [
            'rgba(80,160,240,0.25)',
            'rgba(100,200,255,0.2)',
            'rgba(120,220,200,0.2)',
            'rgba(150,180,255,0.18)',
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

    // ── Click ripple effect ──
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

    // ── Parallax on mouse/touch move ──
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

    // ── Daily discovery limit ──
    var DAILY_LIMIT = 10;
    var dailyKey = getUserStorageKey('drift_daily');
    var dailyData = { date: new Date().toDateString(), count: 0 };
    try {
        var saved = JSON.parse(localStorage.getItem(dailyKey) || 'null');
        if (saved && saved.date === new Date().toDateString()) dailyData = saved;
    } catch(e) {}

    // Try loading quota from server
    API.get('/api/user/quota').then(function(res) {
        if (res.ok) res.json().then(function(data) {
            if (data.drifts && data.drifts.limit) DAILY_LIMIT = data.drifts.limit;
            updateDailyUI();
        });
    }).catch(function() {});

    function useDaily() {
        if (dailyData.date !== new Date().toDateString()) {
            dailyData = { date: new Date().toDateString(), count: 0 };
        }
        if (dailyData.count >= DAILY_LIMIT) return false;
        dailyData.count++;
        try {
            localStorage.setItem(dailyKey, JSON.stringify(dailyData));
        } catch(e) {
            dailyData.count--;  // Rollback on quota error
            showToast(I18n.t('toast.quota_generic'), 'error');
            return false;
        }
        return true;
    }
    function updateDailyUI() {
        if (dailyData.date !== new Date().toDateString()) {
            dailyData = { date: new Date().toDateString(), count: 0 };
        }
        var remaining = DAILY_LIMIT - dailyData.count;
        var el = $('#drift-daily-count');
        if (el) el.textContent = remaining > 0 ? I18n.t('drift.count', {count: remaining}) : I18n.t('drift.count_done');
    }
    updateDailyUI();

    // ── Saved drifts (heart collection) ──
    function getSavedDrifts() {
        try { return JSON.parse(localStorage.getItem(getUserStorageKey('drift_saved')) || '[]'); }
        catch(e) { return []; }
    }
    function saveDrift(msg) {
        var saved = getSavedDrifts();
        if (saved.some(function(s) { return s.text === msg.text; })) return false;
        saved.unshift(msg);
        if (saved.length > 30) saved.pop();
        try { localStorage.setItem(getUserStorageKey('drift_saved'), JSON.stringify(saved)); } catch(e) {}
        return true;
    }

    // ── Drift API (server-first, localStorage fallback) ──
    async function submitDriftToServer(text, mood) {
        try {
            var res = await API.post('/api/drifts', { text: text, mood: mood || '' });
            if (res.ok) return true;
            if (res.status === 429) { showToast(I18n.t('toast.drift_done'), ''); return false; }
        } catch (e) { /* offline */ }
        return false;
    }

    async function loadDriftsFromServer() {
        try {
            var res = await API.get('/api/drifts/random?count=5');
            if (res.ok) {
                var data = await res.json();
                if (data.drifts && data.drifts.length) {
                    return data.drifts.map(function(d) {
                        return { text: d.text, mood: d.mood || 'warm', icon: '🌊', _id: d._id, fromServer: true };
                    });
                }
            }
        } catch (e) { /* offline */ }
        return null;
    }

    async function heartDriftOnServer(id) {
        if (!id) return;
        try { await API.post('/api/drifts/' + id + '/heart'); } catch (e) { /* offline */ }
    }

    async function reportDriftOnServer(id) {
        if (!id) return;
        try {
            var res = await API.post('/api/drifts/' + id + '/report');
            if (res.ok) showToast(I18n.t('toast.reported'), 'success');
        } catch (e) { /* offline */ }
    }

    // ── Message pool with mood categories (i18n-aware, lazy) ──

    var moodColors = {
        warm: { bg: 'rgba(255,200,150,0.12)', border: 'rgba(255,200,150,0.25)', glow: 'rgba(255,200,150,' },
        sad: { bg: 'rgba(150,180,255,0.12)', border: 'rgba(150,180,255,0.25)', glow: 'rgba(150,180,255,' },
        heal: { bg: 'rgba(150,230,180,0.12)', border: 'rgba(150,230,180,0.25)', glow: 'rgba(150,230,180,' },
        night: { bg: 'rgba(180,160,255,0.12)', border: 'rgba(180,160,255,0.25)', glow: 'rgba(180,160,255,' },
        light: { bg: 'rgba(255,230,150,0.12)', border: 'rgba(255,230,150,0.25)', glow: 'rgba(255,230,150,' }
    };

    var moodLabels = { warm: I18n.t('drift.mood_warm'), sad: I18n.t('drift.mood_sad'), heal: I18n.t('drift.mood_heal'), night: I18n.t('drift.mood_night'), light: I18n.t('drift.mood_light') };

    // User submissions
    var userMsgs = [];
    try {
        userMsgs = JSON.parse(localStorage.getItem(getUserStorageKey('drift_submissions')) || '[]');
    } catch(e) {}

    // Server drifts cache (loaded in background)
    var _serverDriftCache = [];
    loadDriftsFromServer().then(function(serverDrifts) {
        if (serverDrifts) _serverDriftCache = serverDrifts;
    });

    function getRandomMsg() {
        // 30% chance to show a server drift (real user content)
        if (_serverDriftCache.length > 0 && Math.random() < 0.3) {
            var sd = _serverDriftCache.splice(Math.floor(Math.random() * _serverDriftCache.length), 1)[0];
            return sd;
        }
        if (userMsgs.length > 0 && Math.random() < 0.25) {
            var um = userMsgs[Math.floor(Math.random() * userMsgs.length)];
            return { text: um, mood: 'warm', icon: '🌊', user: true };
        }
        var msgs = I18n.getDriftMessages(I18n.getLang());
        return msgs[Math.floor(Math.random() * msgs.length)];
    }

    // ── Drift submission ──
    var driftInput = $('#drift-input');
    var driftSubmitBtn = $('#btn-drift-submit');
    if (driftInput && driftSubmitBtn) {
        driftInput.addEventListener('input', function() {
            driftSubmitBtn.disabled = !driftInput.value.trim();
        });
        driftSubmitBtn.addEventListener('click', async function() {
            var text = driftInput.value.trim();
            if (!text) return;
            // Try server first
            var serverOk = await submitDriftToServer(text);
            // Always save locally too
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

    // ── Bottle SVG shapes ──
    var bottleShapes = [
        // Classic
        '<path d="M11 8 Q11 12 8 15 L8 35 Q8 40 12 40 L18 40 Q22 40 22 35 L22 15 Q19 12 19 8 Z" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="11" y="5" width="8" height="4" rx="1" fill="CORK"/>',
        // Round
        '<ellipse cx="15" cy="28" rx="10" ry="13" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="12" y="10" width="6" height="5" rx="1" fill="CORK"/>',
        // Tall
        '<path d="M12 6 Q12 10 10 14 L10 36 Q10 42 15 42 Q20 42 20 36 L20 14 Q18 10 18 6 Z" fill="BODY" stroke="STROKE" stroke-width="0.8"/>' +
        '<rect x="12" y="3" width="6" height="4" rx="1" fill="CORK"/>',
        // Wide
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
        bottle.style.filter = 'drop-shadow(0 0 10px ' + mc.glow + (glowOpacity * 0.8) + '))';

        // Store message data on the element
        bottle._driftMsg = msg;

        function showDriftPopup() {
            if (document.querySelector('.drift-popup')) return;
            if (!useDaily()) {
                showToast(I18n.t('toast.drift_done'), '');
                return;
            }
            updateDailyUI();
            var prevFocus = document.activeElement;

            var openedMsg = bottle._driftMsg;

            // Cork pop animation
            bottle.style.transition = 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1), filter 0.3s ease';
            bottle.style.transform = 'scale(1.4) rotate(-8deg)';
            bottle.style.filter = 'drop-shadow(0 0 25px ' + mc.glow + '0.6))';

            // Build popup
            var popup = document.createElement('div');
            popup.className = 'drift-popup';
            popup.setAttribute('role', 'dialog');
            popup.setAttribute('aria-modal', 'true');

            // Letter paper
            var paper = document.createElement('div');
            paper.className = 'drift-paper';

            // Header with mood tag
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

            // Body
            var body = document.createElement('div');
            body.className = 'drift-paper-body';
            body.textContent = openedMsg.text;

            // Footer with distance + heart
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
                    // Also heart on server
                    if (openedMsg._id) heartDriftOnServer(openedMsg._id);
                } else {
                    showToast(I18n.t('toast.collected_already'), '');
                }
            });

            footer.appendChild(distSpan);
            footer.appendChild(heartBtn);

            // Report button
            var reportBtn = document.createElement('button');
            reportBtn.className = 'drift-report-btn';
            reportBtn.textContent = I18n.t('drift.report');
            reportBtn.style.cssText = 'background:none;border:none;color:rgba(255,255,255,0.3);font-size:11px;cursor:pointer;padding:4px 8px;margin-left:8px;';
            reportBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                if (confirm(I18n.t('drift.confirm_report'))) {
                    if (openedMsg._id) reportDriftOnServer(openedMsg._id);
                    else showToast(I18n.t('toast.reported'), 'success');
                    reportBtn.disabled = true;
                    reportBtn.style.opacity = '0.3';
                }
            });
            footer.appendChild(reportBtn);

            paper.appendChild(header);
            paper.appendChild(body);
            paper.appendChild(footer);
            popup.appendChild(paper);
            document.body.appendChild(popup);

            haptic('letter');

            requestAnimationFrame(function() {
                popup.classList.add('drift-popup-visible');
                heartBtn.focus();
            });

            // Focus trap
            function trapFocus(e) {
                if (e.key === 'Tab') {
                    var focusable = popup.querySelectorAll('button, [tabindex]');
                    if (focusable.length === 0) return;
                    var first = focusable[0];
                    var last = focusable[focusable.length - 1];
                    if (e.shiftKey && document.activeElement === first) {
                        e.preventDefault();
                        last.focus();
                    } else if (!e.shiftKey && document.activeElement === last) {
                        e.preventDefault();
                        first.focus();
                    }
                }
                if (e.key === 'Escape') {
                    closeDriftPopup();
                }
            }
            popup.addEventListener('keydown', trapFocus);

            // Auto-dismiss (15s to allow reading longer messages)
            var dismissTimer = setTimeout(function() {
                closeDriftPopup();
            }, 15000);

            function closeDriftPopup() {
                clearTimeout(dismissTimer);
                popup.classList.remove('drift-popup-visible');
                popup.removeEventListener('keydown', trapFocus);
                setTimeout(function() { popup.remove(); }, 400);
                if (prevFocus && prevFocus.focus) prevFocus.focus();
            }

            popup.addEventListener('click', function(e) {
                if (e.target === popup) closeDriftPopup();
            });

            // Restore bottle
            setTimeout(function() {
                bottle.style.transform = '';
                bottle.style.filter = '';
            }, 300);

            // Remove opened bottle with fade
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

        // Swipe-to-catch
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

    // ── Init ocean ──
    ocean.querySelectorAll('.drift-bottle').forEach(function(b) { b.remove(); });
    for (var i = 0; i < 6; i++) addDriftBottle();

    // ── Spawn interval ──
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

    // ── Ocean particles (bioluminescence, game-quality) ──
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

    // ── Touch ripples ──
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

// ═══════════════════════════════════════════
// Letterbox
// ═══════════════════════════════════════════
function getLetters() {
    try { return JSON.parse(localStorage.getItem(getUserStorageKey('letters')) || '[]'); }
    catch (e) { return []; }
}
function saveLettersLocal(letters) {
    try {
        localStorage.setItem(getUserStorageKey('letters'), JSON.stringify(letters));
    } catch (e) {
        if (e.name === 'QuotaExceededError') {
            showToast(I18n.t('toast.quota_letters'), 'error');
        }
        throw e;
    }
}
// ── Letter API (server-first, localStorage fallback) ──
async function saveLetterToServer(letter) {
    try {
        var res = await API.post('/api/letters', {
            text: letter.text,
            mood: letter.mood || '',
            aiReply: letter.aiReply || (letter.history && letter.history[1] ? letter.history[1].content : ''),
            history: letter.history || []
        });
        if (res.ok) {
            var data = await res.json();
            letter._id = data.id;
            return true;
        }
    } catch (e) { /* offline */ }
    return false;
}

async function loadLettersFromServer() {
    try {
        var res = await API.get('/api/letters?limit=30');
        if (res.ok) {
            var data = await res.json();
            if (data.letters && data.letters.length) {
                // Normalize server letters to match local format
                var normalized = data.letters.map(function(l) {
                    return {
                        _id: l._id,
                        text: l.text || '',
                        input: (l.history && l.history[0]) ? l.history[0].content : '',
                        mood: l.mood || '',
                        date: l.createdAt || new Date().toISOString(),
                        history: l.history || [],
                        saved: l.saved || false
                    };
                });
                return normalized;
            }
        }
    } catch (e) { /* offline */ }
    return null;
}

async function deleteLetterFromServer(id) {
    if (!id) return false;
    try {
        var res = await API.del('/api/letters/' + id);
        return res.ok;
    } catch (e) { /* offline */ }
    return false;
}

async function toggleLetterSaved(id) {
    if (!id) return null;
    try {
        var res = await API.post('/api/letters/' + id + '/save');
        if (res.ok) {
            var data = await res.json();
            return data.saved;
        }
    } catch (e) { /* offline */ }
    return null;
}

function getLastVisit() {
    return localStorage.getItem(getUserStorageKey('last_visit'));
}

function setLastVisit() {
    localStorage.setItem(getUserStorageKey('last_visit'), new Date().toISOString());
}

function persistHistory(history) {
    try {
        const trimmed = history.slice(-12);
        localStorage.setItem(getUserStorageKey('history'), JSON.stringify(trimmed));
    } catch (e) {
        if (e.name === 'QuotaExceededError') {
            showToast(I18n.t('toast.quota_history'), 'error');
        }
    }
}

// Optimized escapeHtml (no DOM element creation)
function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

var _letterboxGen = 0;
async function renderLetterbox() {
    var gen = ++_letterboxGen;
    // Try loading from server in background, merge with local
    loadLettersFromServer().then(function(serverLetters) {
        if (serverLetters && gen === _letterboxGen) {
            saveLettersLocal(serverLetters);
            renderLetterbox();
        }
    });
    var letters = getLetters();
    var container = $('#saved-letters');
    var empty = $('#letterbox-empty');

    if (!letters.length) {
        container.innerHTML = '';
        empty.style.display = '';
        return;
    }
    empty.style.display = 'none';

    // Show skeleton first, then render
    container.innerHTML = '<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>';

    setTimeout(function() {
        if (gen !== _letterboxGen) return; // stale render, discard
        var html = '';

        // Recommend a random old letter (not the most recent one)
        if (letters.length > 1) {
            var rIdx = Math.floor(Math.random() * (letters.length - 1));
            if (rIdx === 0 && letters.length > 2) rIdx = Math.floor(Math.random() * (letters.length - 1)) + 1;
            var rec = letters[rIdx];
            var recExcerpt = (rec.text || rec.input || '').slice(0, 60);
            var recD = new Date(rec.date);
            var recDateStr = recD.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' });
            html += '<div class="letter-rec-card" data-rec="' + rIdx + '" role="button" tabindex="0" aria-label="' + I18n.t('letterbox.recommend') + '">' +
                '<p class="letter-rec-label">' + I18n.t('letterbox.recommend') + '</p>' +
                '<p class="letter-rec-text">' + escapeHtml(recExcerpt) + (rec.text && rec.text.length > 60 ? '...' : '') + '</p>' +
                '<p class="letter-rec-date">' + recDateStr + '</p>' +
                '</div>';
        }

        html += letters.map(function(l, i) {
        var d = new Date(l.date);
        var dateStr = d.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' });
        var excerpt = l.text || l.input || '';
        return '<div class="saved-letter-card" data-i="' + i + '" style="animation-delay:' + (i * 0.05) + 's" role="button" tabindex="0" aria-label="' + I18n.t('letterbox.aria_view') + '">' +
            '<button class="letter-delete-btn" data-idx="' + i + '" aria-label="' + I18n.t('letterbox.aria_delete') + '">&times;</button>' +
            '<p class="saved-letter-excerpt">' + escapeHtml(excerpt) + '</p>' +
            '<p class="saved-letter-date">' + dateStr + '</p>' +
            '</div>';
    }).join('');

    container.innerHTML = html;

    // Recommend card click
    var recCard = container.querySelector('.letter-rec-card');
    if (recCard) {
        recCard.addEventListener('click', function() {
            var idx = parseInt(this.dataset.rec);
            if (letters[idx]) {
                state.currentLetter = letters[idx];
                state.letterText = letters[idx].text;
                state.inputText = letters[idx].input;
                $('#letter-text').textContent = letters[idx].text;
                var d2 = new Date(letters[idx].date);
                $('#letter-date').textContent = d2.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' }) + ' ' + d2.getHours().toString().padStart(2, '0') + ':' + d2.getMinutes().toString().padStart(2, '0');
                var saveBtn = $('#btn-save-letter');
                saveBtn.classList.remove('saved');
                saveBtn.disabled = false;
                saveBtn.querySelector('span').textContent = I18n.t('letter.save');
                var replySection = $('#reply-section');
                if (replySection) replySection.classList.add('reply-hidden');
                var replyThread = $('#reply-thread');
                if (replyThread) replyThread.innerHTML = '';
                go('letter');
            }
        });
    }

    container.querySelectorAll('.saved-letter-card').forEach(function(card) {
        // Delete button
        var delBtn = card.querySelector('.letter-delete-btn');
        if (delBtn) {
            delBtn.addEventListener('click', async function(e) {
                e.stopPropagation();
                if (confirm(I18n.t('modal.confirm_delete_letter'))) {
                    var idx = parseInt(this.dataset.idx);
                    var allLetters = getLetters();
                    var letter = allLetters[idx];
                    // Try server delete first
                    if (letter && letter._id) {
                        await deleteLetterFromServer(letter._id);
                    }
                    allLetters.splice(idx, 1);
                    saveLettersLocal(allLetters);
                    renderLetterbox();
                    haptic('tap');
                    showToast(I18n.t('toast.deleted'), 'success');
                }
            });
        }

        function openLetter() {
            var currentLetters = getLetters();
            var idx = parseInt(card.dataset.i, 10);
            var letter = currentLetters[idx];
            if (!letter) return;
            state.currentLetter = letter;
            state.letterText = letter.text;
            state.inputText = letter.input;

            var letterTextEl = $('#letter-text');
            letterTextEl.textContent = letter.text;
            letterTextEl.classList.remove('streaming');

            var d = new Date(letter.date);
            $('#letter-date').textContent = d.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' }) + ' ' + d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');

            // Reset save button state for loaded letters
            var saveBtn = $('#btn-save-letter');
            saveBtn.classList.remove('saved');
            saveBtn.disabled = false;
            saveBtn.querySelector('span').textContent = I18n.t('letter.save');

            // Reset reply section
            var replySection = $('#reply-section');
            if (replySection) replySection.classList.add('reply-hidden');
            var replyThread = $('#reply-thread');
            if (replyThread) replyThread.innerHTML = '';

            go('letter');
        }
        card.addEventListener('click', openLetter);
        card.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLetter(); }
        });
    });
    }, 300);
}

function initLetterbox() {
    $('#btn-back-letterbox').addEventListener('click', function() { go('home'); });
}

// ═══════════════════════════════════════════
// Share Letter as Image
// ═══════════════════════════════════════════
async function shareLetter() {
    if (!state.currentLetter) return;
    haptic('tap');

    var canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 900;
    var ctx = canvas.getContext('2d');

    // Background — deep navy with warm gradient
    var grad = ctx.createLinearGradient(0, 0, 640, 900);
    grad.addColorStop(0, '#0d1117');
    grad.addColorStop(0.4, '#1a1510');
    grad.addColorStop(0.7, '#2d231a');
    grad.addColorStop(1, '#0d1117');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 900);

    // Scattered stars
    for (var s = 0; s < 80; s++) {
        var sx = Math.random() * 640;
        var sy = Math.random() * 900;
        var sr = Math.random() * 1.5 + 0.3;
        var sa = Math.random() * 0.6 + 0.15;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,230,200,' + sa + ')';
        ctx.fill();
    }

    // Paper glow behind paper
    var glowGrad = ctx.createRadialGradient(320, 430, 40, 320, 430, 340);
    glowGrad.addColorStop(0, 'rgba(255,207,138,0.08)');
    glowGrad.addColorStop(0.5, 'rgba(255,207,138,0.03)');
    glowGrad.addColorStop(1, 'rgba(255,207,138,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, 640, 900);

    // Paper area with shadow
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = 'rgba(42,32,24,0.85)';
    ctx.beginPath();
    ctx.roundRect(60, 80, 520, 700, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Paper inner border
    ctx.strokeStyle = 'rgba(255,207,138,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(66, 86, 508, 688, 10);
    ctx.stroke();

    // Fold lines
    ctx.strokeStyle = 'rgba(255,220,180,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(80, 90);
    ctx.lineTo(560, 90);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(80, 770);
    ctx.lineTo(560, 770);
    ctx.stroke();

    // "From" text
    ctx.font = '24px "Ma Shan Zheng", serif';
    ctx.fillStyle = 'rgba(255,200,150,0.45)';
    ctx.textAlign = 'center';
    ctx.fillText(I18n.t('misc.canvas_from'), 320, 140);

    // Letter text — wrap manually
    ctx.font = '30px "Ma Shan Zheng", serif';
    ctx.fillStyle = 'rgba(255,230,200,0.85)';
    ctx.textAlign = 'left';
    var text = state.currentLetter.text || '';
    var lines = wrapText(ctx, text, 440);
    var y = 200;
    for (var i = 0; i < lines.length && y < 720; i++) {
        ctx.fillText(lines[i], 100, y);
        y += 48;
    }

    // Date
    var d = new Date(state.currentLetter.date);
    var dateStr = d.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' });
    ctx.font = '16px "Noto Serif SC", serif';
    ctx.fillStyle = 'rgba(255,200,150,0.3)';
    ctx.textAlign = 'right';
    ctx.fillText(dateStr, 540, 750);

    // Brand
    ctx.font = '15px "Noto Serif SC", serif';
    ctx.fillStyle = 'rgba(255,207,138,0.25)';
    ctx.textAlign = 'center';
    ctx.fillText(I18n.t('misc.canvas_brand'), 320, 850);

    // Download
    try {
        var link = document.createElement('a');
        link.download = 'starwish_' + Date.now() + '.png';
        link.href = canvas.toDataURL('image/png');
        link.click();
        haptic('save');
        showToast(I18n.t('toast.image_saved'), 'success');
    } catch (e) {
        showToast(I18n.t('toast.image_fail'), 'error');
    }
}

function wrapText(ctx, text, maxWidth) {
    var words = text.split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < words.length; i++) {
        var test = line + words[i];
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = words[i];
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);
    return lines;
}

// ═══════════════════════════════════════════
// Typewriter Letter Reveal (with cancellation)
// ═══════════════════════════════════════════
var _twTimers = [];
function cancelTypewriter() {
    _twTimers.forEach(function(t) { clearTimeout(t); });
    _twTimers = [];
}
function typewriterReveal(text, element, callback) {
    cancelTypewriter();
    element.innerHTML = '';
    element.classList.add('typewriter');
    // Add blinking cursor
    var cursor = document.createElement('span');
    cursor.className = 'tw-cursor';
    cursor.textContent = '|';
    element.appendChild(cursor);
    var chars = text.split('');
    var i = 0;
    var punctuation = '。！？，、；：';

    function revealNext() {
        if (i >= chars.length) {
            element.classList.remove('typewriter');
            cursor.remove();
            if (callback) callback();
            return;
        }
        var span = document.createElement('span');
        span.className = 'tw-char';
        span.textContent = chars[i];
        element.insertBefore(span, cursor);
        i++;
        var delay = punctuation.indexOf(chars[i - 1]) !== -1 ? 200 : 40;
        var t = setTimeout(revealNext, delay);
        _twTimers.push(t);
    }
    revealNext();
}

// ═══════════════════════════════════════════
// Toast Notification System
// ═══════════════════════════════════════════
function showToast(message, type, duration) {
    type = type || '';
    duration = duration || 2500;
    // Remove existing toasts
    document.querySelectorAll('.toast').forEach(function(t) { t.remove(); });

    var toast = document.createElement('div');
    toast.className = 'toast' + (type ? ' toast-' + type : '');
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(function() {
        toast.classList.add('toast-out');
        setTimeout(function() { toast.remove(); }, 300);
    }, duration);
}

// ═══════════════════════════════════════════
// Haptic Feedback Patterns
// ═══════════════════════════════════════════
function haptic(type) {
    if (!navigator.vibrate) return;
    switch (type) {
        case 'tap': navigator.vibrate(8); break;
        case 'drop': navigator.vibrate(15); break;
        case 'save': navigator.vibrate([30, 50, 30]); break;
        case 'letter': navigator.vibrate([10, 80, 10]); break;
        case 'reply': navigator.vibrate([8, 40, 8, 40, 8]); break;
        case 'swipe': navigator.vibrate(12); break;
        case 'heart': navigator.vibrate([15, 30, 25]); break;
        case 'error': navigator.vibrate([50, 30, 50]); break;
    }
}

// Micro-interaction hover sounds — delegated for performance
(function() {
    var _lastHoverTime = 0;
    document.addEventListener('mouseover', function(e) {
        var btn = e.target.closest('button, .nav-btn, .example-chip, .mood-chip, .cal-day.active, .profile-action-btn, .letter-action-btn, .lang-picker-item');
        if (!btn) return;
        var now = Date.now();
        if (now - _lastHoverTime < 120) return;
        _lastHoverTime = now;
        if (state.soundOn && window.audioEngine && window.audioEngine.ctx) {
            window.audioEngine.playHoverPop();
        }
    });
    document.addEventListener('click', function(e) {
        var navBtn = e.target.closest('.nav-btn');
        if (navBtn && state.soundOn && window.audioEngine && window.audioEngine.ctx) {
            window.audioEngine.playNavSwitch();
        }
    });
})();

// ═══════════════════════════════════════════
// Reading Particles
// ═══════════════════════════════════════════
function addReadingParticles() {
    var paper = $('#letter-paper');
    if (!paper) return;
    var existing = paper.querySelector('.letter-particles');
    if (existing) existing.remove();

    var container = document.createElement('div');
    container.className = 'letter-particles';
    for (var i = 0; i < 8; i++) {
        var dot = document.createElement('div');
        dot.className = 'lp';
        dot.style.left = (10 + Math.random() * 80) + '%';
        dot.style.top = (10 + Math.random() * 80) + '%';
        dot.style.animationDelay = (Math.random() * 4) + 's';
        dot.style.animationDuration = (4 + Math.random() * 3) + 's';
        container.appendChild(dot);
    }
    paper.appendChild(container);
}

// ═══════════════════════════════════════════
// Bottle Breathing Sync
// ═══════════════════════════════════════════
function startBottleBreathing() {
    var scene = $('#bottle-scene');
    if (scene) scene.classList.add('breathing');
}
function stopBottleBreathing() {
    var scene = $('#bottle-scene');
    if (scene) scene.classList.remove('breathing');
}

// ═══════════════════════════════════════════
// Mood Tracking Page
// ═══════════════════════════════════════════
function renderMoodPage() {
    var now = new Date();
    var calContainer = $('#mood-calendar-container');
    var trendContainer = $('#mood-trend-container');
    var statsContainer = $('#mood-stats-container');

    // Sync from server in background, then re-render
    MoodTracker.syncFromServer().then(function(serverMoods) {
        if (serverMoods) renderMoodPage();
    });

    if (calContainer) MoodTracker.renderCalendar(calContainer, now.getFullYear(), now.getMonth());
    if (trendContainer) MoodTracker.renderTrend(trendContainer, 7);
    if (statsContainer) MoodTracker.renderStats(statsContainer);

    // Mood insight text
    var recent = MoodTracker.getRecentMoods(7);
    var insightEl = $('#mood-insight');
    if (insightEl && recent.length > 0) {
        var lateNight = recent.filter(function(m) {
            var h = new Date(m.date).getHours();
            return h >= 23 || h < 5;
        }).length;
        var freq = {};
        recent.forEach(function(m) { freq[m.mood] = (freq[m.mood] || 0) + 1; });
        var top = Object.keys(freq).sort(function(a, b) { return freq[b] - freq[a]; })[0];
        var label = MoodTracker.getMoodLabels()[top] || '';
        var text = I18n.t('mood.insight_days', {n: recent.length});
        if (lateNight > 0) text += I18n.t('mood.insight_night', {n: lateNight});
        if (label) text += I18n.t('mood.insight_top', {mood: label});
        text += '。';
        insightEl.textContent = text;
        insightEl.style.display = '';
    } else if (insightEl) {
        insightEl.style.display = 'none';
    }
}

// Data export
function exportMoodData() {
    var moods = MoodTracker.getMoods();
    var letters = getLetters();
    var data = {
        exportDate: new Date().toISOString(),
        user: UserSystem.getUser(),
        totalMoods: moods.length,
        totalLetters: letters.length,
        moods: moods,
        letters: letters.map(function(l) {
            return { input: l.input, text: l.text, date: l.date, mood: l.mood };
        })
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'starwish-data-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast(I18n.t('toast.exported'), 'success');
}

// ═══════════════════════════════════════════
// Onboarding
// ═══════════════════════════════════════════

function initOnboard() {
    var _onboardStep = 1;
    var steps = $$('.onboard-step');
    var dots = $$('.ob-dot');
    var nextBtn = $('#btn-onboard-next');
    var nextText = $('#onboard-next-text');
    var skipBtn = $('#btn-onboard-skip');
    var nicknameWrap = $('#onboard-nickname');
    var nameInput = $('#onboard-name-input');
    var startBtn = $('#btn-onboard-start');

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
        finishOnboard(null);
    });

    nameInput.addEventListener('input', function() {
        startBtn.disabled = !nameInput.value.trim();
    });
    nameInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && nameInput.value.trim()) startBtn.click();
    });

    startBtn.addEventListener('click', function() {
        var name = nameInput.value.trim();
        if (!name) return;
        finishOnboard(name);
    });

    async function finishOnboard(nickname) {
        localStorage.setItem('starwish_onboarded', '1');
        if (nickname) {
            await UserSystem.login(nickname);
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

// ═══════════════════════════════════════════
// Login Page
// ═══════════════════════════════════════════
function initLogin() {
    var input = $('#login-nickname');
    var pwInput = $('#login-password');
    var btn = $('#btn-login');

    input.addEventListener('input', function() {
        btn.disabled = !input.value.trim();
    });

    btn.addEventListener('click', async function() {
        var name = input.value.trim();
        if (!name) return;
        var password = (pwInput && pwInput.value) || '';
        await UserSystem.login(name, password);
        var uid = getCurrentUserId();
        MoodTracker.setStorageKey('starwish_' + uid + '_moods');
        UserSystem.setCloudKey('starwish_' + uid + '_cloud');
        haptic('tap');
        go('home');
        updateProfileNav();
    });

    // Enter key
    input.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && input.value.trim()) btn.click();
    });
    if (pwInput) pwInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && input.value.trim()) btn.click();
    });
}

// ═══════════════════════════════════════════
// Profile Page
// ═══════════════════════════════════════════
function initProfile() {
    $('#btn-back-profile').addEventListener('click', function() { go('home'); });

    // Switch account — modal UI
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

    // Export backup — JSON download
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

    // Safety & Privacy navigation
    $('#btn-goto-safety').addEventListener('click', function() { go('safety'); });
    $('#btn-goto-privacy').addEventListener('click', function() { go('privacy'); });

    // Subscription navigation
    $('#btn-subscribe').addEventListener('click', function() { go('subscribe'); updatePlanCards(); });
    $('#btn-back-subscribe').addEventListener('click', function() { go('profile'); });

    // Feedback
    $('#btn-feedback').addEventListener('click', function() {
        var msg = prompt(I18n.t('modal.feedback_prompt'));
        if (!msg || msg.trim().length < 2) return;
        API.post('/api/feedback', { type: 'user', message: msg.trim(), page: state.page }).then(function() {
            showToast(I18n.t('toast.feedback_thanks'), 'success');
        }).catch(function() {
            showToast(I18n.t('toast.feedback_fail'), 'error');
        });
    });

    // Logout
    $('#btn-logout').addEventListener('click', function() {
        if (confirm(I18n.t('modal.confirm_logout'))) {
            clearAllIntervals();
            UserSystem.logout();
            haptic('tap');
            updateProfileNav();
            // Re-create essential intervals after clear
            trackedInterval(updateGreeting, 60000);
            trackedInterval(updateOceanCycle, 300000);
            if (['profile', 'mood', 'letterbox', 'drift'].indexOf(state.page) !== -1) {
                go('home');
            }
        }
    });

    // Delete account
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
        // Re-create essential intervals after clear
        trackedInterval(updateGreeting, 60000);
        trackedInterval(updateOceanCycle, 300000);
        go('login');
    });
}

// Modal helpers
var _modalPrevFocus = null;
var _modalTrapHandler = null;

function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    _modalPrevFocus = document.activeElement;
    el.style.display = 'flex';
    var firstBtn = el.querySelector('button, [tabindex]');
    if (firstBtn) firstBtn.focus();

    _modalTrapHandler = function(e) {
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
    el.addEventListener('keydown', _modalTrapHandler);
}
function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.style.display = 'none';
    if (_modalTrapHandler) { el.removeEventListener('keydown', _modalTrapHandler); _modalTrapHandler = null; }
    if (_modalPrevFocus && _modalPrevFocus.focus) { _modalPrevFocus.focus(); _modalPrevFocus = null; }
}

// ── Profile API ──
async function loadProfileFromServer() {
    try {
        var res = await API.get('/api/user/profile');
        if (res.ok) {
            var data = await res.json();
            return data; // { nickname, avatar, plan, createdAt, ... }
        }
    } catch (e) { /* offline */ }
    return null;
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

    // Try loading profile from server
    var serverProfile = await loadProfileFromServer();
    if (serverProfile) {
        user.nickname = serverProfile.nickname || user.nickname;
        user.avatar = UserSystem.getUser && serverProfile.avatar ? serverProfile.avatar : user.avatar;
    }

    var letters = getLetters();
    var moodStats = MoodTracker.getMoodStats();
    var streak = MoodTracker.getStreak();
    var totalMoods = Object.values(moodStats).reduce(function(a, b) { return a + b; }, 0);

    var avatar = $('#profile-avatar');
    avatar.style.background = user.avatar;
    avatar.textContent = user.nickname.charAt(0).toUpperCase();

    $('#profile-name').textContent = user.nickname;
    $('#profile-id').textContent = 'ID: ' + user.id;
    $('#stat-letters').textContent = letters.length;
    $('#stat-days').textContent = streak;

    // Nickname edit
    var nameEl = $('#profile-name');
    nameEl.style.cursor = 'pointer';
    nameEl.onclick = function() {
        var newName = prompt(I18n.t('profile.edit_nickname'), user.nickname);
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
    } else {
        navProfile.style.display = 'none';
    }
}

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
        // Update letter quota display
        API.get('/api/user/quota').then(function(res) {
            if (res.ok) res.json().then(function(data) {
                var el = $('#pour-quota');
                if (el && data.letters) {
                    el.textContent = data.letters.limit === Infinity ? '' : I18n.t('pour.quota', {remaining: data.letters.remaining, limit: data.letters.limit}) || '';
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
            // Auth guard: redirect to login if not logged in
            if (!UserSystem.isLoggedIn() && page !== 'home') {
                go('login');
                return;
            }
            if (page === 'drift') go('drift');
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
            if (state.page === 'pour' && !$('#btn-submit-pour').disabled) {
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
        // Auto-remove after 5 minutes
        setTimeout(function() {
            document.body.classList.remove('easter-egg-nightowl');
            var b = document.querySelector('.easter-egg-nightowl-badge');
            if (b) b.remove();
        }, 5 * 60 * 1000);
    } else {
        // Outside 3:00-3:05 window — clean up if still present
        document.body.classList.remove('easter-egg-nightowl');
        var b = document.querySelector('.easter-egg-nightowl-badge');
        if (b) b.remove();
    }
}

// ═══════════════════════════════════════════
// Init
// ═══════════════════════════════════════════
async function init() {
    // Fetch server config (VAPID key, etc.)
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

    // Each init isolated with try-catch
    var inits = [initBottle, initPour, initWait, initLetter, initDrift, initLetterbox, initLogin, initOnboard, initProfile];
    inits.forEach(function(fn) {
        try { fn(); } catch (e) { console.warn('[Init] ' + fn.name + ' failed:', e); }
    });

    try { initEvents(); } catch (e) { console.warn('[Init] initEvents failed:', e); }

    // Keyboard dismiss: restore scroll position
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

    // Initialize per-user storage keys
    var uid = getCurrentUserId();
    MoodTracker.setStorageKey('starwish_' + uid + '_moods');
    UserSystem.setCloudKey('starwish_' + uid + '_cloud');

    // Auto-login check
    if (!UserSystem.isLoggedIn()) {
        await UserSystem.autoLogin();
        uid = getCurrentUserId();
        MoodTracker.setStorageKey('starwish_' + uid + '_moods');
        UserSystem.setCloudKey('starwish_' + uid + '_cloud');
    }
    if (!UserSystem.isLoggedIn()) {
        if (!isOnboarded()) {
            // First visit: show onboard page (JS-controlled, no HTML flash)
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
        // Returning user: go directly to home
        go('home');
    }
    updateProfileNav();

    // Network status: show offline indicator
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
        // Auto-sync data from server when back online
        if (UserSystem.isLoggedIn()) {
            MoodTracker.syncFromServer();
            loadLettersFromServer().then(function(letters) {
                if (letters) saveLettersLocal(letters);
            });
        }
    });

    // Session persistence: save current page, restore on refresh
    try {
        var savedPage = sessionStorage.getItem('starwish_page');
        var validPages = ['home', 'drift', 'mood', 'letterbox', 'profile'];
        if (savedPage && validPages.indexOf(savedPage) !== -1 && savedPage !== state.page && UserSystem.isLoggedIn()) {
            go(savedPage);
        }
    } catch (e) {}

    // Request push notification permission (non-blocking)
    if ('Notification' in window && 'serviceWorker' in navigator && UserSystem.isLoggedIn()) {
        if (Notification.permission === 'default') {
            // Don't auto-request — wait for user action in settings
        } else if (Notification.permission === 'granted') {
            subscribePush();
        }
    }
}

async function subscribePush() {
    try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
        var vapidKey = CONFIG && CONFIG.VAPID_PUBLIC_KEY;
        if (!vapidKey) return; // No VAPID key configured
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

async function unsubscribePush() {
    try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
        var reg = await navigator.serviceWorker.ready;
        var sub = await reg.pushManager.getSubscription();
        if (sub) {
            API.post('/api/notifications/unsubscribe', { endpoint: sub.endpoint });
            await sub.unsubscribe();
        }
    } catch (e) {}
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

// ── Subscription / Payment ──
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
    var user = UserSystem.getUser();
    if (!user) {
        showToast(I18n.t('toast.not_logged_in'), 'error');
        go('login');
        return;
    }
    try {
        var raw = await API.post('/api/pay/checkout', { plan: plan });
        var data = await raw.json();
        if (data && data.url) {
            window.location.href = data.url;
        } else if (data && data.error) {
            // Stripe not configured or server error — demo mode: upgrade locally
            user.plan = plan;
            localStorage.setItem('starwish_user', JSON.stringify(user));
            showToast(I18n.t('subscribe.upgrade_demo'), 'success');
            go('profile');
        }
    } catch (e) {
        // Server unreachable — demo mode: upgrade locally
        user.plan = plan;
        localStorage.setItem('starwish_user', JSON.stringify(user));
        showToast(I18n.t('subscribe.upgrade_demo'), 'success');
        go('profile');
    }
}

// Handle payment success/cancel redirect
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
