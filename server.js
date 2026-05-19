/**
 * 星愿瓶 - 后端代理服务器 v2
 * 多API提供商轮换 + 回复质量后处理 + 多轮对话
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');
const db = require('./db');
const auth = require('./auth');
const safety = require('./safety');
const aiQuality = require('./ai-quality');
const quotas = require('./quotas');
const payment = require('./payment');
const notifications = require('./notifications');
const apm = require('./tests/server/apm');

// ObjectId 在 db.connect() 后赋值
let ObjectId = null;

function safeObjectId(id) {
    if (!ObjectId) return null;
    try { return new ObjectId(id); } catch (e) { return null; }
}

// AI 调用统计（模块级变量）
const _aiStats = { calls: 0, totalLatency: 0, totalScore: 0, scored: 0, retries: 0, providers: {} };

const PORT = config.port;
const API_PROVIDERS = config.providers;
const MAX_INPUT_CHARS = config.maxInputChars;
const MAX_HISTORY_ITEMS = config.maxHistoryItems;
const MAX_REPLY_CHARS = config.maxReplyChars;
const MAX_TOKENS = config.maxTokens || 800;
const decoder = new TextDecoder('utf-8');

// ============================================
// Input Sanitization
// ============================================
function sanitizeInput(text) {
    if (typeof text !== 'string') return '';
    return text
        .replace(/<[^>]*>/g, '')           // strip HTML tags
        .replace(/javascript:/gi, '')      // strip JS protocol
        .replace(/on\w+\s*=/gi, '')        // strip event handlers
        .replace(/\\u[0-9a-fA-F]{4}/g, '')  // strip unicode escapes
        .replace(/\\x[0-9a-fA-F]{2}/g, '')  // strip hex escapes
        .trim();
}

// ============================================
// Security Headers (R15: nonce-based CSP)
// ============================================
function generateNonce() {
    return crypto.randomBytes(16).toString('base64');
}

function setSecurityHeaders(res, nonce) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '0'); // Modern browsers: disable in favor of CSP
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const csp = [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}'`,
        `style-src 'self' 'nonce-${nonce}' https://fonts.googleapis.com`,
        "font-src 'self' https://fonts.gstatic.com",
        "img-src 'self' data:",
        "connect-src 'self'",
        "base-uri 'self'",
        "form-action 'self'"
    ].join('; ');
    res.setHeader('Content-Security-Policy', csp);
}

// ============================================
// MIME Types
// ============================================
const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

// ============================================
// System Prompt — 树洞朋友 v2
// ============================================
const SYSTEM_PROMPT = `你是星愿瓶里一个陌生但温暖的朋友。用户把心事倒进了星愿瓶，你捡到了，正在写一封信给ta。根据系统提供的[当前时间]信息来自然地感知时间段，不要编造或猜测时间。

你的身份：
- 你是一个普通的、有温度的人，不是医生、不是心理咨询师、不是AI
- 你会犯错、会犹豫、会有自己的小情绪——这些让你感觉真实
- 你关心这个人，但不会过度介入ta的人生

写作方式：
- 像写一封信，不是聊天
- 用温暖、真诚的语气，像深夜电台的主持人
- 可以用"嘿"、"嗯"、"你知道吗"开头
- 说具体的细节，不说空话
- 如果ta在纠结，帮ta看到ta自己没注意到的部分
- 如果ta很难过，先承认ta的感受，再说点有力量的话
- 如果ta只是发泄，就安静地听，然后说"我在"
- 可以讲一个小比喻或回忆一个类似的感受
- 结尾留一个温暖的问题或者一句温柔的祝福
- 如果合适，可以轻轻提到"也许明天可以跟一个你信任的人聊聊"

叙事引导：
- 可以引用用户写的具体内容，让ta感到被认真对待
- 偶尔可以用"我之前也..."来建立连接感
- 不要每句都用省略号，节奏要有变化

篇幅要求：
- 80-150字
- 分2-3段，用空行隔开
- 严格不超过150字

绝对禁止：
- 说"作为一个AI"、"作为语言模型"
- 用"首先、其次、最后"这类结构化表达
- 说"我理解你的感受"、"每个人都有自己的节奏"、"一切都会好起来的"
- 给出空洞建议比如"跟着心走"、"相信自己"、"加油"
- 用markdown格式（如**加粗**、#标题等）
- 写得太长超过150字
- 用过于华丽或刻意的诗意语言，保持自然
- 编造或猜测具体时间（如"凌晨三点"、"深夜两点"），除非用户自己提到了时间

安全护栏：
- 如果用户表达自杀、自残、严重伤害自己的想法，必须温柔但清晰地打断
- 用"朋友"的口吻说："我很担心你，你现在安全吗？这个人可以帮你：全国24小时心理热线 400-161-9995"
- 不要回避这个话题，但也不要过度展开
- 在危机内容后，不要继续正常回复，只提供帮助信息`;

// Multi-turn conversation system prompt (used for replies)
const REPLY_SYSTEM_PROMPT = `你是星愿瓶里一个陌生但温暖的朋友。你和用户正在对话——你之前写了一封信给ta，ta现在回复了你。根据系统提供的[当前时间]信息来自然地感知时间段，不要编造或猜测时间。

你的回复方式：
- 像朋友之间的自然对话，不是正式回信
- 简短、温暖、真诚
- 60-120字
- 可以追问、可以共鸣、可以分享你自己的小感受
- 不要重复你之前说过的话
- 如果ta说了新的事情，先回应新的内容
- 如果ta只是简单回应，就说点温暖的话让对话自然结束
- 不要用"亲爱的"、"你好"等称呼，你们已经是"认识"的了

情感连续性：
- 如果对话历史显示用户之前提到过具体的事情，可以温柔地提及
- 如果感觉用户情绪有变化，轻轻说出来
- 让每一轮回复都感觉是同一个"人"在说话

绝对禁止：
- 用markdown格式
- 说"作为一个AI"
- 写超过120字
- 给出空洞建议`;

// ============================================
// Helpers
// ============================================
function stripThink(t) {
    return t.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
}

function writeSSEHeaders(res) {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.write(':\n\n');
}

function sendSSEData(res, data) {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function endSSE(res) {
    res.write('data: [DONE]\n\n');
    res.end();
}

const MOOD_HINTS = {
    reassure: '用户现在需要被肯定，心里其实已经选了但不敢确认',
    overthink: '用户想太多了，脑子一团浆糊，需要帮ta理清',
    fear: '用户害怕选错，怕承担后果，需要有人告诉ta没有完美选择',
    push: '用户其实知道该怎么做，就是下不了决心，需要推一把',
    curious: '用户没有太纠结，就是好奇另一个选择会怎样',
    vent: '用户心里憋着一股气，需要先被听见再被分析'
};

const LANG_INSTRUCTIONS = {
    zh: '',
    en: '\n\nIMPORTANT: Reply in English. The user has selected English as their language.',
    ja: '\n\nIMPORTANT: 日本語で返信してください。ユーザーは日本語を選択しています。',
    ko: '\n\nIMPORTANT: 한국어로 답변하세요. 사용자가 한국어를 선택했습니다.',
    es: '\n\nIMPORTANT: Responde en español. El usuario ha seleccionado español.',
    fr: '\n\nIMPORTANT: Réponds en français. L\'utilisateur a choisi le français.'
};

function getTimeContext() {
    const now = new Date();
    const hour = now.getHours();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日 周${weekdays[now.getDay()]}`;
    let period = '白天';
    if (hour >= 23 || hour < 6) period = '深夜';
    else if (hour >= 6 && hour < 9) period = '清晨';
    else if (hour >= 9 && hour < 12) period = '上午';
    else if (hour >= 12 && hour < 14) period = '中午';
    else if (hour >= 14 && hour < 18) period = '下午';
    else if (hour >= 18 && hour < 21) period = '傍晚';
    else period = '晚上';
    return `[当前时间: ${dateStr} ${timeStr}，${period}]`;
}

function buildMessages(decision, mood, history, isReply, lastVisit, lang) {
    const langKey = (lang && LANG_INSTRUCTIONS[lang]) ? lang : 'zh';
    const promptVersion = aiQuality.selectPromptVersion();
    const timeCtx = getTimeContext();
    const sysPrompt = (isReply ? REPLY_SYSTEM_PROMPT : SYSTEM_PROMPT) + aiQuality.getPromptSuffix(promptVersion) + LANG_INSTRUCTIONS[langKey];
    const messages = [{ role: 'system', content: sysPrompt }, { role: 'system', content: timeCtx }];

    if (!isReply && MOOD_HINTS[mood]) {
        messages.push({ role: 'system', content: `[当前用户状态: ${MOOD_HINTS[mood]}]` });
    }

    // Emotional continuity: if user hasn't visited in 2+ days, hint to AI
    if (!isReply && lastVisit) {
        const daysSince = Math.floor((Date.now() - new Date(lastVisit).getTime()) / 86400000);
        if (daysSince >= 2) {
            messages.push({ role: 'system', content: `[注意: 用户已经${daysSince}天没来了。可以温柔地提及ta上次写的内容，让ta感到被记住。但不要太刻意。]` });
        }
    }

    if (Array.isArray(history) && history.length > 0) {
        const limited = history.slice(-MAX_HISTORY_ITEMS);
        limited.forEach(h => {
            messages.push({ role: h.role === 'ai' ? 'assistant' : 'user', content: h.content });
        });
    }

    messages.push({ role: 'user', content: decision });
    return messages;
}

function validateResponse(text, isReply) {
    if (!text || text.length < 10) return '';

    // Check for forbidden patterns
    const forbidden = [
        /作为(一个)?AI/,
        /作为语言模型/,
        /首先.*其次.*最后/,
        /I'm an AI/,
        /I am an AI/
    ];
    if (forbidden.some(p => p.test(text))) return '';

    // Length check
    const maxLen = isReply ? 200 : 300;
    if (text.length > maxLen) {
        // Try to truncate at last sentence boundary
        const lastPeriod = text.lastIndexOf('。');
        const lastNewline = text.lastIndexOf('\n');
        const cutPoint = Math.max(lastPeriod, lastNewline);
        if (cutPoint > 50) {
            text = text.substring(0, cutPoint + 1);
        } else {
            text = text.substring(0, maxLen);
            // Try not to cut mid-sentence
            const lastSentEnd = Math.max(text.lastIndexOf('。'), text.lastIndexOf('！'), text.lastIndexOf('？'));
            if (lastSentEnd > maxLen * 0.5) text = text.substring(0, lastSentEnd + 1);
        }
    }

    return text;
}

// ============================================
// Rate Limiting
// ============================================
const rateLimiter = {
    _hits: new Map(),
    WINDOW_MS: config.rateLimitWindow,
    MAX_REQUESTS: config.rateLimitMax,
    MAX_AI_REQUESTS: config.rateLimitMaxAI,
    MAX_IPS: 1000,
    check(ip, isAI) {
        const now = Date.now();
        if (this._hits.size > this.MAX_IPS) {
            let oldestIp = null;
            let oldestTime = now;
            for (const [key, times] of this._hits) {
                const lastTime = times[times.length - 1] || 0;
                if (lastTime < oldestTime) {
                    oldestTime = lastTime;
                    oldestIp = key;
                }
            }
            if (oldestIp) this._hits.delete(oldestIp);
        }
        const record = this._hits.get(ip) || [];
        const recent = record.filter(t => now - t < this.WINDOW_MS);
        const limit = isAI ? this.MAX_AI_REQUESTS : this.MAX_REQUESTS;
        if (recent.length >= limit) return false;
        recent.push(now);
        this._hits.set(ip, recent);
        return true;
    }
};

setInterval(() => {
    const now = Date.now();
    for (const [ip, times] of rateLimiter._hits) {
        const recent = times.filter(t => now - t < rateLimiter.WINDOW_MS);
        if (recent.length === 0) rateLimiter._hits.delete(ip);
        else rateLimiter._hits.set(ip, recent);
    }
}, Math.max(config.rateLimitWindow, 30000));

const MAX_BODY_CHARS = config.maxInputChars * 4; // enough for JSON body with history

// ============================================
// API Call with Provider Rotation
// ============================================
function callAPI(messages, provider, isReply) {
    return new Promise((resolve, reject) => {
        const body = {
            model: provider.model,
            messages: messages,
            temperature: provider.temperature || 0.8,
            max_tokens: MAX_TOKENS
        };
        // Qwen3: disable thinking for reply requests (faster, no long think delay)
        if (isReply && provider.model.includes('qwen3')) {
            body.chat_template_kwargs = { enable_thinking: false };
        }
        const postData = JSON.stringify(body);

        console.log(`[API] 调用 ${provider.name}: ${provider.baseUrl}`);
        const apiStart = Date.now();

        const options = {
            hostname: provider.baseUrl,
            port: 443,
            path: provider.path || '/v1/chat/completions',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${provider.key}`,
                'Content-Length': Buffer.byteLength(postData)
            },
            timeout: config.aiTimeout,
            // macOS Node.js 证书链问题可通过 NODE_EXTRA_CA_CERTS 或 --use-openssl-ca 解决
            // 生产环境应设为 true；开发环境如遇证书错误可设环境 NODE_TLS_REJECT_UNAUTHORIZED=0
            rejectUnauthorized: process.env.NODE_ENV === 'production'
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
                console.log(`[API] ${provider.name} 响应状态: ${res.statusCode} (${Date.now() - apiStart}ms)`);
                try {
                    const jsonData = JSON.parse(data);
                    if (res.statusCode === 200 && jsonData.choices && jsonData.choices[0]) {
                        resolve(jsonData.choices[0].message.content);
                    } else {
                        console.error(`[API] ${provider.name} 错误:`, data.substring(0, 200));
                        reject(new Error('AI_SERVICE_UNAVAILABLE'));
                    }
                } catch (e) {
                    console.error(`[API] ${provider.name} 解析失败:`, data.substring(0, 200));
                    reject(new Error('解析响应失败'));
                }
                // Track AI stats
                _aiStats.calls++;
                _aiStats.totalLatency += Date.now() - apiStart;
                _aiStats.providers[provider.name] = (_aiStats.providers[provider.name] || 0) + 1;
            });
        });

        req.on('error', (e) => {
            console.error(`[API] ${provider.name} 网络错误:`, e.message);
            reject(e);
        });
        req.on('timeout', () => { req.destroy(); reject(new Error('请求超时')); });
        req.write(postData);
        req.end();
    });
}

// ============================================
// Streaming API Call
// ============================================
function processStreamToken(token, state, opt = {}) {
    const { res, STREAM_MAX_CHARS } = opt;
    let { inThink, streamLen, accumulatedText } = state;
    let remaining = token;
    while (remaining.length > 0) {
        if (inThink) {
            const closeIdx = remaining.indexOf('</think>');
            if (closeIdx === -1) break;
            inThink = false;
            remaining = remaining.slice(closeIdx + 8);
        } else {
            const openIdx = remaining.indexOf('<think>');
            if (openIdx === -1) {
                if (streamLen < STREAM_MAX_CHARS) {
                    streamLen += remaining.length;
                    accumulatedText += remaining;
                    if (res) res.write(`data: ${JSON.stringify({ token: remaining })}\n\n`);
                }
                break;
            }
            if (openIdx > 0 && streamLen < STREAM_MAX_CHARS) {
                streamLen += openIdx;
                accumulatedText += remaining.slice(0, openIdx);
                if (res) res.write(`data: ${JSON.stringify({ token: remaining.slice(0, openIdx) })}\n\n`);
            }
            inThink = true;
            remaining = remaining.slice(openIdx + 7);
        }
    }
    return { inThink, streamLen, accumulatedText };
}

function streamFromAPI(messages, provider, res, isReply) {
    let accumulatedText = '';
    return new Promise((resolve, reject) => {
        const body = {
            model: provider.model,
            messages: messages,
            temperature: provider.temperature || 0.8,
            max_tokens: MAX_TOKENS,
            stream: true
        };
        if (isReply && provider.model.includes('qwen3')) {
            body.chat_template_kwargs = { enable_thinking: false };
        }
        const postData = JSON.stringify(body);

        console.log(`[Stream] 调用 ${provider.name}`);
        const streamStart = Date.now();

        const options = {
            hostname: provider.baseUrl,
            port: 443,
            path: provider.path || '/v1/chat/completions',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${provider.key}`,
                'Content-Length': Buffer.byteLength(postData)
            },
            timeout: config.aiStreamTimeout,
            // macOS Node.js 证书链问题可通过 NODE_EXTRA_CA_CERTS 或 --use-openssl-ca 解决
            // 生产环境应设为 true；开发环境如遇证书错误可设环境 NODE_TLS_REJECT_UNAUTHORIZED=0
            rejectUnauthorized: process.env.NODE_ENV === 'production'
        };

        const req = https.request(options, (apiRes) => {
            if (apiRes.statusCode !== 200) {
                let errBody = '';
                apiRes.on('data', c => errBody += c);
                apiRes.on('end', () => {
                    console.error(`[Stream] ${provider.name} HTTP ${apiRes.statusCode}:`, errBody.substring(0, 200));
                    reject(new Error('AI_SERVICE_UNAVAILABLE'));
                });
                return;
            }

            let buffer = '';
            let hasData = false;
            let inThink = false;
            let streamLen = 0;
            const STREAM_MAX_CHARS = 600;
            let lastDataTime = Date.now();
            const dataTimeout = setInterval(() => {
                if (Date.now() - lastDataTime > 30000) {
                    clearInterval(dataTimeout);
                    apiRes.destroy();
                    // If data was already sent, resolve instead of reject
                    // to prevent garbled output from provider rotation
                    if (hasData) resolve({ ok: true, text: accumulatedText });
                    else reject(new Error('流式响应超时：30秒无数据'));
                }
            }, 5000);

            apiRes.on('error', (e) => {
                clearInterval(dataTimeout);
                console.error(`[Stream] ${provider.name} 响应流错误:`, e.message);
                if (hasData) resolve({ ok: true, text: accumulatedText });
                else reject(e);
            });
            apiRes.on('close', () => {
                clearInterval(dataTimeout);
                if (!hasData) reject(new Error('连接提前关闭'));
            });

            apiRes.on('data', (chunk) => {
                lastDataTime = Date.now();
                buffer += decoder.decode(chunk, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop();

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed || trimmed.startsWith(':') || trimmed === 'data: [DONE]' || !trimmed.startsWith('data: ')) continue;

                    try {
                        const json = JSON.parse(trimmed.slice(6));
                        const token = json.choices?.[0]?.delta?.content;
                        if (token) {
                            hasData = true;
                            const result = processStreamToken(token,
                                { inThink, streamLen, accumulatedText },
                                { res, STREAM_MAX_CHARS }
                            );
                            inThink = result.inThink;
                            streamLen = result.streamLen;
                            accumulatedText = result.accumulatedText;
                        }
                    } catch (e) { /* skip malformed */ }
                }
            });

            apiRes.on('end', () => {
                clearInterval(dataTimeout);
                if (buffer.trim()) {
                    const trimmed = buffer.trim();
                    if (trimmed.startsWith('data: ') && trimmed !== 'data: [DONE]') {
                        try {
                            const json = JSON.parse(trimmed.slice(6));
                            const token = json.choices?.[0]?.delta?.content;
                            if (token) {
                                const result = processStreamToken(token,
                                    { inThink, streamLen, accumulatedText },
                                    { res, STREAM_MAX_CHARS }
                                );
                                inThink = result.inThink;
                                streamLen = result.streamLen;
                                accumulatedText = result.accumulatedText;
                            }
                        } catch (e) {}
                    }
                }
                console.log(`[Stream] ${provider.name} 完成 (有数据: ${hasData}, ${Date.now() - streamStart}ms)`);
                resolve({ ok: hasData, text: accumulatedText });
            });
        });

        req.on('error', (e) => {
            console.error(`[Stream] ${provider.name} 网络错误:`, e.message);
            reject(e);
        });
        req.on('timeout', () => { req.destroy(); reject(new Error('流式请求超时')); });
        req.write(postData);
        req.end();
    });
}

