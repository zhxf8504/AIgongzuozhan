# AI分镜对话窗口数据导出功能 - 修改说明

## ✅ 修改内容

### 修改的文件
1. `components/StoryboardChatWindow.tsx` - 添加自动保存到 localStorage
2. `components/Workspace.tsx` - 导出/导入 AI分镜对话窗口数据

---

## 🎯 功能目标

**导出JSON工作流时，完整保存AI分镜对话窗口的所有内容：**
1. ✅ 剧本内容（scriptText）
2. ✅ 视觉风格（visualStyle）
3. ✅ 目标媒介/目标集团（targetMedium）
4. ✅ 画面比例（aspectRatio）
5. ✅ 节拍拆解表（beatBreakdown）
6. ✅ 九宫格提示词（beatBoardPrompt）
7. ✅ 四宫格提示词（sequenceBoardPrompt）
8. ✅ 动态提示词（motionPromptResult）

---

## 🔧 修改详情

### 修改1：StoryboardChatWindow.tsx - 添加自动保存

#### 1.1 导入 useEffect
```typescript
// 第6行
import React, { useState, useCallback, useEffect } from 'react';
```

#### 1.2 添加数据恢复辅助函数
```typescript
// 第30-39行
const loadFromStorage = <T,>(key: string, defaultValue: T): T => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : defaultValue;
  } catch (error) {
    console.error(`恢复 ${key} 失败:`, error);
    return defaultValue;
  }
};
```

#### 1.3 修改状态初始化（从 localStorage 恢复）
```typescript
// 第44-48行：输入状态
const [scriptText, setScriptText] = useState(() => loadFromStorage('storyboard_scriptText', ''));
const [visualStyle, setVisualStyle] = useState(() => loadFromStorage('storyboard_visualStyle', '国漫'));
const [targetMedium, setTargetMedium] = useState(() => loadFromStorage('storyboard_targetMedium', '漫剧'));
const [aspectRatio, setAspectRatio] = useState(() => loadFromStorage('storyboard_aspectRatio', '16:9'));

// 第58-70行：输出数据状态
const [beatBreakdown, setBeatBreakdown] = useState<BeatBreakdown | null>(() =>
  loadFromStorage<BeatBreakdown | null>('storyboard_beatBreakdown', null)
);
const [beatBoardPrompt, setBeatBoardPrompt] = useState<BeatBoardPrompt | null>(() =>
  loadFromStorage<BeatBoardPrompt | null>('storyboard_beatBoardPrompt', null)
);
const [sequenceBoardPrompt, setSequenceBoardPrompt] = useState<SequenceBoardPrompt | null>(() =>
  loadFromStorage<SequenceBoardPrompt | null>('storyboard_sequenceBoardPrompt', null)
);
const [motionPromptResult, setMotionPromptResult] = useState<MotionPromptResult | null>(() =>
  loadFromStorage<MotionPromptResult | null>('storyboard_motionPromptResult', null)
);
```

#### 1.4 添加自动保存 useEffect（第118-183行）
```typescript
// 保存输入状态
useEffect(() => {
  try {
    localStorage.setItem('storyboard_scriptText', JSON.stringify(scriptText));
  } catch (error) {
    console.error('保存 scriptText 失败:', error);
  }
}, [scriptText]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_visualStyle', JSON.stringify(visualStyle));
  } catch (error) {
    console.error('保存 visualStyle 失败:', error);
  }
}, [visualStyle]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_targetMedium', JSON.stringify(targetMedium));
  } catch (error) {
    console.error('保存 targetMedium 失败:', error);
  }
}, [targetMedium]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_aspectRatio', JSON.stringify(aspectRatio));
  } catch (error) {
    console.error('保存 aspectRatio 失败:', error);
  }
}, [aspectRatio]);

// 保存输出数据状态
useEffect(() => {
  try {
    localStorage.setItem('storyboard_beatBreakdown', JSON.stringify(beatBreakdown));
  } catch (error) {
    console.error('保存 beatBreakdown 失败:', error);
  }
}, [beatBreakdown]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_beatBoardPrompt', JSON.stringify(beatBoardPrompt));
  } catch (error) {
    console.error('保存 beatBoardPrompt 失败:', error);
  }
}, [beatBoardPrompt]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_sequenceBoardPrompt', JSON.stringify(sequenceBoardPrompt));
  } catch (error) {
    console.error('保存 sequenceBoardPrompt 失败:', error);
  }
}, [sequenceBoardPrompt]);

useEffect(() => {
  try {
    localStorage.setItem('storyboard_motionPromptResult', JSON.stringify(motionPromptResult));
  } catch (error) {
    console.error('保存 motionPromptResult 失败:', error);
  }
}, [motionPromptResult]);
```

