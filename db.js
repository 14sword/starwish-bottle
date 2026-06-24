/**
 * 星愿瓶 — 数据库连接管理
 * MongoDB + 内存回退
 */

let dbImpl = null;
let isMemory = false;
let _getCollection = null;   // atomic reference, swapped once in connect()
let _ObjectId = null;
let _connectPromise = null;  // prevents concurrent connect() calls

function getCollection(name) {
    if (!_getCollection) throw new Error('Not connected yet');
    return _getCollection(name);
}

async function connect() {
    if (dbImpl) return dbImpl;
    if (_connectPromise) return _connectPromise;

    _connectPromise = (async () => {
        try {
            if (process.env.FORCE_MEMORY_DB === '1') {
                throw new Error('FORCE_MEMORY_DB enabled');
            }

            // Dynamic import with timeout to handle Node.js v25+ require() hangs
            const mongodb = await Promise.race([
                import('mongodb'),
                new Promise((resolve) => setTimeout(() => {
                    console.warn('[DB] mongodb import timed out (8s), falling back to memory mode');
                    resolve(null);
                }, 8000))
            ]);
            if (!mongodb || !mongodb.MongoClient) throw new Error('mongodb module failed to load');
            const { MongoClient } = mongodb;
            const config = require('./config');

            let client = new MongoClient(config.mongodbUri, {
                maxPoolSize: 10, minPoolSize: 2, serverSelectionTimeoutMS: 2000
            });
            await client.connect();
            dbImpl = client.db();

            let collections = {};
            collections.users = dbImpl.collection('users');
            collections.letters = dbImpl.collection('letters');
            collections.moods = dbImpl.collection('moods');
            collections.drifts = dbImpl.collection('drifts');
            collections.subscriptions = dbImpl.collection('subscriptions');
            collections.feedbacks = dbImpl.collection('feedbacks');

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

            // Atomic swap — set both before any other module can read them
            _ObjectId = mongodb.ObjectId;
            _getCollection = name => collections[name];

            console.log('[DB] MongoDB connected:', config.mongodbUri.replace(/\/\/.*@/, '//***@'));
            return dbImpl;

        } catch (e) {
            console.warn('[DB] MongoDB unavailable, falling back to memory storage');
            isMemory = true;

            const memDb = require('./db-memory');
            await memDb.connect();
            dbImpl = true;

            _ObjectId = memDb.ObjectId;
            _getCollection = memDb.getCollection;

            // Create unique indexes for memory mode
            const users = memDb.getCollection('users');
            await users.createIndex({ nickname: 1 }, { unique: true });

            return true;
        }
    })();

    return _connectPromise;
}

async function close() {
    if (isMemory) {
        const memDb = require('./db-memory');
        await memDb.close();
    }
}

async function healthCheck() {
    if (isMemory) {
        const memDb = require('./db-memory');
        return await memDb.healthCheck();
    }
    if (!dbImpl) return { ok: false, error: 'not connected' };
    try {
        await dbImpl.command({ ping: 1 });
        return { ok: true };
    } catch (e) {
        return { ok: false, error: e.message };
    }
}

module.exports = {
    connect,

    getCollection,

    close,

    healthCheck,

    get ObjectId() { return _ObjectId; }
};
