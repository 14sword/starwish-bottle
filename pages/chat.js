/**
 * pages/chat.js — AI chat, streaming, pour, wait, letter pages
 */
var _waitInterval = null;
var _streamAbort = null;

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
    var dateStr = _fmtDate(now, true);
    letterDate.textContent = dateStr;

    _streamAbort = new AbortController();
    var timeoutId = setTimeout(function() { _streamAbort.abort(); }, CONFIG.TIMEOUT_MS);
    var lastVisit = getLastVisit();

    try {
        var history = state.currentLetter ? state.currentLetter.history || [] : [];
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

        persistHistory(state.currentLetter.history);
        setLastVisit();

        if (state.soundOn && window.audioEngine) window.audioEngine.playLetterChime();

        var announceEl = document.getElementById('stream-announce');
        if (announceEl && state.letterText) {
            announceEl.textContent = I18n.t('letter.announce');
        }

        setTimeout(function() {
            go('letter');
            setTimeout(function() {
                typewriterReveal(state.letterText, letterTextEl, function() {
                    addReadingParticles();
                });
            }, 400);
        }, 800);
    }
}

function initLetter() {
    var saving = false;
    $('#btn-save-letter').addEventListener('click', async function() {
        if (!state.currentLetter || saving) return;
        saving = true;

        try {
            var serverOk = await saveLetterToServer(state.currentLetter);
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
        } catch (e) {
            showToast(I18n.t('toast.save_failed'), 'error');
        } finally {
            saving = false;
        }
    });

    $('#btn-back-letter').addEventListener('click', function() { go('home'); });

    $('#btn-read-aloud').addEventListener('click', function() {
        if (window.speechSynthesis.speaking) {
            window.speechSynthesis.cancel();
            this.classList.remove('reading');
            return;
        }
        var utter = new SpeechSynthesisUtterance(state.letterText);
        var langMap = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR' };
        utter.lang = langMap[I18n.getLang()] || 'zh-CN';
        utter.rate = 0.9;
        var btn = this;
        utter.onend = function() { btn.classList.remove('reading'); };
        btn.classList.add('reading');
        window.speechSynthesis.speak(utter);
    });

    // Reply section
    var replyInput = $('#reply-input');
    var replyBtn = $('#btn-send-reply');
    var replySection = $('#reply-section');

    if (replyInput) {
        replyInput.addEventListener('input', function() {
            replyBtn.disabled = !replyInput.value.trim();
        });
    }

    if (replyBtn) {
        replyBtn.addEventListener('click', async function() {
            var text = replyInput.value.trim();
            if (!text) return;
            replyInput.value = '';
            replyBtn.disabled = true;

            state.currentLetter.history.push({ role: 'user', content: text });

            var replyTextEl = $('#reply-text');
            replyTextEl.textContent = '';
            replyTextEl.classList.add('streaming');

            try {
                var ctrl = new AbortController();
                var timer = setTimeout(function() { ctrl.abort(); }, CONFIG.TIMEOUT_MS);
                var res = await fetch(CONFIG.API_REPLY_STREAM, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        history: state.currentLetter.history.slice(-8),
                        lang: I18n.getLang()
                    }),
                    signal: ctrl.signal
                });
                clearTimeout(timer);

                var reader = res.body.getReader();
                var decoder = new TextDecoder();
                var buffer = '';
                var replyText = '';

                while (true) {
                    var r = await reader.read();
                    if (r.done) break;
                    buffer += decoder.decode(r.value, { stream: true });
                    var lines = buffer.split('\n');
                    buffer = lines.pop();
                    for (var i = 0; i < lines.length; i++) {
                        var t = lines[i].trim();
                        if (!t || t.startsWith(':') || t === 'data: [DONE]' || !t.startsWith('data: ')) continue;
                        try {
                            var m = JSON.parse(t.slice(6));
                            if (m.token) {
                                replyText += m.token;
                                replyTextEl.textContent = replyText;
                            }
                        } catch (e) {}
                    }
                }

                state.currentLetter.history.push({ role: 'ai', content: replyText });
                state.letterText = replyText;
                persistHistory(state.currentLetter.history);
                haptic('reply');
            } catch (e) {
                replyTextEl.textContent = I18n.t('error.server');
            } finally {
                replyTextEl.classList.remove('streaming');
            }
        });
    }

    // Toggle reply section
    var toggleReply = $('#btn-toggle-reply');
    if (toggleReply) {
        toggleReply.addEventListener('click', function() {
            replySection.classList.toggle('reply-hidden');
            if (!replySection.classList.contains('reply-hidden')) {
                replyInput.focus();
            }
        });
    }
}