---

### 修改2：Workspace.tsx - 增强导出功能（第1593-1629行）

```typescript
const exportWorkflow = () => {
  // ... 原有代码 ...

  // 🆕 从 localStorage 读取 StoryboardChatWindow 的数据
  const storyboardChatData = {
    scriptText: localStorage.getItem('storyboard_scriptText'),
    visualStyle: localStorage.getItem('storyboard_visualStyle'),
    targetMedium: localStorage.getItem('storyboard_targetMedium'),
    aspectRatio: localStorage.getItem('storyboard_aspectRatio'),
    beatBreakdown: localStorage.getItem('storyboard_beatBreakdown'),
    beatBoardPrompt: localStorage.getItem('storyboard_beatBoardPrompt'),
    sequenceBoardPrompt: localStorage.getItem('storyboard_sequenceBoardPrompt'),
    motionPromptResult: localStorage.getItem('storyboard_motionPromptResult'),
  };

  const exportData = {
    nodes,
    connections,
    materialPanels: materialPanelsArray,
    expandPanels: expandPanelsArray,
    expandPanelConnections,
    storyboardChatData  // 🆕 AI分镜对话窗口的数据
  };

  // ... 原有代码 ...

  console.log('  - AI分镜对话窗口数据:', storyboardChatData.scriptText ? '已保存' : '无');
};
```

---

### 修改3：Workspace.tsx - 增强导入功能（第1671-1720行）

```typescript
const importWorkflow = () => {
  // ... 原有代码 ...

  // 🆕 恢复 StoryboardChatWindow 的数据（如果存在）
  if (data.storyboardChatData) {
    const chatData = data.storyboardChatData;
    let restoredCount = 0;

    if (chatData.scriptText) {
      localStorage.setItem('storyboard_scriptText', chatData.scriptText);
      restoredCount++;
    }
    if (chatData.visualStyle) {
      localStorage.setItem('storyboard_visualStyle', chatData.visualStyle);
      restoredCount++;
    }
    if (chatData.targetMedium) {
      localStorage.setItem('storyboard_targetMedium', chatData.targetMedium);
      restoredCount++;
    }
    if (chatData.aspectRatio) {
      localStorage.setItem('storyboard_aspectRatio', chatData.aspectRatio);
      restoredCount++;
    }
    if (chatData.beatBreakdown) {
      localStorage.setItem('storyboard_beatBreakdown', chatData.beatBreakdown);
      restoredCount++;
    }
    if (chatData.beatBoardPrompt) {
      localStorage.setItem('storyboard_beatBoardPrompt', chatData.beatBoardPrompt);
      restoredCount++;
    }
    if (chatData.sequenceBoardPrompt) {
      localStorage.setItem('storyboard_sequenceBoardPrompt', chatData.sequenceBoardPrompt);
      restoredCount++;
    }
    if (chatData.motionPromptResult) {
      localStorage.setItem('storyboard_motionPromptResult', chatData.motionPromptResult);
      restoredCount++;
    }

    console.log('✅ 已恢复AI分镜对话窗口数据，字段数量:', restoredCount);
  }

  // ... 原有代码 ...

  console.log('  - AI分镜对话窗口数据:', data.storyboardChatData ? '已恢复' : '无');
};
```

---

## 📦 导出的JSON文件结构

### 完整数据结构

