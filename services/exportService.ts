/**
 * 工作流导出服务 - ZIP 打包导出
 * 版本：v4.0.0
 * 日期：2026-05-02
 *
 * 导出格式：ZIP 包
 * ├── workflow.json
 * ├── images/ (所有图片)
 * └── videos/ (所有视频)
 */
import JSZip from 'jszip';

// ============================================================
// 类型定义
// ============================================================

export interface ExportResource {
  originalUrl: string;
  relativePath: string;   // 如 "images/img_001.png"
  mimeType: string;       // 如 "image/png", "video/mp4"
  blob: Blob | null;      // 下载后的 blob
}

export interface ExportProgress {
  stage: 'analyzing' | 'downloading' | 'packing' | 'done';
  message: string;
  current: number;
  total: number;
}

export interface ExportData {
  version: string;
  exportTime: string;
  nodes: any[];
  connections: any[];
  materialPanels: any[];
  expandPanels: any[];
  expandPanelConnections: any[];
  storyboardChatData: Record<string, string | null>;
  resourceMap: Record<string, string>;  // original URL -> relative path
  stats: {
    imageCount: number;
    videoCount: number;
    failCount: number;
  };
}

// ============================================================
// 工具函数
// ============================================================

/** 判断是否为图片 URL（严格匹配扩展名） */
function isImageUrlStrict(url: string): boolean {
  return /\.(png|jpg|jpeg|gif|webp|bmp|jfif)(\?.*)?$/i.test(url);
}

/** 判断是否为视频 URL */
function isVideoUrlStrict(url: string): boolean {
  return /\.(mp4|webm|mov|avi|mkv|m4v)(\?.*)?$/i.test(url);
}

/** 判断是否为已知非资源 URL（跳过） */
function isNonResourceUrl(url: string): boolean {
  const skipPatterns = [
    /\.css(\?.*)?$/i,
    /\.js(\?.*)?$/i,
    /\.html(\?.*)?$/i,
    /\.woff2?(\?.*)?$/i,
    /\.ttf(\?.*)?$/i,
    /\.eot(\?.*)?$/i,
    /\.ico(\?.*)?$/i,
    /\.svg(\?.*)?$/i,
  ];

  // 如果是 API 端点且不是上传路径
  if (/\/api\//i.test(url)) {
    // 排除上传服务器路径（这些是图片）
    if (/\/api\/upload\/(image|images|base64|batch)/i.test(url)) return false;
    return true;
  }

  // 排除页面、CDN 资源等非媒体文件
  for (const pattern of skipPatterns) {
    if (pattern.test(url)) return true;
  }
  return false;
}

/** 根据 Content-Type 判断资源类型 */
function detectResourceTypeFromContentType(contentType?: string): 'image' | 'video' | null {
  if (!contentType) return null;
  if (contentType.startsWith('image/')) return 'image';
  if (contentType.startsWith('video/')) return 'video';
  return null;
}

/** 生成去重文件名 */
function generateResourceName(url: string, type: 'image' | 'video', index: number, usedNames: Set<string>): string {
  const ext = type === 'image'
    ? (url.match(/\.(png|jpg|jpeg|gif|webp|bmp|jfif)(\?.*)?$/i)?.[1] || 'png')
    : (url.match(/\.(mp4|webm|mov|avi|mkv|m4v)(\?.*)?$/i)?.[1] || 'mp4');

  const parsed = new URL(url);
  const pathParts = parsed.pathname.split('/');
  const originalName = pathParts[pathParts.length - 1]?.split('?')[0] || '';
  const cleanName = originalName.replace(/\.[^.]+$/, '') || `resource_${index}`;

  // 确保文件名唯一
  let finalName = `${type === 'image' ? 'img' : 'vid'}_${String(index).padStart(3, '0')}_${cleanName}.${ext}`;
  // 限制文件名长度
  if (finalName.length > 120) {
    finalName = `${type === 'image' ? 'img' : 'vid'}_${String(index).padStart(3, '0')}.${ext}`;
  }

  let safeName = finalName;
  let counter = 1;
  while (usedNames.has(safeName)) {
    safeName = `${type === 'image' ? 'img' : 'vid'}_${String(index).padStart(3, '0')}_${counter}.${ext}`;
    counter++;
  }
  usedNames.add(safeName);
  return safeName;
}

