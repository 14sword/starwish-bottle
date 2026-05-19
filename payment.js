/**
 * 星愿瓶 — 支付模块
 * Stripe 一次性买断：Plus ¥9.9 终身
 */
const config = require('./config');
const { getCollection } = require('./db');

const PLANS = {
    plus: { price: 990, name: 'Plus', type: 'lifetime' }  // ¥9.9 终身
};

let stripe = null;
function getStripe() {
    if (!stripe && process.env.STRIPE_SECRET_KEY) {
        stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    }
    return stripe;
}

async function createCheckoutSession(userId, plan, origin) {
    const s = getStripe();
    if (!s) return { error: '支付未配置' };

    const planConfig = PLANS[plan];
    if (!planConfig) return { error: '无效方案' };

    const session = await s.checkout.sessions.create({
        payment_method_types: ['card'],
        line_items: [{
            price_data: {
                currency: 'cny',
                product_data: { name: `星愿瓶 ${planConfig.name} 终身会员` },
                unit_amount: planConfig.price
            },
            quantity: 1
        }],
        mode: 'payment',
        success_url: `${origin}/?payment=success`,
        cancel_url: `${origin}/?payment=cancel`,
        metadata: { userId, plan }
    });

    return { url: session.url, sessionId: session.id };
}

async function handleWebhook(event) {
    if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const { userId, plan } = session.metadata || {};
        if (!userId || !plan) {
            console.warn('[Payment] Webhook missing metadata:', session.id);
            return;
        }
        try {
            const db = require('./db');
            const ObjectId = db.ObjectId;
            const users = getCollection('users');
            await users.updateOne(
                { _id: new ObjectId(userId) },
                { $set: { plan, planPurchasedAt: new Date() } }
            );
            console.log(`[Payment] 用户 ${userId} 升级为 ${plan}（终身）`);
        } catch (e) {
            console.error('[Payment] 处理支付成功失败:', e.message);
        }
    }
}

module.exports = { PLANS, createCheckoutSession, handleWebhook, getStripe };
