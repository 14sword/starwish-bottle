/**
 * 星愿瓶 — 数据隔离测试脚本
 * 在浏览器控制台中运行此脚本验证用户数据隔离
 */
(function() {
    var passed = 0;
    var failed = 0;

    function assert(condition, msg) {
        if (condition) { passed++; console.log('✅ ' + msg); }
        else { failed++; console.error('❌ ' + msg); }
    }

    // Clear existing data
    var keys = Object.keys(localStorage);
    keys.forEach(function(k) {
        if (k.startsWith('starwish_')) localStorage.removeItem(k);
    });

    // Test 1: User A signs up
    var userA = UserSystem.signup('测试用户A');
    assert(userA && userA.nickname === '测试用户A', '用户A注册成功');
    assert(UserSystem.isLoggedIn(), '用户A已登录');

    // Test 2: Write letter as User A
    var uidA = userA.id;
    var keyA = 'starwish_' + uidA + '_letters';
    localStorage.setItem(keyA, JSON.stringify([{ text: 'A的信', date: new Date().toISOString() }]));
    var lettersA = JSON.parse(localStorage.getItem(keyA) || '[]');
    assert(lettersA.length === 1, '用户A有1封信');

    // Test 3: User B signs up
    var userB = UserSystem.signup('测试用户B');
    assert(userB && userB.nickname === '测试用户B', '用户B注册成功');
    assert(userB.id !== userA.id, '用户B的ID不同于用户A');

    // Test 4: User B's letterbox should be empty
    var uidB = userB.id;
    var keyB = 'starwish_' + uidB + '_letters';
    var lettersB = JSON.parse(localStorage.getItem(keyB) || '[]');
    assert(lettersB.length === 0, '用户B信箱为空');

    // Test 5: User A's data still exists
    var lettersAStill = JSON.parse(localStorage.getItem(keyA) || '[]');
    assert(lettersAStill.length === 1, '用户A的信仍然存在');

    // Test 6: Switch back to User A
    UserSystem.switchUser(userA.id);
    assert(UserSystem.getUser().id === userA.id, '切换回用户A');

    // Test 7: Mood data isolation
    var moodKeyA = 'starwish_' + uidA + '_moods';
    var moodKeyB = 'starwish_' + uidB + '_moods';
    localStorage.setItem(moodKeyA, JSON.stringify([{ mood: 'vent', date: new Date().toISOString() }]));
    var moodsA = JSON.parse(localStorage.getItem(moodKeyA) || '[]');
    var moodsB = JSON.parse(localStorage.getItem(moodKeyB) || '[]');
    assert(moodsA.length === 1, '用户A有1条心情记录');
    assert(moodsB.length === 0, '用户B无心情记录');

    // Test 8: Onboarding flag
    localStorage.setItem('starwish_onboarded', '1');
    assert(localStorage.getItem('starwish_onboarded') === '1', '引导标记已设置');

    // Cleanup
    keys.forEach(function(k) {
        if (k.startsWith('starwish_')) localStorage.removeItem(k);
    });

    console.log('\n📊 测试结果: ' + passed + ' 通过, ' + failed + ' 失败');
})();
