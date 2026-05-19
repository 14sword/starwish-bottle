/**
 * 星愿瓶 — 用户级配额管理
 * 免费用户：每天 5 封信 + 10 个漂流瓶
 * 会员用户：无限
 */
const config = require('./config');
const { getCollection } = require('./db');

const INFINITY = 999999; // JSON-safe representation of unlimited

const QUOTAS = {
    free: { letters: 5, drifts: 10 },
    plus: { letters: INFINITY, drifts: INFINITY }
};

/**
 * 获取用户今日配额使用情况
 */
async function getUsage(userId, plan) {
    const limits = QUOTAS[plan] || QUOTAS.free;
    const today = new Date(); today.setHours(0, 0, 0, 0);

    const [letterCount, driftCount] = await Promise.all([
        getCollection('letters').countDocuments({ userId, createdAt: { $gte: today } }),
        getCollection('drifts').countDocuments({ userId, createdAt: { $gte: today } })
    ]);

    return {
        letters: { used: letterCount, limit: limits.letters, remaining: Math.max(0, limits.letters - letterCount) },
        drifts: { used: driftCount, limit: limits.drifts, remaining: Math.max(0, limits.drifts - driftCount) }
    };
}

/**
 * 检查是否有剩余额度
 */
async function canUse(userId, plan, type) {
    if (type !== 'letters' && type !== 'drifts') return false;
    const usage = await getUsage(userId, plan);
    return usage[type].remaining > 0;
}

module.exports = { getUsage, canUse, QUOTAS };
