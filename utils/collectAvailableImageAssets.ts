// 收集上游所有图片生成 ImageAsset[]

import { NodeData, NodeType } from '../types';
import { ImageAsset, ImageInput } from '../types/imageAsset';
import { createImageAsset } from './imageAsset';

// 获取节点的有效输出图片
function getNodeOutputImage(node: NodeData): string | undefined {
  if (node.content.image) return node.content.image;
  if ((node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && node.content.referenceImage) {
    return node.content.referenceImage;
  }
  return undefined;
}

// 将 URL 转为 ImageInput
function urlToImageInput(url: string): ImageInput {
  if (url.startsWith('data:')) {
    const match = url.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      return { kind: 'base64', mimeType: match[1], data: match[2] };
    }
  }
  return { kind: 'url', url };
}

/**
 * 从 BLEND 节点的上游收集所有可用图片
 * 使用 assetLabelCounter 单调递增，不复用已删除的图号
 */
export function collectAvailableImageAssets(
  blendNode: NodeData,
  allNodes: NodeData[],
  assetLabelCounter: number
): { assets: ImageAsset[]; counter: number; assetLabelMap: Record<string, string> } {
  const upstreamNodes = allNodes.filter(n => blendNode.inputIds?.includes(n.id));
  const assets: ImageAsset[] = [];
  const assetLabelMap: Record<string, string> = {}; // imageAssetId → "图N"

  let counter = assetLabelCounter;

  // 已有的 assetLabelMap 反向查找
  const existingLabelMap = blendNode.content.assetLabelMap || {};

  const addAsset = (url: string, kind: ImageAsset['kind'], sourceNodeId: string, label?: string) => {
    // 检查是否已有 label
    let existingId: string | undefined;
    for (const [assetId, existingLabelRaw] of Object.entries(existingLabelMap)) {
      const existingLabel = existingLabelRaw as string;
      if (existingLabel === label || (existingLabel.startsWith('图') && label?.startsWith('图'))) {
        existingId = assetId;
        break;
      }
    }

    if (existingId) {
      // 沿用旧 label
      assetLabelMap[existingId] = label || `图${counter}`;
      return;
    }

    counter += 1;
    const assetLabel = label || `图${counter}`;
    const imageInput = urlToImageInput(url);
    const asset = createImageAsset(assetLabel, sourceNodeId, imageInput, kind);
    assets.push(asset);
    assetLabelMap[asset.id] = assetLabel;
  };

  // 从 POSITION_CONTROL 节点收集
  const positionNodes = upstreamNodes.filter(n => n.type === NodeType.POSITION_CONTROL);
  for (const pn of positionNodes) {
    if (pn.content.exports?.currentViewImage) {
      const viewData = pn.content.exports.currentViewImage;
      const dataUrl = `data:${viewData.mimeType};base64,${viewData.data}`;
      addAsset(dataUrl, 'position_view', pn.id, '站位图');
    }
    if (pn.content.exports?.depthMapImage) {
      const depthData = pn.content.exports.depthMapImage;
      const dataUrl = `data:${depthData.mimeType};base64,${depthData.data}`;
      addAsset(dataUrl, 'depth_map', pn.id, '深度图');
    }
  }

  // 从角色节点收集
  const characterNodes = upstreamNodes.filter(n => n.type === NodeType.CHARACTER);
  for (let i = 0; i < characterNodes.length; i++) {
    const cn = characterNodes[i];
    const imgUrl = getNodeOutputImage(cn);
    if (imgUrl) {
      addAsset(imgUrl, 'character', cn.id, cn.content.name || `角色${i + 1}`);
    }
  }

  // 从场景节点收集
  const sceneNodes = upstreamNodes.filter(n => n.type === NodeType.SCENE);
  for (let i = 0; i < sceneNodes.length; i++) {
    const sn = sceneNodes[i];
    const imgUrl = getNodeOutputImage(sn);
    if (imgUrl) {
      addAsset(imgUrl, 'scene', sn.id, sn.content.name || `场景${i + 1}`);
    }
  }

  // 从上传节点收集
  const uploadNodes = upstreamNodes.filter(n => n.type === NodeType.UPLOAD);
  for (const un of uploadNodes) {
    const urls = un.content.uploadedUrls || [];
    for (let i = 0; i < urls.length; i++) {
      addAsset(urls[i], 'prop', un.id, `上传${i + 1}`);
    }
  }

  return { assets, counter, assetLabelMap };
}
