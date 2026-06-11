/**
 * 工作流导入服务 - ZIP 解压导入
 * 版本：v4.0.0
 * 日期：2026-05-02
 *
 * 导入格式：ZIP 包
 * ├── workflow.json
 * ├── images/ (所有图片)
 * └── videos/ (所有视频)
 */
import JSZip from 'jszip';

// ============================================================
// 类型定义
// ============================================================

export interface ImportProgress {
  stage: 'extracting' | 'uploading' | 'restoring' | 'done';
  message: string;
  current: number;
  total: number;
}

export interface ImportResult {
  nodes: any[];
  connections: any[];
  materialPanels?: any[];
  expandPanels?: any[];
  expandPanelConnections?: any[];
  storyboardChatData?: Record<string, string | null>;
  stats: {
    imageUploaded: number;
    imageFailed: number;
    videoUploaded: number;
    videoFailed: number;
  };
}

export interface WorkflowJson {
  version: string;
  exportTime: string;
  nodes: any[];
  connections: any[];
  materialPanels?: Array<{ key: string; value: any }>;
  expandPanels?: Array<{ key: string; value: any }>;
  expandPanelConnections?: any[];
  storyboardChatData?: Record<string, string | null>;
  resourceMap?: Record<string, string>;  // original URL -> relative path
  stats?: {
    imageCount: number;
    videoCount: number;
    failCount: number;
  };
}

// ============================================================
// 工具函数
// ============================================================

/** Base64 转 Blob */
function base64ToBlob(base64: string): Blob {
  const byteString = atob(base64.split(',')[1]);
  const mimeString = base64.split(',')[0].split(':')[1].split(';')[0];
  const ab = new ArrayBuffer(byteString.length);
  const ia = new Uint8Array(ab);
  for (let i = 0; i < byteString.length; i++) {
    ia[i] = byteString.charCodeAt(i);
  }
  return new Blob([ab], { type: mimeString });
}

/** Blob 转 Base64 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** 根据文件名推断 MIME 类型 */
function getMimeTypeFromFilename(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const mimeMap: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    jfif: 'image/jpeg',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    mkv: 'video/x-matroska',
  };
  return mimeMap[ext] || 'application/octet-stream';
}

/** 手动构造正确的 data URL（确保 MIME 类型正确） */
async function fileToBase64WithMime(file: JSZip.JSZipObject, filename: string): Promise<string> {
  const blob = await file.async('blob');
  const base64 = await blobToBase64(blob);
  const mimeType = getMimeTypeFromFilename(filename);
  // FileReader 可能生成 application/octet-stream，替换为正确的 MIME
  if (mimeType !== 'application/octet-stream' && base64.startsWith('data:')) {
    const dataPrefix = base64.indexOf(',');
    if (dataPrefix > 0) {
      return mimeType + base64.substring(dataPrefix);
    }
  }
  return base64;
}

// ============================================================
// 上传逻辑
// ============================================================

/** 上传单张图片（Base64） */
async function uploadSingleImage(base64: string): Promise<string | null> {
  try {
    const response = await fetch('/api/upload/base64', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: base64 })
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.url || data.data?.url || null;
  } catch {
    return null;
  }
}

/** 批量上传图片（使用上传服务器的 batch-base64 接口） */
async function uploadBatchImages(items: Array<{ base64: string; filename?: string }>): Promise<Array<string | null>> {
  const results: Array<string | null> = new Array(items.length).fill(null);

  // 上传服务器的 batch-base64 限制每次最多 20 张
  const BATCH = 10;
  for (let i = 0; i < items.length; i += BATCH) {
    const batch = items.slice(i, i + BATCH);
    try {
      const response = await fetch('/api/upload/batch-base64', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: batch.map(b => b.base64) })
      });
      if (!response.ok) {
        // 降级为单张上传
        for (let j = 0; j < batch.length; j++) {
          results[i + j] = await uploadSingleImage(batch[j].base64);
        }
        continue;
      }
      const data = await response.json();
      // 上传服务器返回: { success: true, data: [{ url, filename, size }, ...] }
      const dataArray = Array.isArray(data) ? data : (data.data || []);
      const urls: string[] = dataArray.filter((d: any) => d && d.url).map((d: any) => d.url);
      // 将返回的 URL 按顺序分配
      for (let j = 0; j < Math.min(batch.length, urls.length); j++) {
        results[i + j] = urls[j];
      }
    } catch {
      // 降级为单张上传
      for (let j = 0; j < batch.length; j++) {
        results[i + j] = await uploadSingleImage(batch[j].base64);
      }
    }
  }
  return results;
}

