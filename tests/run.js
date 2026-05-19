#!/usr/bin/env node
/**
 * 星愿瓶 — 自动化测试运行器
 * 运行: node tests/run.js
 */
const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;
const failures = [];

function assert(condition, msg) {
    if (condition) {
        passed++;
        console.log(`  ✅ ${msg}`);
    } else {
        failed++;
        failures.push(msg);
        console.error(`  ❌ ${msg}`);
    }
}

function describe(name, fn) {
    console.log(`\n📦 ${name}`);
    fn();
}

// ═══════════════════════════════════════════
// Test: server.js syntax & exports
// ═══════════════════════════════════════════
describe('Server Module', () => {
    // Check server.js parses without errors
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
        assert(code.includes('http.createServer'), 'server.js creates HTTP server');
        assert(code.includes('/api/health'), 'server.js has health endpoint');
        assert(code.includes('/api/feedback'), 'server.js has feedback endpoint');
        assert(code.includes('/api/generate-stream'), 'server.js has streaming endpoint');
        assert(code.includes('/api/auth/signup'), 'server.js has auth signup endpoint');
        assert(code.includes('/api/auth/login'), 'server.js has auth login endpoint');
        assert(code.includes('/api/letters'), 'server.js has letters endpoints');
        assert(code.includes('/api/moods'), 'server.js has moods endpoints');
        assert(code.includes('/api/drifts'), 'server.js has drifts endpoints');
        assert(code.includes('/api/user/profile'), 'server.js has user profile endpoint');
        assert(code.includes('safety.checkInput'), 'server.js uses input safety check');
        assert(code.includes('rateLimiter'), 'server.js has rate limiter');
        assert(code.includes('sanitizeInput'), 'server.js has input sanitization');
        assert(code.includes('setSecurityHeaders'), 'server.js sets security headers');
        assert(code.includes('uncaughtException'), 'server.js handles uncaught exceptions');
        assert(code.includes('process.exit'), 'server.js exits on uncaught exception');
        assert(!code.includes('console.log(API_KEY)'), 'server.js does not log API keys');
        assert(code.includes('/api/pay/checkout'), 'server.js has payment checkout endpoint');
        assert(code.includes('/api/pay/webhook'), 'server.js has payment webhook endpoint');
        assert(code.includes('/api/notifications/subscribe'), 'server.js has notification subscribe endpoint');
        assert(code.includes('/api/admin/stats'), 'server.js has admin stats endpoint');
        assert(code.includes('/api/admin/flagged'), 'server.js has admin flagged endpoint');
        assert(code.includes('generateNonce'), 'server.js has CSP nonce generation');
        assert(code.includes('Permissions-Policy'), 'server.js sets Permissions-Policy header');
        assert(code.includes('aiQuality.scoreReply'), 'server.js uses aiQuality scoring');
        assert(code.includes('aiQuality.selectPromptVersion'), 'server.js uses prompt version A/B testing');
        assert(code.includes('provider.temperature'), 'server.js uses per-provider temperature');
    } catch (e) {
        assert(false, 'server.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: config.js
// ═══════════════════════════════════════════
describe('Config Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'config.js'), 'utf8');
        assert(code.includes('module.exports'), 'config.js exports config');
        assert(code.includes('port'), 'config.js has port config');
        assert(code.includes('mongodbUri'), 'config.js has MongoDB URI');
        assert(code.includes('jwtSecret'), 'config.js has JWT secret');
        assert(code.includes('providers'), 'config.js has API providers');
        assert(code.includes('temperature'), 'config.js has per-provider temperature');
        assert(code.includes('rateLimit'), 'config.js has rate limit config');
        assert(code.includes('version'), 'config.js has version from package.json');
    } catch (e) {
        assert(false, 'config.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: db.js
// ═══════════════════════════════════════════
describe('Database Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
        assert(code.includes('MongoClient'), 'db.js uses MongoDB client');
        assert(code.includes('connect'), 'db.js has connect function');
        assert(code.includes('close'), 'db.js has close function');
        assert(code.includes('healthCheck'), 'db.js has healthCheck');
        assert(code.includes('getCollection'), 'db.js has getCollection');
        assert(code.includes('createIndex'), 'db.js creates indexes');
    } catch (e) {
        assert(false, 'db.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: auth.js
// ═══════════════════════════════════════════
describe('Auth Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
        assert(code.includes('jsonwebtoken'), 'auth.js uses jsonwebtoken');
        assert(code.includes('bcryptjs'), 'auth.js uses bcryptjs');
        assert(code.includes('signup'), 'auth.js has signup');
        assert(code.includes('login'), 'auth.js has login');
        assert(code.includes('authMiddleware'), 'auth.js has authMiddleware');
        assert(code.includes('refreshAccessToken'), 'auth.js has refreshAccessToken');
        assert(code.includes('verifyToken'), 'auth.js has verifyToken');
    } catch (e) {
        assert(false, 'auth.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: safety.js
// ═══════════════════════════════════════════
describe('Safety Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'safety.js'), 'utf8');
        assert(code.includes('checkInput'), 'safety.js has checkInput');
        assert(code.includes('checkOutput'), 'safety.js has checkOutput');
        assert(code.includes('logSafetyEvent'), 'safety.js has logSafetyEvent');
        assert(code.includes('crisis'), 'safety.js has crisis keyword detection');
        assert(code.includes('KEYWORDS'), 'safety.js has keyword database');
    } catch (e) {
        assert(false, 'safety.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: ai-quality.js
// ═══════════════════════════════════════════
describe('AI Quality Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'ai-quality.js'), 'utf8');
        assert(code.includes('scoreReply'), 'ai-quality.js has scoreReply');
        assert(code.includes('shouldRetry'), 'ai-quality.js has shouldRetry');
        assert(code.includes('selectPromptVersion'), 'ai-quality.js has selectPromptVersion');
        assert(code.includes('getPromptSuffix'), 'ai-quality.js has getPromptSuffix');
        assert(code.includes('FORBIDDEN'), 'ai-quality.js has forbidden patterns');
        assert(code.includes('warmer_tone'), 'ai-quality.js has warmer_tone prompt variant');
        assert(code.includes('shorter_replies'), 'ai-quality.js has shorter_replies prompt variant');
    } catch (e) {
        assert(false, 'ai-quality.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: user-system.js
// ═══════════════════════════════════════════
describe('User System Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'user-system.js'), 'utf8');
        assert(code.includes('sanitizeNickname'), 'user-system.js has sanitizeNickname');
        assert(code.includes('deleteAccount'), 'user-system.js has deleteAccount');
        assert(code.includes('exportData'), 'user-system.js has exportData');
        assert(code.includes('syncToCloud'), 'user-system.js has syncToCloud');
        assert(code.includes('calculateActiveDays'), 'user-system.js has calculateActiveDays');

        // Check duplicate nickname prevention
        assert(code.includes('nickname === nickname') || code.includes('.nickname ==='),
            'user-system.js prevents duplicate nicknames');

        // Check deleteAccount doesn't remove shared cloud
        assert(!code.includes("localStorage.removeItem(cloudKey)"),
            'user-system.js deleteAccount does NOT remove shared cloud');

        // Check date padding
        assert(code.includes("m < 10 ? '0' + m : m"),
            'user-system.js calculateActiveDays pads dates');

        // Check sanitize order (& first, then tags)
        const fnStart = code.indexOf('function sanitizeNickname');
        if (fnStart > -1) {
            const fnEnd = code.indexOf('}', fnStart + 200); // end of function body
            const sanitizeBody = code.slice(fnStart, fnEnd > fnStart ? fnEnd : fnStart + 300);
            const ampPos = sanitizeBody.indexOf('&amp;');
            const tagPos = sanitizeBody.indexOf('<[^');
            assert(ampPos > -1 && tagPos > -1 && ampPos < tagPos, 'user-system.js sanitizeNickname escapes & before stripping tags');
        }
    } catch (e) {
        assert(false, 'user-system.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: mood-tracker.js
// ═══════════════════════════════════════════
describe('Mood Tracker Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'mood-tracker.js'), 'utf8');
        assert(code.includes('toLocalDate'), 'mood-tracker.js has toLocalDate helper');
        assert(code.includes('QuotaExceededError'), 'mood-tracker.js handles quota errors');
        assert(!code.includes('toISOString().slice(0, 10)'),
            'mood-tracker.js does NOT use toISOString for date comparison');
    } catch (e) {
        assert(false, 'mood-tracker.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: audio-engine.js
// ═══════════════════════════════════════════
describe('Audio Engine Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'audio-engine.js'), 'utf8');
        assert(code.includes('class AudioEngine'), 'audio-engine.js has AudioEngine class');
        assert(code.includes('destroy()'), 'audio-engine.js has destroy method');
        assert(code.includes('pagehide'), 'audio-engine.js handles pagehide');
        assert(code.includes('onended'), 'audio-engine.js disconnects nodes on end');
        assert(code.includes('createDynamicsCompressor'), 'audio-engine.js has compressor');
        assert(code.includes('limiter'), 'audio-engine.js has brickwall limiter');
        assert(code.includes('createStereoPanner'), 'audio-engine.js has stereo panning');
        assert(code.includes('_ramp'), 'audio-engine.js has _ramp helper');

        // Check multi-layer rain (3 sources)
        const rainSrcMatch = code.match(/src: \[src1, src2, src3\]/);
        assert(!!rainSrcMatch, 'audio-engine.js rain has 3 layers');

        // Check multi-layer wind (2 sources)
        const windSrcMatch = code.match(/src: \[src1, src2\]/);
        assert(!!windSrcMatch, 'audio-engine.js wind has 2 layers');
    } catch (e) {
        assert(false, 'audio-engine.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: app.js key patterns
// ═══════════════════════════════════════════
describe('App Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
        assert(code.includes('showToast'), 'app.js has toast notifications');
        assert(code.includes('initEvents'), 'app.js has initEvents function');
        assert(code.includes('DOMContentLoaded'), 'app.js has DOMContentLoaded listener');
        assert(code.includes('I18n.t'), 'app.js uses i18n translations');
        // Check modular architecture
        const letterApi = fs.readFileSync(path.join(__dirname, '..', 'services/letter-api.js'), 'utf8');
        assert(letterApi.includes('escapeHtml'), 'services/letter-api.js has escapeHtml function');
        const chat = fs.readFileSync(path.join(__dirname, '..', 'pages/chat.js'), 'utf8');
        assert(chat.includes('AbortController'), 'pages/chat.js uses AbortController for timeouts');
        assert(chat.includes('retry-btn'), 'pages/chat.js has retry button handling');
        const router = fs.readFileSync(path.join(__dirname, '..', 'core/router.js'), 'utf8');
        assert(router.includes('navigating'), 'core/router.js has navigation lock');
        const toast = fs.readFileSync(path.join(__dirname, '..', 'components/toast.js'), 'utf8');
        assert(toast.includes('haptic'), 'components/toast.js has haptic feedback');
        const drift = fs.readFileSync(path.join(__dirname, '..', 'pages/drift.js'), 'utf8');
        assert(drift.includes('passive: true'), 'pages/drift.js uses passive event listeners');
    } catch (e) {
        assert(false, 'app.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: i18n module
// ═══════════════════════════════════════════
describe('i18n Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'i18n.js'), 'utf8');
        assert(code.includes('translations') || (code.includes("zh:") || code.includes("'zh'")), 'i18n.js has translations object');
        assert(code.includes("'zh'"), 'i18n.js has Chinese translations');
        assert(code.includes("'en'"), 'i18n.js has English translations');
        assert(code.includes('setLang'), 'i18n.js has setLang function');
        assert(code.includes('getLang'), 'i18n.js has getLang function');
        assert(code.includes('applyToDOM'), 'i18n.js has applyToDOM function');
        assert(code.includes('data-i18n'), 'i18n.js handles data-i18n attributes');
        assert(code.includes('starwish_lang'), 'i18n.js persists language to localStorage');
        assert(code.includes('getDriftMessages'), 'i18n.js exports getDriftMessages');
        assert(code.includes('DRIFT_MESSAGES'), 'i18n.js has DRIFT_MESSAGES object');
        assert(code.includes("'ja'") && code.includes("'ko'") && code.includes("'es'") && code.includes("'fr'"), 'i18n.js has 6 languages for drift messages');
    } catch (e) {
        assert(false, 'i18n.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: index.html structure
// ═══════════════════════════════════════════
describe('HTML Structure', () => {
    try {
        const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
        assert(html.includes('role="dialog"'), 'HTML has dialog roles');
        assert(html.includes('aria-modal="true"'), 'HTML has aria-modal');
        assert(html.includes('aria-live'), 'HTML has aria-live regions');
        assert(html.includes('sr-only'), 'HTML has screen reader only content');
        assert(html.includes('tabindex="0"'), 'HTML has tabindex for keyboard nav');
        assert(html.includes('btn-feedback'), 'HTML has feedback button');
        assert(html.includes('v=4.4.1'), 'HTML has cache-busting version');
        assert(html.includes('data-i18n'), 'HTML has i18n attributes');
        assert(html.includes('i18n.js'), 'HTML loads i18n.js');
        assert(html.includes('btn-lang-switch'), 'HTML has language switcher button');
    } catch (e) {
        assert(false, 'index.html failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: sw.js
// ═══════════════════════════════════════════
describe('Service Worker', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
        assert(code.includes('skipWaiting'), 'SW has skipWaiting');
        assert(code.includes('clients.claim'), 'SW has clients.claim');
        assert(code.includes('stale-while-revalidate') || code.includes('cache.match'),
            'SW uses stale-while-revalidate pattern');
        assert(code.includes("startsWith('http"), 'SW filters non-http requests');
    } catch (e) {
        assert(false, 'sw.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: payment.js
// ═══════════════════════════════════════════
describe('Payment Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'payment.js'), 'utf8');
        assert(code.includes('PLANS'), 'payment.js has PLANS constant');
        assert(code.includes('createCheckoutSession'), 'payment.js has createCheckoutSession');
        assert(code.includes('handleWebhook'), 'payment.js has handleWebhook');
        assert(code.includes('stripe'), 'payment.js references stripe');
        assert(code.includes('990'), 'payment.js has plus plan price (990 cents)');
        assert(code.includes("mode: 'payment'"), 'payment.js uses one-time payment mode');
        assert(code.includes('checkout.session.completed'), 'payment.js handles checkout completion');
        assert(code.includes('lifetime'), 'payment.js has lifetime plan type');
    } catch (e) {
        assert(false, 'payment.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: notifications.js
// ═══════════════════════════════════════════
describe('Notifications Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'notifications.js'), 'utf8');
        assert(code.includes('web-push'), 'notifications.js uses web-push');
        assert(code.includes('configure'), 'notifications.js has configure');
        assert(code.includes('subscribe'), 'notifications.js has subscribe');
        assert(code.includes('unsubscribe'), 'notifications.js has unsubscribe');
        assert(code.includes('sendToUser'), 'notifications.js has sendToUser');
        assert(code.includes('notifyLetterReply'), 'notifications.js has notifyLetterReply');
        assert(code.includes('notifyDriftHeart'), 'notifications.js has notifyDriftHeart');
        assert(code.includes('404') || code.includes('410'), 'notifications.js handles expired subscriptions');
    } catch (e) {
        assert(false, 'notifications.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: admin.html
// ═══════════════════════════════════════════
describe('Admin Panel', () => {
    try {
        const html = fs.readFileSync(path.join(__dirname, '..', 'admin.html'), 'utf8');
        assert(html.includes('Admin-Token'), 'admin.html has admin token auth');
        assert(html.includes('/api/admin/stats'), 'admin.html fetches admin stats');
        assert(html.includes('/api/admin/flagged'), 'admin.html fetches flagged content');
        assert(html.includes('/api/admin/moderate'), 'admin.html has moderate action');
        assert(html.includes('escapeHtml'), 'admin.html escapes HTML output');
        assert(html.includes('localStorage'), 'admin.html persists token');
    } catch (e) {
        assert(false, 'admin.html failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: api.js (R16/R20)
// ═══════════════════════════════════════════
describe('API Client Module', () => {
    try {
        const code = fs.readFileSync(path.join(__dirname, '..', 'api.js'), 'utf8');
        assert(code.includes('API'), 'api.js exports API object');
        assert(code.includes('setTokens'), 'api.js has setTokens');
        assert(code.includes('clearTokens'), 'api.js has clearTokens');
        assert(code.includes('_refreshAccessToken'), 'api.js has token refresh');
        assert(code.includes('starwish_token'), 'api.js persists token to localStorage');
        assert(code.includes('503'), 'api.js handles offline with 503');
        assert(code.includes('Authorization'), 'api.js sends Authorization header');
        assert(code.includes('base:'), 'api.js has API.base for base URL');
    } catch (e) {
        assert(false, 'api.js failed to read: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: Security patterns (R34)
// ═══════════════════════════════════════════
describe('Security Audit', () => {
    try {
        const serverCode = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
        const safetyCode = fs.readFileSync(path.join(__dirname, '..', 'safety.js'), 'utf8');

        // No hardcoded secrets
        assert(!serverCode.includes('sk_live') && !serverCode.includes('sk_test'), 'server.js has no Stripe live/test keys');
        assert(!serverCode.includes('password:'), 'server.js has no hardcoded passwords');

        // Input sanitization
        assert(serverCode.includes('sanitizeInput'), 'server.js sanitizes user input');
        assert(serverCode.includes('/<[^>]*>/g'), 'server.js strips HTML tags');
        assert(serverCode.includes('javascript:'), 'server.js blocks javascript: protocol');

        // Path traversal protection
        assert(serverCode.includes('startsWith(__dirname)'), 'server.js prevents path traversal');

        // CSP nonce (no unsafe-inline for scripts)
        assert(serverCode.includes('generateNonce'), 'server.js generates CSP nonce');
        assert(serverCode.includes("nonce-${nonce}'"), 'server.js uses nonce in CSP');

        // Safety module coverage
        assert(safetyCode.includes('crisis'), 'safety.js has crisis detection');
        assert(safetyCode.includes('自杀') || safetyCode.includes('suicide'), 'safety.js has suicide keyword detection');
        assert(safetyCode.includes('logSafetyEvent'), 'safety.js logs safety events');

        // Auth: no plain text passwords
        const authCode = fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8');
        assert(authCode.includes('bcrypt'), 'auth.js uses bcrypt for password hashing');
        assert(authCode.includes('jwt'), 'auth.js uses JWT tokens');

        // Rate limiting
        assert(serverCode.includes('rateLimiter'), 'server.js has rate limiting');
        assert(serverCode.includes('MAX_REQUESTS'), 'server.js has request limits');

        // Body size limit
        assert(serverCode.includes('MAX_BODY_CHARS'), 'server.js limits request body size');
    } catch (e) {
        assert(false, 'Security audit failed: ' + e.message);
    }
});

// ═══════════════════════════════════════════
// Test: deployment files
// ═══════════════════════════════════════════
describe('Deployment Config', () => {
    const root = path.join(__dirname, '..');
    assert(fs.existsSync(path.join(root, 'Dockerfile')), 'Dockerfile exists');
    assert(fs.existsSync(path.join(root, '.env.example')), '.env.example exists');
    assert(fs.existsSync(path.join(root, 'manifest.json')), 'manifest.json exists');
    assert(fs.existsSync(path.join(root, '.gitignore')), '.gitignore exists');

    const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
    assert(gitignore.includes('.env'), '.gitignore excludes .env');
    assert(gitignore.includes('node_modules'), '.gitignore excludes node_modules');

    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    assert(pkg.version === '4.5.0', 'package.json version is 4.5.0');
    assert(pkg.scripts.start, 'package.json has start script');
});

// ═══════════════════════════════════════════
// Test: R3-R6 API integration functions exist in app.js
// ═══════════════════════════════════════════
const _root = path.join(__dirname, '..');
describe('R3: Letter API functions', () => {
    const letterApi = fs.readFileSync(path.join(_root, 'services/letter-api.js'), 'utf8');
    assert(letterApi.includes('async function saveLetterToServer'), 'saveLetterToServer function exists');
    assert(letterApi.includes('async function loadLettersFromServer'), 'loadLettersFromServer function exists');
    assert(letterApi.includes('async function deleteLetterFromServer'), 'deleteLetterFromServer function exists');
    assert(letterApi.includes('async function toggleLetterSaved'), 'toggleLetterSaved function exists');
    assert(letterApi.includes('saveLettersLocal'), 'saveLettersLocal function exists');
    assert(letterApi.includes("API.post('/api/letters'"), 'saveLetterToServer calls POST /api/letters');
    assert(letterApi.includes("API.get('/api/letters"), 'loadLettersFromServer calls GET /api/letters');
    assert(letterApi.includes("API.del('/api/letters/'"), 'deleteLetterFromServer calls DELETE /api/letters');
});

describe('R4: Mood API functions', () => {
    const moodJs = fs.readFileSync(path.join(_root, 'mood-tracker.js'), 'utf8');
    assert(moodJs.includes('async function syncFromServer'), 'syncFromServer function exists');
    assert(moodJs.includes('async function getStatsFromServer'), 'getStatsFromServer function exists');
    assert(moodJs.includes("API.post('/api/moods'"), 'recordMood calls POST /api/moods');
    assert(moodJs.includes("API.get('/api/moods"), 'syncFromServer calls GET /api/moods');
    assert(moodJs.includes("API.get('/api/moods/stats'"), 'getStatsFromServer calls GET /api/moods/stats');
});

describe('R5: Drift API functions', () => {
    const driftApi = fs.readFileSync(path.join(_root, 'services/drift-api.js'), 'utf8');
    assert(driftApi.includes('async function submitDriftToServer'), 'submitDriftToServer function exists');
    assert(driftApi.includes('async function loadDriftsFromServer'), 'loadDriftsFromServer function exists');
    assert(driftApi.includes('async function heartDriftOnServer'), 'heartDriftOnServer function exists');
    assert(driftApi.includes('async function reportDriftOnServer'), 'reportDriftOnServer function exists');
    assert(driftApi.includes("API.post('/api/drifts'"), 'submitDriftToServer calls POST /api/drifts');
    assert(driftApi.includes("API.get('/api/drifts/random"), 'loadDriftsFromServer calls GET /api/drifts/random');
    assert(driftApi.includes("API.post('/api/drifts/' + id + '/heart')"), 'heartDriftOnServer calls POST /api/drifts/:id/heart');
    assert(driftApi.includes("API.post('/api/drifts/' + id + '/report')"), 'reportDriftOnServer calls POST /api/drifts/:id/report');
    const driftPage = fs.readFileSync(path.join(_root, 'pages/drift.js'), 'utf8');
    assert(driftPage.includes('drift-report-btn') || driftPage.includes('reportDrift'), 'Report button exists in drift popup');
});

describe('R6: Profile API functions', () => {
    const profilePage = fs.readFileSync(path.join(_root, 'pages/profile.js'), 'utf8');
    assert(profilePage.includes('async function loadProfileFromServer'), 'loadProfileFromServer function exists');
    assert(profilePage.includes('async function updateProfileOnServer'), 'updateProfileOnServer function exists');
    assert(profilePage.includes("API.get('/api/user/profile'"), 'loadProfileFromServer calls GET /api/user/profile');
    assert(profilePage.includes("API.put('/api/user/profile'"), 'updateProfileOnServer calls PUT /api/user/profile');
});

describe('R7: Quota display', () => {
    const appJs = fs.readFileSync(path.join(_root, 'app.js'), 'utf8');
    assert(appJs.includes("API.get('/api/user/quota')"), 'Quota fetch calls GET /api/user/quota');
    assert(appJs.includes('pour-quota') || appJs.includes('pour.quota'), 'Pour quota display exists');
    const i18n = fs.readFileSync(path.join(_root, 'i18n.js'), 'utf8');
    assert(i18n.includes('pour.quota'), 'pour.quota i18n key exists');
});

describe('R9: Push notification support', () => {
    const swJs = fs.readFileSync(path.join(_root, 'sw.js'), 'utf8');
    assert(swJs.includes("'push'"), 'SW has push event handler');
    assert(swJs.includes("'notificationclick'"), 'SW has notificationclick handler');
    assert(swJs.includes('showNotification'), 'SW calls showNotification');
    const appJs = fs.readFileSync(path.join(_root, 'app.js'), 'utf8');
    assert(appJs.includes('async function subscribePush'), 'subscribePush function exists');
});

describe('R10: Offline fallback', () => {
    const appJs = fs.readFileSync(path.join(_root, 'app.js'), 'utf8');
    assert(appJs.includes('offline-bar'), 'Offline bar element exists');
    assert(appJs.includes("'offline'"), 'Offline event listener exists');
    assert(appJs.includes("'online'"), 'Online event listener exists');
    assert(appJs.includes('MoodTracker.syncFromServer()'), 'Auto-sync moods on reconnect');
    assert(appJs.includes('loadLettersFromServer()'), 'Auto-sync letters on reconnect');
});

describe('R11: Streaming safety + feedback', () => {
    const chatPage = fs.readFileSync(path.join(_root, 'pages/chat.js'), 'utf8');
    const profilePage = fs.readFileSync(path.join(_root, 'pages/profile.js'), 'utf8');
    assert(profilePage.includes("API.post('/api/feedback'"), 'Feedback calls POST /api/feedback');
    const i18n = fs.readFileSync(path.join(_root, 'i18n.js'), 'utf8');
    assert(i18n.includes('feedback.thanks'), 'feedback.thanks i18n key exists');
});

describe('R8: Admin panel enhancements', () => {
    const admin = fs.readFileSync(path.join(_root, 'admin.html'), 'utf8');
    assert(admin.includes('aiStatsSection'), 'AI stats section exists');
    assert(admin.includes('ai-stats'), 'AI stats API call exists');
    assert(admin.includes('feedback'), 'Feedback tab exists');
    assert(admin.includes('confirm(') || admin.includes('confirm("') || admin.includes("confirm('"), 'Confirmation dialog exists');
});

describe('I18n: Report keys', () => {
    const i18n = fs.readFileSync(path.join(_root, 'i18n.js'), 'utf8');
    assert(i18n.includes('drift.report'), 'drift.report key exists');
    assert(i18n.includes('drift.confirm_report'), 'drift.confirm_report key exists');
    assert(i18n.includes('toast.reported'), 'toast.reported key exists');
    assert(i18n.includes('profile.edit_nickname'), 'profile.edit_nickname key exists');
    assert(i18n.includes('toast.nickname_taken'), 'toast.nickname_taken key exists');
});

// ═══════════════════════════════════════════
// Test: R13-R16 Backend endpoint coverage
// ═══════════════════════════════════════════
describe('R13: Safety checkInput on storage endpoints', () => {
    const code = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    // Count safety.checkInput occurrences — should be at least 8 (4 AI + 4 storage)
    const matches = code.match(/safety\.checkInput/g);
    assert(matches && matches.length >= 8, `safety.checkInput called at least 8 times (found ${matches ? matches.length : 0})`);
    assert(code.includes('letter_blocked'), 'Letter safety event logged');
    assert(code.includes('drift_blocked'), 'Drift safety event logged');
    assert(code.includes('mood_blocked'), 'Mood safety event logged');
});

describe('R14: Missing endpoints added', () => {
    const code = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    assert(code.includes('/api/admin/ai-stats'), 'GET /api/admin/ai-stats endpoint exists');
    assert(code.includes('/api/admin/feedback'), 'GET /api/admin/feedback endpoint exists');
    assert(code.includes('/api/moods/trend'), 'GET /api/moods/trend endpoint exists');
    assert(code.includes('_aiStats'), 'AI stats global counter exists');
    assert(code.includes('_aiStats.retries'), 'AI retry tracking exists');
    assert(code.includes('_aiStats.totalScore'), 'AI score tracking exists');
});

describe('R15: Feedback persistence', () => {
    const db = fs.readFileSync(path.join(_root, 'db.js'), 'utf8');
    assert(db.includes('feedbacks'), 'feedbacks collection defined in db.js');
    assert(db.includes('feedbacks.createIndex'), 'feedbacks index created');
    const code = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    assert(code.includes("db.getCollection('feedbacks')"), 'Feedback stored in MongoDB');
    assert(code.includes('feedbacks.insertOne'), 'Feedback insertOne called');
});

describe('R16: Report dedup', () => {
    const code = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    assert(code.includes('reportedBy'), 'reportedBy field used for dedup');
    assert(code.includes('$addToSet'), '$addToSet used for reportedBy array');
    assert(code.includes('duplicate'), 'Duplicate check returns duplicate flag');
});

describe('R17: Backend test coverage', () => {
    const code = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    assert(code.includes('/api/notifications/subscribe'), 'Notification subscribe endpoint');
    assert(code.includes('/api/notifications/unsubscribe'), 'Notification unsubscribe endpoint');
    assert(code.includes('/api/user/quota'), 'User quota endpoint');
    assert(code.includes('/api/user/export'), 'User export endpoint');
    assert(code.includes('/api/user/profile'), 'User profile endpoint');
    assert(code.includes('/api/admin/stats'), 'Admin stats endpoint');
    assert(code.includes('/api/admin/flagged'), 'Admin flagged endpoint');
    assert(code.includes('/api/admin/moderate'), 'Admin moderate endpoint');
    assert(code.includes('/api/config'), 'GET /api/config endpoint exists');
});

describe('Password Protection', () => {
    const serverCode = fs.readFileSync(path.join(_root, 'server.js'), 'utf8');
    const authCode = fs.readFileSync(path.join(_root, 'auth.js'), 'utf8');
    const userCode = fs.readFileSync(path.join(_root, 'user-system.js'), 'utf8');
    const htmlCode = fs.readFileSync(path.join(_root, 'index.html'), 'utf8');
    const profileCode = fs.readFileSync(path.join(_root, 'pages/profile.js'), 'utf8');
    const i18nCode = fs.readFileSync(path.join(_root, 'i18n.js'), 'utf8');
    assert(serverCode.includes('/api/user/password'), 'server.js has password change endpoint');
    assert(serverCode.includes("'PUT'"), 'server.js handles PUT for password');
    assert(authCode.includes('changePassword'), 'auth.js exports changePassword');
    assert(authCode.includes('bcrypt.compare'), 'auth.js uses bcrypt.compare for password verification');
    assert(userCode.includes('changePassword'), 'user-system.js has changePassword method');
    assert(!userCode.includes("'demo123'"), 'user-system.js has no demo123 default');
    assert(htmlCode.includes('onboard-password-input'), 'HTML has onboard password input');
    assert(htmlCode.includes('modal-change-password'), 'HTML has change password modal');
    assert(htmlCode.includes('btn-change-password'), 'HTML has change password button');
    assert(htmlCode.includes('pw-current'), 'HTML has current password input');
    assert(htmlCode.includes('pw-new'), 'HTML has new password input');
    assert(htmlCode.includes('pw-confirm'), 'HTML has confirm password input');
    assert(profileCode.includes('btn-change-password'), 'pages/profile.js wires change password button');
    assert(profileCode.includes('btn-pw-confirm'), 'pages/profile.js wires password confirm button');
    assert(profileCode.includes('/api/user/password'), 'pages/profile.js calls password API');
    assert(i18nCode.includes('profile.btn_change_password'), 'i18n has change password key');
    assert(i18nCode.includes('profile.pw_error_current'), 'i18n has password error key');
    assert(i18nCode.includes('onboard.password_placeholder'), 'i18n has onboard password key');
});

describe('Payment Frontend', () => {
    const subscribePage = fs.readFileSync(path.join(_root, 'pages/subscribe.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(_root, 'index.html'), 'utf8');
    assert(subscribePage.includes('handleCheckout'), 'handleCheckout function exists');
    assert(subscribePage.includes('updatePlanCards'), 'updatePlanCards function exists');
    assert(subscribePage.includes('/api/pay/checkout'), 'Checkout calls POST /api/pay/checkout');
    assert(indexHtml.includes('page-subscribe'), 'Subscribe page exists in HTML');
    assert(indexHtml.includes('btn-subscribe'), 'Subscribe button exists in profile');
    assert(indexHtml.includes('plan-card'), 'Plan cards exist');
    assert(indexHtml.includes('handleCheckout'), 'Plan buttons call handleCheckout');
    const i18n = fs.readFileSync(path.join(_root, 'i18n.js'), 'utf8');
    assert(i18n.includes('subscribe.title'), 'subscribe.title i18n key exists');
    assert(i18n.includes('subscribe.btn_buy'), 'subscribe.btn_buy i18n key exists');
});

// ═══════════════════════════════════════════
// Summary
// ═══════════════════════════════════════════
console.log('\n' + '═'.repeat(50));
console.log(`📊 测试结果: ${passed} 通过, ${failed} 失败`);
if (failures.length > 0) {
    console.log('\n❌ 失败项:');
    failures.forEach(f => console.log(`   - ${f}`));
}
console.log('═'.repeat(50));

process.exit(failed > 0 ? 1 : 0);
