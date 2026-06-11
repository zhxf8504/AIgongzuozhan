// 统一图片资源限制（前后端共同遵守）

export const MAX_IMAGE_COUNT = 12;           // 最多输入 12 张图
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;  // 单张最大 10MB
export const URL_FETCH_TIMEOUT_MS = 15000;   // URL 下载超时 15 秒
export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_REDIRECTS = 3;              // URL 重定向最多 3 次
