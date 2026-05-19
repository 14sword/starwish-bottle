/**
 * pages/letterbox.js — Letterbox, letter list, reading, sharing
 */
var _letterboxGen = 0;

async function renderLetterbox() {
    var gen = ++_letterboxGen;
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

    container.innerHTML = '<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>';

    setTimeout(function() {
        if (gen !== _letterboxGen) return;
        var html = '';

        if (letters.length > 1) {
            var rIdx = Math.floor(Math.random() * (letters.length - 1));
            if (rIdx === 0 && letters.length > 2) rIdx = Math.floor(Math.random() * (letters.length - 1)) + 1;
            var rec = letters[rIdx];
            var recExcerpt = (rec.text || rec.input || '').slice(0, 60);
            var recD = new Date(rec.date);
            var recDateStr = _fmtDate(recD);
            html += '<div class="letter-rec-card" data-rec="' + rIdx + '" role="button" tabindex="0" aria-label="' + I18n.t('letterbox.recommend') + '">' +
                '<p class="letter-rec-label">' + I18n.t('letterbox.recommend') + '</p>' +
                '<p class="letter-rec-text">' + escapeHtml(recExcerpt) + (rec.text && rec.text.length > 60 ? '...' : '') + '</p>' +
                '<p class="letter-rec-date">' + recDateStr + '</p>' +
                '</div>';
        }

        html += letters.map(function(l, i) {
            var d = new Date(l.date);
            var dateStr = _fmtDate(d);
            var excerpt = l.text || l.input || '';
            return '<div class="saved-letter-card" data-i="' + i + '" style="animation-delay:' + (i * 0.05) + 's" role="button" tabindex="0" aria-label="' + I18n.t('letterbox.aria_view') + '">' +
                '<button class="letter-delete-btn" data-idx="' + i + '" aria-label="' + I18n.t('letterbox.aria_delete') + '">&times;</button>' +
                '<p class="saved-letter-excerpt">' + escapeHtml(excerpt) + '</p>' +
                '<p class="saved-letter-date">' + dateStr + '</p>' +
                '</div>';
        }).join('');

        container.innerHTML = html;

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
                    $('#letter-date').textContent = _fmtDate(d2, true);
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
            var delBtn = card.querySelector('.letter-delete-btn');
            if (delBtn) {
                delBtn.addEventListener('click', async function(e) {
                    e.stopPropagation();
                    var yes = await showConfirm(I18n.t('modal.confirm_delete_letter'), { danger: true });
                    if (yes) {
                        var idx = parseInt(this.dataset.idx);
                        var allLetters = getLetters();
                        var letter = allLetters[idx];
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
                $('#letter-date').textContent = _fmtDate(d, true);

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

async function shareLetter() {
    if (!state.currentLetter) return;
    haptic('tap');

    var canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 900;
    var ctx = canvas.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 640, 900);
    grad.addColorStop(0, '#0d1117');
    grad.addColorStop(0.4, '#1a1510');
    grad.addColorStop(0.7, '#2d231a');
    grad.addColorStop(1, '#0d1117');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 900);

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

    var glowGrad = ctx.createRadialGradient(320, 430, 40, 320, 430, 340);
    glowGrad.addColorStop(0, 'rgba(255,207,138,0.08)');
    glowGrad.addColorStop(0.5, 'rgba(255,207,138,0.03)');
    glowGrad.addColorStop(1, 'rgba(255,207,138,0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, 640, 900);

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

    // Title
    ctx.fillStyle = 'rgba(255,207,138,0.6)';
    ctx.font = '16px serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦ ' + I18n.t('letterbox.share_title') + ' ✦', 320, 130);

    // Letter text
    ctx.fillStyle = 'rgba(255,230,200,0.85)';
    ctx.font = '18px serif';
    ctx.textAlign = 'left';
    var text = state.letterText || '';
    var lines = [];
    var line = '';
    var maxWidth = 440;
    for (var c = 0; c < text.length; c++) {
        line += text[c];
        if (ctx.measureText(line).width > maxWidth || text[c] === '\n') {
            lines.push(line.replace('\n', ''));
            line = '';
        }
    }
    if (line) lines.push(line);
    var y = 180;
    for (var l = 0; l < lines.length && y < 700; l++) {
        ctx.fillText(lines[l], 100, y);
        y += 30;
    }

    // Date
    ctx.fillStyle = 'rgba(255,207,138,0.4)';
    ctx.font = '14px serif';
    ctx.textAlign = 'right';
    var d = new Date(state.currentLetter.date);
    ctx.fillText(_fmtDate(d, true), 540, 740);

    // Watermark
    ctx.fillStyle = 'rgba(255,207,138,0.2)';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Star Wish Bottle ✦', 320, 770);

    try {
        var blob = await new Promise(function(resolve) { canvas.toBlob(resolve, 'image/png'); });
        if (navigator.share && navigator.canShare) {
            var file = new File([blob], 'starwish-letter.png', { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: 'Star Wish Bottle' });
                return;
            }
        }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'starwish-letter-' + Date.now() + '.png';
        a.click();
        URL.revokeObjectURL(url);
        showToast(I18n.t('toast.image_saved'), 'success');
    } catch (e) {
        if (e.name !== 'AbortError') showToast(I18n.t('toast.share_failed'), 'error');
    }
}
