# 外部API架构设计文档

## 架构概览

本项目采用**统一API调用层**架构，通过`AIEngineRouter`实现对多个AI引擎的无缝切换和调用。

```
┌──────────────────┐
│   NodeCard.tsx   │  (UI层 - 用户选择模型)
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ geminiService.ts │  (服务层 - 生成函数)
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ AIEngineRouter   │  (路由层 - 模型路由)
└────────┬─────────┘
         │
         ├────────────────┬────────────────┬──────────────┐
         ▼                ▼                ▼              ▼
┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐
│  KegeAI    │  │  Volcano   │  │  MiniMax   │  │   Pollo    │
│  Engine    │  │  Engine    │  │  Engine    │  │  Engine    │
└────────────┘  └────────────┘  └────────────┘  └────────────┘
```

## 核心组件

### 1. AIEngineRouter (统一路由器)

**文件**: `services/aiEngineRouter.ts`

**职责**:
- 根据模型名称选择合适的引擎
- 提供统一的图片和视频生成接口
- 管理所有引擎实例
- 健康检查和故障处理

**核心方法**:
```typescript
generateImage(modelName: ModelName, params: ImageGenerationParams): Promise<string | null>
generateVideo(modelName: ModelName, params: VideoGenerationParams): Promise<string | null>
checkEngineHealth(engineName: EngineName): Promise<boolean>
```

### 2. AIEngineInterface (引擎接口)

**文件**: `services/aiEngineInterface.ts`

**定义**:
```typescript
interface AIEngineInterface {
  generateImage(params: ImageGenerationParams, model: string): Promise<string | null>;
  generateVideo(params: VideoGenerationParams, model: string): Promise<string | null>;
  healthCheck(): Promise<boolean>;
}
```

### 3. 具体引擎实现

#### KegeAI Engine
- **文件**: `services/engines/kegeaiEngine.ts`
- **支持模型**:
  - 图片: `gemini-3-pro-image-preview`, `gpt-4o-image-vip`
  - 视频: `veo-3.1-fast-generate-preview`, `veo3.1-components`
- **特点**: 聚合多种模型，选择丰富

#### Volcano Engine
- **文件**: `services/engines/volcanoEngine.ts`
- **支持模型**:
  - 图片: `doubao-seedream-5-0-260128` (炫彩溶图模型 5.0-lite)
  - 视频: `doubao-seedance-1-0-pro-fast-251015`
- **特点**: 字节跳动，中文支持好

#### MiniMax Engine
- **文件**: `services/engines/minimaxEngine.ts`
- **支持模型**:
  - 视频: `MiniMax-Hailuo-02` (海螺视频)
- **特点**: 专注视频生成，适合打斗场景

#### Pollo Engine
- **文件**: `services/engines/polloEngine.ts`
- **支持模型**:
  - 视频: `pollo-sora-2`, `pollo-veo-3.1`
- **特点**: 聚合平台，支持多模型

## 数据流

### 图片生成流程

1. **用户操作**: 在NodeCard中选择模型（如`gemini-3-pro-image-preview`）
2. **服务调用**: `generateImage(prompt, aspectRatio, model)`
3. **路由解析**: `AIEngineRouter` 解析模型名称，选择`KegeAI` 引擎
4. **API调用**: `KegeAIEngine.generateImage()` 调用实际API
5. **结果返回**: Base64图片数据返回到NodeCard显示

### 视频生成流程

1. **用户操作**: 在VIDEO节点选择模型（如`veo-3.1-fast-generate-preview`）
2. **服务调用**: `generateVideo(imageUrl, prompt, aspectRatio, model)`
3. **路由解析**: `AIEngineRouter` 选择`KegeAI` 引擎
4. **API调用**: `KegeAIEngine.generateVideo()` 创建任务并轮询
5. **结果返回**: 视频URL返回到NodeCard播放

## 模型映射表

| 模型名称 | 引擎 | 类型 | 实际模型ID |
|---------|------|------|-----------|
| gemini-3-pro-image-preview | KegeAI | image | gemini-3-pro-image-preview |
| gpt-4o-image-vip | KegeAI | image | gpt-4o-image-vip |
| doubao-seedream-5-0-260128 | Volcano | image | doubao-seedream-5-0-260128 |
| veo-3.1-fast-generate-preview | KegeAI | video | veo-3.1-fast-generate-preview |
| veo3.1-components | KegeAI | video | veo3.1-components |
| doubao-seedance-1-0-pro-fast-251015 | Volcano | video | doubao-seedance-1-0-pro-fast-251015 |
| MiniMax-Hailuo-02 | MiniMax | video | hailuo-video-01 |
| pollo-sora-2 | Pollo | video | sora-v2 |
| pollo-veo-3.1 | Pollo | video | veo-3.1 |

## API配置

**文件**: `services/apiConfig.ts`

**环境变量**:
```
KEGE_AI_API_KEY     - KegeAI API密钥
VOLCANO_API_KEY     - Volcano API密钥
MINIMAX_API_KEY     - MiniMax API密钥
POLLO_API_KEY       - Pollo API密钥
API_KEY             - Google Gemini API密钥（用于提示词生成）
```

**配置示例**:
```typescript
export const KEGE_AI_CONFIG: APIConfig = {
  baseURL: 'https://api.kegeai.top/v1',
  apiKey: process.env.KEGE_AI_API_KEY,
  timeout: 120000
};
```

## 错误处理

### 引擎级错误处理
- API调用失败自动重试（由各引擎内部处理）
- 超时控制（图片2分钟，视频5-10分钟）
- 返回null表示失败，UI显示错误提示

### 路由级错误处理
- 未知模型：记录日志，返回null
- 引擎未初始化：记录日志，返回null
- 类型不匹配：记录日志，返回null

## 扩展指南

### 添加新引擎

1. 在`services/engines/`创建新引擎文件（如`newEngine.ts`）
2. 实现`AIEngineInterface`接口
3. 在`apiConfig.ts`添加配置
4. 在`aiEngineRouter.ts`注册引擎
5. 在`constants.tsx`添加模型列表

### 添加新模型

1. 在`apiConfig.ts`的`MODEL_MAPPING`添加映射
2. 在`constants.tsx`的`IMAGE_MODELS`或`VIDEO_MODELS`添加UI选项
3. 确保对应引擎支持该模型

## 性能优化

- **异步并发**: 批量操作时并发调用API
- **连接池**: 复用HTTP连接（由Fetch API自动处理）
- **缓存**: 轮询状态查询间隔5秒，避免过度请求
- **超时控制**: 防止长时间阻塞

## 安全性

- **API密钥管理**: 使用环境变量，不提交到代码库
- **请求验证**: 所有API调用需要Bearer Token认证
- **错误信息**: 避免泄露敏感信息到前端

## 测试建议

1. **单元测试**: 测试每个引擎的核心方法
2. **集成测试**: 测试路由器的模型选择逻辑
3. **端到端测试**: 测试完整工作流
4. **健康检查**: 定期检查所有引擎可用性

## 监控指标

- API调用成功率
- 平均响应时间
- 错误类型分布
- 各引擎使用频率
- 点数消耗统计
