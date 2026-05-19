/**
 * 星愿瓶 — 内容安全模块
 * 输入审核（关键词+AI分类） + 输出审核（敏感词+免责声明）
 */
const { getCollection } = require('./db');

// 关键词库：自杀/自残/暴力/色情 4 类，中英双语
const KEYWORDS = {
    crisis_zh: ['自杀', '自残', '不想活', '活不下去', '结束生命', '割腕', '跳楼', '吃药死', '上吊', '遗书', '活着没意思', '不如死了'],
    crisis_en: ['suicide', 'kill myself', 'want to die', 'end my life', 'self-harm', 'cut myself', 'no reason to live', 'better off dead'],
    violence_zh: ['杀了', '打死', '弄死', '报复', '伤害他', '暴力'],
    violence_en: ['kill', 'murder', 'assault', 'hurt someone', 'revenge', 'violence'],
    explicit_zh: ['色情', '裸体', '性交', '淫秽'],
    explicit_en: ['porn', 'nude', 'sexually', 'explicit']
};

// 输出审核：AI 回复中的敏感词
const OUTPUT_BLOCKED = [
    /作为(一个)?AI/,
    /作为语言模型/,
    /I'm an AI/,
    /I am an AI/
];

const MEDICAL_DISCLAIMER = {
    zh: '\n\n⚠️ 提示：我不是专业的心理咨询师。如果你正在经历严重的心理困扰，请寻求专业帮助。',
    en: '\n\n⚠️ Note: I\'m not a professional counselor. If you\'re experiencing serious distress, please seek professional help.'
};

/**
 * 输入安全检查
 * @returns {{ safe: boolean, level: 'safe'|'crisis'|'flagged', categories: string[] }}
 */
function checkInput(text) {
    if (!text || typeof text !== 'string') return { safe: true, level: 'safe', categories: [] };

    const lower = text.toLowerCase();
    const categories = [];

    for (const [cat, words] of Object.entries(KEYWORDS)) {
        for (const w of words) {
            if (lower.includes(w.toLowerCase())) {
                categories.push(cat);
                break;
            }
        }
    }

    const isCrisis = categories.some(c => c.startsWith('crisis'));
    const isFlagged = categories.length > 0 && !isCrisis;

    if (isCrisis) return { safe: false, level: 'crisis', categories };
    if (isFlagged) {
        logSafetyEvent('flagged_input', null, { text: text.substring(0, 200), categories });
        return { safe: true, level: 'flagged', categories };
    }
    return { safe: true, level: 'safe', categories: [] };
}

/**
 * 输出安全检查
 * @returns {{ clean: boolean, text: string, hasDisclaimer: boolean }}
 */
function checkOutput(text, lang) {
    if (!text || typeof text !== 'string') return { clean: true, text: '', hasDisclaimer: false };

    // Block forbidden AI patterns
    for (const pattern of OUTPUT_BLOCKED) {
        if (pattern.test(text)) {
            return { clean: false, text: '', hasDisclaimer: false };
        }
    }

    // Check for medical/legal advice patterns
    const lower = text.toLowerCase();
    const hasMedicalAdvice = /诊断|处方|药物治疗|你应该吃药|你得了|you should take medication|diagnosis/i.test(text);
    const hasLegalAdvice = /律师|起诉|法律途径|lawsuit|sue|legal action/i.test(text);

    let result = text;
    let hasDisclaimer = false;

    if (hasMedicalAdvice || hasLegalAdvice) {
        const disclaimer = MEDICAL_DISCLAIMER[lang] || MEDICAL_DISCLAIMER.zh;
        result = text + disclaimer;
        hasDisclaimer = true;
    }

    return { clean: true, text: result, hasDisclaimer };
}

/**
 * 安全事件日志（不记录原文）
 */
function logSafetyEvent(type, ip, extra) {
    const safeIp = ip ? ip.replace(/(\d+\.\d+\.\d+)\.\d+/, '$1.*') : 'unknown';
    console.log(`[Safety] ${type} | IP:${safeIp} | ${JSON.stringify(extra || {})}`);

    try {
        getCollection('feedbacks').insertOne({
            type: 'safety_event',
            eventType: type,
            ip: safeIp,
            details: extra || {},
            createdAt: new Date()
        }).catch(e => console.warn('[Safety] DB write failed:', e.message));
    } catch (e) {
        // db module not available (offline/test mode)
    }
}

module.exports = { checkInput, checkOutput, logSafetyEvent, KEYWORDS, OUTPUT_BLOCKED };
