import express, { Request, Response } from "express";
import multer from "multer";
import axios, { AxiosError } from "axios";
import FormData from "form-data";
import { checkUrlSSRF } from "../utils/ssrfCheck";
import { cosService } from "../services/cosService";
import { ALLOWED_MIME_TYPES, MAX_IMAGE_BYTES } from "../constants/imageLimits";

const router = express.Router();

// ========== 令牌池管理 ==========
const TOKEN_POOL_PATH =
  process.env.TOKEN_POOL_PATH || "/www/wwwroot/dazzling-star/server/tokenConfig.cjs";

// 令牌冷却时间：KegeAI 单个 Key 至少间隔 3 秒
const TOKEN_COOLDOWN_MS = 3000;

let kegeTokens: string[] = [];
let tokenPoolLoaded = false;
let tokenLoadError: string | null = null;

// 每个令牌的使用记录
type TokenUsageRecord = {
  token: string;
  lastUsedAt: number;
  useCount: number;
};

let tokenUsageRecords: TokenUsageRecord[] = [];

function loadTokenPool(): void {
  try {
    const tokenConfig = require(TOKEN_POOL_PATH);
    kegeTokens = tokenConfig?.kegeai || [];
    if (kegeTokens.length === 0) {
      tokenLoadError = "tokenConfig.cjs 中 kegeai 令牌数组为空";
      console.warn("[kege blend] tokenLoadError:", tokenLoadError);
      tokenPoolLoaded = false;
    } else {
      tokenLoadError = null;
      tokenPoolLoaded = true;
      console.log(`[kege blend] 已加载 ${kegeTokens.length} 个 KegeAI 令牌 (路径: ${TOKEN_POOL_PATH})`);
      // 初始化使用记录
      tokenUsageRecords = kegeTokens.map(token => ({
        token,
        lastUsedAt: 0,
        useCount: 0,
      }));
    }
  } catch (e: any) {
    tokenLoadError = "token pool load failed";
    console.error("[kege blend] 加载 tokenConfig.cjs 失败 (路径:", TOKEN_POOL_PATH, "):", (e as Error).message);
    kegeTokens = [];
    tokenPoolLoaded = false;
  }
}

loadTokenPool();

function maskToken(token: string): string {
  if (token.length <= 12) return token;
  return token.slice(0, 6) + '...' + token.slice(-6);
}

/**
 * 智能选择令牌：优先选择冷却时间最长的令牌
 * 避免同一个 Key 被快速重复使用导致 KegeAI 限流（429）
 */
function getNextKegeApiKey(): string {
  if (tokenLoadError || tokenUsageRecords.length === 0) {
    throw new Error(`KegeAI 令牌池不可用: ${tokenLoadError || "令牌数组为空"}`);
  }

  const now = Date.now();

  // 找出所有已冷却的令牌（距上次使用 >= 3秒）
  const available = tokenUsageRecords.filter(record => {
    const timeSinceLastUse = now - record.lastUsedAt;
    return timeSinceLastUse >= TOKEN_COOLDOWN_MS;
  });

  if (available.length === 0) {
    // 所有令牌都在冷却期，选择冷却时间最长的（即最早使用的）
    const oldest = tokenUsageRecords.reduce((oldest, current) =>
      current.lastUsedAt < oldest.lastUsedAt ? current : oldest
    );
    oldest.lastUsedAt = now;
    oldest.useCount += 1;
    console.log(`[kege blend token] 所有令牌冷却中，选择最早使用的令牌 (${maskToken(oldest.token)})`);
    return oldest.token;
  }

  // 从已冷却的令牌中选择使用次数最少的
  const selected = available.reduce((least, current) =>
    current.useCount < least.useCount ? current : least
  );
  selected.lastUsedAt = now;
  selected.useCount += 1;
  console.log(`[kege blend token] 选择令牌 (${maskToken(selected.token)}), 使用次数: ${selected.useCount}, 冷却时间: ${now - selected.lastUsedAt}ms`);
  return selected.token;
}

