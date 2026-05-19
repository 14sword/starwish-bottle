#!/usr/bin/env node
/**
 * 星愿瓶 — localStorage → MongoDB 迁移工具
 *
 * 用法：
 *   1. 在浏览器控制台运行导出脚本（见下方）
 *   2. node scripts/migrate-localstorage.js export-data.json
 *
 * 浏览器导出脚本：
 *   const data = {};
 *   for (let i = 0; i < localStorage.length; i++) {
 *       const k = localStorage.key(i);
 *       if (k.startsWith('starwish_')) data[k] = localStorage.getItem(k);
 *   }
 *   const blob = new Blob([JSON.stringify(data)], {type:'application/json'});
 *   const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
 *   a.download = 'starwish-export.json'; a.click();
 */
const fs = require('fs');
const { MongoClient } = require('mongodb');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/starwish';
const inputFile = process.argv[2];

if (!inputFile) {
    console.error('用法: node scripts/migrate-localstorage.js <export-file.json>');
    process.exit(1);
}

async function migrate() {
    const raw = fs.readFileSync(inputFile, 'utf8');
    const data = JSON.parse(raw);

    const client = new MongoClient(MONGODB_URI);
    await client.connect();
    const db = client.db();

    const users = db.collection('users');
    const letters = db.collection('letters');
    const moods = db.collection('moods');
    const drifts = db.collection('drifts');

    // Parse user registry
    let userRegistry = {};
    try { userRegistry = JSON.parse(data.starwish_users || '{}'); } catch (e) {}

    const userIdMap = {}; // old ID → new ObjectId string
    let migratedUsers = 0;

    for (const [oldId, userData] of Object.entries(userRegistry)) {
        const result = await users.insertOne({
            nickname: userData.nickname,
            avatar: userData.avatar || 'hsl(0, 50%, 60%)',
            plan: 'free',
            planExpiresAt: null,
            createdAt: new Date(userData.createdAt || Date.now()),
            _oldId: oldId
        });
        userIdMap[oldId] = result.insertedId.toString();
        migratedUsers++;
    }
    console.log(`✓ 迁移 ${migratedUsers} 个用户`);

    // Migrate letters per user (batch insert)
    let migratedLetters = 0;
    for (const [oldId, newId] of Object.entries(userIdMap)) {
        const key = `starwish_${oldId}_letters`;
        let userLetters = [];
        try { userLetters = JSON.parse(data[key] || '[]'); } catch (e) {}

        if (userLetters.length > 0) {
            const docs = userLetters.map(l => ({
                userId: newId,
                text: l.text || '',
                mood: l.mood || '',
                aiReply: l.aiReply || '',
                history: l.history || [],
                saved: l.saved || false,
                createdAt: new Date(l.date || Date.now())
            }));
            await letters.insertMany(docs);
            migratedLetters += docs.length;
        }
    }
    console.log(`\u2713 迁移 ${migratedLetters} 封信件`);

    // Migrate drifts per user (batch insert)
    let migratedDrifts = 0;
    for (const [oldId, newId] of Object.entries(userIdMap)) {
        const key = `starwish_${oldId}_drifts`;
        let userDrifts = [];
        try { userDrifts = JSON.parse(data[key] || '[]'); } catch (e) {}

        if (userDrifts.length > 0) {
            const docs = userDrifts.map(d => ({
                userId: newId,
                text: d.text || '',
                mood: d.mood || '',
                hearts: d.hearts || 0,
                createdAt: new Date(d.date || Date.now())
            }));
            await drifts.insertMany(docs);
            migratedDrifts += docs.length;
        }
    }
    console.log(`\u2713 迁移 ${migratedDrifts} 个漂流瓶`);

    // Migrate moods per user
    let migratedMoods = 0;
    for (const [oldId, newId] of Object.entries(userIdMap)) {
        const key = `starwish_${oldId}_moods`;
        let userMoods = [];
        try { userMoods = JSON.parse(data[key] || '[]'); } catch (e) {}

        for (const m of userMoods) {
            await moods.insertOne({
                userId: newId,
                mood: m.mood || '',
                text: m.text || '',
                date: new Date(m.date || Date.now())
            });
            migratedMoods++;
        }
    }
    console.log(`✓ 迁移 ${migratedMoods} 条心情记录`);

    // Create indexes
    await Promise.all([
        users.createIndex({ nickname: 1 }, { unique: true }),
        letters.createIndex({ userId: 1, createdAt: -1 }),
        moods.createIndex({ userId: 1, date: -1 })
    ]);
    console.log('✓ 索引创建完成');

    await client.close();
    console.log('\n迁移完成！');
}

migrate().catch(e => {
    console.error('迁移失败:', e);
    process.exit(1);
});
