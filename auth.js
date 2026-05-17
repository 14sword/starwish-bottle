/**
 * 星愿瓶 — 认证模块
 * JWT 签发/验证 + bcrypt 密码哈希
 */
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { getCollection } = require('./db');

const SALT_ROUNDS = 10;

async function signup(nickname, password) {
    const users = getCollection('users');

    const hash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = {
        nickname,
        password: hash,
        avatar: generateAvatar(nickname),
        plan: 'free',
        planExpiresAt: null,
        createdAt: new Date()
    };
    try {
        const result = await users.insertOne(user);
        user._id = result.insertedId;
    } catch (e) {
        // Catch MongoDB duplicate key error (race condition on nickname)
        if (e.code === 11000) return { error: 'nickname_taken' };
        throw e;
    }

    const tokens = generateTokens(user);
    return { user: sanitizeUser(user), ...tokens };
}

async function login(nickname, password) {
    const users = getCollection('users');
    const user = await users.findOne({ nickname });
    if (!user) return { error: 'invalid_credentials' };

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return { error: 'invalid_credentials' };

    const tokens = generateTokens(user);
    return { user: sanitizeUser(user), ...tokens };
}

function generateTokens(user) {
    const payload = { sub: user._id.toString(), nickname: user.nickname };
    const accessToken = jwt.sign(payload, config.jwtSecret, { expiresIn: config.jwtAccessTtl });
    const refreshToken = jwt.sign({ ...payload, type: 'refresh' }, config.jwtSecret, { expiresIn: config.jwtRefreshTtl });
    return { accessToken, refreshToken };
}

function verifyToken(token) {
    try {
        return jwt.verify(token, config.jwtSecret);
    } catch (e) {
        return null;
    }
}

async function refreshAccessToken(refreshToken) {
    const payload = verifyToken(refreshToken);
    if (!payload || payload.type !== 'refresh') return null;
    // Verify user still exists
    try {
        const { ObjectId } = require('mongodb');
        const users = getCollection('users');
        const user = await users.findOne({ _id: ObjectId.createFromHexString(payload.sub) });
        if (!user) return null;
    } catch (e) {
        return null;
    }
    const newAccessToken = jwt.sign(
        { sub: payload.sub, nickname: payload.nickname },
        config.jwtSecret,
        { expiresIn: config.jwtAccessTtl }
    );
    return { accessToken: newAccessToken };
}

// Express/Connect-style middleware
function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: '未登录' }));
        return;
    }
    const token = authHeader.slice(7);
    const payload = verifyToken(token);
    if (!payload) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: '登录已过期' }));
        return;
    }
    req.userId = payload.sub;
    req.userNickname = payload.nickname;
    next();
}

function generateAvatar(name) {
    var hue = 0;
    for (var i = 0; i < name.length; i++) {
        hue = ((hue << 5) - hue + name.charCodeAt(i)) | 0;
    }
    hue = Math.abs(hue) % 360;
    return 'hsl(' + hue + ', 50%, 60%)';
}

function sanitizeUser(user) {
    return {
        id: user._id ? user._id.toString() : user.id,
        nickname: user.nickname,
        avatar: user.avatar,
        plan: user.plan || 'free',
        createdAt: user.createdAt
    };
}

module.exports = { signup, login, generateTokens, verifyToken, refreshAccessToken, authMiddleware, sanitizeUser };
