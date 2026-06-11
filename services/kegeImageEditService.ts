export type KegeBlendRequest = {
  /** URL / base64 Data URL 混合数组，后端自动识别 */
  inputs: string[];
  prompt: string;
  /** 以下参数可选，后端有默认值 */
  size?: "1024x1024" | "1536x1024" | "1024x1536" | "auto" | string;
  quality?: "low" | "medium" | "high" | "auto" | string;
  format?: "jpeg" | "png" | "webp" | string;
};

export type KegeBlendResult = {
  success: boolean;
  provider?: string;
  model?: string;
  imageCount?: number;
  /** COS URL（推荐用于工作流数据存储） */
  cosUrl?: string;
  /** COS 上传失败标记（此时使用 outputDataUrl 仅用于即时预览） */
  cosUploadFailed?: boolean;
  /** 临时 Data URL（仅供前端即时预览，不保存） */
  outputDataUrl?: string;
  data?: any;
  error?: string;
  detail?: any;
  elapsedMs?: number;
  status?: number;
  code?: string;
  retryable?: boolean;
};

/**
 * 调用 GPT Image 2 溶图
 * model 固定为 gpt-image-2，n 固定为 1（后端强制）
 * base64 输入最多 10 张（后端限制）
 */
export async function callKegeBlend(options: KegeBlendRequest): Promise<KegeBlendResult> {
  const { inputs, prompt, size = "1024x1024", quality = "low", format = "jpeg" } = options;

  if (!prompt || !prompt.trim()) throw new Error("请输入溶图提示词");
  if (!inputs || inputs.length === 0) throw new Error("请至少提供 1 个输入");
  if (inputs.length > 16) throw new Error("最多只能传 16 个输入");

  const response = await fetch("/api/kege/blend", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inputs, prompt, size, quality, format }),
  });

  const json: KegeBlendResult = await response.json();

  if (!response.ok || !json.success) {
    const err = new Error(json.error || JSON.stringify(json.detail || json)) as Error & {
      status?: number; code?: string; retryable?: boolean;
    };
    err.status = json.status;
    err.code = json.code;
    err.retryable = json.retryable;
    throw err;
  }

  return json;
}

/**
 * 获取最佳图片地址：优先 cosUrl，其次 outputDataUrl
 * ⚠️ 只有 cosUrl 才应该被保存到工作流数据中
 */
export function getBlendResultImage(result: KegeBlendResult): string | null {
  return result.cosUrl || result.outputDataUrl || null;
}

export function formatElapsedMs(ms: number): string {
  if (!ms || ms <= 0) return "未知";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
