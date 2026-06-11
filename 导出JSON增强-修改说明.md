# 导出JSON文件功能增强 - 修改说明

## ✅ 修改内容

### 修改文件：`components/Workspace.tsx`

---

## 🎯 功能目标

**导出JSON文件时，保留以下完整内容：**
1. ✅ AI分镜生成的内容（节点数据）
2. ✅ 分镜展开的内容（expandPanels）
3. ✅ 视频生成素材库的内容（materialPanels）

---

## 🔧 修改详情

### 修改1：增强导出功能（第1580-1615行）

**修改前：**
```typescript
const exportData = {
  nodes,
  connections,
  materialPanels: materialPanelsArray  // 只导出素材库
};
```

**修改后：**
```typescript
const exportData = {
  nodes,  // ✅ 包含所有节点数据（含AI分镜生成的内容）
  connections,  // ✅ 节点间的连接
  materialPanels: materialPanelsArray,  // ✅ 视频生成素材库
  expandPanels: expandPanelsArray,  // ✅ 分镜展开面板（新增）
  expandPanelConnections  // ✅ 展开面板的连接关系（新增）
};

// 添加导出统计日志
console.log('✅ 工作流已导出，包含：');
console.log('  - 节点数量:', nodes.length);
console.log('  - 连接数量:', connections.length);
console.log('  - 素材库数量:', materialPanelsArray.length);
console.log('  - 分镜展开面板数量:', expandPanelsArray.length);
console.log('  - 展开面板连接数量:', expandPanelConnections.length);
```

---

### 修改2：增强导入功能（第1617-1676行）

**修改前：**
```typescript
// 只恢复素材库
if (data.materialPanels && Array.isArray(data.materialPanels)) {
  const restoredMaterialPanels = new Map(...);
  setMaterialPanels(restoredMaterialPanels);
}
alert('工作流导入成功');
```

**修改后：**
```typescript
// 恢复素材库
if (data.materialPanels && Array.isArray(data.materialPanels)) {
  const restoredMaterialPanels = new Map(...);
  setMaterialPanels(restoredMaterialPanels);
  console.log('✅ 已恢复素材库数据，数量:', restoredMaterialPanels.size);
}

// 恢复分镜展开面板（新增）
if (data.expandPanels && Array.isArray(data.expandPanels)) {
  const restoredExpandPanels = new Map(...);
  setExpandPanels(restoredExpandPanels);
  console.log('✅ 已恢复分镜展开面板数据，数量:', restoredExpandPanels.size);
}

// 恢复展开面板连接关系（新增）
if (data.expandPanelConnections && Array.isArray(data.expandPanelConnections)) {
  setExpandPanelConnections(data.expandPanelConnections);
  console.log('✅ 已恢复展开面板连接关系，数量:', data.expandPanelConnections.length);
}

// 添加导入统计日志
console.log('✅ 工作流导入成功！');
console.log('  - 节点数量:', data.nodes.length);
console.log('  - 连接数量:', data.connections.length);
console.log('  - 素材库数量:', data.materialPanels?.length || 0);
console.log('  - 分镜展开面板数量:', data.expandPanels?.length || 0);
console.log('  - 展开面板连接数量:', data.expandPanelConnections?.length || 0);

alert('工作流导入成功！所有数据已恢复。');
```

---

## 📦 导出的JSON文件结构

### 完整数据结构

```json
{
  "nodes": [
    {
      "id": "node_1737696000000_abc123",
      "type": "STORYBOARD",
      "position": { "x": 100, "y": 100 },
      "content": {
        "prompt": "生成9宫格分镜...",
        "imageUrl": "https://...",
        "beatBreakdown": { ... },  // ✅ AI分镜生成的内容
        "beatBoardPrompt": { ... },  // ✅ Beat Board数据
        "sequenceBoardPrompt": { ... },  // ✅ Sequence Board数据
        "motionPrompts": { ... }  // ✅ 动态提示词
      },
      "status": "completed"
    }
  ],
  "connections": [
    {
      "id": "conn_1737696000000_xyz789",
      "sourceId": "node_abc123",
      "targetId": "node_def456"
    }
  ],
  "materialPanels": [
    {
      "key": "video_node_id",
      "value": {
        "id": "material_panel_1",
        "videoNodeId": "video_node_id",
        "position": { "x": 500, "y": 200 },
        "materials": [
          {
            "id": "material_1",
            "url": "https://...",
            "selected": true,
            "order": 1
          }
        ]
      }
    }
  ],
  "expandPanels": [
    {
      "key": "expand_panel_1",
      "value": {
        "id": "expand_panel_1",
        "sourceNodeId": "storyboard_node_id",
        "sourceGridIndex": 3,
        "gridCount": 4,
        "imageUrl": "https://...",
        "prompt": "展开第3格的分镜...",
        "position": { "x": 800, "y": 300 },
        "size": { "width": 600, "height": 700 },
        "createdAt": 1737696000000
      }
    }
  ],
  "expandPanelConnections": [
    {
      "sourceNodeId": "storyboard_node_id",
      "targetPanelId": "expand_panel_1"
    }
  ]
}
```

---

## 📊 数据说明

### 1. nodes（节点数据）

**包含的内容：**
- ✅ 所有节点的完整信息
- ✅ AI分镜生成的内容（在 `content` 字段中）
- ✅ 节点的位置、大小、状态等