// ========== Multer 配置 ==========
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 16,
    fileSize: MAX_IMAGE_BYTES,
  },
});

// ========== 参数常量 ==========
const ALLOWED_SIZES = ["1024x1024", "1024x1536", "1536x1024", "auto"];
const ALLOWED_QUALITIES = ["low", "medium", "high", "auto"];
const ALLOWED_FORMATS = ["jpeg", "png", "webp"];

const KEGE_IMAGE_EDIT_URL =
  process.env.KEGE_IMAGE_EDIT_URL || "https://api.kegeai.top/v1/images/edits";

// ========== 校验工具 ==========

function normalizeMime(mime: string): string {
  let normalized = mime.split(";")[0].trim().toLowerCase();
  if (normalized === "image/jpg") {
    normalized = "image/jpeg";
  }
  return normalized;
}

function validateBlendParams(params: Record<string, any>): string | null {
  const { size, quality, format } = params;
  if (size && !ALLOWED_SIZES.includes(size)) {
    return `无效的 size: ${size}，允许值: ${ALLOWED_SIZES.join(", ")}`;
  }
  if (quality && !ALLOWED_QUALITIES.includes(quality)) {
    return `无效的 quality: ${quality}，允许值: ${ALLOWED_QUALITIES.join(", ")}`;
  }
  if (format && !ALLOWED_FORMATS.includes(format)) {
    return `无效的 format: ${format}，允许值: ${ALLOWED_FORMATS.join(", ")}`;
  }
  return null;
}

function validateImageBuffer(buffer: Buffer, mimetype?: string): string | null {
  if (buffer.length > MAX_IMAGE_BYTES) {
    return `图片大小 ${(buffer.length / 1024 / 1024).toFixed(1)}MB 超过限制 ${MAX_IMAGE_BYTES / 1024 / 1024}MB`;
  }
  if (mimetype) {
    const normalized = normalizeMime(mimetype);
    if (!ALLOWED_MIME_TYPES.includes(normalized)) {
      return `不支持的图片格式: ${normalized}，允许: ${ALLOWED_MIME_TYPES.join(", ")}`;
    }
  }
  return null;
}

function isDataUrl(str: string): boolean {
  return /^data:image\/(jpe?g|png|webp);base64,/.test(str);
}

function isHttpUrl(str: string): boolean {
  return /^https?:\/\//i.test(str);
}

const BASE64_REGEX = /^[A-Za-z0-9+/]*={0,2}$/;

function normalizeBase64(b64: string): string {
  return b64.replace(/\s+/g, "");
}

function validateBase64Content(b64: string): string | null {
  const compact = normalizeBase64(b64);

  if (compact.length === 0) {
    return "base64 内容为空";
  }

  if (compact.length < 4) {
    return "base64 内容过短";
  }

  if (compact.length % 4 !== 0) {
    return "base64 长度不合法";
  }

  if (!BASE64_REGEX.test(compact)) {
    return "base64 包含非法字符";
  }

  return null;
}

// ========== 过滤错误响应中的 b64_json ==========
function filterLargeFields(obj: any): any {
  if (!obj || typeof obj !== "object") return obj;
  const filtered = { ...obj };
  if (Array.isArray(filtered.data)) {
    filtered.data = filtered.data.map((item: any) => {
      if (item && typeof item === "object" && item.b64_json) {
        const copy = { ...item };
        copy.b64_json = "[filtered: base64 data omitted]";
        return copy;
      }
      return item;
    });
  }
  if (filtered.detail && typeof filtered.detail === "object") {
    filtered.detail = filterLargeFields(filtered.detail);
  }
  return filtered;
}

// ========== 统一响应结构 ==========
interface KegeBlendResponse {
  success: boolean;
  provider: string;
  model: string;
  imageCount: number;
  cosUrl?: string;
  cosUploadFailed?: boolean;
  outputDataUrl?: string;
  data?: any;
  error?: string;
  detail?: any;
  elapsedMs?: number;
}