/** Base64 转 Blob */
function base64ToBlob(base64: string): Blob {
  const commaIndex = base64.indexOf(',');
  const mimeMatch = base64.substring(0, commaIndex).match(/data:([^;]+)/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  const base64Data = base64.substring(commaIndex + 1);
  const byteString = atob(base64Data);
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  return new Blob([ab], { type: mimeType });
}

// ============================================================
// 核心导出逻辑
// ============================================================

/**
 * 收集工作流中所有需要导出的资源 URL
 * @returns Map<URL, {type, isUploadNode}>
 */
function collectResourceUrls(nodes: any[]): Map<string, { type: 'image' | 'video'; isUploadNode: boolean }> {
  const urlMap = new Map<string, { type: 'image' | 'video'; isUploadNode: boolean }>();
  const uploadNodeUrls = new Set<string>();

  // 先标记 UPLOAD 节点的 uploadedUrls
  nodes.forEach(node => {
    if (node.type === 'UPLOAD' && Array.isArray(node.content?.uploadedUrls)) {
      node.content.uploadedUrls.forEach((url: string) => {
        if (typeof url === 'string' && url.startsWith('http')) {
          uploadNodeUrls.add(url);
        }
      });
    }
  });

  // 递归收集所有 URL
  const collectFromObj = (obj: any, depth = 0): void => {
    if (!obj || typeof obj !== 'object') return;

    if (Array.isArray(obj)) {
      obj.forEach(item => collectFromObj(item, depth + 1));
      return;
    }

    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'string') {
        if (val.startsWith('data:image')) {
          urlMap.set(val, { type: 'image', isUploadNode: false });
          console.log(`  ✅ 收集Base64: ${val.substring(0, 60)}...`);
          continue;
        }
        if (val.startsWith('data:')) {
          urlMap.set(val, { type: 'image', isUploadNode: false });
          console.log(`  📷 收集data: ${val.substring(0, 60)}...`);
          continue;
        }
        if (val.startsWith('http') || val.startsWith('/uploads/')) {
          if (isNonResourceUrl(val)) continue;
          if (isVideoUrlStrict(val)) {
            urlMap.set(val, { type: 'video', isUploadNode: uploadNodeUrls.has(val) });
            console.log(`  🎬 收集视频: ${val.substring(0, 60)}`);
          } else if (isImageUrlStrict(val)) {
            urlMap.set(val, { type: 'image', isUploadNode: uploadNodeUrls.has(val) });
            console.log(`  🖼️ 收集图片: ${val.substring(0, 60)}`);
          } else {
            urlMap.set(val, { type: 'image', isUploadNode: uploadNodeUrls.has(val) });
            console.log(`  📷 收集图片(无扩展名): ${val.substring(0, 60)}`);
          }
          continue;
        }
      }
      if (typeof val === 'object' && val !== null) {
        collectFromObj(val, depth + 1);
      }
    }
  };

  nodes.forEach(node => {
    if (node.content) {
      // 直接遍历 node.content 收集
      for (const [key, val] of Object.entries(node.content)) {
        if (typeof val === 'string') {
          if (val.startsWith('data:image')) {
            urlMap.set(val, { type: 'image', isUploadNode: false });
          } else if (val.startsWith('http') && !isNonResourceUrl(val)) {
            if (isVideoUrlStrict(val)) {
              urlMap.set(val, { type: 'video', isUploadNode: uploadNodeUrls.has(val) });
            } else {
              urlMap.set(val, { type: 'image', isUploadNode: uploadNodeUrls.has(val) });
            }
          } else if (val.startsWith('data:') && !val.startsWith('data:image')) {
            urlMap.set(val, { type: 'image', isUploadNode: false });
          }
        } else if (Array.isArray(val)) {
          val.forEach((item: any) => {
            if (typeof item === 'string') {
              if (item.startsWith('data:image')) {
                urlMap.set(item, { type: 'image', isUploadNode: false });
              } else if (item.startsWith('http') && !isNonResourceUrl(item)) {
                if (isVideoUrlStrict(item)) {
                  urlMap.set(item, { type: 'video', isUploadNode: uploadNodeUrls.has(item) });
                } else {
                  urlMap.set(item, { type: 'image', isUploadNode: uploadNodeUrls.has(item) });
                }
              }
            }
          });
        }
      }
    }
  });

  return urlMap;
}

/**
 * 通过代理下载单个资源
 */