**AI分镜数据位置：**
```typescript
node.content = {
  beatBreakdown,        // 节拍拆解表
  beatBoardPrompt,      // Beat Board九宫格提示词
  sequenceBoardPrompt,  // Sequence Board四宫格提示词
  motionPrompts,        // 动态提示词
  // ... 其他数据
}
```

---

### 2. expandPanels（分镜展开面板）

**包含的内容：**
- ✅ 所有分镜展开面板的数据
- ✅ 展开后的宫格图片URL
- ✅ 展开使用的提示词
- ✅ 面板的位置和尺寸

**数据结构：**
```typescript
interface StoryboardExpandPanel {
  id: string;
  sourceNodeId: string;       // 来源节点ID
  sourceGridIndex: number;    // 被点击的格子索引（1-9）
  gridCount: 4 | 9;           // 新生成的宫格数量
  imageUrl: string;           // 新生成的宫格图URL
  prompt: string;             // 使用的提示词
  position: { x: number; y: number };
  size: { width: number; height: number };
  createdAt: number;          // 创建时间戳
}
```

---

### 3. expandPanelConnections（展开面板连接）

**包含的内容：**
- ✅ 节点到展开面板的连接关系
- ✅ 用于在画布上绘制连接线

**数据结构：**
```typescript
interface ExpandPanelConnection {
  sourceNodeId: string;   // 来源节点ID
  targetPanelId: string;  // 目标面板ID
}
```

---

### 4. materialPanels（视频生成素材库）

**包含的内容：**
- ✅ 所有视频节点的素材库数据
- ✅ 素材的URL、选中状态、排序

**数据结构：**
```typescript
interface MaterialPanelData {
  id: string;
  videoNodeId: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  materials: MaterialItem[];
}

interface MaterialItem {
  id: string;
  url: string;
  selected: boolean;
  order: number;
}
```

---

## ✅ 验证方法

### 步骤1：重启前端
```bash
cd "F:\AI生产力\.claude\炫彩智星ai短剧工作站"
# 按 Ctrl+C 停止
npm run dev
```

### 步骤2：创建测试工作流
1. 添加"AI分镜生成"节点
2. 生成分镜（9宫格）
3. 点击某个格子展开（4宫格）
4. 添加"视频生成"节点
5. 打开素材库，添加几个素材

### 步骤3：导出工作流
```
点击顶部工具栏的【导出】按钮
保存为 test-workflow.json
```

### 步骤4：检查导出内容
```bash
# 用文本编辑器打开 test-workflow.json
# 验证包含以下字段：
✅ nodes（包含AI分镜数据）
✅ connections
✅ materialPanels（素材库）
✅ expandPanels（分镜展开面板）
✅ expandPanelConnections（展开面板连接）
```

### 步骤5：测试导入
```
1. 清空画布（或刷新页面）
2. 点击顶部工具栏的【导入】按钮
3. 选择 test-workflow.json
4. 验证：
   ✅ 所有节点已恢复
   ✅ 分镜展开面板已显示
   ✅ 素材库数据已恢复
   ✅ 连接线已绘制
```

### 步骤6：查看控制台日志
```
打开浏览器控制台（F12 → Console）

导出时应该看到：
✅ 工作流已导出，包含：
  - 节点数量: 2
  - 连接数量: 1
  - 素材库数量: 1
  - 分镜展开面板数量: 1
  - 展开面板连接数量: 1

导入时应该看到：
✅ 已恢复素材库数据，数量: 1
✅ 已恢复分镜展开面板数据，数量: 1
✅ 已恢复展开面板连接关系，数量: 1
✅ 工作流导入成功！
  - 节点数量: 2
  - 连接数量: 1
  - 素材库数量: 1
  - 分镜展开面板数量: 1
  - 展开面板连接数量: 1
```

---

## 🎉 效果对比

### 修改前
```json
{
  "nodes": [...],
  "connections": [...],
  "materialPanels": [...]  // 只有素材库
}
```
- ❌ 分镜展开面板丢失
- ❌ 展开面板连接丢失
- ❌ 导入后需要重新展开

### 修改后
```json
{
  "nodes": [...],
  "connections": [...],
  "materialPanels": [...],
  "expandPanels": [...],  // ✅ 分镜展开面板完整保留
  "expandPanelConnections": [...]  // ✅ 连接关系完整保留
}
```
- ✅ 所有数据完整保留
- ✅ 导入后完全恢复原状
- ✅ 包含控制台日志统计

---

## 📝 注意事项

### 1. 向后兼容

**旧版本导出的JSON文件仍然可以导入：**
```typescript
// 如果没有 expandPanels，会跳过恢复
if (data.expandPanels && Array.isArray(data.expandPanels)) {
  // 恢复逻辑...
}
```

### 2. 文件大小

**导出文件可能变大：**
- 分镜展开面板包含图片URL
- 如果有多个展开面板，文件会更大
- 建议定期清理不需要的展开面板

### 3. 数据完整性

**确保数据完整：**
- nodes 中的 content 字段包含所有AI生成的数据
- expandPanels 包含所有展开面板
- materialPanels 包含所有素材库
- connections 和 expandPanelConnections 保持连接关系

---

## 🔧 可选优化

### 优化1：添加版本号

如果需要追踪导出文件的版本：

```typescript
const exportData = {
  version: '1.0.0',  // 添加版本号
  exportedAt: new Date().toISOString(),  // 导出时间
  nodes,
  connections,
  materialPanels: materialPanelsArray,
  expandPanels: expandPanelsArray,
  expandPanelConnections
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
- 防封禁：`防封禁完整方案.md`
