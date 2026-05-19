#!/bin/bash
# Trae Skill 全量安装脚本 - 复制所有 ~/.claude/skills 到 ~/.trae/skills

echo "🚀 开始安装所有 Trae 全局 skill..."
echo ""

# 确保目标目录存在
mkdir -p ~/.trae/skills

# 复制所有 skill（跳过已存在的）
count=0
skipped=0

for skill_dir in ~/.claude/skills/*/; do
    skill_name=$(basename "$skill_dir")
    target_dir="$HOME/.trae/skills/$skill_name"

    if [ -d "$target_dir" ]; then
        echo "跳过 (已存在): $skill_name"
        skipped=$((skipped + 1))
    else
        cp -r "$skill_dir" ~/.trae/skills/
        echo "安装: $skill_name"
        count=$((count + 1))
    fi
done

echo ""
echo "========================================"
echo "✅ 安装完成！"
echo "新增安装: $count 个 skill"
echo "已跳过: $skipped 个 (之前已安装)"
echo "总计: $(ls -1 ~/.trae/skills/ | wc -l | tr -d ' ') 个 skill"
echo "========================================"
echo ""
echo "路径: ~/.trae/skills/"