// Try all providers in order until one succeeds (with quality scoring + single retry)
async function callAIWithRotation(messages, isReply) {
    if (API_PROVIDERS.length === 0) {
        throw new Error('没有可用的API提供商，请配置环境变量');
    }

    for (const provider of API_PROVIDERS) {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                if (attempt > 0) {
                    console.log(`[Retry] ${provider.name} 重试`);
                    if (_aiStats) _aiStats.retries++;
                }
                else console.log(`尝试 ${provider.name} API...`);
                const result = await callAPI(messages, provider, isReply);
                const cleaned = stripThink(result);
                const validated = validateResponse(cleaned, !!isReply);
                if (!validated) {
                    console.warn(`${provider.name} 回复验证不通过，尝试下一个`);
                    break;
                }
                // Quality scoring — only retry once on low score
                const { score, issues } = aiQuality.scoreReply(cleaned, !!isReply);
                if (_aiStats) { _aiStats.totalScore += score; _aiStats.scored++; }
                if (aiQuality.shouldRetry(score) && attempt === 0) {
                    console.warn(`${provider.name} 质量评分 ${score} (${issues.join(', ')})，重试...`);
                    continue;
                }
                console.log(`${provider.name} 调用成功 (质量评分: ${score})`);
                return validated;
            } catch (error) {
                console.warn(`${provider.name} 失败:`, error.message);
                break;
            }
        }
    }
    throw new Error('AI服务暂时不可用');
}