async function downloadResource(
  url: string,
  type: 'image' | 'video'
): Promise<{ blob: Blob | null; actualType: 'image' | 'video' | null }> {
  const RETRIES = 2;
  const TIMEOUT = 35000;

  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    let controller: AbortController | null = null;
    try {
      controller = new AbortController();

      const proxyUrl = type === 'image'
        ? `/api/proxy/image?url=${encodeURIComponent(url)}`
        : url; // 视频直接 fetch（COS 公开 URL）

      const timeoutTimer = setTimeout(() => controller?.abort(), TIMEOUT);
      let response: Response;
      try {
        response = await fetch(proxyUrl, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutTimer);
      }

      if (!response.ok) {
        console.warn(`⚠️ 下载失败 [${response.status}] (${attempt + 1}/${RETRIES + 1}): ${url.substring(0, 80)}...`);
        if (attempt < RETRIES) {
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
          continue;
        }
        return { blob: null, actualType: null };
      }

      // 检查 Content-Type
      const contentType = response.headers.get('content-type') || '';
      const actualType = detectResourceTypeFromContentType(contentType);
      // 如果没有 Content-Type 或不是资源类型，跳过（可能是 API 返回了错误页面等）
      if (!actualType) {
        console.warn(`⚠️ 非资源类型 (${contentType || 'unknown'}): ${url.substring(0, 80)}...`);
        return { blob: null, actualType: null };
      }

      const blobTimeout = setTimeout(() => controller?.abort(), TIMEOUT);
      let blob: Blob;
      try {
        blob = await response.blob();
      } finally {
        clearTimeout(blobTimeout);
      }

      if (blob.size === 0) {
        console.warn(`⚠️ 下载为空 (${attempt + 1}/${RETRIES + 1}): ${url.substring(0, 80)}...`);
        if (attempt < RETRIES) {
          await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
          continue;
        }
        return { blob: null, actualType: null };
      }

      return { blob, actualType };
    } catch (err) {
      console.warn(`⚠️ 下载异常 (${attempt + 1}/${RETRIES + 1}): ${url.substring(0, 80)}...`);
      if (attempt < RETRIES) {
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
        continue;
      }
      return { blob: null, actualType: null };
    }
  }
  return { blob: null, actualType: null };
}

/**
 * 替换节点内容中的 URL 为相对路径
 */
function replaceUrlsInNodes(nodes: any[], resourceMap: Record<string, string>): any[] {
  const replaceRecursive = (obj: any): any => {
    if (!obj || typeof obj !== 'object') return obj;
    if (typeof obj === 'string') {
      // 如果这个 URL 在 resourceMap 中，替换为相对路径
      return resourceMap[obj] !== undefined ? resourceMap[obj] : obj;
    }
    if (Array.isArray(obj)) return obj.map(replaceRecursive);
    const result: any = {};
    for (const key of Object.keys(obj)) {
      result[key] = replaceRecursive(obj[key]);
    }
    return result;
  };

  return nodes.map(node => ({
    ...node,
    content: replaceRecursive(node.content)
  }));
}

// ============================================================
// 主入口
// ============================================================

export interface ExportOptions {
  nodes: any[];
  connections: any[];
  materialPanels: Map<string, any>;
  expandPanels: Map<string, any>;
  expandPanelConnections: any[];
  storyboardChatData: Record<string, string | null>;
  onProgress: (progress: ExportProgress) => void;
}

