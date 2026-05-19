/**
 * 星愿瓶 — AI 回复质量评分
 * 自动评估回复质量，不合格时触发重试
 */
const safety = require('./safety');

// 禁止出现的模式（AI 破绽）— 合并 safety.js 的 OUTPUT_BLOCKED + 额外模式
const FORBIDDEN = [
    ...safety.OUTPUT_BLOCKED,
    /首先.*其次.*最后/,
    /\*\*.*\*\*/,  // markdown bold
    /^#{1,3}\s/m     // markdown headers
];

// 轻微扣分模式（不一定致命，但降低质量分）
const SOFT_PENALTY = [
    { pattern: /凌晨[一二三四五六七八九十\d]{1,2}点/, issue: 'fabricated_time', penalty: 15 },
    { pattern: /深夜[一二三四五六七八九十\d]{1,2}点/, issue: 'fabricated_time', penalty: 15 }
];

/**
 * 评分回复质量
 * @param {string} text AI 生成的回复
 * @param {boolean} isReply 是否为多轮回复
 * @returns {{ score: number, issues: string[] }} 0-100 分
 */
function scoreReply(text, isReply) {
    if (!text || typeof text !== 'string') return { score: 0, issues: ['empty'] };

    let score = 100;
    const issues = [];

    // Length check
    const maxLen = isReply ? 200 : 300;
    const minLen = isReply ? 10 : 20;
    if (text.length < minLen) { score -= 30; issues.push('too_short'); }
    if (text.length > maxLen) { score -= 10; issues.push('too_long'); }

    // Forbidden patterns
    for (const p of FORBIDDEN) {
        if (p.test(text)) { score -= 40; issues.push('forbidden_pattern'); break; }
    }

    // Soft penalty patterns
    for (const { pattern, issue, penalty } of SOFT_PENALTY) {
        if (pattern.test(text)) { score -= penalty; issues.push(issue); }
    }

    // Empty/whitespace only
    if (text.trim().length < 10) { score -= 50; issues.push('nearly_empty'); }

    // Repetitive content (same sentence repeated)
    const sentences = text.split(/[。！？\n]/).filter(s => s.trim().length > 5);
    if (sentences.length > 1) {
        const unique = new Set(sentences.map(s => s.trim()));
        if (unique.size < sentences.length * 0.5) { score -= 20; issues.push('repetitive'); }
    }

    // Overly formal / structured
    if (/^(首先|其次|最后|第一|第二|第三)/.test(text.trim())) { score -= 15; issues.push('structured'); }

    return { score: Math.max(0, score), issues };
}

/**
 * 是否需要重试
 */
function shouldRetry(score) {
    return score < 60;
}

/**
 * 多版本 prompt 管理
 */
const PROMPT_VERSIONS = {
    v1: { weight: 1, name: 'baseline', suffix: '' },
    v2: { weight: 0.5, name: 'warmer_tone', suffix: '\n\n[语气调整: 用更像朋友闲聊的口吻，像在深夜发微信一样自然。多用短句，偶尔可以用"哈哈"、"嗯"、"诶"这样的语气词。]' },
    v3: { weight: 0.3, name: 'shorter_replies', suffix: '\n\n[篇幅调整: 回复控制在50-80字以内，两三句话就好。说最核心的那一句，其余的留给沉默。]' }
};

function selectPromptVersion() {
    const total = Object.values(PROMPT_VERSIONS).reduce((s, v) => s + v.weight, 0);
    let r = Math.random() * total;
    for (const [key, val] of Object.entries(PROMPT_VERSIONS)) {
        r -= val.weight;
        if (r <= 0) return key;
    }
    return 'v1';
}

function getPromptSuffix(version) {
    return (PROMPT_VERSIONS[version] || PROMPT_VERSIONS.v1).suffix;
}

module.exports = { scoreReply, shouldRetry, selectPromptVersion, getPromptSuffix, PROMPT_VERSIONS };
