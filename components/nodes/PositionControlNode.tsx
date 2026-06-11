// 3D站位控制节点卡片

import React, { useEffect, useCallback, useRef } from 'react';
import { NodeData, NodeType, Connection } from '../../types';
import { PositionNodeData } from '../../types/positionControl';

interface PositionControlNodeProps {
  node: NodeData;
  allNodes: NodeData[];
  connections: Connection[];
  onUpdateContent: (content: any) => void;
  onImageClick: (imageUrl: string) => void;
}

export const PositionControlNode: React.FC<PositionControlNodeProps> = ({
  node,
  allNodes,
  connections,
  onUpdateContent,
  onImageClick,
}) => {
  const editorWindowRef = useRef<Window | null>(null);

  // 从 node.content 初始化 PositionNodeData
  const getPositionData = useCallback((): PositionNodeData => {
    const c = node.content;
    return {
      nodeType: 'position_control',
      characters: c?.characters || [],
      camera: c?.camera || { position: [0, 2.2, 8], rotation: [0, 0, 0], fov: 45 },
      environment: c?.environment || { groundEnabled: true, gridEnabled: true },
      depthMode: c?.depthMode || 'near_white',
      exportSettings: c?.exportSettings || {
        width: 1280,
        height: 720,
        aspectRatio: '16:9',
        linkedToBlendAspectRatio: false,
        source: 'manual',
      },
      exports: c?.exports,
      dirty: c?.dirty || false,
      lastEditedAt: c?.lastEditedAt || new Date().toISOString(),
      lastExportedAt: c?.lastExportedAt,
      exportSnapshot: c?.exportSnapshot,
    };
  }, [node.content]);

  // 获取 BLEND 节点的画幅比例（用于关联导出设置）
  const blendAspectRatio = (() => {
    const blendConnections = connections.filter(c =>
      c.sourceId === node.id &&
      allNodes.find(n => n.id === c.targetId)?.type === NodeType.BLEND
    );
    if (blendConnections.length > 0) {
      const blendNode = allNodes.find(n => n.id === blendConnections[0].targetId);
      if (blendNode) {
        return blendNode.content?.aspectRatio || '16:9';
      }
    }
    return undefined;
  })();

  const positionData = getPositionData();

  // 打开编辑器窗口
  const openEditor = useCallback(() => {
    // 如果已有窗口打开，聚焦它
    if (editorWindowRef.current && !editorWindowRef.current.closed) {
      editorWindowRef.current.focus();
      return;
    }

    // 将 initialData 编码到 URL hash
    const hash = btoa(encodeURIComponent(JSON.stringify(positionData)));
    const params = new URLSearchParams();
    if (blendAspectRatio) {
      params.set('blendAspectRatio', blendAspectRatio);
    }
    const url = `/position-editor.html#${hash}${params.toString() ? '?' + params.toString() : ''}`;

    const newWindow = window.open(
      url,
      `position_editor_${node.id}`,
      'width=1400,height=900,resizable=yes,scrollbars=yes'
    );
    if (newWindow) {
      editorWindowRef.current = newWindow;
    }
  }, [positionData, blendAspectRatio, node.id]);

  // 监听来自编辑器窗口的 postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;

      if (event.data.type === 'POSITION_EDITOR_SAVE') {
        onUpdateContent(event.data.data);
      }
      // CANCEL 不需要处理，窗口已关闭
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onUpdateContent]);

  // 清理引用当窗口关闭
  useEffect(() => {
    const checkInterval = setInterval(() => {
      if (editorWindowRef.current && editorWindowRef.current.closed) {
        editorWindowRef.current = null;
      }
    }, 1000);
    return () => clearInterval(checkInterval);
  }, []);

  return (
    <>
      {/* 节点内容区 */}
      <div className="space-y-3">
        {/* 小人数量 & 状态 & 编辑器按钮 */}
        <div className="flex items-center gap-2">
          <div className="flex-1 text-[11px] text-gray-400">
            小人数量: <span className="text-white font-bold">{positionData.characters.length}</span>
          </div>
          {positionData.dirty && (
            <span className="text-[9px] bg-yellow-500/20 text-yellow-400 px-1.5 py-0.5 rounded font-bold">
              未重新导出
            </span>
          )}
          {positionData.lastExportedAt && (
            <span className="text-[9px] text-green-500">
              已导出
            </span>
          )}
          <button
            onClick={openEditor}
            className="px-2 py-0.5 text-[10px] bg-cyan-600 hover:bg-cyan-500 text-white rounded font-bold transition-all"
          >
            进入编辑器
          </button>
        </div>

        {/* 缩略图预览 */}
        {positionData.exports?.currentViewImage && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[9px] text-gray-500 font-bold mb-1 block">视角图</label>
              <div className="relative aspect-video bg-gray-900 rounded border border-cyan-500/30 overflow-hidden cursor-pointer"
                onClick={() => {
                  if (positionData.exports?.currentViewImage && positionData.exports.currentViewImage.kind === 'base64') {
                    onImageClick(`data:image/png;base64,${positionData.exports.currentViewImage.data}`);
                  }
                }}
              >
                <img
                  src={positionData.exports.currentViewImage.kind === 'base64'
                    ? `data:image/png;base64,${positionData.exports.currentViewImage.data}`
                    : ''}
                  alt="视角图"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div>
              <label className="text-[9px] text-gray-500 font-bold mb-1 block">深度图</label>
              <div className="relative aspect-video bg-gray-900 rounded border border-cyan-500/30 overflow-hidden cursor-pointer"
                onClick={() => {
                  if (positionData.exports?.depthMapImage && positionData.exports.depthMapImage.kind === 'base64') {
                    onImageClick(`data:image/png;base64,${positionData.exports.depthMapImage.data}`);
                  }
                }}
              >
                <img
                  src={positionData.exports.depthMapImage?.kind === 'base64'
                    ? `data:image/png;base64,${positionData.exports.depthMapImage.data}`
                    : ''}
                  alt="深度图"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        )}

        {!positionData.exports?.currentViewImage && (
          <div className="flex flex-col items-center gap-2 py-6 bg-cyan-500/5 border border-cyan-500/20 rounded-xl text-center">
            <div className="text-[10px] text-gray-600 font-bold uppercase tracking-widest">等待导出</div>
            <div className="text-[9px] text-gray-700">进入编辑器创建小人并导出</div>
          </div>
        )}
      </div>
    </>
  );
};