export async function exportWorkflow(options: ExportOptions): Promise<void> {
  const {
    nodes, connections, materialPanels, expandPanels,
    expandPanelConnections, storyboardChatData, onProgress
  } = options;

  // ── Step 1: 分析 ──
  onProgress({ stage: 'analyzing', message: '正在分析工作流中的资源...', current: 0, total: 0 });

  const urlMap = collectResourceUrls(nodes);
  const resourceEntries = Array.from(urlMap.entries());

  // 调试：打印收集到的 URL
  console.log(`📦 导出分析: 共收集 ${resourceEntries.length} 个资源 URL`);
  resourceEntries.forEach(([url, info], idx) => {
    console.log(`  [${idx + 1}] ${info.type} ${info.isUploadNode ? '(UPLOAD节点)' : ''} ${url.substring(0, 100)}`);
  });

  // 分离图片和视频：视频只保留 URL 引用，不打包下载
  const imageUrls = resourceEntries.filter(([, info]) => info.type === 'image');
  const videoUrls = resourceEntries.filter(([, info]) => info.type === 'video');

  const totalResources = imageUrls.length;
  console.log(`📦 导出分析完成: ${imageUrls.length} 张图片, ${videoUrls.length} 个视频（视频保留URL引用）`);

  // ── Step 2: 下载资源（只处理图片，视频保留原URL） ──
  const resources: Map<string, ExportResource> = new Map();
  const usedNames = new Set<string>();

  // 只处理图片，跳过视频
  let imageIndex = 0;

  // 给图片分配相对路径
  for (const [url, info] of imageUrls) {
    if (info.isUploadNode) continue; // 跳过 UPLOAD 节点的 uploadedUrls
    const name = generateResourceName(url, 'image', imageIndex, usedNames);
    resources.set(url, {
      originalUrl: url,
      relativePath: `images/${name}`,
      mimeType: 'image/png',
      blob: null
    });
    imageIndex++;
  }

  const resourcesToDownload = Array.from(resources.values());
  const downloadTotal = resourcesToDownload.length;

  // 先处理 Base64 图片（不需要网络请求，直接转 Blob）
  const base64Resources = resourcesToDownload.filter(r => r.originalUrl.startsWith('data:'));
  for (const res of base64Resources) {
    res.blob = base64ToBlob(res.originalUrl);
    res.mimeType = res.blob.type || res.mimeType;
    console.log(`  ✅ Base64 转 Blob 完成: ${res.relativePath}`);
  }

  // 过滤出需要网络下载的资源
  const networkResources = resourcesToDownload.filter(r => !r.originalUrl.startsWith('data:'));
  const networkTotal = networkResources.length;

  // 分批下载（每批 5 个）
  const BATCH_SIZE = 5;
  let successCount = base64Resources.length; // Base64 直接算成功
  let failCount = 0;

  for (let i = 0; i < networkTotal; i += BATCH_SIZE) {
    const batch = networkResources.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(networkTotal / BATCH_SIZE);

    onProgress({
      stage: 'downloading',
      message: `正在下载资源... ${i}/${networkTotal}`,
      current: i,
      total: networkTotal
    });

    await Promise.all(batch.map(async (resource) => {
      const { blob, actualType } = await downloadResource(resource.originalUrl, resource.relativePath.startsWith('videos/') ? 'video' : 'image');
      if (blob && actualType) {
        resource.blob = blob;
        // 根据实际类型更新路径和 MIME
        if (actualType !== (resource.relativePath.startsWith('videos/') ? 'video' : 'image')) {
          // 类型不匹配，修正路径
          const fileName = resource.relativePath.split('/').pop() || 'resource';
          resource.relativePath = `${actualType === 'image' ? 'images' : 'videos'}/${fileName}`;
        }
        resource.mimeType = blob.type || resource.mimeType;
        successCount++;
      } else {
        failCount++;
      }
    }));

    if (i + BATCH_SIZE < networkTotal) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  console.log(`✅ 资源下载完成: 成功 ${successCount}, 失败 ${failCount}`);

  // ── Step 3: 构建 resourceMap 并替换节点中的 URL ──
  const resourceMap: Record<string, string> = {};
  resources.forEach((res) => {
    resourceMap[res.originalUrl] = res.relativePath;
  });

  const convertedNodes = replaceUrlsInNodes(nodes, resourceMap);

  // ── Step 4: 构建导出数据 ──
  const exportData: ExportData = {
    version: '4.0.0',
    exportTime: new Date().toISOString(),
    nodes: convertedNodes,
    connections,
    materialPanels: Array.from(materialPanels.entries()).map(([key, value]) => ({ key, value })),
    expandPanels: Array.from(expandPanels.entries()).map(([key, value]) => ({ key, value })),
    expandPanelConnections,
    storyboardChatData,
    resourceMap,
    stats: {
      imageCount: resourcesToDownload.filter(r => r.relativePath.startsWith('images/') && r.blob).length,
      videoCount: videoUrls.length,
      failCount
    }
  };

  const imgCount = exportData.stats.imageCount;
  const vidCount = exportData.stats.videoCount;

  // ── Step 5: 打包 ZIP（视频不打包，保留URL引用） ──
  onProgress({
    stage: 'packing',
    message: '正在打包 ZIP...',
    current: networkTotal,
    total: networkTotal
  });

  const zip = new JSZip();

  // 写入 workflow.json
  const jsonContent = JSON.stringify(exportData, null, 2);
  zip.file('workflow.json', jsonContent);

  // 写入图片文件（视频不写入）
  resources.forEach((res) => {
    if (res.blob) {
      zip.file(res.relativePath, res.blob);
    }
  });

  // 生成 ZIP 并触发下载
  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 }
  });

  const zipName = `star-workflow-${Date.now()}.zip`;
  const downloadUrl = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = downloadUrl;
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(downloadUrl);

  onProgress({ stage: 'done', message: '导出完成！', current: downloadTotal, total: downloadTotal });

  console.log('✅ 工作流导出完成 (ZIP 格式)：');
  console.log(`  - 节点: ${nodes.length} 个`);
  console.log(`  - 连接: ${connections.length} 条`);
  console.log(`  - 图片: ${imgCount} 张`);
  console.log(`  - 视频: ${vidCount} 个`);
  console.log(`  - 失败: ${failCount} 个`);
  console.log(`  - ZIP 大小: ${(zipBlob.size / 1024 / 1024).toFixed(2)} MB`);
}
