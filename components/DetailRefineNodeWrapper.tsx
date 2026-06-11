/**
 * 细节重绘节点 - Workspace 适配器
 * 版本：v3.4.1
 * 更新日期：2026-01-18
 *
 * 连接 DetailRefineNode 组件与 Workspace 画布系统
 */

import React, { useCallback } from 'react';
import { DetailRefineNode } from './nodes/DetailRefineNode';
import { NodeData } from '../types';

interface DetailRefineNodeWrapperProps {
  node: NodeData;
  onUpdateContent: (content: any) => void;
  onStatusChange?: (status: 'idle' | 'processing' | 'completed' | 'error') => void;
  onImageClick?: (imageUrl: string) => void; // ✨ 新增：图片点击放大回调
}

/**
 * 细节重绘节点包装器
 * 将 DetailRefineNode 集成到 Workspace 画布系统中
 */
export const DetailRefineNodeWrapper: React.FC<DetailRefineNodeWrapperProps> = ({
  node,
  onUpdateContent,
  onStatusChange,
  onImageClick, // ✨ 新增：接收图片点击回调
}) => {
  /**
   * 从输入节点获取图片
   */
  const getInputImage = useCallback((): string | undefined => {
    // 优先使用 inputImage（由handleAction设置）
    // 如果没有，尝试从上游节点获取
    return node.content.inputImage;
  }, [node.content.inputImage]);

  return (
    <DetailRefineNode
      nodeId={node.id}
      inputImage={getInputImage()}
      outputImage={node.content.outputImage}
      status={node.content.status}
      progress={node.content.progress}
      errorMessage={node.content.errorMessage}
      onImageClick={onImageClick} // ✨ 传递图片点击回调
    />
  );
};

export default DetailRefineNodeWrapper;