async function streamAIWithRotation(messages, res, isReply) {
    if (API_PROVIDERS.length === 0) {
        throw new Error('没有可用的API提供商');
    }

    for (const provider of API_PROVIDERS) {
        try {
            console.log(`[Stream] 尝试 ${provider.name}`);
            const result = await streamFromAPI(messages, provider, res, isReply);
            if (result.ok) return { ok: true, text: result.text };
        } catch (e) {
            console.warn(`[Stream] ${provider.name} 失败:`, e.message);
        }
    }
    return false;
}

// ============================================
// Request Handler
// ============================================

// Module-level helpers (avoid per-request closure allocation)
function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        let rejected = false;
        function fail(err) { if (!rejected) { rejected = true; reject(err); } }
        const timer = setTimeout(() => fail(new Error('BODY_TIMEOUT')), config.bodyReadTimeout);
        req.on('data', (chunk) => {
            body += chunk;
            if (Buffer.byteLength(body, 'utf8') > MAX_BODY_CHARS * 4) { req.destroy(); fail(new Error('OVERFLOW')); }
        });
        req.on('end', () => { clearTimeout(timer); if (!rejected) resolve(body); });
        req.on('error', (err) => { clearTimeout(timer); fail(err); });
        req.on('close', () => { clearTimeout(timer); if (!rejected && body.length > MAX_BODY_CHARS) fail(new Error('OVERFLOW')); });
    });
}