// ========== KegeAI 错误分类 ==========
interface KegeApiError {
  status: number;
  code?: string;
  message: string;
  userMessage: string;
  retryable: boolean;
}

function classifyKegeApiError(error: AxiosError | any): KegeApiError {
  const status = error?.response?.status;
  const detail = error?.response?.data;

  switch (status) {
    case 401:
      return {
        status: 401,
        message: "KegeAI 认证失败",
        userMessage: "API 密钥无效或已过期，请联系管理员",
        retryable: false,
      };
    case 402:
      return {
        status: 402,
        message: "KegeAI 账户余额不足",
        userMessage: "API 账户余额不足，请联系管理员充值",
        retryable: false,
      };
    case 429:
      return {
        status: 429,
        message: "KegeAI 请求过于频繁",
        userMessage: "请求过于频繁，请稍后重试",
        retryable: true,
      };
    case 500:
    case 502:
    case 503:
    case 504:
      return {
        status,
        message: `KegeAI 服务异常 (${status})`,
        userMessage: "AI 服务暂时不可用，请稍后重试",
        retryable: true,
      };
    default:
      return {
        status: status || 0,
        code: detail?.error?.code,
        message: detail?.error?.message || error?.message || "KegeAI 请求失败",
        userMessage: detail?.error?.message || `图片处理失败 (${status || "未知错误"})`,
        retryable: status && status >= 500,
      };
  }
}

// ========== 图片下载与解析 ==========

interface DownloadedImage {
  buffer: Buffer;
  contentType: string;
  ext: string;
}

async function downloadImageFromUrl(url: string): Promise<DownloadedImage> {
  await checkUrlSSRF(url);

  const imageResp = await axios.get(url, {
    responseType: "arraybuffer",
    timeout: 15000,
    maxContentLength: MAX_IMAGE_BYTES,
    maxRedirects: 0,
    validateStatus: (status) => status === 200,
  });

  let contentType = imageResp.headers["content-type"] || "image/jpeg";
  contentType = normalizeMime(contentType);

  if (!ALLOWED_MIME_TYPES.includes(contentType)) {
    throw new Error(`不支持的图片格式: ${contentType}`);
  }

  if (Buffer.byteLength(imageResp.data) > MAX_IMAGE_BYTES) {
    throw new Error(`图片大小超过限制 (${MAX_IMAGE_BYTES / 1024 / 1024}MB)`);
  }

  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  return { buffer: Buffer.from(imageResp.data), contentType, ext };
}

function parseDataUrl(dataUrl: string): DownloadedImage {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error("不是有效的 base64 Data URL 格式");
  }

  let contentType = match[1];
  contentType = normalizeMime(contentType);

  if (!ALLOWED_MIME_TYPES.includes(contentType)) {
    throw new Error(`不支持的图片格式: ${contentType}`);
  }

  const base64Data = normalizeBase64(match[2]);
  const b64Error = validateBase64Content(base64Data);
  if (b64Error) {
    throw new Error(`base64 校验失败: ${b64Error}`);
  }

  const buffer = Buffer.from(base64Data, "base64");

  if (buffer.length === 0) {
    throw new Error("base64 解码失败，图片内容为空");
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`图片大小 ${(buffer.length / 1024 / 1024).toFixed(1)}MB 超过限制`);
  }

  const ext = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  return { buffer, contentType, ext };
}

async function resolveInputs(inputs: string[]): Promise<DownloadedImage[]> {
  const urlInputs: string[] = [];
  const results: DownloadedImage[] = new Array(inputs.length);

  let base64Count = 0;
  for (let i = 0; i < inputs.length; i++) {
    const input = inputs[i];
    if (isDataUrl(input)) {
      base64Count++;
      if (base64Count > 10) {
        throw new Error("base64 输入最多 10 张，超出请使用 URL 方式");
      }
      results[i] = parseDataUrl(input);
    } else if (isHttpUrl(input)) {
      urlInputs.push(input);
    } else {
      throw new Error(`第 ${i + 1} 个输入不是有效的 URL 或 base64 Data URL`);
    }
  }

  if (urlInputs.length > 0) {
    const CONCURRENCY = 4;
    const downloadResults: DownloadedImage[] = [];

    for (let i = 0; i < urlInputs.length; i += CONCURRENCY) {
      const batch = urlInputs.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map((url) => downloadImageFromUrl(url))
      );
      downloadResults.push(...batchResults);
    }

    let urlIndex = 0;
    for (let i = 0; i < inputs.length; i++) {
      if (isHttpUrl(inputs[i]) && !results[i]) {
        results[i] = downloadResults[urlIndex++];
      }
    }
  }

  return results as DownloadedImage[];
}

