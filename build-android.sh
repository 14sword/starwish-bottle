#!/bin/bash
# 星愿瓶 — Android APK 构建脚本
# 使用方法:
#   1. 安装 Android Studio: https://developer.android.com/studio
#   2. 运行: bash build-android.sh
#   3. 或者手动: npx cap add android && npx cap sync && npx cap open android

set -e
cd "$(dirname "$0")"

echo "=== 星愿瓶 Android 构建 ==="

# 1. 准备 www 目录
echo "[1/4] 复制前端文件到 www/..."
rm -rf www
mkdir -p www
cp index.html styles.css app.js api.js audio-engine.js auth.js \
   config.js db.js i18n.js mood-tracker.js notifications.js \
   payment.js quotas.js safety.js server.js sw.js user-system.js \
   ai-quality.js admin.html package.json capacitor.config.json www/
cp icon.svg www/ 2>/dev/null || true
cp manifest.json www/ 2>/dev/null || true

# 2. 安装 Capacitor 依赖
echo "[2/4] 安装依赖..."
npm install @capacitor/core @capacitor/cli @capacitor/android 2>&1 | tail -3

# 3. 添加 Android 平台
echo "[3/4] 添加 Android 平台..."
npx cap add android 2>&1 | tail -3 || echo "Android 平台已存在，跳过"

# 4. 同步
echo "[4/4] 同步到 Android 项目..."
npx cap sync android

echo ""
echo "=== 构建完成 ==="
echo "下一步:"
echo "  方式 A (推荐): npx cap open android  →  打开 Android Studio → Build → Build APK"
echo "  方式 B (命令行): cd android && ./gradlew assembleDebug"
echo "  APK 位置: android/app/build/outputs/apk/debug/app-debug.apk"
