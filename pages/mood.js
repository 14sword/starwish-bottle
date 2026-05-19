/**
 * pages/mood.js — Mood tracking page
 */
function renderMoodPage() {
    var now = new Date();
    var calContainer = $('#mood-calendar-container');
    var trendContainer = $('#mood-trend-container');
    var statsContainer = $('#mood-stats-container');

    MoodTracker.syncFromServer().then(function(serverMoods) {
        if (serverMoods) renderMoodPage();
    });

    if (calContainer) MoodTracker.renderCalendar(calContainer, now.getFullYear(), now.getMonth());
    if (trendContainer) MoodTracker.renderTrend(trendContainer, 7);
    if (statsContainer) MoodTracker.renderStats(statsContainer);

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

function exportMoodData() {
    var moods = MoodTracker.getMoods();
    var letters = getLetters();
    var data = {
        exportDate: new Date().toISOString(),
        user: UserSystem.getUser(),
        totalMoods: moods.length,
        totalLetters: letters.length,
        moods: moods,
        letters: letters
    };
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'starwish-mood-export-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    haptic('save');
    showToast(I18n.t('toast.exported'), 'success');
}
