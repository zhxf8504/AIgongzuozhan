/**
 * 多角度调整节点UI组件
 * 基于 RunningHub + Qwen Multiangle Camera 工作流
 * 工作流ID：2040756351814602754
 *
 * 核心节点：
 *   - 节点41 (LoadImage): 输入图片
 *   - 节点126 (QwenMultiangleCameraNode): horizontalAngle / verticalAngle / zoom
 */

import React from 'react';
import { AlertCircle, CheckCircle, Image as ImageIcon, Loader2, Maximize2, RotateCcw } from 'lucide-react';

interface MultiAngleNodeProps {
  nodeId: string;
  inputImage?: string;
  outputImage?: string;
  status?: string;
  progress?: number;
  errorMessage?: string;
  onImageClick?: (imageUrl: string) => void;
}

export const MultiAngleNode: React.FC<MultiAngleNodeProps> = ({
  inputImage,
  outputImage,
  status,
  progress = 0,
  errorMessage,
  onImageClick,
}) => {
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
      {/* 输出图片预览区域 */}
      <div>
        <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group">
          {outputImage ? (
            <>
              <img
                src={outputImage}
                alt="多角度调整结果"
                className="w-full h-full object-contain"
              />
              <div className="absolute top-2 right-2">
                <CheckCircle className="w-5 h-5 text-green-400" />
              </div>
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
          ) : status && ['queued', 'submitted', 'running', 'processing', 'uploading'].includes(status) ? (
            <div className="absolute inset-0 bg-gray-900 flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-8 h-8 text-teal-400 animate-spin" />
              <span className="text-xs text-white font-bold">{getStatusText()}</span>
              {progress > 0 && (
                <div className="w-32 h-1.5 bg-gray-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-teal-500 transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-gray-700">
              <RotateCcw size={40} strokeWidth={1} />
              <span className="text-[10px] font-bold uppercase tracking-widest">等待画面</span>
            </div>
          )}
        </div>
      </div>

      {/* 错误信息 */}
      {errorMessage && (
        <div className="p-3 bg-red-900/20 border border-red-700 rounded-lg">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="text-xs text-red-400 font-medium mb-1">生成失败</div>
              <div className="text-xs text-red-300">{errorMessage}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MultiAngleNode;