// ========== 构建统一响应（含 COS 上传） ==========
async function buildUnifiedResponse(
  apiData: any,
  imageCount: number,
  elapsedMs: number
): Promise<KegeBlendResponse> {
  const result: KegeBlendResponse = {
    success: true,
    provider: "kegeai",
    model: "gpt-image-2-all",
    imageCount,
    elapsedMs,
  };

  const items = apiData?.data || apiData?.images || [];
  const first = Array.isArray(items) ? items[0] : null;

  if (first?.b64_json) {
    try {
      const mimeType = apiData?.format === "png" ? "image/png" : apiData?.format === "webp" ? "image/webp" : "image/jpeg";
      const dataUrl = `data:${mimeType};base64,${first.b64_json}`;
      const cosKey = cosService.generateKey(
        "kege-blend",
        mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg"
      );
      const cosUrl = await cosService.uploadBase64Image(dataUrl, cosKey);
      result.cosUrl = cosUrl;
    } catch (cosError: any) {
      console.error("[kege blend] COS 上传失败:", cosError.message);
      result.cosUploadFailed = true;
      result.outputDataUrl = `data:${apiData?.format === "png" ? "image/png" : "image/jpeg"};base64,${first.b64_json}`;
    }
  } else if (first?.url) {
    result.cosUrl = first.url;
  }

  if (!result.cosUrl && !result.outputDataUrl) {
    if (apiData?.url) {
      result.cosUrl = apiData.url;
    } else if (apiData?.b64_json) {
      result.outputDataUrl = `data:image/jpeg;base64,${apiData.b64_json}`;
    }
  }

  return result;
}

// ========== 健康检查接口 ==========
router.get("/health", (_req, res) => {
  res.json({
    service: "kege-blend",
    tokenPoolLoaded,
    tokenCount: kegeTokens.length,
    loadError: tokenLoadError ? "token pool load failed" : null,
    kegeApiUrl: KEGE_IMAGE_EDIT_URL,
  });
});

// ========== 接口 1：智能主接口（推荐） ==========
router.post("/blend", express.json({ limit: "150mb" }), async (req, res) => {
  const startTime = Date.now();
  try {
    const { inputs, prompt, size = "1024x1024", quality = "low", format = "jpeg" } = req.body;

    const model = "gpt-image-2-all";
    const n = 1;

    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ success: false, error: "缺少 prompt" });
    }

    if (!Array.isArray(inputs) || inputs.length === 0) {
      return res.status(400).json({ success: false, error: "inputs 至少需要 1 个输入" });
    }

    if (inputs.length > 16) {
      return res.status(400).json({ success: false, error: "最多只能传 16 个输入" });
    }

    const paramError = validateBlendParams({ size, quality, format });
    if (paramError) {
      return res.status(400).json({ success: false, error: paramError });
    }

    const apiKey = getNextKegeApiKey();

    let images: DownloadedImage[];
    try {
      images = await resolveInputs(inputs);
    } catch (parseError: any) {
      return res.status(400).json({
        success: false,
        error: parseError.message || "图片输入解析失败",
        elapsedMs: Date.now() - startTime,
      });
    }

    const form = new FormData();
    form.append("model", model);
    form.append("prompt", prompt);
    form.append("n", String(n));
    form.append("size", size);

    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      form.append("image", img.buffer, {
        filename: `image_${i + 1}.${img.ext}`,
        contentType: img.contentType,
      });
    }

    const response = await axios.post(KEGE_IMAGE_EDIT_URL, form, {
      headers: {
        ...form.getHeaders(),
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 300000,
      maxRedirects: 0,
      validateStatus: () => true,
    });

    const elapsedMs = Date.now() - startTime;

    if (response.status < 200 || response.status >= 300) {
      const classified = classifyKegeApiError({ response });
      return res.status(response.status).json({
        success: false,
        error: classified.userMessage,
        status: classified.status,
        code: classified.code,
        retryable: classified.retryable,
        detail: filterLargeFields(response.data),
        elapsedMs,
      });
    }

    const result = await buildUnifiedResponse(response.data, inputs.length, elapsedMs);
    return res.json(result);
  } catch (error: any) {
    const elapsedMs = Date.now() - startTime;

    if (error?.response?.status) {
      const classified = classifyKegeApiError(error);
      return res.status(classified.status || 500).json({
        success: false,
        error: classified.userMessage,
        status: classified.status,
        retryable: classified.retryable,
        detail: filterLargeFields(error?.response?.data),
        elapsedMs,
      });
    }

    console.error("[kege blend error]", error?.message);
    return res.status(500).json({
      success: false,
      error: error.message || "溶图代理失败",
      elapsedMs,
    });
  }
});

