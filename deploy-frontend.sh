#!/usr/bin/env bash
###############################################################################
# deploy-frontend.sh —— 微影物语前端标准部署脚本
#
# 设计目标：与后端 deploy.sh 同理，根治“部署后前端回退/改了又变回旧版”。
# 核心原则：唯一可信源（gongzuozhan）+ 本地严格 build + 失败即中止
#           + 自动备份（只留1份）+ 一键回滚，全程禁止手动 scp。
#
# 与后端的关键差异：
#   - 前端是【静态站点】，在【本地】用 vite build 产出 dist/，再推到线上站点根目录。
#   - 线上站点根目录 /www/wwwroot/juxian12345.cn/ 里除了本项目产物，
#     还有【非本项目】文件（position-editor.html、.well-known/），
#     本脚本【只替换】 index.html + assets/，绝不动其他文件。
#
# 工作流：
#   1. 本地预检：必须 git 无未提交改动；node_modules 存在
#   2. 本地严格 build（tsc 由 vite 调用 + vite build）→ dist/
#        └─ build 失败 → 立即中止，线上纹丝不动
#   3. 产物校验：dist/index.html 与 dist/assets 必须存在
#   4. 推送 dist → 线上临时区
#   5. 线上：备份当前 index.html+assets → _frontend_rollback（只留1份，覆盖式）
#   6. 原子替换 index.html + assets（不碰 position-editor.html / .well-known）
#   7. 校验：HTTP 200 + index.html 引用的 js 实际存在
#        └─ 失败 → 自动回滚
#
# 用法：
#   ./deploy-frontend.sh check     # 只本地 build 验证，不部署（建议先跑）
#   ./deploy-frontend.sh deploy    # 正式部署
#   ./deploy-frontend.sh rollback  # 回滚到上一版
###############################################################################
set -euo pipefail

# ============================ 配置区（按需修改） ============================
SSH_KEY="$HOME/.ssh/dazzling_star_rsa"
SSH_HOST="root@43.154.80.163"
REMOTE_SITE="/www/wwwroot/juxian12345.cn"          # 线上站点根目录
HEALTH_URL="https://juxian12345.cn/index.html"     # 线上首页校验
LOCAL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"  # 脚本所在=可信源目录

SSH="ssh -i $SSH_KEY $SSH_HOST"
STAGING="/tmp/frontend_staging_$$"                 # 线上临时区（带PID防冲突）
ROLLBACK_DIR="$REMOTE_SITE/_frontend_rollback"     # 线上回滚备份（只留1份）
# ==========================================================================

# 颜色输出
RED='\033[0;31m'; GRN='\033[0;32m'; YLW='\033[0;33m'; NC='\033[0m'
ok()   { echo -e "${GRN}✔ $*${NC}"; }
warn() { echo -e "${YLW}⚠ $*${NC}"; }
err()  { echo -e "${RED}✘ $*${NC}" >&2; }
die()  { err "$*"; exit 1; }

# --------------------------------------------------------------------------
# 步骤 0：本地预检
# --------------------------------------------------------------------------
precheck_local() {
  echo "===== [1/7] 本地预检 ====="
  cd "$LOCAL_DIR"

  git rev-parse --is-inside-work-tree >/dev/null 2>&1 \
    || die "当前目录不是 git 仓库，拒绝部署。请在可信源目录运行。"

  # 必须无未提交改动（保证“部署的=git里记录的版本”）
  if [ -n "$(git status --porcelain)" ]; then
    err "存在未提交的改动，拒绝部署。请先 commit，确保部署版本可追溯："
    git status --short
    exit 1
  fi

  [ -d "$LOCAL_DIR/node_modules" ] || die "缺少 node_modules，请先 npm install。"
  [ -f "$LOCAL_DIR/package.json" ] || die "找不到 package.json。"

  local commit; commit=$(git rev-parse --short HEAD)
  ok "本地干净，当前提交：$commit"
}

# --------------------------------------------------------------------------
# 步骤 1：本地严格 build（失败即中止）
# --------------------------------------------------------------------------
build_local() {
  echo "===== [2/7] 本地 build（vite build，失败即中止）====="
  cd "$LOCAL_DIR"
  rm -rf dist
  if ! npx vite build; then
    die "vite build 失败，已中止，线上纹丝不动。"
  fi
  # 产物校验
  [ -f "$LOCAL_DIR/dist/index.html" ] || die "build 完成但缺少 dist/index.html，中止。"
  [ -d "$LOCAL_DIR/dist/assets" ]     || die "build 完成但缺少 dist/assets，中止。"
  local n; n=$(find "$LOCAL_DIR/dist/assets" -name '*.js' | wc -l)
  ok "本地 build 通过，dist/assets 共 $n 个 js"
}

# --------------------------------------------------------------------------
# 步骤 2：推送 dist 到线上临时区
# --------------------------------------------------------------------------
push_to_staging() {
  echo "===== [3/7] 推送 dist 到线上临时区 ====="
  cd "$LOCAL_DIR"
  $SSH "rm -rf $STAGING && mkdir -p $STAGING"
  tar czf - -C dist . | $SSH "tar xzf - -C $STAGING"
  ok "dist 已推送到临时区 $STAGING"
}