```json
{
  "nodes": [...],
  "connections": [...],
  "materialPanels": [...],
  "expandPanels": [...],
  "expandPanelConnections": [...],
  "storyboardChatData": {
    "scriptText": "剧本内容...",
    "visualStyle": "\"国漫\"",
    "targetMedium": "\"漫剧\"",
    "aspectRatio": "\"16:9\"",
    "beatBreakdown": "{...}",
    "beatBoardPrompt": "{...}",
    "sequenceBoardPrompt": "{...}",
    "motionPromptResult": "{...}"
  }
}
```

**注意：**
- localStorage 返回的是字符串，所以导出时是 JSON 字符串的字符串
- 导入时会直接写回 localStorage，StoryboardChatWindow 会自动解析

---

## 📊 数据说明

### 1. scriptText（剧本内容）
**包含的内容：**
- ✅ 用户输入的剧本文本
- ✅ 自动保存，实时更新

### 2. visualStyle（视觉风格）
**包含的内容：**
- ✅ 选择的视觉风格（如：国漫、日漫、韩漫等）
- ✅ 默认值："国漫"

### 3. targetMedium（目标媒介/目标集团）
**包含的内容：**
- ✅ 选择的目标媒介（如：漫剧、短剧等）
- ✅ 默认值："漫剧"

### 4. aspectRatio（画面比例）
**包含的内容：**
- ✅ 选择的画面比例（如：16:9、9:16、1:1）
- ✅ 默认值："16:9"

### 5. beatBreakdown（节拍拆解表）
**包含的内容：**
- ✅ 10个关键节拍（Beat）
- ✅ 9个锚点（Anchor）
- ✅ AI生成的完整拆解表

### 6. beatBoardPrompt（九宫格提示词）
**包含的内容：**
- ✅ 9个场景的完整提示词
- ✅ 视角描述、重点说明
- ✅ 完整的九宫格提示词文本

### 7. sequenceBoardPrompt（四宫格提示词）
**包含的内容：**
- ✅ 用户选择的格子的四宫格提示词
- ✅ 起承转合叙事结构
- ✅ 连贯性检查说明

### 8. motionPromptResult（动态提示词）
**包含的内容：**
- ✅ 九宫格 + 四宫格的动态描述
- ✅ 每个格子的动态提示词（20-80字符）

---

## 🚀 验证方法

### 步骤1：重启前端
```bash
cd "F:\AI生产力\.claude\炫彩智星ai短剧工作站"
# 按 Ctrl+C 停止
npm run dev
```

### 步骤2：创建测试数据
1. 打开浏览器 → http://localhost:5174
2. 打开AI分镜对话窗口（左侧）
3. 输入剧本内容
4. 选择视觉风格、目标集团、画面比例
5. （可选）点击生成，生成AI分镜数据

### 步骤3：导出工作流
```
点击顶部工具栏的【导出】按钮
保存为 test-storyboard-workflow.json
```

### 步骤4：检查导出内容
```bash
# 用文本编辑器打开 test-storyboard-workflow.json
# 验证包含以下字段：
✅ nodes
✅ connections
✅ materialPanels
✅ expandPanels
✅ expandPanelConnections
✅ storyboardChatData（新增）
  ├── scriptText
  ├── visualStyle
  ├── targetMedium
  ├── aspectRatio
  ├── beatBreakdown（如果已生成）
  ├── beatBoardPrompt（如果已生成）
  ├── sequenceBoardPrompt（如果已生成）
  └── motionPromptResult（如果已生成）
```

### 步骤5：测试导入
```
1. 清空 localStorage（可选，用于测试完全恢复）
   - 打开浏览器控制台（F12）
   - 运行：localStorage.clear()
   - 刷新页面（F5）

2. 导入工作流
   - 点击顶部工具栏的【导入】按钮
   - 选择 test-storyboard-workflow.json

3. 验证：
   ✅ 打开AI分镜对话窗口
   ✅ 剧本内容已恢复
   ✅ 视觉风格已恢复
   ✅ 目标集团已恢复
   ✅ 画面比例已恢复
   ✅ 如果有生成的数据，也应该完全恢复
```

