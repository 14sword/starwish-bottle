/**
 * 星愿瓶 — 数据库连接管理
 * MongoDB 连接池 + 集合定义 + 索引初始化
 */
const { MongoClient } = require('mongodb');
const config = require('./config');

let client = null;
let db = null;

const collections = {};

async function connect() {
    if (db) return db;
    client = new MongoClient(config.mongodbUri, {
        maxPoolSize: 10,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 5000
    });
    await client.connect();
    db = client.db();

    // Collection references
    collections.users = db.collection('users');
    collections.letters = db.collection('letters');
    collections.moods = db.collection('moods');
    collections.drifts = db.collection('drifts');
    collections.subscriptions = db.collection('subscriptions');
    collections.feedbacks = db.collection('feedbacks');

    // Create indexes
    await Promise.all([
        collections.users.createIndex({ nickname: 1 }, { unique: true }),
        collections.letters.createIndex({ userId: 1, createdAt: -1 }),
        collections.letters.createIndex({ userId: 1, saved: 1 }),
        collections.moods.createIndex({ userId: 1, date: -1 }),
        collections.moods.createIndex({ userId: 1, mood: 1, date: -1 }),
        collections.drifts.createIndex({ createdAt: -1 }),
        collections.drifts.createIndex({ userId: 1, createdAt: -1 }),
        collections.drifts.createIndex({ reported: 1 }),
        collections.subscriptions.createIndex({ userId: 1 }),
        collections.subscriptions.createIndex({ endpoint: 1 }, { unique: true }),
        collections.feedbacks.createIndex({ createdAt: -1 })
    ]);

    console.log('[DB] MongoDB connected:', config.mongodbUri.replace(/\/\/.*@/, '//***@'));
    return db;
}

function getCollection(name) {
    if (!collections[name]) throw new Error(`Collection "${name}" not found. Call connect() first.`);
    return collections[name];
}

async function close() {
    if (client) {
        await client.close();
        client = null;
        db = null;
        Object.keys(collections).forEach(k => delete collections[k]);
    }
}

async function healthCheck() {
    if (!db) return { ok: false, error: 'not connected' };
    try {
        await db.command({ ping: 1 });
        return { ok: true };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

module.exports = { connect, getCollection, close, healthCheck };