/** 上传单个视频文件（multipart） */
async function uploadVideoFile(file: File): Promise<string | null> {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', 'video');

    const response = await fetch('/api/upload/video', {
      method: 'POST',
      body: formData
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.url || data.data?.url || null;
  } catch {
    return null;
  }
}

// ============================================================
// 主入口
// ============================================================

export async function importWorkflow(
  zipFile: File,
  onProgress: (progress: ImportProgress) => void
): Promise<ImportResult> {

  // ── Step 1: 解压 ──
  onProgress({ stage: 'extracting', message: '正在解压 ZIP 文件...', current: 0, total: 0 });

  const zip = await JSZip.loadAsync(zipFile);

  // 验证 workflow.json 存在
  const workflowFile = zip.file('workflow.json');
  if (!workflowFile) {
    throw new Error('ZIP 包中缺少 workflow.json 文件');
  }

  const jsonContent = await workflowFile.async('string');
  const workflowData: WorkflowJson = JSON.parse(jsonContent);

  // 验证必要字段
  if (!workflowData.nodes || !workflowData.connections) {
    throw new Error('workflow.json 格式错误：缺少 nodes 或 connections 字段');
  }

  console.log('📦 ZIP 导入: 版本', workflowData.version);
  console.log('  - 节点:', workflowData.nodes.length);
  console.log('  - 连接:', workflowData.connections.length);

  // 收集 ZIP 中的资源文件
  const imageFiles: Array<{ path: string; file: JSZip.JSZipObject }> = [];
  const videoFiles: Array<{ path: string; file: JSZip.JSZipObject }> = [];

  zip.forEach((relativePath, zipEntry) => {
    if (zipEntry.dir) return;
    if (relativePath.startsWith('images/') && relativePath !== 'images/') {
      imageFiles.push({ path: relativePath, file: zipEntry });
    } else if (relativePath.startsWith('videos/') && relativePath !== 'videos/') {
      videoFiles.push({ path: relativePath, file: zipEntry });
    }
  });

  const totalResources = imageFiles.length + videoFiles.length;
  console.log(`  - 图片文件: ${imageFiles.length} 个`);
  console.log(`  - 视频文件: ${videoFiles.length} 个`);

  if (totalResources === 0) {
    console.log('⚠️ ZIP 包中没有找到资源文件，将直接导入节点数据');
  }

  // ── Step 2: 上传图片 ──
  const urlMap: Record<string, string> = {};  // relativePath -> new URL
  let imageUploaded = 0;
  let imageFailed = 0;

  if (imageFiles.length > 0) {
    onProgress({
      stage: 'uploading',
      message: `正在上传图片 0/${imageFiles.length}...`,
      current: 0,
      total: totalResources
    });

    // 读取所有图片为 base64（确保 MIME 类型正确）
    const base64Items: Array<{ base64: string; relativePath: string }> = [];
    for (const { path, file } of imageFiles) {
      const base64 = await fileToBase64WithMime(file, path);
      base64Items.push({ base64, relativePath: path });
    }

  // 批量上传
  const uploadResults = await uploadBatchImages(
    base64Items.map(item => ({ base64: item.base64 }))
  );

  // 记录上传结果
  console.log('📦 上传结果:', JSON.stringify(uploadResults).substring(0, 200));

  // 记录结果
    for (let i = 0; i < base64Items.length; i++) {
      const { relativePath } = base64Items[i];
      const url = uploadResults[i];
      if (url) {
        urlMap[relativePath] = url;
        imageUploaded++;
      } else {
        imageFailed++;
        console.warn(`⚠️ 图片上传失败: ${relativePath}`);
      }

      onProgress({
        stage: 'uploading',
        message: `正在上传图片 ${imageUploaded + imageFailed}/${imageFiles.length}...`,
        current: imageUploaded + imageFailed,
        total: totalResources
      });
    }
  }

  // ── Step 3: 上传视频 ──
  let videoUploaded = 0;
  let videoFailed = 0;

  if (videoFiles.length > 0) {
    for (let i = 0; i < videoFiles.length; i++) {
      const { path, file } = videoFiles[i];

      onProgress({
        stage: 'uploading',
        message: `正在上传视频 ${i + 1}/${videoFiles.length}...`,
        current: imageFiles.length + i + 1,
        total: totalResources
      });

      // 将 ZIP 中的文件转为 File 对象
      const blob = await file.async('blob');
      const fileName = path.split('/').pop() || 'video.mp4';
      const mime = blob.type || 'video/mp4';
      const fileObj = new File([blob], fileName, { type: mime });

      const url = await uploadVideoFile(fileObj);
      if (url) {
        urlMap[path] = url;
        videoUploaded++;
      } else {
        videoFailed++;
        console.warn(`⚠️ 视频上传失败: ${path}`);
      }
    }
  }

  console.log(`✅ 资源上传完成: 图片 ${imageUploaded}/${imageFiles.length}, 视频 ${videoUploaded}/${videoFiles.length}`);

  // ── Step 4: 替换 URL 并恢复画布 ──
  onProgress({ stage: 'restoring', message: '正在恢复画布...', current: totalResources, total: totalResources });

  const replaceUrlsInObj = (obj: any): any => {
    if (!obj || typeof obj !== 'object') return obj;
    if (typeof obj === 'string') {
      // 先尝试直接匹配
      if (urlMap[obj]) return urlMap[obj];
      // 如果节点中存的是相对路径，也替换
      return obj;
    }
    if (Array.isArray(obj)) return obj.map(replaceUrlsInObj);
    const result: any = {};
    for (const key of Object.keys(obj)) {
      result[key] = replaceUrlsInObj(obj[key]);
    }
    return result;
  };

  // 使用 resourceMap 进行反向替换（relativePath -> new URL）
  const reverseResourceMap: Record<string, string> = {};
  if (workflowData.resourceMap) {
    for (const [originalUrl, relativePath] of Object.entries(workflowData.resourceMap)) {
      if (urlMap[relativePath]) {
        reverseResourceMap[relativePath] = urlMap[relativePath];
      }
    }
  }

  const restoredNodes = workflowData.nodes.map(node => ({
    ...node,
    content: replaceUrlsInObj(node.content)
  }));

  // 替换节点中的相对路径
  const finalNodes = restoredNodes.map(node => {
    const replaceInContent = (obj: any): any => {
      if (!obj || typeof obj !== 'object') return obj;
      if (typeof obj === 'string') {
        // 检查是否是相对路径
        if (reverseResourceMap[obj]) return reverseResourceMap[obj];
        return obj;
      }
      if (Array.isArray(obj)) return obj.map(replaceInContent);
      const result: any = {};
      for (const key of Object.keys(obj)) {
        result[key] = replaceInContent(obj[key]);
      }
      return result;
    };

    return {
      ...node,
      content: replaceInContent(node.content)
    };
  });

  const result: ImportResult = {
    nodes: finalNodes,
    connections: workflowData.connections,
    materialPanels: workflowData.materialPanels,
    expandPanels: workflowData.expandPanels,
    expandPanelConnections: workflowData.expandPanelConnections,
    storyboardChatData: workflowData.storyboardChatData,
    stats: {
      imageUploaded,
      imageFailed,
      videoUploaded,
      videoFailed
    }
  };

  onProgress({ stage: 'done', message: '导入完成！', current: totalResources, total: totalResources });

  console.log('✅ 工作流导入完成：');
  console.log(`  - 节点: ${finalNodes.length} 个`);
  console.log(`  - 连接: ${workflowData.connections.length} 条`);
  console.log(`  - 图片上传: ${imageUploaded} 成功, ${imageFailed} 失败`);
  console.log(`  - 视频上传: ${videoUploaded} 成功, ${videoFailed} 失败`);

  return result;
}
