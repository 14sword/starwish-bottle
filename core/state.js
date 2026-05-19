/**
 * core/state.js — Global config, state, selectors, interval tracking
 */
const CONFIG = {
    API_STREAM: API.base + '/api/generate-stream',
    API_FALLBACK: API.base + '/api/generate',
    API_REPLY_STREAM: API.base + '/api/reply-stream',
    API_REPLY_FALLBACK: API.base + '/api/reply',
    MAX_CHARS: 500,
    MAX_REPLY_CHARS: 200,
    TIMEOUT_MS: 45000,
    VAPID_PUBLIC_KEY: ''
};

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

const _intervals = [];
function trackedInterval(fn, ms) {
    const id = setInterval(fn, ms);
    _intervals.push(id);
    return id;
}
function clearAllIntervals() {
    _intervals.forEach(function(id) { clearInterval(id); });
    _intervals.length = 0;
}
