/**
 * 测试: "请先登录" Bug 复现
 * 模拟浏览器端行为，追踪 401 的确切来源
 */

const http = require('http');
const jwt = require('jsonwebtoken');

const BASE = 'http://localhost:3000';
const JWT_SECRET = process.env.JWT_SECRET || 'starwish-dev-secret-change-in-production';
const TEST_USER = 'testbug_' + Date.now().toString(36);
const TEST_PASS = 'test123';

let passedTokens = { accessToken: null, refreshToken: null };

// ── HTTP helper (simulates browser fetch) ──
const SENTINEL = Symbol('default'); // distinguishes "not passed" from null/undefined
function request(method, urlPath, body, forceAuthHeader = SENTINEL) {
    return new Promise((resolve, reject) => {
        const url = new URL(urlPath, BASE);
        const headers = { 'Content-Type': 'application/json' };
        // Simulate browser: API._token is used for Authorization
        if (forceAuthHeader === SENTINEL) {
            // Default: use passedTokens (simulates browser behavior)
            if (passedTokens.accessToken) {
                headers['Authorization'] = `Bearer ${passedTokens.accessToken}`;
            }
        } else if (forceAuthHeader) {
            // Explicit header value provided
            headers['Authorization'] = forceAuthHeader;
        }
        // else: forceAuthHeader is null/undefined/empty => no auth header
        const postData = body ? JSON.stringify(body) : null;
        if (postData) headers['Content-Length'] = Buffer.byteLength(postData);

        const req = http.request(url, { method, headers }, (res) => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(data); } catch (e) { json = { _raw: data }; }
                resolve({ status: res.statusCode, body: json, headers: res.headers });
            });
        });
        req.on('error', reject);
        if (postData) req.write(postData);
        req.end();
    });
}

// ── Simulate what handleCheckout does (app.js line 3140-3189) ──
async function simulateHandleCheckout(plan) {
    console.log('\n' + '='.repeat(60));
    console.log('[模拟 handleCheckout] 开始执行');
    console.log('='.repeat(60));

    // Line 3141: Check UserSystem.isLoggedIn()
    const loggedIn = !!(passedTokens.accessToken || passedTokens.refreshToken);
    console.log(`  [Line 3141] UserSystem.isLoggedIn() => ${loggedIn}`);
    if (!loggedIn) {
        console.log('  >>> 触发: showToast("请先登录"), go("login") <<<');
        return { blocked: true, reason: 'NOT_LOGGED_IN_CHECK_1' };
    }

    // Line 3146: Check UserSystem.getUser()
    // In browser, this reads from localStorage('starwish_user'). We simulate it always returns
    // an object if logged in (matching the signup/login behavior of UserSystem).
    const user = loggedIn ? { id: 'sim' } : null;
    console.log(`  [Line 3146] UserSystem.getUser() => ${user ? '存在' : 'null'}`);
    if (!user) {
        console.log('  >>> 触发: showToast("请先登录"), go("login") <<<');
        return { blocked: true, reason: 'NO_USER_OBJECT' };
    }

    // Line 3153-3161: Verify token via GET /api/user/profile
    // This is the KEY pre-check. Uses API.get which calls API.request.
    console.log('  [Line 3154] 验证 token: API.get("/api/user/profile") ...');
    const profileRes = await request('GET', '/api/user/profile');
    console.log(`  [Line 3155] 响应: HTTP ${profileRes.status} => ${JSON.stringify(profileRes.body)}`);
    if (profileRes.status !== 200) {
        console.log('  >>> 触发: API.clearTokens(), showToast("请先登录"), go("login") <<<');
        return { blocked: true, reason: 'PROFILE_CHECK_FAILED', status: profileRes.status, body: profileRes.body };
    }

    // Line 3164: POST /api/pay/checkout
    console.log(`  [Line 3164] 发起支付: API.post("/api/pay/checkout", { plan: "${plan}" }) ...`);
    const checkoutRes = await request('POST', '/api/pay/checkout', { plan });
    console.log(`  [Line 3165] 响应: HTTP ${checkoutRes.status} => ${JSON.stringify(checkoutRes.body)}`);
    if (checkoutRes.status === 401) {
        console.log('  >>> 触发: API.clearTokens(), showToast("请先登录"), go("login") <<<');
        return { blocked: true, reason: 'CHECKOUT_401', status: checkoutRes.status, body: checkoutRes.body };
    }

    console.log('  [OK] handleCheckout 完成，无阻断');
    return { blocked: false, status: checkoutRes.status, body: checkoutRes.body };
}

