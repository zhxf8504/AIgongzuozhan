/**
 * 自动生成媒体自动保存服务
 * 将AI节点生成的图片和视频自动保存到服务器
 */

import { request } from './backendApi';

export interface AutoSaveMediaParams {
  mediaUrl: string; // 生成图片的base64或URL
  mediaType: 'image' | 'video';
  nodeType: string; // 节点类型
  nodeId: string; // 节点ID
  workflowId?: string;
}

export interface AutoSaveResult {
  success: boolean;
  savedUrl?: string;
  savedPath?: string;
  error?: string;
}

/**
 * 自动保存生成的媒体文件到服务器
 * 调用后端接口将base64或URL媒体保存到本地文件系统
 */
export async function autoSaveGeneratedMedia(
  params: AutoSaveMediaParams
): Promise<AutoSaveResult> {
  try {
    console.log(`[自动保存] 开始保存${params.mediaType}:`, {
      nodeType: params.nodeType,
      nodeId: params.nodeId,
      mediaType: params.mediaType,
      urlLength: params.mediaUrl?.length
    });

    const result = await request<AutoSaveResult>('/api/upload/auto-save-generated', {
      method: 'POST',
      body: JSON.stringify(params),
    });

    console.log(`[自动保存] 保存成功:`, result);
    return result;
  } catch (error) {
    // 自动保存失败不应影响正常流程
    console.error(`[自动保存] 保存失败 (nodeType: ${params.nodeType}):`, error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}
