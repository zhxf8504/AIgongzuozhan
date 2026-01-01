# 炫彩智星AI短剧工作站 - 更新日志

## [v1.12] - 2025-12-29

### 修复

#### 编辑提示词按钮点击问题（多次修复）

**问题描述**：
用户报告编辑提示词按钮在多节点场景下无法点击，表现为：
1. 单个节点时可以点开编辑提示词
2. 多个节点时无法点开
3. 有剧本节点时所有编辑提示词都点不开

**根本原因**：
1. **z-index 层级冲突**：
   - 未选中节点的参数配置区（z-index: 50）被选中节点的主体（z-index: 100）遮挡
   - 导致按钮无法接收点击事件

2. **自动隐藏延迟过短**：
   - 鼠标离开节点后，参数配置区 1 秒后自动隐藏
   - 用户移动鼠标到按钮时参数区已经隐藏

3. **handleClickOutside 逻辑错误**：
   - 点击任何其他节点时，当前节点的参数配置区会被误判为"点击外部"而隐藏
   - 导致按钮的 onClick 事件无法正常触发

**解决方案**：

1. **优化 z-index 策略**（components/NodeCard.tsx:1701）
   ```typescript
   // 修改前：基于选中状态
   zIndex: isSelected ? 110 : 50

   // 修改后：基于显示状态
   zIndex: showParams ? 200 : 50
   ```
   确保参数配置区显示时始终在所有节点之上（z-index: 200 > 节点最大 z-index: 100）

2. **延长自动隐藏时间**（components/NodeCard.tsx:409）
   ```typescript
   // 修改前：1 秒后隐藏
   setTimeout(() => setShowParams(false), 1000)

   // 修改后：3 秒后隐藏
   setTimeout(() => setShowParams(false), 3000)
   ```
   给用户更多时间移动鼠标到按钮

3. **修复 handleClickOutside 逻辑**（components/NodeCard.tsx:426-453）
   ```typescript
   // 修改前：点击非当前节点就隐藏
   if (!clickedCurrentNode && !clickedPromptEditor && showParams) {
     setShowParams(false);
   }

   // 修改后：只有点击画布空白区域才隐藏
   const clickedAnyNode = target.closest('[data-node-id]');
   if (!clickedCurrentNode && !clickedPromptEditor && !clickedAnyNode && showParams) {
     setShowParams(false);
   }
   ```
   区分"点击其他节点"和"点击画布空白区域"，只在后者隐藏参数区

4. **添加提示词编辑窗口识别类名**（components/NodeCard.tsx:2291）
   ```typescript
   className="prompt-editor-window absolute bg-[#1a1a1a] ..."
   ```
   让 handleClickOutside 能够识别提示词编辑窗口，避免误隐藏

**影响的文件**：
- `components/NodeCard.tsx`
  - 第 409 行：自动隐藏延迟时间
  - 第 426-453 行：handleClickOutside 逻辑
  - 第 1701 行：参数配置区 z-index
  - 第 2291 行：提示词编辑窗口类名

**测试结果**：
- ✅ 单个节点可以点击编辑提示词
- ✅ 多个节点可以点击编辑提示词
- ✅ 有剧本节点时所有节点的编辑提示词都可以点击
- ✅ 点击画布空白区域会隐藏参数配置区
- ✅ 点击其他节点时参数配置区保持显示

---

### 其他修改

#### 后端请求日志控制

**修改文件**：`backend/src/server.mock.ts`

**功能**：
- 可通过注释/取消注释中间件来控制后端 API 请求日志的开关
- 方便调试时减少控制台输出

---

## 开发环境

- Node.js: v18+
- React: 18.3.1
- TypeScript: 5.6.2
- Vite: 6.0.5
- Express: 4.21.2

---

## 下次开发建议

1. **考虑重构 NodeCard 组件**：
   - 组件过于庞大（2348 行），建议拆分为更小的子组件
   - 将不同类型节点的参数配置提取为独立组件

2. **优化 z-index 管理**：
   - 考虑使用 CSS 变量或常量统一管理 z-index
   - 避免硬编码，便于维护

3. **增强交互反馈**：
   - 考虑在鼠标悬停时显示提示文字
   - 为按钮添加禁用状态的视觉反馈

4. **测试覆盖**：
   - 为 NodeCard 组件添加单元测试
   - 特别关注 z-index 和事件处理逻辑
