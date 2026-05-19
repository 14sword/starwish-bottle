/**
 * 星愿瓶 — 心情追踪模块
 * 心情日历、趋势图、统计
 */
const MoodTracker = (function() {
    var storageKey = 'starwish_moods';

    function setStorageKey(key) { storageKey = key; }

    function esc(s) {
        if (!s) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    const MOOD_COLORS = {
        vent: '#5c7cfa',
        overthink: '#748ffc',
        fear: '#9775fa',
        push: '#ffa94d',
        reassure: '#ffd43b',
        curious: '#69db7c'
    };

    function getMoodLabels() {
        return {
            vent: I18n.t('mood.label_1'),
            overthink: I18n.t('mood.label_2'),
            fear: I18n.t('mood.label_3'),
            push: I18n.t('mood.label_4'),
            reassure: I18n.t('mood.label_5'),
            curious: I18n.t('mood.label_6')
        };
    }

    function getMoods() {
        try { return JSON.parse(localStorage.getItem(storageKey) || '[]'); }
        catch (e) { return []; }
    }

    function saveMoods(moods) {
        try { localStorage.setItem(storageKey, JSON.stringify(moods)); }
        catch (e) {
            if (e.name === 'QuotaExceededError' && window.showToast) {
                showToast(I18n.t('toast.quota_mood'), 'error');
            }
        }
    }

    // ── Server sync ──
    async function syncFromServer() {
        try {
            var res = await API.get('/api/moods?limit=365');
            if (res.ok) {
                var data = await res.json();
                if (data.moods && data.moods.length) {
                    var serverMoods = data.moods.map(function(m) {
                        return { mood: m.mood, text: m.text || '', date: m.date || m.createdAt || toLocalDate(new Date()) };
                    });
                    // Merge: keep local moods not yet on server, then add server moods
                    var local = getMoods();
                    function _dateKey(d) { return String(d).slice(0, 10); }
                    var serverDates = new Set(serverMoods.map(function(m) { return _dateKey(m.date) + '|' + m.mood; }));
                    var unsynced = local.filter(function(m) { return !serverDates.has(_dateKey(m.date) + '|' + m.mood); });
                    var merged = unsynced.concat(serverMoods);
                    merged.sort(function(a, b) { return new Date(b.date) - new Date(a.date); });
                    if (merged.length > 365) merged = merged.slice(0, 365);
                    saveMoods(merged);
                    return merged;
                }
            }
        } catch (e) { /* offline */ }
        return null;
    }

    async function getStatsFromServer() {
        try {
            var res = await API.get('/api/moods/stats');
            if (res.ok) {
                var data = await res.json();
                return data; // { freq: {...}, streak: N, total: N }
            }
        } catch (e) { /* offline */ }
        return null;
    }

    // Local date string (YYYY-MM-DD) — avoids UTC shift from toISOString
    function toLocalDate(d) {
        var y = d.getFullYear();
        var m = d.getMonth() + 1;
        var day = d.getDate();
        return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
    }

    function recordMood(mood, text) {
        if (!mood) return;
        // Try server first
        API.post('/api/moods', { mood: mood, text: text || '' }).catch(function() {});
        // Always save locally for instant UI
        var moods = getMoods();
        moods.push({
            mood: mood,
            text: text || '',
            date: toLocalDate(new Date())
        });
        // Keep last 365 entries
        if (moods.length > 365) moods = moods.slice(-365);
        saveMoods(moods);
    }

    function getMoodsByMonth(year, month) {
        var moods = getMoods();
        var result = {};
        moods.forEach(function(m) {
            var d = new Date(m.date);
            // Use local date components to avoid UTC shift
            if (d.getFullYear() === year && d.getMonth() === month) {
                var day = d.getDate();
                if (!result[day]) result[day] = [];
                result[day].push(m.mood);
            }
        });
        return result;
    }

    function getRecentMoods(days) {
        days = days || 7;
        var moods = getMoods();
        var cutoff = Date.now() - days * 86400000;
        return moods.filter(function(m) {
            return new Date(m.date).getTime() > cutoff;
        });
    }

    function getMoodStats() {
        var moods = getMoods();
        var stats = {};
        Object.keys(getMoodLabels()).forEach(function(k) { stats[k] = 0; });
        moods.forEach(function(m) {
            if (stats[m.mood] !== undefined) stats[m.mood]++;
        });
        return stats;
    }

    function getStreak() {
        var moods = getMoods();
        if (!moods.length) return 0;
        var streak = 0;
        var today = new Date();
        today.setHours(0, 0, 0, 0);

        for (var i = 0; i < 365; i++) {
            var checkDate = new Date(today);
            checkDate.setDate(checkDate.getDate() - i);
            var dateStr = toLocalDate(checkDate);
            var hasMood = moods.some(function(m) {
                return toLocalDate(new Date(m.date)) === dateStr;
            });
            if (hasMood) streak++;
            else break;
        }
        return streak;
    }

    // Render calendar heatmap
    function renderCalendar(container, year, month) {
        var moods = getMoodsByMonth(year, month);
        var firstDay = new Date(year, month, 1).getDay();
        var daysInMonth = new Date(year, month + 1, 0).getDate();
        var today = new Date();

        var html = '<div class="mood-calendar">';
        html += '<div class="cal-header">';
        html += '<span class="cal-title">' + (month + 1) + esc(I18n.t('mood.month_suffix')) + ' ' + year + '</span>';
        html += '</div>';
        html += '<div class="cal-weekdays">';
        var weekdays = [I18n.t('mood.week_sun'), I18n.t('mood.week_mon'), I18n.t('mood.week_tue'), I18n.t('mood.week_wed'), I18n.t('mood.week_thu'), I18n.t('mood.week_fri'), I18n.t('mood.week_sat')];
        weekdays.forEach(function(w) { html += '<span>' + esc(w) + '</span>'; });
        html += '</div>';
        html += '<div class="cal-grid">';

        // Empty cells before first day
        for (var e = 0; e < firstDay; e++) {
            html += '<span class="cal-day empty"></span>';
        }

        for (var d = 1; d <= daysInMonth; d++) {
            var isToday = (today.getFullYear() === year && today.getMonth() === month && today.getDate() === d);
            var dayMoods = moods[d];
            var color = dayMoods ? MOOD_COLORS[dayMoods[dayMoods.length - 1]] : '';
            var cls = 'cal-day' + (isToday ? ' today' : '') + (color ? ' active' : '');
            var style = color ? 'background:' + color + '30;border-color:' + color + '60;' : '';
            var title = dayMoods ? dayMoods.length + esc(I18n.t('mood.records')) : '';
            html += '<span class="' + cls + '" style="' + style + '" title="' + esc(title) + '">' + d + '</span>';
        }

        html += '</div></div>';
        container.innerHTML = html;
    }

    // Render trend chart — canvas-based smooth area chart with animated draw
    function renderTrend(container, days) {
        days = days || 7;
        var recent = getRecentMoods(days);
        var now = new Date();
        var dayData = [];
        var moodOrder = Object.keys(MOOD_COLORS);

        for (var i = days - 1; i >= 0; i--) {
            var d = new Date(now);
            d.setDate(d.getDate() - i);
            var dateStr = toLocalDate(d);
            var dayMoods = recent.filter(function(m) {
                return toLocalDate(new Date(m.date)) === dateStr;
            });
            var freq = {};
            moodOrder.forEach(function(k) { freq[k] = 0; });
            dayMoods.forEach(function(m) { if (freq[m.mood] !== undefined) freq[m.mood]++; });
            dayData.push({ date: d, freq: freq, total: dayMoods.length });
        }

        var maxCount = Math.max.apply(null, dayData.map(function(d) { return d.total; })) || 1;

        // Build HTML
        var html = '<div class="mood-trend">';
        html += '<div class="trend-title">' + esc(I18n.t('mood.trend_title', {days: days})) + '</div>';
        html += '<div class="trend-canvas-wrap"><canvas class="trend-canvas" width="600" height="220"></canvas></div>';
        // Legend
        html += '<div class="trend-legend">';
        moodOrder.forEach(function(k) {
            html += '<span class="trend-legend-item"><span class="trend-legend-dot" style="background:' + MOOD_COLORS[k] + '"></span>' + esc(getMoodLabels()[k]) + '</span>';
        });
        html += '</div></div>';
        container.innerHTML = html;

        // Draw on canvas
        var canvas = container.querySelector('.trend-canvas');
        if (!canvas) return;
        var dpr = window.devicePixelRatio || 1;
        var W = canvas.clientWidth * dpr;
        var H = canvas.clientHeight * dpr;
        canvas.width = W;
        canvas.height = H;
        canvas.style.width = canvas.clientWidth + 'px';
        canvas.style.height = canvas.clientHeight + 'px';
        var ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        W = W / dpr;
        H = H / dpr;
        var padX = 40;
        var padTop = 20;
        var padBot = 36;
        var chartH = H - padTop - padBot;
        var chartW = W - padX * 2;

        function hexToRgb(hex) {
            var r = parseInt(hex.slice(1, 3), 16);
            var g = parseInt(hex.slice(3, 5), 16);
            var b = parseInt(hex.slice(5, 7), 16);
            return { r: r, g: g, b: b };
        }

        function drawFrame(progress) {
            ctx.clearRect(0, 0, W, H);

            // Grid lines
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.lineWidth = 1;
            for (var g = 0; g <= 4; g++) {
                var gy = padTop + (chartH / 4) * g;
                ctx.beginPath();
                ctx.moveTo(padX, gy);
                ctx.lineTo(W - padX, gy);
                ctx.stroke();
            }

            // Day labels on X axis
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            dayData.forEach(function(d, idx) {
                var x = padX + (chartW / (dayData.length - 1 || 1)) * idx;
                var label = (d.date.getMonth() + 1) + '/' + d.date.getDate();
                ctx.fillText(label, x, H - 10);
            });

            // Draw stacked areas for each mood type (bottom to top)
            var visibleMoods = moodOrder.filter(function(k) {
                return dayData.some(function(d) { return d.freq[k] > 0; });
            });
            if (visibleMoods.length === 0) visibleMoods = [moodOrder[0]];

            // Compute stacked values
            var stacked = dayData.map(function(d) {
                var cumul = 0;
                var layers = [];
                visibleMoods.forEach(function(k) {
                    var base = cumul;
                    cumul += d.freq[k];
                    layers.push({ mood: k, base: base, top: cumul });
                });
                return { total: cumul || 1, layers: layers };
            });

            visibleMoods.forEach(function(moodKey, moodIdx) {
                var rgb = hexToRgb(MOOD_COLORS[moodKey]);
                var pts = [];
                var basePts = [];

                dayData.forEach(function(d, i) {
                    var x = padX + (chartW / (dayData.length - 1 || 1)) * i;
                    var layer = stacked[i].layers[moodIdx];
                    var maxY = stacked[i].total || 1;
                    var topVal = (layer.top / maxCount) * chartH * progress;
                    var baseVal = (layer.base / maxCount) * chartH * progress;
                    pts.push({ x: x, y: padTop + chartH - topVal });
                    basePts.push({ x: x, y: padTop + chartH - baseVal });
                });

                // Smooth curve
                function drawSmoothCurve(points) {
                    if (points.length < 2) return;
                    ctx.beginPath();
                    ctx.moveTo(points[0].x, points[0].y);
                    for (var p = 1; p < points.length; p++) {
                        var prev = points[p - 1];
                        var cur = points[p];
                        var cpx = (prev.x + cur.x) / 2;
                        ctx.bezierCurveTo(cpx, prev.y, cpx, cur.y, cur.x, cur.y);
                    }
                }

                // Area fill
                drawSmoothCurve(pts);
                for (var b = basePts.length - 1; b >= 0; b--) {
                    if (b === basePts.length - 1) ctx.lineTo(basePts[b].x, basePts[b].y);
                    else {
                        var bn = basePts[b + 1];
                        var bc = basePts[b];
                        var cpx2 = (bn.x + bc.x) / 2;
                        ctx.bezierCurveTo(cpx2, bn.y, cpx2, bc.y, bc.x, bc.y);
                    }
                }
                ctx.closePath();
                var grad = ctx.createLinearGradient(0, padTop, 0, padTop + chartH);
                grad.addColorStop(0, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.35)');
                grad.addColorStop(1, 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.03)');
                ctx.fillStyle = grad;
                ctx.fill();

                // Line stroke
                drawSmoothCurve(pts);
                ctx.strokeStyle = 'rgba(' + rgb.r + ',' + rgb.g + ',' + rgb.b + ',0.8)';
                ctx.lineWidth = 2;
                ctx.stroke();

                // Dots at data points
                pts.forEach(function(pt) {
                    ctx.beginPath();
                    ctx.arc(pt.x, pt.y, 3, 0, Math.PI * 2);
                    ctx.fillStyle = MOOD_COLORS[moodKey];
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                });
            });

            // Y-axis label
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(maxCount + '', padX - 8, padTop + 4);
            ctx.fillText('0', padX - 8, padTop + chartH + 4);
        }

        // Animate draw
        var startTime = null;
        var duration = 800;
        function animate(ts) {
            if (!startTime) startTime = ts;
            var elapsed = ts - startTime;
            var progress = Math.min(elapsed / duration, 1);
            // Ease out cubic
            var eased = 1 - Math.pow(1 - progress, 3);
            drawFrame(eased);
            if (progress < 1) requestAnimationFrame(animate);
        }
        requestAnimationFrame(animate);
    }

    // Render stats
    function renderStats(container) {
        var stats = getMoodStats();
        var total = Object.values(stats).reduce(function(a, b) { return a + b; }, 0);
        var streak = getStreak();

        var html = '<div class="mood-stats">';
        html += '<div class="stats-row">';
        html += '<div class="stat-pill"><span class="stat-val">' + total + '</span><span class="stat-lbl">' + esc(I18n.t('mood.stat_total')) + '</span></div>';
        html += '<div class="stat-pill"><span class="stat-val">' + streak + '</span><span class="stat-lbl">' + esc(I18n.t('mood.stat_streak')) + '</span></div>';
        html += '</div>';
        html += '<div class="mood-freq">';
        Object.keys(stats).forEach(function(k) {
            if (stats[k] === 0) return;
            var pct = total > 0 ? Math.round(stats[k] / total * 100) : 0;
            html += '<div class="freq-row">';
            html += '<span class="freq-label" style="color:' + MOOD_COLORS[k] + '">' + esc(getMoodLabels()[k]) + '</span>';
            html += '<div class="freq-bar-bg"><div class="freq-bar" style="width:' + pct + '%;background:' + MOOD_COLORS[k] + '"></div></div>';
            html += '<span class="freq-pct">' + pct + '%</span>';
            html += '</div>';
        });
        html += '</div></div>';
        container.innerHTML = html;
    }

    return {
        MOOD_COLORS: MOOD_COLORS,
        getMoodLabels: getMoodLabels,
        setStorageKey: setStorageKey,
        recordMood: recordMood,
        getMoods: getMoods,
        getMoodsByMonth: getMoodsByMonth,
        getRecentMoods: getRecentMoods,
        getMoodStats: getMoodStats,
        getStreak: getStreak,
        renderCalendar: renderCalendar,
        renderTrend: renderTrend,
        renderStats: renderStats,
        syncFromServer: syncFromServer,
        getStatsFromServer: getStatsFromServer
    };
})();