// ========== 接口 2：File 上传版本（兼容旧场景） ==========
router.post(
  "/image-edits",
  upload.array("image", 16),
  async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const files = req.files as Express.Multer.File[];
      const { prompt, size = "1024x1024", quality = "low", format = "jpeg" } = req.body;

      const model = "gpt-image-2-all";
      const n = 1;

      if (!prompt || typeof prompt !== "string") {
        return res.status(400).json({ success: false, error: "缺少 prompt" });
      }

      if (!files || files.length === 0) {
        return res.status(400).json({ success: false, error: "至少需要上传 1 张图片" });
      }

      if (files.length > 16) {
        return res.status(400).json({ success: false, error: "最多只能上传 16 张图片" });
      }

      const paramError = validateBlendParams({ size, quality, format });
      if (paramError) {
        return res.status(400).json({ success: false, error: paramError });
      }

      for (const file of files) {
        const imgError = validateImageBuffer(file.buffer, file.mimetype);
        if (imgError) {
          return res.status(400).json({ success: false, error: imgError });
        }
      }

      const apiKey = getNextKegeApiKey();

      const form = new FormData();
      form.append("model", model);
      form.append("prompt", prompt);
      form.append("n", String(n));
      form.append("size", size);

      for (const file of files) {
        form.append("image", file.buffer, {
          filename: file.originalname || "image.jpg",
          contentType: file.mimetype || "image/jpeg",
        });
      }

      const response = await axios.post(KEGE_IMAGE_EDIT_URL, form, {
        headers: {
          ...form.getHeaders(),
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
        timeout: 300000,
        maxRedirects: 0,
        validateStatus: () => true,
      });

      const elapsedMs = Date.now() - startTime;

      if (response.status < 200 || response.status >= 300) {
        const classified = classifyKegeApiError({ response });
        return res.status(response.status).json({
          success: false,
          error: classified.userMessage,
          status: classified.status,
          retryable: classified.retryable,
          detail: filterLargeFields(response.data),
          elapsedMs,
        });
      }

      const result = await buildUnifiedResponse(response.data, files.length, elapsedMs);
      return res.json(result);
    } catch (error: any) {
      const elapsedMs = Date.now() - startTime;

      if (error?.response?.status) {
        const classified = classifyKegeApiError(error);
        return res.status(classified.status || 500).json({
          success: false,
          error: classified.userMessage,
          status: classified.status,
          retryable: classified.retryable,
          detail: filterLargeFields(error?.response?.data),
          elapsedMs,
        });
      }

      console.error("[kege image edits error]", error?.message);
      return res.status(500).json({
        success: false,
        error: error.message || "服务器代理请求失败",
        elapsedMs,
      });
    }
  }
);

export default router;
