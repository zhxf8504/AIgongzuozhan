// 增强版溶图业务逻辑（含图片排序、上传、调用模型）

import { resolveImageInput, ResolvedImage } from './imageResolver';
import { buildBlendPrompt } from './blendPromptBuilder';
import { callModel } from './modelProxyClient';

interface BlendRequest {
  prompt: {
    rawText: string;
    mentions: any[];
    resolvedBindings: {
      characters: Array<{ roleName: string; imageAssetId: string; mentionText: string; bindToStandIn?: any; resolvedStandIn?: any }>;
      scene?: { imageAssetId: string };
      positionView?: { imageAssetId: string };
      depthMap?: { imageAssetId: string; strict: boolean };
      props?: Array<{ imageAssetId: string }>;
      references?: Array<{ imageAssetId: string }>;
      styles?: Array<{ imageAssetId: string }>;
    };
  };
  images: Array<{
    id: string;
    label: string;
    kind: string;
    sourceNodeId: string;
    image: {
      kind: 'base64' | 'url' | 'file';
      data?: string;
      mimeType?: string;
      url?: string;
      width?: number;
      height?: number;
    };
  }>;
  positionControl?: {
    currentViewImageAssetId: string;
    depthMapImageAssetId: string;
    meta: any;
  };
  userPrompt: string;
  debug?: boolean;
}

interface BlendResponse {
  success: boolean;
  image?: string;
  meta?: {
    uploadPlan: Array<{ inputIndex: number; imageAssetId: string; userLabel: string; kind: string; role?: string }>;
    enhancedPrompt?: string;
    warnings?: string[];
  };
  error?: string;
}

/**
 * 增强版溶图生成
 */
export async function generateBlendEnhanced(req: BlendRequest): Promise<BlendResponse> {
  const warnings: string[] = [];

  try {
    // 1. 解析所有图片为 Buffer
    const imageMap = new Map<string, ResolvedImage>();
    for (const img of req.images) {
      const resolved = await resolveImageInput({
        kind: img.image.kind,
        data: img.image.data,
        mimeType: img.image.mimeType,
        url: img.image.url,
        width: img.image.width,
        height: img.image.height,
        assetId: img.id,
      });
      imageMap.set(img.id, resolved);
    }

    // 2. 按优先级排序图片
    const orderedImages: Array<{ buffer: Buffer; mimeType: string; assetId: string; label: string; role: string }> = [];

    // 2a. 场景图
    const sceneBinding = req.prompt.resolvedBindings.scene;
    if (sceneBinding) {
      const sceneImg = imageMap.get(sceneBinding.imageAssetId);
      if (sceneImg) {
        orderedImages.push({
          buffer: sceneImg.buffer,
          mimeType: sceneImg.mimeType,
          assetId: sceneBinding.imageAssetId,
          label: req.images.find(i => i.id === sceneBinding.imageAssetId)?.label || '场景',
          role: 'scene',
        });
      }
    }

    // 2b. 角色图（按 roleName 排序）
    const characters = [...(req.prompt.resolvedBindings.characters || [])];
    const getSortNum = (name: string) => {
      const num = parseInt(name.replace(/\D/g, ''), 10);
      return isNaN(num) ? Infinity : num;
    };
    characters.sort((a, b) => getSortNum(a.roleName) - getSortNum(b.roleName) || a.roleName.localeCompare(b.roleName));

    for (const char of characters) {
      const charImg = imageMap.get(char.imageAssetId);
      if (charImg) {
        orderedImages.push({
          buffer: charImg.buffer,
          mimeType: charImg.mimeType,
          assetId: char.imageAssetId,
          label: req.images.find(i => i.id === char.imageAssetId)?.label || char.roleName,
          role: 'character',
        });
      }
    }

    // 2c. 深度图
    const depthBinding = req.prompt.resolvedBindings.depthMap;
    let depthImageIndex = -1;
    if (depthBinding) {
      const depthImg = imageMap.get(depthBinding.imageAssetId);
      if (depthImg) {
        depthImageIndex = orderedImages.length;
        orderedImages.push({
          buffer: depthImg.buffer,
          mimeType: depthImg.mimeType,
          assetId: depthBinding.imageAssetId,
          label: req.images.find(i => i.id === depthBinding.imageAssetId)?.label || '深度图',
          role: 'depth_map',
        });
      }
    }

    // 2d. 站位图
    const positionBinding = req.prompt.resolvedBindings.positionView;
    let positionImageIndex = -1;
    if (positionBinding) {
      const posImg = imageMap.get(positionBinding.imageAssetId);
      if (posImg) {
        positionImageIndex = orderedImages.length;
        orderedImages.push({
          buffer: posImg.buffer,
          mimeType: posImg.mimeType,
          assetId: positionBinding.imageAssetId,
          label: req.images.find(i => i.id === positionBinding.imageAssetId)?.label || '站位图',
          role: 'position_view',
        });
      }
    }

    // 2e. 其他参考图
    const otherIndices: number[] = [];
    for (const img of req.images) {
      const alreadyUsed = orderedImages.some(o => o.assetId === img.id);
      if (!alreadyUsed) {
        const resolved = imageMap.get(img.id);
        if (resolved) {
          otherIndices.push(orderedImages.length);
          orderedImages.push({
            buffer: resolved.buffer,
            mimeType: resolved.mimeType,
            assetId: img.id,
            label: img.label,
            role: img.kind || 'reference',
          });
        }
      }
    }

    // 3. 生成 uploadPlan
    const uploadPlan = orderedImages.map((img, idx) => ({
      inputIndex: idx,
      imageAssetId: img.assetId,
      userLabel: img.label,
      kind: img.role,
      role: img.role,
    }));

    // 4. 构建增强 Prompt
    const depthMode = req.positionControl?.meta?.depthMode || 'near_white';
    const enhancedPrompt = buildBlendPrompt({
      characters: characters.map(c => ({
        roleName: c.roleName,
        mentionText: c.mentionText,
        standInLabel: c.resolvedStandIn?.standInLabel,
        standInColor: c.bindToStandIn?.color,
        standInPose: c.bindToStandIn?.pose,
        screenBox: c.resolvedStandIn?.screenBox,
        depthRank: c.resolvedStandIn?.depthRank,
        depthValue: c.resolvedStandIn?.depthValue,
        facing: c.resolvedStandIn?.facing,
      })),
      sceneImageIndex: sceneBinding ? orderedImages.findIndex(i => i.role === 'scene') : 0,
      positionViewImageIndex: positionImageIndex >= 0 ? positionImageIndex : 0,
      depthMapImageIndex: depthImageIndex >= 0 ? depthImageIndex : 0,
      otherImageIndices: otherIndices,
      userRawText: req.prompt.rawText,
      depthMode,
      strictDepth: depthBinding?.strict || false,
    });

    // 5. 调用模型
    const modelResponse = await callModel({
      prompt: enhancedPrompt,
      images: orderedImages.map(img => ({ buffer: img.buffer, mimeType: img.mimeType })),
      aspectRatio: '16:9', // TODO: 从 BLEND 节点传入
    });

    if (!modelResponse.success) {
      return {
        success: false,
        error: modelResponse.error || '模型调用失败',
      };
    }

    // 6. 返回结果
    return {
      success: true,
      image: modelResponse.image,
      meta: {
        uploadPlan,
        enhancedPrompt: process.env.NODE_ENV !== 'production' && req.debug ? enhancedPrompt : undefined,
        warnings: warnings.length > 0 ? warnings : undefined,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '未知错误',
    };
  }
}