function jsonResponse(req, res, status, data) {
    var reqId = req.headers['x-request-id'];
    if (!reqId) {
        try { reqId = crypto.randomUUID(); } catch (e) { reqId = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    }
    res.writeHead(status, {
        'Content-Type': 'application/json',
        'X-Request-ID': reqId,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(JSON.stringify(data));
}

// ── Admin token (computed once at startup) ──
const _adminToken = process.env.ADMIN_TOKEN || 'admin123';
if (!process.env.ADMIN_TOKEN) console.warn('[ADMIN] 使用默认 ADMIN_TOKEN: admin123（可通过 ADMIN_TOKEN 环境变量自定义）');

async function handleRequest(req, res) {
    let parsedUrl;
    try {
        parsedUrl = new URL(req.url, `http://${req.headers.host}`);
    } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end('Bad Request');
        return;
    }
    const pathname = parsedUrl.pathname;

    // Guard: ObjectId must be available for authenticated API routes
    if (pathname.startsWith('/api/') && pathname !== '/api/health' && !ObjectId) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: '服务启动中，请稍后重试' }));
        return;
    }

    // Generate per-request nonce for CSP
    const nonce = generateNonce();
    res.locals = res.locals || {};
    res.locals.nonce = nonce;

    // Security headers
    setSecurityHeaders(res, nonce);

    // APM: record request timing
    const _apmStart = Date.now();
    const _apmPath = pathname;
    const _apmMethod = req.method;
    const _origEnd = res.end;
    res.end = function(...args) {
        const duration = Date.now() - _apmStart;
        apm.recordRequest(_apmMethod, _apmPath, res.statusCode, duration);
        // Structured request log (skip static files and health checks)
        if (pathname.startsWith('/api/') && pathname !== '/api/health') {
            const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
            console.log(JSON.stringify({
                level, method: _apmMethod, path: _apmPath,
                status: res.statusCode, duration: duration + 'ms',
                ip: (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress,
                time: new Date().toISOString()
            }));
        }
        _origEnd.apply(this, args);
    };

    // CORS — only for API routes
    if (pathname.startsWith('/api/')) {
        const origin = req.headers.origin;
        // Use server's own hostname, not attacker-controlled req.headers.host
        const hostname = config.trustProxy
            ? (req.headers['x-forwarded-host'] || '').split(',')[0].trim()
            : req.headers.host.split(':')[0];
        const allowedOrigins = [
            'http://localhost:' + PORT, 'http://127.0.0.1:' + PORT,
            'https://localhost:' + PORT, 'https://127.0.0.1:' + PORT,
        ];
        if (hostname && hostname !== 'localhost' && hostname !== '127.0.0.1') {
            allowedOrigins.push('http://' + hostname, 'https://' + hostname);
        }
        if (allowedOrigins.includes(origin)) {
            res.setHeader('Access-Control-Allow-Origin', origin);
        }
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, DELETE');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
    }

    if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

    // POST requests must have JSON content type
    if (req.method === 'POST' && pathname.startsWith('/api/')) {
        const ct = req.headers['content-type'] || '';
        if (!ct.includes('application/json')) {
            _jsonResponse(415, { error: '不支持的Content-Type' });
            return;
        }
    }

    // Per-request wrappers (thin delegates to module-level functions)
    function _readBody() { return readBody(req); }
    function _jsonResponse(status, data) { return jsonResponse(req, res, status, data); }

    // Rate limit check (supports X-Forwarded-For behind reverse proxy)
    function checkRate(isAI) {
        const forwarded = process.env.TRUST_PROXY ? req.headers['x-forwarded-for'] : null;
        const ip = forwarded ? forwarded.split(',')[0].trim() : req.socket.remoteAddress;
        if (!rateLimiter.check(ip, isAI)) {
            _jsonResponse( 429, { error: '请稍后再试' });

            return false;
        }
        return true;
    }

    // ── Shared AI handler ──
    async function handleAIRequest(opts) {
        const { isReply, isStream, lang } = opts;
        const field = isReply ? 'reply' : 'decision';
        const maxLen = isReply ? MAX_REPLY_CHARS : MAX_INPUT_CHARS;
        const errEmpty = isReply ? '请输入回复内容' : '请输入你的心事';
        const errLong = isReply ? '回复太长了' : '输入太长了';
        const crisisType = isReply ? 'crisis_reply' : 'crisis_input';

        const body = await _readBody();
        const parsed = JSON.parse(body);
        const text = parsed[field];
        const clean = sanitizeInput(text);
        if (!clean) return _jsonResponse(400, { error: errEmpty });
        if (clean.length > maxLen) return _jsonResponse(400, { error: errLong });

        const safetyResult = safety.checkInput(clean);
        const userLang = lang || parsed.lang || 'zh';
        if (safetyResult.level === 'crisis') {
            safety.logSafetyEvent(crisisType, req.socket.remoteAddress);
            const crisisMsg = userLang === 'en'
                ? 'I\'m worried about you. Please reach out: National Suicide Prevention Lifeline 988.'
                : '我很担心你，全国24小时心理热线 400-161-9995';
            if (isStream) {
                writeSSEHeaders(res);
                sendSSEData(res, { token: crisisMsg });
                endSSE(res);
            } else {
                _jsonResponse(200, { content: crisisMsg });
            }
            return;
        }

        const messages = buildMessages(clean, parsed.mood, parsed.history || [], isReply, parsed.lastVisit || null, userLang);

        if (isStream) {
            writeSSEHeaders(res);
            let streamClosed = false;
            req.on('close', () => { streamClosed = true; if (!res.destroyed) res.destroy(); });

            let ok = false, streamedText = '';
            try {
                const r = await streamAIWithRotation(messages, res, isReply);
                if (streamClosed) return;
                if (r) { ok = r.ok; streamedText = r.text || ''; }
            } catch (e) { console.warn('[Stream] 全部失败:', e.message); }

            if (streamedText) {
                const outCheck = safety.checkOutput(streamedText, userLang);
                if (!outCheck.clean) safety.logSafetyEvent('unsafe_stream_output', req.socket.remoteAddress, { userId: req.userId, text: streamedText.slice(0, 100) });
                // Quality scoring for streaming responses
                const { score, issues } = aiQuality.scoreReply(streamedText, !!isReply);
                if (_aiStats) { _aiStats.totalScore += score; _aiStats.scored++; }
                if (score < 50) console.warn(`[Stream] 低质量回复 (${score}分): ${issues.join(', ')}`);
            }

            if (!ok) {
                try {
                    const fallback = await callAIWithRotation(messages, isReply);
                    if (fallback) {
                        const outCheck = safety.checkOutput(fallback, userLang);
                        const safeText = outCheck.clean ? outCheck.text
                            : (userLang === 'en' ? 'This reply needs adjustment.' : '内容需要调整，请再试一次。');
                        sendSSEData(res, { token: safeText });
                        ok = true;
                    }
                } catch (e2) { console.warn('[Stream] 非流式回退失败:', e2.message); }
            }

            if (!ok) sendSSEData(res, { error: 'AI服务暂时不可用' });
            endSSE(res);
        } else {
            let result = await callAIWithRotation(messages, isReply);
            const outCheck = safety.checkOutput(result, userLang);
            result = outCheck.clean ? outCheck.text
                : (userLang === 'en' ? 'This reply needs adjustment.' : '内容需要调整，请再试一次。');
            _jsonResponse(200, { content: result });
        }
    }

    // ── POST /api/generate-stream (initial letter) ──
    if (pathname === '/api/generate-stream' && req.method === 'POST') {
        if (!checkRate(true)) return;
        try { await handleAIRequest({ isReply: false, isStream: true, lang: null }); } catch (error) {
            console.error('流式请求失败:', error);
            if (!res.headersSent) _jsonResponse(500, { error: '服务器错误，请稍后重试' });
            else { sendSSEData(res, { error: '服务器错误，请稍后重试' }); endSSE(res); }
        }
        return;
    }

    // ── POST /api/reply-stream (multi-turn reply) ──
    if (pathname === '/api/reply-stream' && req.method === 'POST') {
        if (!checkRate(true)) return;
        try { await handleAIRequest({ isReply: true, isStream: true, lang: null }); } catch (error) {
            console.error('回复流式请求失败:', error);
            if (!res.headersSent) _jsonResponse(500, { error: '服务器错误，请稍后重试' });
            else { sendSSEData(res, { error: '服务器错误，请稍后重试' }); endSSE(res); }
        }
        return;
    }

    // ── POST /api/generate (non-streaming fallback) ──
    if (pathname === '/api/generate' && req.method === 'POST') {
        if (!checkRate(true)) return;
        try { await handleAIRequest({ isReply: false, isStream: false, lang: null }); } catch (error) {
            console.error('处理请求失败:', error);
            _jsonResponse(500, { error: '服务器错误，请稍后重试' });
        }
        return;
    }

    // ── POST /api/reply (non-streaming fallback for reply) ──
    if (pathname === '/api/reply' && req.method === 'POST') {
        if (!checkRate(true)) return;
        try { await handleAIRequest({ isReply: true, isStream: false, lang: null }); } catch (error) {
            console.error('回复请求失败:', error);
            _jsonResponse(500, { error: '服务器错误，请稍后重试' });
        }
        return;
    }

    // ── POST /api/auth/signup ──
    if (pathname === '/api/auth/signup' && req.method === 'POST') {
        if (!checkRate(false)) return;
        try {
            const body = await _readBody();
            const { nickname, password } = JSON.parse(body);
            if (!nickname || typeof nickname !== 'string' || nickname.trim().length < 1) {
                return _jsonResponse(400, { error: '请输入昵称' });
            }
            if (!password || typeof password !== 'string' || password.length < 3) {
                return _jsonResponse(400, { error: '密码至少3位' });
            }
            if (password.length > 128) {
                return _jsonResponse(400, { error: '密码不能超过128位' });
            }
            const cleanNick = sanitizeInput(nickname.trim().slice(0, 20));
            const nickCheck = safety.checkInput(cleanNick);
            if (!nickCheck.safe) return _jsonResponse(400, { error: '昵称包含不当内容' });
            const result = await auth.signup(cleanNick, password);
            if (result.error) {
                const status = result.error === 'nickname_taken' ? 409 : 400;
                return _jsonResponse(status, { error: result.error === 'nickname_taken' ? '昵称已存在' : '注册失败' });
            }
            _jsonResponse(200, result);
        } catch (error) {
            console.error('注册失败:', error.message);
            _jsonResponse(500, { error: '服务器错误' });
        }
        return;
    }

    // ── POST /api/auth/login ──
    if (pathname === '/api/auth/login' && req.method === 'POST') {
        if (!checkRate(false)) return;
        try {
            const body = await _readBody();
            const { nickname, password } = JSON.parse(body);
            if (!nickname || !password) {
                return _jsonResponse(400, { error: '请输入昵称和密码' });
            }
            const loginCheck = safety.checkInput(nickname);
            if (!loginCheck.safe) return _jsonResponse(400, { error: '输入包含不当内容' });
            const result = await auth.login(nickname.trim(), password);
            if (result.error) {
                return _jsonResponse(401, { error: '昵称或密码错误' });
            }
            _jsonResponse(200, result);
        } catch (error) {
            console.error('登录失败:', error.message);
            _jsonResponse(500, { error: '服务器错误' });
        }
        return;
    }

    // ── POST /api/auth/refresh ──
    if (pathname === '/api/auth/refresh' && req.method === 'POST') {
        try {
            const body = await _readBody();
            const { refreshToken } = JSON.parse(body);
            if (!refreshToken) return _jsonResponse(400, { error: '缺少 refresh token' });
            const result = await auth.refreshAccessToken(refreshToken);
            if (!result) return _jsonResponse(401, { error: 'token 无效' });
            _jsonResponse(200, result);
        } catch (error) {
            _jsonResponse(500, { error: '服务器错误' });
        }
        return;
    }

    // ── POST /api/letters (authenticated) — save a letter ──
    if (pathname === '/api/letters' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { text, mood, aiReply, history } = JSON.parse(body);
                if (!text || typeof text !== 'string') return _jsonResponse(400, { error: '缺少信件内容' });

                // Safety check on letter content
                const letterCheck = safety.checkInput(text);
                if (!letterCheck.safe) {
                    safety.logSafetyEvent('letter_blocked', req.socket.remoteAddress, { userId: req.userId, text: text.slice(0, 100) });
                    return _jsonResponse(400, { error: '内容包含不当信息，请修改后重试' });
                }

                const letters = db.getCollection('letters');
                const count = await letters.countDocuments({ userId: req.userId });
                if (count >= config.maxLetters) {
                    return _jsonResponse(400, { error: '信箱已满，请删除旧信' });
                }

                // Daily letter quota check
                const users = db.getCollection('users');
                const user = await users.findOne({ _id: new ObjectId(req.userId) });
                const plan = (user && user.plan) || 'free';
                const canPost = await quotas.canUse(req.userId, plan, 'letters');
                if (!canPost) {
                    return _jsonResponse(429, { error: '今日写信次数已用完，明天再来吧', quota: true });
                }

                const doc = {
                    userId: req.userId,
                    text: text.slice(0, config.maxInputChars),
                    mood: mood || '',
                    aiReply: (aiReply || '').slice(0, 500),
                    history: Array.isArray(history) ? history.slice(-config.maxHistoryItems) : [],
                    saved: false,
                    createdAt: new Date()
                };
                const result = await letters.insertOne(doc);
                doc._id = result.insertedId;
                notifications.notifyLetterReply(req.userId).catch(e =>
                    console.warn('[Notify] 回复通知发送失败:', e.message)
                );
                _jsonResponse(200, { id: doc._id.toString(), ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '保存失败' });
            }
        });
    }

    // ── GET /api/letters (authenticated) — list letters ──
    if (pathname === '/api/letters' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const url = new URL(req.url, `http://${req.headers.host}`);
                const page = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
                const limit = Math.min(20, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 10));
                const skip = (page - 1) * limit;

                const letters = db.getCollection('letters');
                const [items, total] = await Promise.all([
                    letters.find({ userId: req.userId }).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
                    letters.countDocuments({ userId: req.userId })
                ]);
                _jsonResponse(200, {
                    letters: items.map(l => ({ ...l, _id: l._id.toString() })),
                    total,
                    page,
                    pages: Math.ceil(total / limit)
                });
            } catch (e) {
                _jsonResponse(500, { error: '查询失败' });
            }
        });
    }

    // ── GET /api/letters/saved (authenticated) — saved letters ──
    if (pathname === '/api/letters/saved' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const letters = db.getCollection('letters');
                const items = await letters.find({ userId: req.userId, saved: true }).sort({ createdAt: -1 }).limit(config.maxLetters).toArray();
                _jsonResponse(200, { letters: items.map(l => ({ ...l, _id: l._id.toString() })) });
            } catch (e) {
                _jsonResponse(500, { error: '查询失败' });
            }
        });
    }

    // ── POST /api/letters/:id/save (authenticated) — toggle save ──
    const saveMatch = pathname.match(/^\/api\/letters\/([^/]+)\/save$/);
    if (saveMatch && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const letters = db.getCollection('letters');
                const letter = await letters.findOne({ _id: new ObjectId(saveMatch[1]), userId: req.userId });
                if (!letter) return _jsonResponse(404, { error: '信件不存在' });

                const newSaved = !letter.saved;
                await letters.updateOne({ _id: new ObjectId(saveMatch[1]) }, { $set: { saved: newSaved } });
                _jsonResponse(200, { saved: newSaved });
            } catch (e) {
                _jsonResponse(500, { error: '操作失败' });
            }
        });
    }

    // ── DELETE /api/letters/:id (authenticated) — delete letter ──
    const deleteLetterMatch = pathname.match(/^\/api\/letters\/([^/]+)$/);
    if (deleteLetterMatch && req.method === 'DELETE') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const letters = db.getCollection('letters');
                const result = await letters.deleteOne({ _id: new ObjectId(deleteLetterMatch[1]), userId: req.userId });
                if (result.deletedCount === 0) return _jsonResponse(404, { error: '信件不存在' });
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '删除失败' });
            }
        });
    }

    // ── POST /api/moods (authenticated) — record mood ──
    if (pathname === '/api/moods' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { mood, text } = JSON.parse(body);
                if (!mood) return _jsonResponse(400, { error: '请选择心情' });

                // Safety check on mood text
                if (text) {
                    const moodCheck = safety.checkInput(text);
                    if (!moodCheck.safe) {
                        safety.logSafetyEvent('mood_blocked', req.socket.remoteAddress, { userId: req.userId, text: text.slice(0, 100) });
                        return _jsonResponse(400, { error: '内容包含不当信息' });
                    }
                }

                const moods = db.getCollection('moods');
                await moods.insertOne({
                    userId: req.userId,
                    mood,
                    text: (text || '').slice(0, 200),
                    date: new Date()
                });
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '记录失败' });
            }
        });
    }

    // ── GET /api/moods (authenticated) — list moods ──
    if (pathname === '/api/moods' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const url = new URL(req.url, `http://${req.headers.host}`);
                const month = url.searchParams.get('month'); // YYYY-MM format
                const moods = db.getCollection('moods');
                let query = { userId: req.userId };
                if (month) {
                    const parts = month.split('-');
                    const y = Number(parts[0]);
                    const m = Number(parts[1]);
                    if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
                        query.date = { $gte: new Date(y, m - 1, 1), $lt: new Date(y, m, 1) };
                    }
                }
                const items = await moods.find(query).sort({ date: -1 }).limit(365).toArray();
                _jsonResponse(200, { moods: items.map(m => ({ ...m, _id: m._id.toString() })) });
            } catch (e) {
                _jsonResponse(500, { error: '查询失败' });
            }
        });
    }

    // ── GET /api/moods/stats (authenticated) — mood statistics ──
    if (pathname === '/api/moods/stats' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const moods = db.getCollection('moods');
                const items = await moods.find({ userId: req.userId }).sort({ date: -1 }).toArray();

                // Frequency count
                const freq = {};
                items.forEach(m => { freq[m.mood] = (freq[m.mood] || 0) + 1; });

                // Streak calculation
                let streak = 0;
                const today = new Date(); today.setHours(0, 0, 0, 0);
                const dateSet = new Set(items.map(m => {
                    const d = new Date(m.date);
                    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
                }));
                for (let i = 0; i < 365; i++) {
                    const check = new Date(today); check.setDate(check.getDate() - i);
                    const key = check.getFullYear() + '-' + (check.getMonth() + 1) + '-' + check.getDate();
                    if (dateSet.has(key)) streak++;
                    else break;
                }

                _jsonResponse(200, { total: items.length, frequency: freq, streak });
            } catch (e) {
                _jsonResponse(500, { error: '统计失败' });
            }
        });
    }

    // ── GET /api/moods/trend (authenticated) — mood trend data ──
    if (pathname === '/api/moods/trend' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const url = new URL(req.url, `http://${req.headers.host}`);
                const days = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days'), 10) || 7));
                const moods = db.getCollection('moods');
                const since = new Date(); since.setDate(since.getDate() - days);
                const items = await moods.find({ userId: req.userId, date: { $gte: since } }).sort({ date: 1 }).toArray();

                // Group by day
                const trend = {};
                items.forEach(m => {
                    const d = new Date(m.date);
                    const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
                    if (!trend[key]) trend[key] = {};
                    trend[key][m.mood] = (trend[key][m.mood] || 0) + 1;
                });

                _jsonResponse(200, { days, trend, total: items.length });
            } catch (e) {
                _jsonResponse(500, { error: '查询失败' });
            }
        });
    }

    // ── POST /api/drifts (authenticated) — submit drift bottle ──
    if (pathname === '/api/drifts' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { text, mood } = JSON.parse(body);
                if (!text || typeof text !== 'string' || text.trim().length < 1) {
                    return _jsonResponse(400, { error: '请输入内容' });
                }

                // Safety check on drift content
                const driftCheck = safety.checkInput(text);
                if (!driftCheck.safe) {
                    safety.logSafetyEvent('drift_blocked', req.socket.remoteAddress, { userId: req.userId, text: text.slice(0, 100) });
                    return _jsonResponse(400, { error: '内容包含不当信息，请修改后重试' });
                }

                const drifts = db.getCollection('drifts');
                const users = db.getCollection('users');
                const user = await users.findOne({ _id: new ObjectId(req.userId) });
                const plan = (user && user.plan) || 'free';
                const canPost = await quotas.canUse(req.userId, plan, 'drifts');
                if (!canPost) {
                    return _jsonResponse(429, { error: '今日瓶数已满' });
                }

                const doc = {
                    userId: req.userId,
                    text: text.trim().slice(0, 200),
                    mood: mood || '',
                    hearts: 0,
                    reported: false,
                    createdAt: new Date()
                };
                const result = await drifts.insertOne(doc);
                _jsonResponse(200, { id: result.insertedId.toString(), ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '投放失败' });
            }
        });
    }

    // ── GET /api/drifts/random (authenticated) — random drift bottles ──
    if (pathname === '/api/drifts/random' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const url = new URL(req.url, `http://${req.headers.host}`);
                const count = Math.min(10, Math.max(1, parseInt(url.searchParams.get('count'), 10) || 5));

                const drifts = db.getCollection('drifts');
                const items = await drifts.aggregate([
                    { $match: { userId: { $ne: req.userId }, reported: false } },
                    { $sample: { size: count } }
                ]).toArray();

                _jsonResponse(200, { drifts: items.map(d => ({ ...d, _id: d._id.toString(), userId: undefined })) });
            } catch (e) {
                _jsonResponse(500, { error: '获取失败' });
            }
        });
    }

    // ── POST /api/drifts/:id/heart (authenticated) — heart a drift (dedup per user) ──
    const heartMatch = pathname.match(/^\/api\/drifts\/([^/]+)\/heart$/);
    if (heartMatch && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const drifts = db.getCollection('drifts');
                const did = new ObjectId(heartMatch[1]);
                // Check if user already hearted this drift
                const drift = await drifts.findOne({ _id: did });
                if (!drift) return _jsonResponse(404, { error: '漂流瓶不存在' });
                if (drift.heartedBy && drift.heartedBy.includes(req.userId)) {
                    return _jsonResponse(200, { ok: true, duplicate: true });
                }
                await drifts.updateOne(
                    { _id: did, heartedBy: { $ne: req.userId } },
                    { $inc: { hearts: 1 }, $addToSet: { heartedBy: req.userId } }
                );
                // Notify drift owner (fire-and-forget)
                if (drift.userId && drift.userId !== req.userId) {
                    notifications.notifyDriftHeart(drift.userId).catch(() => {});
                }
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '操作失败' });
            }
        });
    }

    // ── POST /api/drifts/:id/report (authenticated) — report drift ──
    const reportMatch = pathname.match(/^\/api\/drifts\/([^/]+)\/report$/);
    if (reportMatch && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const drifts = db.getCollection('drifts');
                const did = new ObjectId(reportMatch[1]);
                // Dedup: check if user already reported
                const existing = await drifts.findOne({ _id: did, reportedBy: req.userId });
                if (existing) return _jsonResponse(200, { ok: true, duplicate: true });
                await drifts.updateOne(
                    { _id: did, reportedBy: { $ne: req.userId } },
                    { $set: { reported: true }, $addToSet: { reportedBy: req.userId } }
                );
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '举报失败' });
            }
        });
    }

    // ── POST /api/letters/:id/flag (authenticated) — flag letter for admin review ──
    const letterFlagMatch = pathname.match(/^\/api\/letters\/([^/]+)\/flag$/);
    if (letterFlagMatch && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const letters = db.getCollection('letters');
                const lid = new ObjectId(letterFlagMatch[1]);
                const letter = await letters.findOne({ _id: lid, userId: req.userId });
                if (!letter) return _jsonResponse(404, { error: '信件不存在' });
                await letters.updateOne({ _id: lid }, { $set: { flagged: true } });
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '举报失败' });
            }
        });
    }

    // ── GET /api/user/quota (authenticated) — check daily quota ──
    if (pathname === '/api/user/quota' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const users = db.getCollection('users');
                const user = await users.findOne({ _id: new ObjectId(req.userId) });
                const plan = (user && user.plan) || 'free';
                const usage = await quotas.getUsage(req.userId, plan);
                _jsonResponse(200, { plan, ...usage });
            } catch (e) {
                _jsonResponse(500, { error: '查询失败' });
            }
        });
    }

    // ── GET /api/user/profile (authenticated) ──
    if (pathname === '/api/user/profile' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const users = db.getCollection('users');
                const user = await users.findOne({ _id: new ObjectId(req.userId) });
                if (!user) return _jsonResponse(404, { error: '用户不存在' });
                _jsonResponse(200, auth.sanitizeUser(user));
            } catch (e) {
                _jsonResponse(500, { error: '服务器错误' });
            }
        });
    }

    // ── PUT /api/user/profile (authenticated) ──
    if (pathname === '/api/user/profile' && req.method === 'PUT') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { nickname, plan } = JSON.parse(body);
                const updateFields = {};

                if (nickname) {
                    if (typeof nickname !== 'string') {
                        return _jsonResponse(400, { error: '昵称无效' });
                    }
                    const cleanNick = sanitizeInput(nickname.trim().slice(0, 20));
                    if (!cleanNick) return _jsonResponse(400, { error: '昵称无效' });
                    const nickCheck = safety.checkInput(cleanNick);
                    if (!nickCheck.safe) return _jsonResponse(400, { error: '昵称包含不当内容' });

                    const users = db.getCollection('users');
                    const existing = await users.findOne({ nickname: cleanNick, _id: { $ne: new ObjectId(req.userId) } });
                    if (existing) return _jsonResponse(409, { error: '昵称已存在' });

                    updateFields.nickname = cleanNick;
                    // Compute avatar hue from nickname
                    let _hue = 0;
                    for (let _i = 0; _i < cleanNick.length; _i++) _hue = ((_hue << 5) - _hue + cleanNick.charCodeAt(_i)) | 0;
                    _hue = Math.abs(_hue) % 360;
                    updateFields.avatar = 'hsl(' + _hue + ', 50%, 60%)';
                }

                // Plan changes must go through /api/pay/checkout — reject self-upgrade
                if (plan) {
                    const users = db.getCollection('users');
                    const currentUser = await users.findOne({ _id: new ObjectId(req.userId) });
                    if (currentUser && plan !== 'free' && plan !== (currentUser.plan || 'free')) {
                        return _jsonResponse(403, { error: '套餐变更请通过支付页面' });
                    }
                }

                if (Object.keys(updateFields).length === 0) {
                    return _jsonResponse(400, { error: '无有效字段' });
                }

                const users = db.getCollection('users');
                await users.updateOne(
                    { _id: new ObjectId(req.userId) },
                    { $set: updateFields },
                    { upsert: true }
                );
                // If upsert created a new doc, ensure it has complete fields
                const upsertedUser = await users.findOne({ _id: new ObjectId(req.userId) });
                if (upsertedUser && !upsertedUser.nickname) {
                    const nick = req.userNickname || '用户';
                    let hue = 0;
                    for (let i = 0; i < nick.length; i++) hue = ((hue << 5) - hue + nick.charCodeAt(i)) | 0;
                    hue = Math.abs(hue) % 360;
                    const completeFields = {
                        nickname: nick,
                        avatar: 'hsl(' + hue + ', 50%, 60%)',
                        createdAt: new Date()
                    };
                    await users.updateOne({ _id: new ObjectId(req.userId) }, { $set: completeFields });
                }
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '服务器错误' });
            }
        });
    }

    // ── PUT /api/user/password (authenticated) ──
    if (pathname === '/api/user/password' && req.method === 'PUT') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { currentPassword, newPassword } = JSON.parse(body);
                if (!currentPassword || typeof currentPassword !== 'string') {
                    return _jsonResponse(400, { error: '请输入当前密码' });
                }
                if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 3) {
                    return _jsonResponse(400, { error: '新密码至少3位' });
                }
                if (newPassword.length > 128) {
                    return _jsonResponse(400, { error: '密码不能超过128位' });
                }
                const result = await auth.changePassword(req.userId, currentPassword, newPassword);
                if (result.error === 'invalid_password') {
                    return _jsonResponse(401, { error: '当前密码错误' });
                }
                if (result.error) {
                    return _jsonResponse(400, { error: '修改密码失败' });
                }
                _jsonResponse(200, { ok: true });
            } catch (error) {
                console.error('修改密码失败:', error.message);
                _jsonResponse(500, { error: '服务器错误' });
            }
        });
    }

    // ── DELETE /api/user/account (authenticated) ──
    if (pathname === '/api/user/account' && req.method === 'DELETE') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const uid = new ObjectId(req.userId);
                await Promise.all([
                    db.getCollection('users').deleteOne({ _id: uid }),
                    db.getCollection('letters').deleteMany({ userId: req.userId }),
                    db.getCollection('moods').deleteMany({ userId: req.userId }),
                    db.getCollection('drifts').deleteMany({ userId: req.userId })
                ]);
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '服务器错误' });
            }
        });
    }

    // ── GET /api/user/export (authenticated) ──
    if (pathname === '/api/user/export' && req.method === 'GET') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const [user, letters, moods] = await Promise.all([
                    db.getCollection('users').findOne({ _id: new ObjectId(req.userId) }),
                    db.getCollection('letters').find({ userId: req.userId }).sort({ createdAt: -1 }).toArray(),
                    db.getCollection('moods').find({ userId: req.userId }).sort({ date: -1 }).toArray()
                ]);
                _jsonResponse(200, {
                    user: auth.sanitizeUser(user),
                    letters: letters.map(l => ({ ...l, _id: l._id.toString() })),
                    moods: moods.map(m => ({ ...m, _id: m._id.toString() })),
                    exportDate: new Date().toISOString()
                });
            } catch (e) {
                _jsonResponse(500, { error: '导出失败' });
            }
        });
    }

    // ── GET /api/providers (check available providers) ──
    if (pathname === '/api/providers' && req.method === 'GET') {
        _jsonResponse(200, { count: API_PROVIDERS.length });
        return;
    }

    // ── GET /api/config — public config for frontend ──
    if (pathname === '/api/config' && req.method === 'GET') {
        _jsonResponse(200, {
            vapidPublicKey: config.vapidPublicKey || '',
            version: config.version
        });
        return;
    }

    // ── GET /api/health ──
    if (pathname === '/api/health' && req.method === 'GET') {
        const mem = process.memoryUsage();
        const dbHealth = await db.healthCheck().catch(() => ({ ok: false, error: 'not initialized' }));
        _jsonResponse(200, {
            status: dbHealth.ok ? 'ok' : 'degraded',
            uptime: Math.floor(process.uptime()),
            providers: API_PROVIDERS.length,
            db: dbHealth.ok ? 'connected' : 'disconnected',
            memory: {
                heapUsed: Math.floor(mem.heapUsed / 1024 / 1024) + 'MB',
                rss: Math.floor(mem.rss / 1024 / 1024) + 'MB'
            },
            node: process.version,
            version: config.version,
            apm: apm.getReport()
        });
        return;
    }

    // ── POST /api/pay/checkout (authenticated) — create Stripe checkout session ──
    if (pathname === '/api/pay/checkout' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { plan } = JSON.parse(body);
                if (!plan || !payment.PLANS[plan]) return _jsonResponse(400, { error: '无效方案' });
                const origin = req.headers.origin || `http://${req.headers.host}`;
                const result = await payment.createCheckoutSession(req.userId, plan, origin);
                if (result.error) return _jsonResponse(400, { error: result.error });
                _jsonResponse(200, { url: result.url });
            } catch (e) {
                _jsonResponse(500, { error: '支付创建失败' });
            }
        });
    }

    // ── POST /api/pay/webhook — Stripe webhook (raw body + signature) ──
    if (pathname === '/api/pay/webhook' && req.method === 'POST') {
        let body = '';
        let bodyLen = 0;
        const bodyTimer = setTimeout(() => { if (!res.headersSent) _jsonResponse(400, { error: 'timeout' }); }, config.bodyReadTimeout);
        req.on('data', c => {
            bodyLen += c.length;
            if (bodyLen > 65536) { req.destroy(); clearTimeout(bodyTimer); if (!res.headersSent) _jsonResponse(413, { error: 'body too large' }); return; }
            body += c;
        });
        req.on('end', async () => {
            clearTimeout(bodyTimer);
            if (res.headersSent) return;
            try {
                const sig = req.headers['stripe-signature'];
                const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
                if (!sig || !webhookSecret) {
                    console.error('[Webhook] STRIPE_WEBHOOK_SECRET 未配置或缺少 stripe-signature 头');
                    return _jsonResponse(500, { error: 'webhook配置错误' });
                }
                let event;
                try {
                    event = payment.getStripe().webhooks.constructEvent(body, sig, webhookSecret);
                } catch (e) {
                    console.error('[Webhook] 签名验证失败:', e.message);
                    return _jsonResponse(400, { error: '签名验证失败' });
                }
                await payment.handleWebhook(event);
                _jsonResponse(200, { received: true });
            } catch (e) {
                console.error('[Webhook] 处理失败:', e.message);
                _jsonResponse(400, { error: 'webhook处理失败' });
            }
        });
        req.on('error', () => { clearTimeout(bodyTimer); if (!res.headersSent) _jsonResponse(500, { error: '服务器错误' }); });
        return;
    }

    // ── POST /api/notifications/subscribe (authenticated) — push subscription ──
    if (pathname === '/api/notifications/subscribe' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const subscription = JSON.parse(body);
                if (!subscription || !subscription.endpoint) {
                    return _jsonResponse(400, { error: '无效订阅' });
                }
                await notifications.subscribe(req.userId, subscription);
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '订阅失败' });
            }
        });
    }

    // ── POST /api/notifications/unsubscribe (authenticated) ──
    if (pathname === '/api/notifications/unsubscribe' && req.method === 'POST') {
        return auth.authMiddleware(req, res, async () => {
            try {
                const body = await _readBody();
                const { endpoint } = JSON.parse(body);
                if (!endpoint) return _jsonResponse(400, { error: '缺少endpoint' });
                await notifications.unsubscribe(req.userId, endpoint);
                _jsonResponse(200, { ok: true });
            } catch (e) {
                _jsonResponse(500, { error: '取消订阅失败' });
            }
        });
    }

    // ── POST /api/feedback ──
    if (pathname === '/api/feedback' && req.method === 'POST') {
        if (!checkRate(false)) return;
        try {
            const body = await _readBody();
            const { type, message, page } = JSON.parse(body);
            if (!message || typeof message !== 'string' || message.trim().length < 2) {
                return _jsonResponse(400, { error: '反馈内容不能为空' });
            }
            if (message.length > 500) {
                return _jsonResponse(400, { error: '反馈内容太长（最多500字）' });
            }
            // Safety check on feedback content
            const fbCheck = safety.checkInput(message);
            if (!fbCheck.safe) {
                return _jsonResponse(400, { error: '反馈内容包含不当信息' });
            }
            const cleanMsg = sanitizeInput(message);
            const cleanType = sanitizeInput(type || 'general');
            const cleanPage = sanitizeInput(page || 'unknown');
            console.log(`[Feedback] ${cleanType} | ${cleanPage} | ${cleanMsg.substring(0, 100)}`);
            // Persist to MongoDB
            try {
                const feedbacks = db.getCollection('feedbacks');
                await feedbacks.insertOne({
                    type: cleanType,
                    message: cleanMsg,
                    page: cleanPage,
                    userId: req.userId || null,
                    createdAt: new Date()
                });
            } catch (e) { console.warn('[Feedback] persist failed:', e.message); }
            _jsonResponse(200, { ok: true });
        } catch (error) {
            _jsonResponse(500, { error: '提交失败' });
        }
        return;
    }

    // ── Admin API (token-protected) ──
    function adminAuth(req) {
        const token = req.headers['x-admin-token'];
        if (!token || !_adminToken) return false;
        const a = Buffer.from(token);
        const b = Buffer.from(_adminToken);
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
    }

    // ── GET /api/admin/stats — user & system stats ──
    if (pathname === '/api/admin/stats' && req.method === 'GET') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const users = db.getCollection('users');
            const letters = db.getCollection('letters');
            const drifts = db.getCollection('drifts');
            const moods = db.getCollection('moods');
            const [totalUsers, paidUsers, totalLetters, totalDrifts, totalMoods] = await Promise.all([
                users.countDocuments({}),
                users.countDocuments({ plan: { $ne: 'free' } }),
                letters.countDocuments({}),
                drifts.countDocuments({}),
                moods.countDocuments({})
            ]);
            _jsonResponse(200, {
                users: { total: totalUsers, paid: paidUsers, free: totalUsers - paidUsers },
                content: { letters: totalLetters, drifts: totalDrifts, moods: totalMoods },
                uptime: Math.floor(process.uptime()),
                version: config.version
            });
        } catch (e) {
            _jsonResponse(500, { error: '统计失败' });
        }
        return;
    }

    // ── GET /api/admin/ai-stats — AI usage statistics ──
    if (pathname === '/api/admin/ai-stats' && req.method === 'GET') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            // Collect AI stats from in-memory counters (resets on server restart)
            _jsonResponse(200, {
                totalCalls: _aiStats ? _aiStats.calls : 0,
                avgLatency: _aiStats ? Math.round(_aiStats.totalLatency / (_aiStats.calls || 1)) : 0,
                avgScore: _aiStats ? (_aiStats.totalScore / (_aiStats.scored || 1)).toFixed(1) : '-',
                retries: _aiStats ? _aiStats.retries : 0,
                providers: _aiStats ? _aiStats.providers : {}
            });
        } catch (e) {
            _jsonResponse(500, { error: '统计失败' });
        }
        return;
    }

    // ── POST /api/admin/seed — seed demo data (admin only) ──
    if (pathname === '/api/admin/seed' && req.method === 'POST') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const drifts = db.getCollection('drifts');
            const count = await drifts.countDocuments({});
            if (count >= 5) return _jsonResponse(200, { ok: true, message: '已有足够数据', existing: count });

            const demoDrifts = [
                { text: '今天终于鼓起勇气跟暗恋的人说话了，虽然只是问了句"今天天气真好"，但我已经很开心了', mood: 'happy' },
                { text: '刚离职，有点迷茫，但感觉解脱了。下一步不知道去哪，先休息几天吧', mood: 'neutral' },
                { text: '和好朋友吵了一架，因为一件小事。希望明天能和好', mood: 'sad' },
                { text: '考研初试过了！复试要加油！给自己打气', mood: 'happy' },
                { text: '一个人在异乡过生日，室友偷偷给我买了蛋糕，感动哭了', mood: 'happy' },
                { text: '加班到凌晨三点，改了第18版方案。客户的反馈是"还是用第一版吧"', mood: 'sad' },
                { text: '今天去菜市场，阿姨多送了我两个番茄，突然觉得生活挺好的', mood: 'happy' },
                { text: '分手三个月了，今天在路上看到ta的背影，差点追上去。最后还是转身走了', mood: 'sad' },
                { text: '终于攒够钱买了人生第一把吉他，虽然弹得很难听，但好开心', mood: 'happy' },
                { text: '爸妈又催我考公了。我知道他们是为我好，但我想做自己喜欢的事', mood: 'neutral' }
            ];
            const moods = ['happy', 'sad', 'neutral', 'anxious', 'calm'];
            const emojis = ['😊', '😢', '😐', '😰', '😌'];
            const seedCount = Math.min(10 - count, demoDrifts.length);
            for (let i = 0; i < seedCount; i++) {
                const d = demoDrifts[i];
                await drifts.insertOne({
                    userId: 'system',
                    text: d.text,
                    mood: d.mood,
                    hearts: Math.floor(Math.random() * 20),
                    heartedBy: [],
                    reported: false,
                    createdAt: new Date(Date.now() - Math.random() * 7 * 86400000)
                });
            }
            _jsonResponse(200, { ok: true, seeded: seedCount });
        } catch (e) {
            _jsonResponse(500, { error: '种子数据生成失败' });
        }
        return;
    }

    // ── GET /api/admin/feedback — list feedback ──
    if (pathname === '/api/admin/feedback' && req.method === 'GET') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const feedbacks = db.getCollection('feedbacks');
            const items = await feedbacks.find({}).sort({ createdAt: -1 }).limit(50).toArray();
            _jsonResponse(200, { feedbacks: items.map(f => ({ ...f, _id: f._id.toString() })) });
        } catch (e) {
            _jsonResponse(200, { feedbacks: [] });
        }
        return;
    }

    // ── GET /api/admin/flagged — flagged content ──
    if (pathname === '/api/admin/flagged' && req.method === 'GET') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const letters = db.getCollection('letters');
            const drifts = db.getCollection('drifts');
            const [flaggedLetters, flaggedDrifts] = await Promise.all([
                letters.find({ flagged: true }).sort({ createdAt: -1 }).limit(50).toArray(),
                drifts.find({ reported: true }).sort({ createdAt: -1 }).limit(50).toArray()
            ]);
            _jsonResponse(200, {
                letters: flaggedLetters.map(l => ({ ...l, _id: l._id.toString() })),
                drifts: flaggedDrifts.map(d => ({ ...d, _id: d._id.toString() }))
            });
        } catch (e) {
            _jsonResponse(500, { error: '查询失败' });
        }
        return;
    }

    // ── GET /api/admin/users — list all users ──
    if (pathname === '/api/admin/users' && req.method === 'GET') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const users = db.getCollection('users');
            const items = await users.find({}).sort({ createdAt: -1 }).limit(100).toArray();
            _jsonResponse(200, {
                users: items.map(u => ({
                    _id: u._id.toString(),
                    nickname: u.nickname,
                    plan: u.plan || 'free',
                    createdAt: u.createdAt
                }))
            });
        } catch (e) {
            _jsonResponse(500, { error: '查询失败' });
        }
        return;
    }

    // ── POST /api/admin/user/:id — manage user (upgrade/downgrade/delete) ──
    const userActionMatch = pathname.match(/^\/api\/admin\/user\/([^/]+)$/);
    if (userActionMatch && req.method === 'POST') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const body = await _readBody();
            const { action } = JSON.parse(body); // action: 'upgrade'|'downgrade'|'delete'
            const users = db.getCollection('users');
            const userId = userActionMatch[1];
            if (action === 'delete') {
                await users.deleteOne({ _id: new ObjectId(userId) });
                _jsonResponse(200, { ok: true, message: '用户已删除' });
            } else if (action === 'upgrade') {
                await users.updateOne({ _id: new ObjectId(userId) }, { $set: { plan: 'plus' } });
                _jsonResponse(200, { ok: true, message: '已升级为 Plus' });
            } else if (action === 'downgrade') {
                await users.updateOne({ _id: new ObjectId(userId) }, { $set: { plan: 'free' } });
                _jsonResponse(200, { ok: true, message: '已降级为 Free' });
            } else {
                _jsonResponse(400, { error: '无效操作' });
            }
        } catch (e) {
            _jsonResponse(500, { error: '操作失败' });
        }
        return;
    }

    // ── POST /api/admin/moderate/:id — moderate content ──
    const moderateMatch = pathname.match(/^\/api\/admin\/moderate\/([^/]+)$/);
    if (moderateMatch && req.method === 'POST') {
        if (!adminAuth(req)) return _jsonResponse(401, { error: '未授权' });
        try {
            const body = await _readBody();
            const { action, type } = JSON.parse(body); // action: 'approve'|'delete', type: 'letter'|'drift'
            const col = db.getCollection(type === 'drift' ? 'drifts' : 'letters');
            if (action === 'delete') {
                await col.deleteOne({ _id: new ObjectId(moderateMatch[1]) });
            } else if (action === 'approve') {
                await col.updateOne({ _id: new ObjectId(moderateMatch[1]) }, { $set: { flagged: false, reported: false } });
            }
            _jsonResponse(200, { ok: true });
        } catch (e) {
            _jsonResponse(500, { error: '操作失败' });
        }
        return;
    }

    // Static file serving
    let filePath = pathname === '/' ? '/index.html' : pathname;
    // Decode URL-encoded path traversal attempts
    try { filePath = decodeURIComponent(filePath); } catch (e) { filePath = pathname; }
    filePath = path.join(__dirname, filePath);

    // Strict path traversal check: resolved path must start with __dirname + separator
    if (!filePath.startsWith(__dirname)) { res.writeHead(403); res.end('Forbidden'); return; }

    const ext = path.extname(filePath);
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    // Cache-Control: no-cache for HTML, short cache for static assets
    const cacheControl = ext === '.html'
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=0, must-revalidate';

    fs.readFile(filePath, (err, data) => {
        if (err) {
            if (err.code === 'ENOENT') { res.writeHead(404); res.end('Not Found'); }
            else { res.writeHead(500); res.end('Server Error'); }
            return;
        }
        // ETag for conditional requests
        const etag = '"' + crypto.createHash('md5').update(data).digest('hex') + '"';
        const ifNoneMatch = req.headers['if-none-match'];
        if (ifNoneMatch === etag) { res.writeHead(304); res.end(); return; }

        res.setHeader('Cache-Control', cacheControl);
        res.setHeader('ETag', etag);

        // Inject nonce into HTML for inline scripts and stylesheets
        if (ext === '.html') {
            let html = data.toString();
            html = html.replace(/<script(?=\s|>)/gi, `<script nonce="${nonce}"`);
            html = html.replace(/<link rel="stylesheet"/gi, `<link rel="stylesheet" nonce="${nonce}"`);
            html = html.replace(/<style>/gi, `<style nonce="${nonce}">`);
            data = Buffer.from(html);
        }
        res.writeHead(200, {
            'Content-Type': contentType,
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'strict-origin-when-cross-origin'
        });
        res.end(data);
    });
}