### 步骤6：查看控制台日志
```
打开浏览器控制台（F12 → Console）

导出时应该看到：
✅ 工作流已导出，包含：
  - 节点数量: X
  - 连接数量: X
  - 素材库数量: X
  - 分镜展开面板数量: X
  - 展开面板连接数量: X
  - AI分镜对话窗口数据: 已保存 / 无

导入时应该看到：
✅ 已恢复AI分镜对话窗口数据，字段数量: X
✅ 工作流导入成功！
  - 节点数量: X
  - 连接数量: X
  - 素材库数量: X
  - 分镜展开面板数量: X
  - 展开面板连接数量: X
  - AI分镜对话窗口数据: 已恢复
```

---

## 🎉 效果对比

### 修改前
```json
{
  "nodes": [...],
  "connections": [...],
  "materialPanels": [...],
  "expandPanels": [...],
  "expandPanelConnections": [...]
}
```
- ❌ AI分镜对话窗口的数据丢失
- ❌ 导入后需要重新输入剧本
- ❌ 导入后需要重新配置参数
- ❌ 导入后需要重新生成

### 修改后
```json
{
  "nodes": [...],
  "connections": [...],
  "materialPanels": [...],
  "expandPanels": [...],
  "expandPanelConnections": [...],
  "storyboardChatData": {  // ✅ 新增
    "scriptText": "...",
    "visualStyle": "...",
    "targetMedium": "...",
    "aspectRatio": "...",
    "beatBreakdown": "...",
    "beatBoardPrompt": "...",
    "sequenceBoardPrompt": "...",
    "motionPromptResult": "..."
  }
}
```
- ✅ AI分镜对话窗口的所有数据完整保留
- ✅ 导入后剧本内容自动恢复
- ✅ 导入后配置参数自动恢复
- ✅ 导入后生成的数据也完全恢复

---

## 📝 注意事项

### 1. 向后兼容
**旧版本导出的JSON文件仍然可以导入：**
```typescript
// 如果没有 storyboardChatData，会跳过恢复
if (data.storyboardChatData) {
  // 恢复逻辑...
}
```

### 2. 自动保存机制
**每次修改都会立即保存到 localStorage：**
- 输入剧本内容 → 自动保存
- 切换视觉风格 → 自动保存
- 生成AI数据 → 自动保存
- 无需手动操作

### 3. 数据格式
**localStorage 存储的是 JSON 字符串：**
- 导出时直接读取字符串
- 导入时直接写入字符串
- StoryboardChatWindow 会自动解析

### 4. 文件大小
**导出文件可能变大：**
- 如果生成了完整的AI分镜数据，文件会更大
- beatBreakdown、beatBoardPrompt、sequenceBoardPrompt 包含大量文本
- 建议定期清理不需要的旧工作流

---

## 🔧 可选优化

### 优化1：添加清空AI分镜数据按钮
如果需要在不清空画布的情况下清空AI分镜数据：

```typescript
const handleClearStoryboardData = () => {
  if (window.confirm('确定要清空AI分镜对话窗口的所有数据吗？')) {
    localStorage.removeItem('storyboard_scriptText');
    localStorage.removeItem('storyboard_visualStyle');
    localStorage.removeItem('storyboard_targetMedium');
    localStorage.removeItem('storyboard_aspectRatio');
    localStorage.removeItem('storyboard_beatBreakdown');
    localStorage.removeItem('storyboard_beatBoardPrompt');
    localStorage.removeItem('storyboard_sequenceBoardPrompt');
    localStorage.removeItem('storyboard_motionPromptResult');
    window.location.reload(); // 刷新页面
  }
};
```

### 优化2：压缩导出
如果文件太大，可以去除不必要的空格：

```typescript
// 当前：格式化输出（可读性好，但文件大）
const data = JSON.stringify(exportData, null, 2);

// 压缩：紧凑输出（文件小，但可读性差）
const data = JSON.stringify(exportData);
```

---

## 📞 需要帮助？

- 完整部署：`手动部署指南-宝塔面板.md`
- 画布清空：`画布刷新清空-修改说明.md`
- 分镜展开：`导出JSON增强-修改说明.md`
