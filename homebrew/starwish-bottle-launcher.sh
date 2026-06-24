#!/bin/bash
# 星愿瓶 // Star Wish Bottle Launcher
# ----------------------------------------------------
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT" || exit 1

echo "====== 星愿瓶 // Star Wish Bottle ======"

PORT=3000
NODE_PID=""

# 自动退出清理后台服务进程
cleanup() {
    if [ ! -z "$NODE_PID" ]; then
        echo -e "\n[...] 正在关闭本地运行的星愿瓶后端服务进程 (PID: $NODE_PID)..."
        kill $NODE_PID 2>/dev/null
        echo "[✓] 服务已安全关闭。"
    fi
}
trap cleanup EXIT INT TERM

# 1. 检查 MongoDB 并尝试启动
MONGO_PORT=27017
nc -z localhost $MONGO_PORT >/dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "[✓] 检测到 MongoDB 数据库服务已在运行。"
else
    echo "[...] 正在尝试启动 MongoDB 社区版服务 (通过 Homebrew)..."
    if command -v brew &> /dev/null; then
        brew services start mongodb-community
        sleep 2
        nc -z localhost $MONGO_PORT >/dev/null 2>&1
        if [ $? -eq 0 ]; then
            echo "[✓] MongoDB 服务启动成功。"
        else
            echo "[⚠️] 警告: 未能成功启动 MongoDB，星愿瓶将降级使用本地内存数据库运行。"
        fi
    else
        echo "[⚠️] 未检测到 Homebrew，星愿瓶将降级使用本地内存数据库运行。"
    fi
fi

# 2. 检查并安装 Node.js 依赖
if [ ! -d "node_modules" ]; then
    echo "[...] 首次运行：正在安装 Node.js 项目依赖..."
    npm install
else
    echo "[✓] Node.js 依赖包已就绪。"
fi

# 3. 检查 3000 端口并启动 Node.js 服务
nc -z localhost $PORT >/dev/null 2>&1
if [ $? -eq 0 ]; then
    echo "[✓] 检测到本地星愿瓶服务已在运行。"
else
    echo "[...] 正在拉起星愿瓶后端代理服务..."
    node server.js > /dev/null 2>&1 &
    NODE_PID=$!
    sleep 2
    
    # 等待端口就绪
    for i in {1..5}; do
        nc -z localhost $PORT >/dev/null 2>&1
        if [ $? -eq 0 ]; then
            echo "[✓] 服务已就绪。"
            break
        fi
        sleep 1
    done
fi

# 4. 自动打开浏览器
echo "[...] 正在浏览器中加载星愿瓶..."
if command -v open &> /dev/null; then
    open "http://localhost:$PORT"
else
    echo "请手动在浏览器中访问: http://localhost:$PORT"
fi

# 5. 退出清理
if [ ! -z "$NODE_PID" ]; then
    echo ""
    read -p "是否终止本地运行的星愿瓶服务进程？(Y/n): " stop_node
    if [[ "$stop_node" =~ ^[Nn]*$ ]] && [ ! -z "$stop_node" ]; then
        echo "[!] 服务进程将继续在后台运行 (PID: $NODE_PID)。"
        NODE_PID=""
    fi
fi
