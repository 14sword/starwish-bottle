/**
 * 星愿瓶 — 推送通知模块
 * Web Push 通知 + 通知偏好管理
 */
const webPush = require('web-push');
const { getCollection } = require('./db');

let vapidConfigured = false;

function configure() {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
        webPush.setVapidDetails(
            'mailto:admin@starwish.app',
            process.env.VAPID_PUBLIC_KEY,
            process.env.VAPID_PRIVATE_KEY
        );
        vapidConfigured = true;
    }
}

async function subscribe(userId, subscription) {
    if (!subscription || !subscription.endpoint || !subscription.keys) {
        return Promise.reject(new Error('无效订阅数据'));
    }
    const subs = getCollection('subscriptions');
    await subs.updateOne(
        { userId, endpoint: subscription.endpoint },
        { $set: { userId, subscription, createdAt: new Date() } },
        { upsert: true }
    );
}

async function unsubscribe(userId, endpoint) {
    const subs = getCollection('subscriptions');
    await subs.deleteOne({ userId, endpoint });
}

async function sendToUser(userId, title, body) {
    if (!vapidConfigured) return;
    const subs = getCollection('subscriptions');
    const subscriptions = await subs.find({ userId }).toArray();

    const results = await Promise.allSettled(subscriptions.map(async (sub) => {
        try {
            await webPush.sendNotification(sub.subscription, JSON.stringify({ title, body, icon: '/icon.svg' }));
        } catch (e) {
            if (e.statusCode === 404 || e.statusCode === 410) {
                await subs.deleteOne({ _id: sub._id });
            } else {
                console.warn(`[Push] 发送失败 (${sub.userId}):`, e.statusCode || e.message);
            }
        }
    }));

    const failed = results.filter(r => r.status === 'rejected').length;
    if (failed > 0) console.warn(`[Push] ${failed}/${results.length} 通知发送失败`);
}

// Notification triggers
async function notifyLetterReply(userId) {
    await sendToUser(userId, '有人回了你的信', '深夜里有人看到了你的心事，写了一封回信给你');
}

async function notifyDriftHeart(userId) {
    await sendToUser(userId, '漂流瓶被点赞', '你投出的漂流瓶被另一个人温暖到了');
}

module.exports = { configure, subscribe, unsubscribe, sendToUser, notifyLetterReply, notifyDriftHeart };