# --------------------------------------------------------------------------
# 步骤 3-5：备份 → 原子替换（只动 index.html + assets）
# --------------------------------------------------------------------------
swap_and_verify_files() {
  echo "===== [4-6/7] 备份旧版 + 原子替换（只替换 index.html + assets）====="
  $SSH "bash -s" <<REMOTE_SWAP
set -euo pipefail
cd $REMOTE_SITE

# [4] 备份当前 index.html + assets → _frontend_rollback（只留1份，覆盖式）
rm -rf $ROLLBACK_DIR
mkdir -p $ROLLBACK_DIR
[ -f index.html ] && cp index.html $ROLLBACK_DIR/ || true
[ -d assets ] && cp -r assets $ROLLBACK_DIR/ || true
echo "--- 已备份 index.html+assets → _frontend_rollback ---"

# [5] 原子替换 assets：先放到 assets.new 再整体替换
rm -rf assets.new
cp -r $STAGING/assets assets.new
rm -rf assets.old
[ -d assets ] && mv assets assets.old || true
mv assets.new assets
rm -rf assets.old

# [5] 替换 index.html
cp $STAGING/index.html index.html
echo "--- index.html + assets 已更新（position-editor.html / .well-known 未动）---"

# 清理临时区
rm -rf $STAGING
REMOTE_SWAP
  ok "前端新版本已替换上线"
}

# --------------------------------------------------------------------------
# 步骤 6：校验（HTTP 200 + index.html 引用的 js 实际存在）
# --------------------------------------------------------------------------
verify_remote() {
  echo "===== [7/7] 线上校验 ====="
  # 校验1：index.html 引用的入口 js 在 assets/ 里真实存在
  local missing
  missing=$($SSH "bash -s" <<'REMOTE_VERIFY'
set -euo pipefail
cd /www/wwwroot/juxian12345.cn
miss=0
# 提取 index.html 里引用的 /assets/*.js，逐一检查存在性
grep -oE '/assets/[A-Za-z0-9_.-]+\.js' index.html | sed 's#^/##' | sort -u | while read -r f; do
  [ -f "$f" ] || { echo "MISSING:$f"; }
done
REMOTE_VERIFY
)
  if echo "$missing" | grep -q '^MISSING:'; then
    err "校验失败：index.html 引用的 js 在线上缺失："
    echo "$missing"
    do_rollback
    die "已回滚到上一版本。请检查 build 产物后重新部署。"
  fi
  ok "资源完整性校验通过（index.html 引用的 js 均存在）"

  # 校验2：HTTP 200
  local code=""
  for i in 1 2 3; do
    sleep 2
    code=$($SSH "curl -s -o /dev/null -w '%{http_code}' -m 8 -k $HEALTH_URL" 2>/dev/null || echo "000")
    if [ "$code" = "200" ]; then
      ok "HTTP 校验通过（$code）。前端部署成功 ✅"
      return 0
    fi
    warn "第 $i 次 HTTP 校验：$code，重试中…"
  done
  err "HTTP 校验失败（最后 $code），开始自动回滚！"
  do_rollback
  die "已回滚到上一版本。"
}

# --------------------------------------------------------------------------
# 回滚
# --------------------------------------------------------------------------
do_rollback() {
  echo "===== 回滚到上一版本（_frontend_rollback）====="
  $SSH "bash -s" <<REMOTE_ROLLBACK
set -euo pipefail
cd $REMOTE_SITE
if [ ! -d $ROLLBACK_DIR ]; then
  echo "!!! 没有 _frontend_rollback，无法回滚"
  exit 1
fi
[ -f $ROLLBACK_DIR/index.html ] && cp $ROLLBACK_DIR/index.html index.html || true
if [ -d $ROLLBACK_DIR/assets ]; then
  rm -rf assets.rb
  cp -r $ROLLBACK_DIR/assets assets.rb
  rm -rf assets
  mv assets.rb assets
fi
echo "--- 已回滚 index.html + assets ---"
REMOTE_ROLLBACK
  ok "回滚完成"
}

# --------------------------------------------------------------------------
# check 模式：只本地 build 验证，不部署
# --------------------------------------------------------------------------
do_check() {
  precheck_local
  build_local
  echo
  ok "==== CHECK 通过：前端可成功 build，可安全部署 ===="
  echo "   下一步运行：./deploy-frontend.sh deploy"
}

# --------------------------------------------------------------------------
# 主流程
# --------------------------------------------------------------------------
main() {
  local cmd="${1:-}"
  case "$cmd" in
    check)
      do_check
      ;;
    deploy)
      precheck_local
      build_local
      push_to_staging
      swap_and_verify_files
      verify_remote
      ;;
    rollback)
      do_rollback
      ;;
    *)
      echo "用法: $0 {check|deploy|rollback}"
      echo "  check     只做本地预检 + 本地 build 验证（不部署，建议先跑）"
      echo "  deploy    正式部署（build失败/校验失败会自动中止或回滚）"
      echo "  rollback  回滚到上一版本"
      exit 1
      ;;
  esac
}

main "$@"
