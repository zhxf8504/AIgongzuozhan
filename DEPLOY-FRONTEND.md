# 前端部署说明（微影物语 / juxian12345.cn）

本目录（`.claude/gongzuozhan`）= **前端唯一可信源**。线上跑什么，以这里 build 出来的为准。

> 验证依据：本目录 `vite build` 产出的 8 个 assets 文件名（内容哈希）与线上
> `/www/wwwroot/juxian12345.cn/assets/` **完全一致**，且产物 md5 可复现，证明本目录就是线上来源。

---

## 核心规则（解决“前端回退”问题）

1. **只在本目录改前端代码**，不要再用 `dazzling-star/components`、`dazzling-star/services` 等旧副本。
2. **改完必须先 commit**，再部署（脚本会拒绝未提交的改动）。
3. **部署只用 `deploy-frontend.sh`**，禁止手动 scp、禁止手动改线上文件。

---

## 日常操作

```bash
# 1. 改完代码，先验证能不能成功 build（不部署，安全）
./deploy-frontend.sh check

# 2. check 通过后，正式部署
./deploy-frontend.sh deploy

# 3. 万一线上出问题，一键回滚上一版
./deploy-frontend.sh rollback
```

---

## deploy-frontend.sh 做了什么（为什么不会再回退）

| 环节 | 行为 | 防回退作用 |
|------|------|-----------|
| 本地预检 | git 必须无未提交改动 | “部署的=git记录的版本”，可追溯 |
| 本地 build | `vite build`，**失败即中止** | build 没成功，线上纹丝不动 |
| 推送 | dist 推到线上**临时区** | 替换前生产站点不受影响 |
| 备份 | 旧 index.html+assets → `_frontend_rollback`（**只留1份**） | 根治“一堆 `_bak_*` 堆积”，可一键回滚 |
| 原子替换 | 只替换 `index.html` + `assets/` | **不碰** `position-editor.html` / `.well-known/` |
| 校验 | index.html 引用的 js 必须真实存在 + HTTP 200 | 资源缺失/打不开 → **自动回滚** |

---

## 重要边界（务必知道）

- 线上站点根目录 `/www/wwwroot/juxian12345.cn/` 里**不只有本项目产物**，
  还有 `position-editor.html`（独立静态页）和 `.well-known/`（证书校验）。
  **脚本只替换 `index.html` + `assets/`，绝不动这两个。**
- 前端是**静态站点**，本地 build 出 dist 直接覆盖站点根目录（**不要多一层 dist 文件夹**）。
- `.env.local` 里 `GEMINI_API_KEY=PLACEHOLDER_API_KEY` 是占位符即可——
  真实 AI 调用走后端代理（令牌池），前端不需要真 key。

---

## 基线锚定

- git tag：`frontend-baseline-20260626`
- 对应 commit：见 `git show frontend-baseline-20260626`