// ── Simulate API.request's auto-refresh logic (api.js line 46-97) ──
async function requestWithAutoRefresh(method, urlPath, body) {
    const authHeader = passedTokens.accessToken ? `Bearer ${passedTokens.accessToken}` : null;
    let res = await request(method, urlPath, body, authHeader);

    if (res.status === 401 && passedTokens.refreshToken) {
        console.log('    [API.request] 收到 401，尝试 refresh token ...');
        // Save current tokens
        const savedAccess = passedTokens.accessToken;
        const savedRefresh = passedTokens.refreshToken;
        // Temporarily clear access token for refresh request
        passedTokens.accessToken = null;
        const refreshRes = await request('POST', '/api/auth/refresh', {
            refreshToken: savedRefresh
        }, null); // null = use passedTokens (which has no access token now)
        passedTokens.accessToken = savedAccess;
        passedTokens.refreshToken = savedRefresh;

        if (refreshRes.status === 200 && refreshRes.body.accessToken) {
            passedTokens.accessToken = refreshRes.body.accessToken;
            passedTokens.refreshToken = refreshRes.body.refreshToken || passedTokens.refreshToken;
            console.log(`    [API.request] Refresh 成功! 新 token 剩余 ${getTimeLeft(passedTokens.accessToken)}`);
            console.log('    [API.request] 重试原始请求 ...');
            const retryAuth = `Bearer ${passedTokens.accessToken}`;
            res = await request(method, urlPath, body, retryAuth);
        } else {
            console.log(`    [API.request] Refresh 失败: HTTP ${refreshRes.status} => ${JSON.stringify(refreshRes.body)}`);
        }
    }
    return res;
}

// ── Inspect JWT ──
function inspectToken(token, label) {
    if (!token) { console.log(`  ${label}: null`); return; }
    const decoded = jwt.decode(token);
    const now = Math.floor(Date.now() / 1000);
    console.log(`  ${label}: sub=${decoded.sub}, exp=${new Date(decoded.exp * 1000).toISOString()}, ` +
        `TTL=${((decoded.exp - decoded.iat) / 60).toFixed(0)}min, ` +
        `剩余=${((decoded.exp - now) / 60).toFixed(1)}min, 已过期=${now > decoded.exp}`);
}

function getTimeLeft(token) {
    const decoded = jwt.decode(token);
    const now = Math.floor(Date.now() / 1000);
    return `${((decoded.exp - now) / 60).toFixed(1)}min`;
}

