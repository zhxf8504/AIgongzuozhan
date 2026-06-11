/**
 * 细节重绘节点UI组件（简化版）
 * 版本：v3.4.1
 * 更新日期：2026-01-18
 * 更新日期：2026-01-20（UI显示优化）
 *
 * 只负责显示图片预览和状态，参数控制已移至NodeCard统一参数框
 * 输入图片以缩略图形式显示在节点外部左上角（由NodeCard渲染）
 * 输出图片显示在节点画面预览框中心
 */

import React from 'react';
import { AlertCircle, CheckCircle, Image as ImageIcon, Loader2, Maximize2 } from 'lucide-react';

/**
 * 节点Props
 */
interface DetailRefineNodeProps {
  nodeId: string;
  inputImage?: string;
  outputImage?: string;
  status?: string;
  progress?: number;
  errorMessage?: string;
  onImageClick?: (imageUrl: string) => void; // ✨ 新增：图片点击放大回调
}

/**
 * 细节重绘节点组件（仅显示图片和状态）
 */
export const DetailRefineNode: React.FC<DetailRefineNodeProps> = ({
  inputImage,
  outputImage,
  status,
  progress = 0,
  errorMessage,
  onImageClick, // ✨ 新增：接收图片点击回调
}) => {
  /**
   * 获取状态文本
   */
  const getStatusText = (): string => {
    if (!status) return '待提交';

    const displayMap: Record<string, string> = {
      queued: '排队中...',
      submitted: '已提交到云端',
      running: `处理中 (${progress}%)`,
      processing: `处理中 (${progress}%)`,
      uploading: '上传结果中...',
      succeeded: '完成',
      completed: '完成',
      failed: '失败',
      cancelled: '已取消',
    };

    return displayMap[status] || status;
  };

  return (
    <div className="space-y-3">
      {/* 图片预览区域 - 只显示输出结果 */}
      <div>
        <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group">
          {outputImage ? (
            <>
              {/* 输出图片：修复后的完整图片 */}
              <img
                src={outputImage}
                alt="细节重绘结果"
                className="w-full h-full object-contain"
              />
              {/* 完成角标 */}
              <div className="absolute top-2 right-2">
                <CheckCircle className="w-5 h-5 text-green-400" />
              </div>
              {/* ✨ 悬浮放大按钮 */}
              {onImageClick && (
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onImageClick(outputImage);
                    }}
                    className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                    title="点击放大"
                  >
                    <Maximize2 size={18} />
                  </button>
                </div>
              )}
            </>
          ) : status && (status === 'queued' || status === 'submitted' || status === 'running' || status === 'processing' || status === 'uploading') ? (
            <>
              {/* 处理中状态 */}
              <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center gap-2">
                <Loader2 className="w-8 h-8 text-blue-400 animate-spin" />
                <span className="text-xs text-white font-bold">{getStatusText()}</span>
                {progress > 0 && (
                  <div className="w-32 h-1.5 bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-300"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* 占位符：等待画面 */}
              <div className="flex flex-col items-center gap-2 text-gray-700">
                <ImageIcon size={40} strokeWidth={1} />
                <span className="text-[10px] font-bold uppercase tracking-widest">等待画面</span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 错误信息 */}
      {errorMessage && (
        <div className="p-3 bg-red-900/20 border border-red-700 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="text-xs text-red-400 font-medium mb-1">修复失败</div>
              <div className="text-xs text-red-300">{errorMessage}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DetailRefineNode;
