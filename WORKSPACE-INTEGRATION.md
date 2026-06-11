# Workspace 集成细节重绘节点 - 修改指南
**版本：v3.4.0**
**更新日期：2026-01-18**

本文档说明如何将细节重绘节点集成到 Workspace.tsx 中。

---

## 修改步骤

### 1. 添加导入语句

在 `Workspace.tsx` 文件顶部的导入区域添加：

```typescript
// 在 import { downloadImage } from '../utils/downloadImage'; 之后添加
import { Sparkles } from 'lucide-react'; // 如果还没导入
import { DetailRefineNodeWrapper } from './DetailRefineNodeWrapper';
```

### 2. 在 NODE_TYPES 数组中添加新节点类型

找到 `const NODE_TYPES = [...]` (大约在第 526 行)，在数组末尾添加：

```typescript
const NODE_TYPES = [
  { type: NodeType.SCRIPT, label: '剧本', icon: <FileText size={20} />, color: 'blue' },
  { type: NodeType.CHARACTER, label: '角色', icon: <User size={20} />, color: 'purple' },
  { type: NodeType.SCENE, label: '场景', icon: <MapIcon size={20} />, color: 'green' },
  { type: NodeType.BLEND, label: '溶图', icon: <Layers size={20} />, color: 'orange' },
  { type: NodeType.DIRECTOR, label: '导演', icon: <Camera size={20} />, color: 'red' },
  { type: NodeType.STORYBOARD, label: '分镜', icon: <Grid size={20} />, color: 'indigo' },
  { type: NodeType.IMAGE_EDIT, label: '编辑', icon: <Scissors size={20} />, color: 'pink' },
  { type: NodeType.SUPER_RES, label: '超分', icon: <Maximize size={20} />, color: 'yellow' },
  { type: NodeType.UPLOAD, label: '上传下载', icon: <Upload size={20} />, color: 'cyan' },
  { type: NodeType.VIDEO, label: '视频', icon: <Film size={20} />, color: 'emerald' },
  { type: NodeType.DETAIL_REFINE, label: '细节重绘', icon: <Sparkles size={20} />, color: 'violet' }, // 新增
];
```

### 3. 在 getInitialContent 函数中添加初始内容

找到 `const getInitialContent = (type: NodeType, overrides: any = {}) => {...}` (大约在第 539 行)，在 switch 语句中添加：

```typescript
const getInitialContent = (type: NodeType, overrides: any = {}) => {
  const base = { engine: EngineType.KEGE_AI };
  switch (type) {
    case NodeType.SCRIPT: return { ...base, text: '', parsed: false };
    case NodeType.CHARACTER: return { ...base, name: '', appearance: '', clothing: '', personality: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
    case NodeType.SCENE: return { ...base, name: '', type: '', atmosphere: '', elements: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
    case NodeType.BLEND: return { ...base, characters: [], scene: null, image: null, prompt: '' };
    case NodeType.DIRECTOR: return { ...base, angle: '平视', shot: '中景', light: '自然光', composition: '三分法', image: null };
    case NodeType.STORYBOARD: return { ...base, image: null, storyboard: null };
    case NodeType.VIDEO: return { ...base, inputs: [], videos: [] };

    // 新增：细节重绘节点初始内容
    case NodeType.DETAIL_REFINE: return {
      ...base,
      inputImage: null,    // 输入图片（来自上游节点）
      outputImage: null,   // 输出图片（渲染结果）
      intensity: 'medium', // 修复强度：light/medium/heavy
      taskId: null,        // 云端任务ID
      taskStatus: null,    // 任务状态
      ...overrides
    };

    default: return base;
  }
};
```

### 4. 在 NodeCard 中添加细节重绘节点的渲染

找到 `NodeCard` 组件的渲染位置（通常在返回的 JSX 中），或者在 `NodeCard.tsx` 文件中添加对 `DETAIL_REFINE` 类型的处理。

如果 `NodeCard` 使用 switch 或 if-else 来渲染不同类型的节点，添加：

```typescript
// 在 NodeCard.tsx 或渲染节点的地方
case NodeType.DETAIL_REFINE:
  return (
    <DetailRefineNodeWrapper
      node={node}
      onUpdateContent={(content) => updateNodeContent(node.id, content)}
      onStatusChange={(status) => updateNodeStatus(node.id, status)}
    />
  );
```

### 5. 处理连接逻辑（自动传递输入图片）

在 Workspace 的连接处理代码中（通常在 `handleConnectionComplete` 或类似函数），添加对细节重绘节点的输入处理：

```typescript
// 在连接建立时，自动传递图片到细节重绘节点
const handleConnectionComplete = (sourceId: string, targetId: string) => {
  // ... 现有代码 ...

  const targetNode = nodes.find(n => n.id === targetId);
  const sourceNode = nodes.find(n => n.id === sourceId);

  // 如果目标是细节重绘节点
  if (targetNode && targetNode.type === NodeType.DETAIL_REFINE) {
    // 从源节点获取图片
    const sourceImage = sourceNode?.content.image ||
                        sourceNode?.content.outputImage ||
                        null;

    if (sourceImage) {
      // 更新细节重绘节点的输入图片
      updateNodeContent(targetId, {
        ...targetNode.content,
        inputImage: sourceImage,
      });
    }
  }

  // ... 现有代码 ...
};
```

### 6. 在右键菜单中添加细节重绘选项

如果有右键菜单创建节点的功能，确保 `NODE_TYPES` 数组中的新节点类型会自动出现在菜单中。

---

## 完整示例：最小集成代码

如果你想快速测试，可以在 `Workspace.tsx` 的任意位置添加一个测试按钮：

```typescript
// 在工具栏区域添加测试按钮
<button
  onClick={() => {
    const pos = { x: 100, y: 100 };
    addNode(NodeType.DETAIL_REFINE, pos);
  }}
  className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white rounded-lg"
>
  ✨ 添加细节重绘节点
</button>
```

---

## 测试验证

完成集成后，测试流程：

1. **添加节点**
   - 在画布上创建一个细节重绘节点
   - 应该看到节点 UI 正常显示

2. **连接输入**
   - 创建一个图片生成节点（如分镜节点）
   - 连接到细节重绘节点
   - 细节重绘节点应显示"已连接"

3. **开始处理**
   - 选择修复强度（轻度/中度/重度）
   - 点击"开始修复"
   - 应该看到状态变化：queued → running → uploading → succeeded

4. **查看结果**
   - 处理完成后，节点内显示输出图片
   - 可以将输出连接到下游节点

---

## 常见问题

### Q1: 节点不显示怎么办？

检查：
- `NodeType.DETAIL_REFINE` 是否已添加到 `types.ts`
- `DetailRefineNodeWrapper.tsx` 文件是否存在
- 导入语句是否正确

### Q2: 输入图片不自动传递？

检查：
- 连接处理逻辑中是否添加了细节重绘节点的处理
- `updateNodeContent` 是否被正确调用
- 源节点的 `content.image` 字段是否有值

### Q3: 后端连接失败？

检查：
- 后端服务是否已启动（`npm run dev:render`）
- `.env` 文件配置是否正确
- 浏览器控制台是否有 CORS 错误

---

## 下一步

集成完成后，你可以：

1. 自定义节点 UI 样式
2. 添加更多修复选项（如分辨率、采样步数等）
3. 实现批量处理功能
4. 添加任务历史记录面板

---

## 技术支持

如有问题，请查看：
- `DetailRefineNode.tsx` - 节点 UI 组件
- `DetailRefineNodeWrapper.tsx` - Workspace 适配器
- `DEPLOY-GUIDE.md` - 部署指南
