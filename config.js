/**
 * 星愿瓶 — 配置中心
 * 所有环境变量和常量集中管理，多环境支持
 */
const path = require('path');
const fs = require('fs');

// Load .env file (no dotenv dependency)
try {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        fs.readFileSync(envPath, 'utf8').split('\n').forEach(line => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) return;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx > 0) {
                const key = trimmed.slice(0, eqIdx).trim();
                const val = trimmed.slice(eqIdx + 1).trim();
                if (val && !process.env[key]) process.env[key] = val;
            }
        });
    }
} catch (e) { /* ignore */ }

const env = process.env.NODE_ENV || 'development';

const config = {
    env,
    port: parseInt(process.env.PORT, 10) || 3000,
    trustProxy: !!process.env.TRUST_PROXY,

    // API keys
    apiKeys: {
        groq: process.env.GROQ_API_KEY || '',
        mimo: process.env.MIMO_API_KEY || '',
        deepseek: process.env.DEEPSEEK_API_KEY || '',
        siliconflow: process.env.SILICONFLOW_API_KEY || ''
    },

    // Database
    mongodbUri: process.env.MONGODB_URI || 'mongodb://localhost:27017/starwish',

    // Auth
    jwtSecret: process.env.JWT_SECRET || 'starwish-dev-secret-change-in-production',
    jwtAccessTtl: '15m',
    jwtRefreshTtl: '7d',

    // Admin
    adminToken: process.env.ADMIN_TOKEN || '',

    // Push notifications (VAPID)
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',

    // Content limits
    maxInputChars: 500,
    maxReplyChars: 200,
    maxHistoryItems: 8,
    dailyDriftLimit: 10,
    dailyLetterLimit: { free: 5, plus: Infinity },

    // Timeouts (ms)
    aiTimeout: 15000,
    aiStreamTimeout: 45000,
    bodyReadTimeout: 10000,
    clientTimeout: 45000,
    clientFallbackTimeout: 45000,

    // Storage limits
    maxLetters: 30,
    maxMoods: 365,
    maxDriftSubmissions: 50,

    // Rate limiting
    rateLimitWindow: 60000,
    rateLimitMax: 50,
    rateLimitMaxAI: 10,

    // Version
    version: require('./package.json').version
};

// API provider chain: priority-ordered (temperature tuned per model capability)
config.providers = [
    { name: 'Groq', key: config.apiKeys.groq, baseUrl: 'api.groq.com', model: 'qwen/qwen3-32b', path: '/openai/v1/chat/completions', priority: 1, temperature: 0.85 },
    { name: 'Mimo', key: config.apiKeys.mimo, baseUrl: 'token-plan-cn.xiaomimimo.com', model: 'mimo-v2.5-pro', path: '/v1/chat/completions', priority: 2, temperature: 0.80 },
    { name: 'DeepSeek', key: config.apiKeys.deepseek, baseUrl: 'api.deepseek.com', model: 'deepseek-chat', path: '/v1/chat/completions', priority: 3, temperature: 0.75 },
    { name: 'SiliconFlow-Qwen', key: config.apiKeys.siliconflow, baseUrl: 'api.siliconflow.cn', model: 'Qwen/Qwen2.5-7B-Instruct', path: '/v1/chat/completions', priority: 4, temperature: 0.70 }
].filter(p => p.key);

module.exports = config;
