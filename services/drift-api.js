/**
 * services/drift-api.js — Drift bottle server API + saved drifts storage
 */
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

function getSavedDrifts() {
    try { return JSON.parse(localStorage.getItem(getUserStorageKey('drift_saved')) || '[]'); }
    catch (e) { return []; }
}

function saveDrift(msg) {
    var saved = getSavedDrifts();
    if (saved.some(function(s) { return s.text === msg.text; })) return false;
    saved.unshift(msg);
    if (saved.length > 30) saved.pop();
    try { localStorage.setItem(getUserStorageKey('drift_saved'), JSON.stringify(saved)); } catch (e) {}
    return true;
}