function typewriterReveal(text, el, onDone) {
    var i = 0;
    var speed = 30;
    el.textContent = '';
    el.classList.add('streaming');

    function type() {
        if (i < text.length) {
            el.textContent += text.charAt(i);
            i++;
            if (i % 5 === 0) haptic('tap');
            setTimeout(type, speed);
        } else {
            el.classList.remove('streaming');
            if (onDone) onDone();
        }
    }
    type();
}

function addReadingParticles() {
    for (var i = 0; i < 5; i++) {
        (function(idx) {
            var p = document.createElement('div');
            p.style.cssText = 'position:fixed;pointer-events:none;width:4px;height:4px;border-radius:50%;z-index:999;background:var(--warm);opacity:0.8;transition:all 1s ease-out;';
            p.style.left = (30 + Math.random() * 40) + 'vw';
            p.style.top = (30 + Math.random() * 30) + 'vh';
            document.body.appendChild(p);
            requestAnimationFrame(function() {
                p.style.transform = 'translateY(-' + (50 + Math.random() * 50) + 'px) scale(0)';
                p.style.opacity = '0';
            });
            setTimeout(function() { p.remove(); }, 1000);
        })(i);
    }
}

function initPour() {
    var input = $('#pour-input');
    var count = $('#char-count');
    var submitBtn = $('#btn-submit-pour');
    var chips = $$('.mood-chip');
    var miniWater = $('#mini-water-rect');

    input.addEventListener('input', function() {
        state.inputText = input.value;
        count.textContent = input.value.length + '/' + CONFIG.MAX_CHARS;
        submitBtn.disabled = !input.value.trim();

        var pct = Math.min(input.value.length / CONFIG.MAX_CHARS, 1);
        miniWater.setAttribute('y', 165 - pct * 40);
        miniWater.setAttribute('height', 10 + pct * 50);

        var mini = $('.pour-bottle-mini');
        if (mini) {
            mini.style.transform = 'rotate(' + ((Math.random() - 0.5) * 3) + 'deg)';
            setTimeout(function() { mini.style.transform = ''; }, 150);
        }

        spawnTypingParticle(input);
    });

    input.addEventListener('input', function() {
        var maxH = window.innerWidth < 480 ? window.innerHeight * 0.3 : 160;
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, maxH) + 'px';
    });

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

            if (state.soundOn && window.audioEngine && state.mood) {
                window.audioEngine.transitionMood(state.mood);
            }
        });
    });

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

    var submitting = false;
    submitBtn.addEventListener('click', function() {
        if (!state.inputText.trim() || submitting) return;
        submitting = true;
        submitBtn.disabled = true;

        haptic('drop');
        if (state.soundOn && window.audioEngine) window.audioEngine.playWaterDrop();

        if (state.mood) MoodTracker.recordMood(state.mood, state.inputText);

        var inputWrap = $('.pour-input-wrap');
        var miniBottle = $('.pour-bottle-mini');
        var dropEl = $('#pour-drop');
        var particles = [];
        var inputRect = inputWrap.getBoundingClientRect();
        var bottleRect = miniBottle ? miniBottle.getBoundingClientRect() : null;
        var targetX = bottleRect ? bottleRect.left + bottleRect.width / 2 : window.innerWidth / 2;
        var targetY = bottleRect ? bottleRect.top + 20 : window.innerHeight * 0.6;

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

        inputWrap.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
        inputWrap.style.opacity = '0';
        inputWrap.style.transform = 'scale(0.95)';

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

        if (miniBottle) {
            miniBottle.style.transition = 'filter 0.5s ease';
            miniBottle.style.filter = 'drop-shadow(0 0 12px rgba(255,207,138,0.5))';
        }

        setTimeout(function() {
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