// ════════════════════════════════════════
// Main Test
// ════════════════════════════════════════
async function main() {
    console.log('=== "请先登录" Bug 复现测试 ===\n');

    // ── Phase 1: Register + Login + Normal flow ──
    console.log('━━━ Phase 1: 注册 + 登录 + 正常流程 ━━━\n');

    console.log('[1] 注册: POST /api/auth/signup');
    const signupRes = await request('POST', '/api/auth/signup', {
        nickname: TEST_USER, password: TEST_PASS
    }, null); // null = no auth header
    console.log(`    HTTP ${signupRes.status} => ${JSON.stringify(signupRes.body)}`);
    if (signupRes.status !== 200 || !signupRes.body.accessToken) {
        console.log('    FATAL: 注册失败'); return;
    }
    passedTokens.accessToken = signupRes.body.accessToken;
    passedTokens.refreshToken = signupRes.body.refreshToken;
    console.log('    Token 信息:');
    inspectToken(passedTokens.accessToken, '  accessToken');
    inspectToken(passedTokens.refreshToken, '  refreshToken');

    console.log('\n[2] 正常 profile 请求: GET /api/user/profile');
    const p1 = await request('GET', '/api/user/profile');
    console.log(`    HTTP ${p1.status} => ${JSON.stringify(p1.body)}`);

    console.log('\n[3] 正常 handleCheckout:');
    const r1 = await simulateHandleCheckout('plus');
    console.log(`    结果: ${r1.blocked ? 'BLOCKED (' + r1.reason + ')' : 'OK (HTTP ' + r1.status + ')'}`);

    // ── Phase 2: Access Token 过期 ──
    console.log('\n━━━ Phase 2: Access Token 过期 (15min TTL) ━━━\n');

    const expiredAccessToken = jwt.sign(
        { sub: jwt.decode(passedTokens.accessToken).sub,
          nickname: jwt.decode(passedTokens.accessToken).nickname },
        JWT_SECRET, { expiresIn: '-1s' }
    );
    console.log('[4] 用过期 token 请求 profile (不走自动刷新):');
    const p2 = await request('GET', '/api/user/profile', null,
        `Bearer ${expiredAccessToken}`);
    console.log(`    HTTP ${p2.status} => ${JSON.stringify(p2.body)}`);
    console.log(`    服务端返回: "${p2.body.error || '无错误'}" ${p2.status === 401 ? '<-- 这就是401来源!' : ''}`);

    console.log('\n[5] 过期 token 模拟 handleCheckout (不走自动刷新):');
    const savedAccess = passedTokens.accessToken;
    passedTokens.accessToken = expiredAccessToken;
    const r2 = await simulateHandleCheckout('plus');
    console.log(`    结果: BLOCKED - ${r2.reason} (HTTP ${r2.status})`);
    console.log(`    服务端消息: "${r2.body.error}"`);
    passedTokens.accessToken = savedAccess;

    // ── Phase 3: API.request 自动刷新 ──
    console.log('\n━━━ Phase 3: API.request 自动刷新 (api.js line 58-68) ━━━\n');

    console.log('[6] 过期 access + 有效 refresh, 走 API.request 自动刷新:');
    passedTokens.accessToken = expiredAccessToken;
    const r3 = await requestWithAutoRefresh('GET', '/api/user/profile');
    console.log(`    最终状态: HTTP ${r3.status} => ${JSON.stringify(r3.body)}`);
    console.log(`    token 是否刷新成功: ${passedTokens.accessToken !== expiredAccessToken ? 'YES' : 'NO'}`);
    // Restore
    if (passedTokens.accessToken === expiredAccessToken) passedTokens.accessToken = savedAccess;

    // ── Phase 4: 无 Token ──
    console.log('\n━━━ Phase 4: 无 Token (localStorage 被清空) ━━━\n');

    console.log('[7] 无 token 请求 profile:');
    const p3 = await request('GET', '/api/user/profile', null, null);
    console.log(`    HTTP ${p3.status} => ${JSON.stringify(p3.body)}`);
    console.log(`    服务端返回: "${p3.body.error}" ${p3.status === 401 ? '<-- "未登录"' : ''}`);

    console.log('\n[8] 无 token 模拟 handleCheckout:');
    const savedAccess2 = passedTokens.accessToken;
    const savedRefresh2 = passedTokens.refreshToken;
    passedTokens.accessToken = null;
    passedTokens.refreshToken = null;
    const r4 = await simulateHandleCheckout('plus');
    console.log(`    结果: BLOCKED - ${r4.reason}`);
    passedTokens.accessToken = savedAccess2;
    passedTokens.refreshToken = savedRefresh2;

    // ── Phase 5: Refresh Token 也过期 ──
    console.log('\n━━━ Phase 5: Refresh Token 过期 (>7天 TTL) ━━━\n');

    const expiredRefreshToken = jwt.sign(
        { sub: jwt.decode(passedTokens.accessToken).sub,
          nickname: jwt.decode(passedTokens.accessToken).nickname,
          type: 'refresh' },
        JWT_SECRET, { expiresIn: '-1s' }
    );

    console.log('[9] 用过期 refresh token 请求刷新:');
    const r5 = await request('POST', '/api/auth/refresh', {
        refreshToken: expiredRefreshToken
    }, null);
    console.log(`    HTTP ${r5.status} => ${JSON.stringify(r5.body)}`);

    console.log('\n[10] 过期 access + 过期 refresh 模拟 handleCheckout:');
    const savedAccess3 = passedTokens.accessToken;
    const savedRefresh3 = passedTokens.refreshToken;
    passedTokens.accessToken = expiredAccessToken;
    passedTokens.refreshToken = expiredRefreshToken;
    const r6 = await simulateHandleCheckout('plus');
    console.log(`    结果: BLOCKED - ${r6.reason}`);
    if (r6.body) console.log(`    服务端消息: "${r6.body.error}"`);
    passedTokens.accessToken = savedAccess3;
    passedTokens.refreshToken = savedRefresh3;

    // ── Phase 6: Server startup race (503, not 401) ──
    console.log('\n━━━ Phase 6: 服务启动竞态条件 (server.js line 686) ━━━\n');
    console.log('  server.js line 686-690:');
    console.log('    if (pathname.startsWith("/api/") && !ObjectId) {');
    console.log('        res.writeHead(503, ...)');
    console.log('        res.end(JSON.stringify({ error: "服务启动中，请稍后重试" }));');
    console.log('    }');
    console.log('  这返回 503 不是 401，不会触发 "请先登录"');

    // ── Phase 7: db-memory.js 数据持久化 vs JWT ──
    console.log('\n━━━ Phase 7: 服务重启后 JWT + 数据 持久化分析 ━━━\n');
    console.log('  JWT 是无状态的 (auth.js line 68-74):');
    console.log('    jwt.verify(token, jwtSecret) 仅验证签名和过期时间');
    console.log('    不查数据库，服务重启不影响已签发的 token');
    console.log('');
    console.log('  用户数据通过 db-memory.js 持久化 (line 149-161):');
    console.log('    写入 data/memory-db.json，1秒延迟 (_scheduleSave)');
    console.log('');
    console.log('  关键竞态: 注册后 <1秒内重启 -> 数据丢失 -> /api/user/profile 返回 404');
    console.log('    但 authMiddleware 仍通过 (只验证JWT)，404 在 handler 内部产生');
    console.log('    handleCheckout 检查 profileCheck.ok == false -> "请先登录"');

    // ── Final Summary ──
    console.log('\n' + '═'.repeat(60));
    console.log('总结: "请先登录" 的所有触发路径');
    console.log('═'.repeat(60));
    console.log(`
触发路径 (按 app.js handleCheckout 中的行号):

1. [Line 3141] UserSystem.isLoggedIn() 返回 false
   -> 显示 "请先登录" 并跳转登录页
   场景: localStorage 中无 token 和 user 数据

2. [Line 3147] UserSystem.getUser() 返回 null
   -> 显示 "请先登录" 并跳转登录页
   场景: starwish_user 为 null (被清除/从未设置)

3. [Line 3154-3161] GET /api/user/profile 返回非 200
   -> API.clearTokens() + 显示 "请先登录"
   服务端来源:
     auth.js L104-107: 无 Bearer header -> 401 "未登录"
     auth.js L110-114: JWT 验证失败   -> 401 "登录已过期"
     server.js L1345:  用户不存在      -> 404 "用户不存在"
   场景: access token 过期(>15min) 且自动刷新失败

4. [Line 3164-3171] POST /api/pay/checkout 返回 401
   -> API.clearTokens() + 显示 "请先登录"
   场景: profile 检查和 checkout 之间的极短竞态窗口

API.request 自动刷新 (api.js line 58-68):
  - 收到 401 时自动用 refreshToken 刷新
  - 刷新成功后重试请求
  - 如果 refreshToken 也过期 -> 刷新失败 -> 401 传递给上层
  - 最终触发 handleCheckout 中的 "请先登录"

最可能的 bug 场景:
  用户登录后停留 >15 分钟 -> access token 过期
  -> 点击"购买 Plus"
  -> handleCheckout 调用 API.get('/api/user/profile')
  -> API.request 发送请求，收到 401
  -> API.request 自动刷新 token（如果 refresh token 有效则成功）
  -> 如果刷新也失败（refresh token 过期），401 传递给 handleCheckout
  -> "请先登录"
`);
}

main().catch(err => { console.error('测试异常:', err); process.exit(1); });
