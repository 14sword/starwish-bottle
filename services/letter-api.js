/**
 * services/letter-api.js — Letter CRUD operations
 */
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

function escapeHtml(text) {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
