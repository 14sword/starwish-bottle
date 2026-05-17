#!/bin/bash
# 星愿瓶 — 一键部署脚本
# 用法: bash scripts/deploy.sh [dev|prod]

set -e
MODE=${1:-dev}
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "=== 星愿瓶部署 [$MODE] ==="

# Check dependencies
command -v docker >/dev/null 2>&1 || { echo "需要安装 Docker"; exit 1; }
if [ "$MODE" = "prod" ]; then
    command -v docker-compose >/dev/null 2>&1 || COMPOSE_CMD="docker compose"
    COMPOSE_CMD=${COMPOSE_CMD:-docker-compose}

    # Check .env
    if [ ! -f .env ]; then
        echo "错误: 请先创建 .env 文件 (参考 .env.example)"
        exit 1
    fi

    echo "构建并启动..."
    $COMPOSE_CMD up -d --build
    echo "服务已启动: http://localhost:${PORT:-3000}"
    echo "查看日志: $COMPOSE_CMD logs -f app"
else
    echo "开发模式启动..."
    node server.js
fi