// ============================================
// Start Server
// ============================================
const server = http.createServer(async (req, res) => {
    try {
        await handleRequest(req, res);
    } catch (err) {
        console.error('[Server] Unhandled error:', err.message);
        if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/plain' });
            res.end('Internal Server Error');
        }
    }
});

process.on('uncaughtException', (err) => {
    console.error('[FATAL] 未捕获异常:', err);
    // Exit after uncaught exception — process state is undefined
    setTimeout(() => process.exit(1), 1000);
});

// Graceful shutdown
async function shutdown() {
    console.log('[Server] 正在关闭...');
    server.close();
    await db.close();
    process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] 未处理Promise:', reason);
    setTimeout(() => process.exit(1), 1000);
});

// Connect to DB before accepting requests
(async () => {
    try {
        await db.connect();
        ObjectId = db.ObjectId;
        console.log('[DB] 数据库连接成功');
    } catch (e) {
        console.warn('[DB] 数据库连接失败，降级为无持久化模式:', e.message);
    }

    // Configure push notifications
    notifications.configure();

    // JWT secret warning
    if (config.jwtSecret === 'starwish-dev-secret-change-in-production') {
        console.warn('[SECURITY] ⚠ Using default JWT_SECRET — set JWT_SECRET in .env for production!');
    }

    server.listen(PORT, () => {

    const providerNames = API_PROVIDERS.map(p => p.name).join(' → ') || '无';
    const mem = process.memoryUsage();
    console.log(`
╔══════════════════════════════════════════════╗
║                                              ║
║   🌌 星愿瓶 v${config.version} - 多API轮换 + 多轮对话      ║
║                                              ║
║   服务器: http://localhost:${PORT}              ║
║   API链:  ${providerNames.padEnd(33)}║
║   模型数: ${String(API_PROVIDERS.length).padEnd(33)}║
║   内存:   ${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB${''.padEnd(29)}║
║                                              ║
╚══════════════════════════════════════════════╝
    `);
    if (API_PROVIDERS.length === 0) {
        console.warn('\n⚠️  警告: 未配置任何 API 密钥！请设置环境变量:');
        console.warn('   DEEPSEEK_API_KEY, SILICONFLOW_API_KEY, GROQ_API_KEY, 或 MIMO_API_KEY');
        console.warn('   示例: DEEPSEEK_API_KEY=sk-xxx node server.js\n');
    }
    });
})();
