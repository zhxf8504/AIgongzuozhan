import React from 'react';
import { createPortal } from 'react-dom';
import { NodeType, BlendImage, NodeData } from '../../types';
import {
  Maximize2,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { generateBlendImage } from '../../services/geminiService';
import { generateBlendImageEnhanced } from '../../services/blendEnhancedService';
import { autoSaveGeneratedMedia } from '../../services/autoSaveService';
import { collectAvailableImageAssets } from '../../utils/collectAvailableImageAssets';
import { resolvePromptBindings } from '../../utils/resolvePromptBindings';
import { resolveMentionStatus } from '../../utils/resolveMentionStatus';
import { validateBlendBindings } from '../../utils/validateBlendBindings';
import { mergeBindings } from '../../utils/mergeBindings';
import { cleanupMentions, findUnboundMentions } from '../../utils/findUnboundMentions';
import { IMAGE_MODELS } from '../../constants';

// 样式常量
const FORM_STYLES = {
  label: "text-[9px] text-gray-500 font-black uppercase tracking-wider",
  select: "bg-gray-900 border border-gray-800 rounded px-2 py-1.5 text-xs text-gray-300 outline-none focus:border-gray-600 appearance-none",
  textarea: "w-full bg-gray-900 border border-gray-800 rounded-lg p-2 text-xs leading-relaxed focus:outline-none resize-none",
  fieldWrapper: "flex flex-col gap-1",
} as const;

// 获取节点的有效输出图片（与 NodeCard 中的逻辑一致）
function getNodeOutputImage(node: NodeData): string | undefined {
  if (node.content.image) return node.content.image;
  if ((node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && node.content.referenceImage) {
    return node.content.referenceImage;
  }
  // 3D 站位控制节点：导出视角图作为对外输出
  if (node.type === NodeType.POSITION_CONTROL && node.content.exports?.currentViewImage) {
    const v = node.content.exports.currentViewImage;
    return `data:${v.mimeType};base64,${v.data}`;
  }
  return undefined;
}

// 获取站位节点的深度图（仅 POSITION_CONTROL，作为辅助参考）
function getPositionDepthImage(node: NodeData): string | undefined {
  if (node.type !== NodeType.POSITION_CONTROL) return undefined;
  const d = node.content.exports?.depthMapImage;
  if (!d) return undefined;
  return `data:${d.mimeType};base64,${d.data}`;
}

// 进度指示器
const ProgressIndicator: React.FC<{
  progressInfo?: {
    stage: 'submitting' | 'queued' | 'processing' | 'finalizing';
    progress: number;
    elapsedTime: number;
    estimatedTime?: number;
    stageDescription?: string;
  };
  defaultMessage: string;
}> = ({ progressInfo, defaultMessage }) => {
  return (
    <div className="flex flex-col items-center gap-2">
      {progressInfo ? (
        <>
          <div className="flex items-center gap-2">
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-orange-500 border-t-transparent" />
            <span className="text-[10px] text-gray-400 font-bold">
              {progressInfo.stageDescription || defaultMessage}
            </span>
          </div>
          {progressInfo.progress > 0 && (
            <div className="w-32 h-1.5 bg-gray-800 rounded-full overflow-hidden mt-1">
              <div className="h-full bg-orange-500 transition-all duration-300" style={{ width: `${progressInfo.progress}%` }} />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="animate-spin rounded-full h-5 w-5 border-2 border-orange-500 border-t-transparent" />
          <span className="text-[10px] text-gray-400 font-bold">{defaultMessage}</span>
        </>
      )}
    </div>
  );
};

interface BlendNodeOutputProps {
  node: NodeData;
  isProcessing: boolean;
  onImageClick: (imageUrl: string) => void;
}

export const BlendNodeOutput: React.FC<BlendNodeOutputProps> = ({
  node,
  isProcessing,
  onImageClick,
}) => (
  <div className="space-y-3">
    <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
      {node.content.image ? (
        <>
          <img
            src={node.content.image}
            alt="Blended"
            loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"
          />
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <button
              onClick={() => onImageClick(node.content.image)}
              className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
            >
              <Maximize2 size={18} />
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-center gap-2 text-gray-700">
          <ImageIcon size={40} strokeWidth={1} />
          <span className="text-[10px] font-bold uppercase tracking-widest">等待溶图</span>
        </div>
      )}
      {isProcessing && (
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
          <ProgressIndicator
            progressInfo={node.progressInfo}
            defaultMessage="AI 正在融合"
          />
          <span className="text-[10px] text-gray-500">确保人物场景一致性...</span>
        </div>
      )}
    </div>
  </div>
);

interface BlendNodeParamsProps {
  node: NodeData;
  allNodes: NodeData[];
  isProcessing: boolean;
  onUpdateContent: (content: any) => void;
  onConsumePoints: (amount: number, description?: string) => Promise<boolean>;
  onImageClick: (imageUrl: string) => void;
  onOpenAnnotationEditor: (url: string, index: number, source: string) => void;
  onLoadTemplate: () => void;
  onSaveTemplate: () => void;
  GenerateButton: React.FC<{ label: string; disabled?: boolean; onClick: () => void; nodeColor: string }>;
  onParamsInteraction: () => void;
  onProcessingStart?: () => void;
  onProcessingComplete?: () => void;
  nodeColor: string;
}

export const BlendNodeParams: React.FC<BlendNodeParamsProps> = ({
  node,
  allNodes,
  onUpdateContent,
  onConsumePoints,
  onImageClick,
  onOpenAnnotationEditor,
  onLoadTemplate,
  onSaveTemplate,
  GenerateButton,
  onParamsInteraction,
  onProcessingStart,
  onProcessingComplete,
  nodeColor,
}) => {
  // ========== 溶图生成逻辑（从 NodeCard handleAction 中提取） ==========
  const handleGenerate = async () => {
    console.log('🎨 [溶图 Stable Fusion 2.0] ========== 开始溶图流程 ==========');

    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
    console.log('📊 [溶图] 上游节点总数:', upstreamNodes.length);

    const characterNodes = upstreamNodes.filter(n => n.type === NodeType.CHARACTER && getNodeOutputImage(n));
    const sceneNodes = upstreamNodes.filter(n => n.type === NodeType.SCENE && getNodeOutputImage(n));
    const positionNodes = upstreamNodes.filter(n => n.type === NodeType.POSITION_CONTROL && getNodeOutputImage(n));
    const uploadNodes = upstreamNodes.filter(n =>
      n.type === NodeType.UPLOAD &&
      (n.content.uploadedUrls?.length > 0 || n.content.image)
    );

    console.log('📊 [溶图] 角色节点(有输出图片):', characterNodes.length, '个');
    console.log('📊 [溶图] 场景节点(有输出图片):', sceneNodes.length, '个');
    console.log('📊 [溶图] 站位节点(有视角图):', positionNodes.length, '个');
    console.log('📊 [溶图] 上传节点:', uploadNodes.length, '个');

    if (characterNodes.length === 0) {
      alert('溶图必须至少连接 1 个已生成图片的角色节点（CHARACTER）。\n仅连接 3D 站位 / 场景 / 上传等参考图无法保证角色一致性，请先在角色节点生成图片后再溶图。');
      return;
    }

    let blendImages: BlendImage[] = [];
    let imgIdx = 0;

    if (node.content.referenceImages && node.content.referenceImages.length > 0) {
      // 🔧 修复：用 url → 上游节点反查真实类型，不再按 idx 猜
      // 之前的实现把"标注后的图片数组"按 idx 强行打成 character/scene/reference，
      // 当用户上游同时连了 POSITION_CONTROL/SCENE/CHARACTER 时，会把站位图错误标成 character，
      // 导致排序后第一张是位置参考图，最终生成图丢失角色和场景（仅复刻位置图）。
      const characterUrlSet = new Set(characterNodes.map(n => getNodeOutputImage(n)).filter(Boolean) as string[]);
      const sceneUrlSet = new Set(sceneNodes.map(n => getNodeOutputImage(n)).filter(Boolean) as string[]);
      const positionViewUrlSet = new Set(positionNodes.map(n => getNodeOutputImage(n)).filter(Boolean) as string[]);
      const positionDepthUrlSet = new Set(positionNodes.map(n => getPositionDepthImage(n)).filter(Boolean) as string[]);
      const uploadUrlSet = new Set<string>();
      uploadNodes.forEach(n => {
        const urls = n.content.uploadedUrls || (n.content.image ? [n.content.image] : []);
        urls.forEach((u: string) => uploadUrlSet.add(u));
      });

      const inferRole = (url: string): BlendImage['role'] => {
        if (characterUrlSet.has(url)) return 'character';
        if (sceneUrlSet.has(url)) return 'scene';
        if (positionViewUrlSet.has(url)) return 'position_view';
        if (positionDepthUrlSet.has(url)) return 'depth_map';
        if (uploadUrlSet.has(url)) return 'upload';
        return 'reference';
      };
      const inferSourceNodeId = (url: string): string | undefined => {
        const hit = upstreamNodes.find(n => {
          if (getNodeOutputImage(n) === url) return true;
          if (getPositionDepthImage(n) === url) return true;
          const urls = n.content.uploadedUrls || [];
          return urls.includes(url);
        });
        return hit?.id;
      };
      const inferLabel = (url: string, role: BlendImage['role'], idx: number): string => {
        if (role === 'character') {
          const cn = characterNodes.find(n => getNodeOutputImage(n) === url);
          return cn?.content.name || `角色${idx + 1}`;
        }
        if (role === 'scene') {
          const sn = sceneNodes.find(n => getNodeOutputImage(n) === url);
          return sn?.content.name || `场景${idx + 1}`;
        }
        if (role === 'position_view') return `站位图${idx + 1}`;
        if (role === 'depth_map') return `深度图${idx + 1}`;
        if (role === 'upload') return `上传${idx + 1}`;
        return `参考${idx + 1}`;
      };

      blendImages = node.content.referenceImages.map((url: string, idx: number) => {
        const role = inferRole(url);
        return {
          url,
          role,
          label: inferLabel(url, role, idx),
          priority: idx,
          sourceNodeId: inferSourceNodeId(url),
          annotated: true,
        };
      });
      console.log('📊 [溶图] 使用 referenceImages（含标注，role 按 url 反查）:', blendImages.length, '张');
      console.log('📊 [溶图] role 分布:', blendImages.reduce<Record<string, number>>((acc, img) => {
        acc[img.role] = (acc[img.role] || 0) + 1; return acc;
      }, {}));
    } else {
      // 角色：不限制张数（在 18 张总额度内）
      for (const cn of characterNodes) {
        const imgUrl = getNodeOutputImage(cn);
        if (imgUrl) {
          blendImages.push({
            url: imgUrl,
            role: 'character',
            label: cn.content.name || `角色${imgIdx + 1}`,
            priority: 0,
            sourceNodeId: cn.id,
            annotated: false
          });
          imgIdx++;
        }
      }
      // 场景：最多 1 张（取第一个有效场景节点）
      let sceneAdded = 0;
      for (const sn of sceneNodes) {
        if (sceneAdded >= 1) break;
        const imgUrl = getNodeOutputImage(sn);
        if (imgUrl) {
          blendImages.push({
            url: imgUrl,
            role: 'scene',
            label: sn.content.name || `场景${imgIdx + 1}`,
            priority: 1,
            sourceNodeId: sn.id,
            annotated: false
          });
          imgIdx++;
          sceneAdded++;
        }
      }
      // 3D 站位：视角图最多 1 张 + 深度图最多 1 张
      let positionViewAdded = 0;
      let depthMapAdded = 0;
      for (const pn of positionNodes) {
        if (positionViewAdded < 1) {
          const viewUrl = getNodeOutputImage(pn);
          if (viewUrl) {
            blendImages.push({
              url: viewUrl,
              role: 'position_view',
              label: pn.content.name || `站位图${imgIdx + 1}`,
              priority: 1,
              sourceNodeId: pn.id,
              annotated: false
            });
            imgIdx++;
            positionViewAdded++;
          }
        }
        if (depthMapAdded < 1) {
          const depthUrl = getPositionDepthImage(pn);
          if (depthUrl) {
            blendImages.push({
              url: depthUrl,
              role: 'depth_map',
              label: `深度图${imgIdx + 1}`,
              priority: 2,
              sourceNodeId: pn.id,
              annotated: false
            });
            imgIdx++;
            depthMapAdded++;
          }
        }
        if (positionViewAdded >= 1 && depthMapAdded >= 1) break;
      }
      // 上传图：剩余额度
      for (const un of uploadNodes) {
        const uploadImgs = un.content.uploadedUrls || [un.content.image].filter(Boolean);
        for (let i = 0; i < uploadImgs.length; i++) {
          blendImages.push({
            url: uploadImgs[i],
            role: 'upload',
            label: `上传图片${i + 1}`,
            priority: 2,
            annotated: false
          });
          imgIdx++;
        }
      }
      console.log('📊 [溶图] 从上游节点收集图片:', blendImages.length, '张');
    }

    if (blendImages.length < 2) {
      alert(`溶图需要至少2张有效参考图，当前只有${blendImages.length}张。请连接更多上游节点。`);
      return;
    }

    blendImages.sort((a, b) => {
      const rolePriority: Record<string, number> = {
        character: 0,
        scene: 1,
        position_view: 2,
        depth_map: 3,
        reference: 4,
        upload: 5,
      };
      if (rolePriority[a.role] !== rolePriority[b.role]) {
        return rolePriority[a.role] - rolePriority[b.role];
      }
      return a.priority - b.priority;
    });

    // 总上限 18 张（角色不限张数 + 场景1张 + 站位1张 + 深度1张 + 上传若干）
    const MAX_BLEND_IMAGES = 18;
    if (blendImages.length > MAX_BLEND_IMAGES) {
      blendImages = blendImages.slice(0, MAX_BLEND_IMAGES);
      console.log(`📊 [溶图] 参考图超过${MAX_BLEND_IMAGES}张，只使用前${MAX_BLEND_IMAGES}张`);
    }

    console.log('📊 [溶图] 最终排序后图片:');
    blendImages.forEach((img, i) => console.log(`  [${i}] ${img.role}: ${img.label}`));

    // 🔧 加固：第 1 张必须是 character；同时打印 role 计数用于诊断
    const roleCounts = blendImages.reduce<Record<string, number>>((acc, img) => {
      acc[img.role] = (acc[img.role] || 0) + 1; return acc;
    }, {});
    console.log('📊 [溶图] role 计数:', roleCounts);
    if (blendImages[0].role !== 'character') {
      console.error('❌ [溶图] 第一张图片角色错误:', blendImages[0].role, blendImages[0].label);
      alert(`溶图失败：排序后第一张图片不是角色图片（实际是 ${blendImages[0].role}），请确保连接了有效的角色节点。`);
      return;
    }
    if ((roleCounts.character || 0) === 0) {
      alert('溶图失败：未识别到角色图片，请确保已连接 CHARACTER 节点且其图片已生成。');
      return;
    }

    const success = await onConsumePoints(500, '生成溶图');
    if (!success) {
      console.error('❌ [溶图] 点数扣除失败');
      return;
    }

    // 🟣 进入正式生成阶段：立即显示等待遮罩（直到出图/失败为止）
    onProcessingStart?.();

    try {
      const userNote = node.content.userNote || '';

    // 仅保留用户的构图说明（USER COMPOSITION NOTE），去除原有的 REFERENCE MAP / HARD IDENTITY LOCK / COMPOSITION RULE / STRICT CONSTRAINTS / OUTPUT 等系统约束
    let blendPrompt = userNote ? `【USER COMPOSITION NOTE】\n${userNote}` : '';

    const model = node.content.model || 'gpt-image-2';

    console.log('📊 [溶图] 选择的模型:', model);
    console.log('📊 [溶图] 画幅比例:', node.content.aspectRatio || '16:9');
    console.log('📊 [溶图] 提示词长度:', blendPrompt.length, '字符');

    // 🔧 发送前最后一次断言：第一张必为 character（gpt-image-2 把第一张作为主参考）
    console.log('📊 [溶图] 即将发送的图片顺序:');
    blendImages.forEach((img, i) => {
      const tag = i === 0 ? '🥇 PRIMARY' : `   #${i + 1}`;
      console.log(`  ${tag} ${img.role}: ${img.label}`);
    });
    if (blendImages[0].role !== 'character') {
      console.error('❌ [溶图] 严重错误：发送前第一张仍非 character，已中止。', blendImages[0]);
      alert('溶图失败：第一张参考图必须是角色图，已中止以避免错误生成。');
      return;
    }

    // ========== 🟣 [溶图调试] 完整提示词与调用参数输出 ==========
    console.warn('%c🟣 [溶图] 即将发送给 AI 的完整提示词与参数（点击展开复制）',
      'color:#a855f7;font-weight:bold;font-size:13px;background:#1f1235;padding:4px 8px;border-radius:4px;');
    console.log('📦 [溶图调用参数]', {
      model,
      aspectRatio: node.content.aspectRatio || '16:9',
      promptLength: blendPrompt.length,
      imageCount: blendImages.length,
      hasUserNote: Boolean(node.content.userNote),
      userNote: node.content.userNote || '(无)',
    });
    console.log('🖼️ [溶图参考图顺序]');
    console.table(
      blendImages.map((img, i) => ({
        '#': i,
        role: img.role,
        label: img.label,
        priority: img.priority,
        urlPreview: (img.url || '').slice(0, 40) + '…',
      }))
    );
    console.log('📝 [溶图最终提示词 ↓↓↓ 完整内容]\n' + blendPrompt);
    console.log('📝 [溶图最终提示词 ↑↑↑ 结束，共 ' + blendPrompt.length + ' 字符]');
    // ========== 🟣 [溶图调试] 输出结束 ==========

    console.log('🔄 [溶图] 开始调用 generateBlendImage...');
    const blendedImage = await generateBlendImage(
      blendPrompt,
      blendImages,
      node.content.aspectRatio || '16:9',
      model
    );

    if (blendedImage) {
      console.log('✅ [溶图] 图片生成成功，长度:', blendedImage.length, '字符');
    } else {
      console.error('❌ [溶图] 图片生成失败，返回 null');
    }

    if (blendedImage) {
      try {
        const token = localStorage.getItem('dazzling_star_token');
        await fetch('/api/generations/record', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            type: 'image',
            engine: model.includes('kegeai') ? 'kegeai' : model.includes('volcano') ? 'volcano' : model.includes('minimax') ? 'minimax' : 'gemini',
            model: model,
            prompt: blendPrompt,
            result_url: blendedImage,
            points_consumed: 500,
            status: 'success'
          })
        });
      } catch (err) {
        console.error('记录生成历史失败:', err);
      }
    }

    const aspectRatioToSize: Record<string, string> = {
      '16:9': '1536x1024',
      '9:16': '1024x1536',
      '1:1': '1024x1024',
      '4:3': '1536x1024'
    };
    const size = aspectRatioToSize[node.content.aspectRatio || '16:9'] || '1536x1024';

    const fusionMeta = {
      orderedImages: blendImages.map(img => ({
        url: img.url,
        role: img.role,
        label: img.label,
        priority: img.priority
      })),
      finalPrompt: blendPrompt,
      model: model,
      size: size,
      failedImages: [] as string[],
      timestamp: new Date().toISOString()
    };

    onUpdateContent({
      ...node.content,
      prompt: blendPrompt,
      image: blendedImage,
      fusionMeta: fusionMeta,
      progressInfo: undefined
    });

    // 自动保存溶图后的图片到服务器
    if (blendedImage) {
      autoSaveGeneratedMedia({
        mediaUrl: blendedImage,
        mediaType: 'image',
        nodeType: NodeType.BLEND,
        nodeId: node.id,
      }).catch(() => {});
    }
    } catch (err) {
      console.error('❌ [溶图] 生成异常:', err);
      const message = err instanceof Error ? err.message : '溶图生成失败，请稍后重试';
      alert(`溶图失败：${message}`);
    } finally {
      // 清除等待状态（无论成功/失败/异常都关闭遮罩）
      if (onProcessingComplete) {
        onProcessingComplete();
      }
    }
  };

  // ========== 溶图参数面板 ==========
  const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

  // 提示词编辑器 state（参照 SEEDANCE_MULTIMODAL 的实现）
  const [showPromptEditor, setShowPromptEditor] = React.useState(false);
  const [editingPrompt, setEditingPrompt] = React.useState('');
  const [cursorPosition, setCursorPosition] = React.useState(0);
  const promptTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // 收集上游可用图片资产（用于 @ 提及菜单 - 已弃用，保留以兼容下游绑定）
  const availableAssets = React.useMemo(() => {
    const { assets } = collectAvailableImageAssets(node, allNodes, 0);
    return assets;
  }, [
    // 触发更新：上游节点连接变化、上游节点的图片状态变化
    node.inputIds?.join(','),
    upstreamNodes.map(n => `${n.id}:${n.content.image || ''}:${n.content.exports?.exportedAt || ''}:${n.content.uploadedUrls?.length || 0}`).join('|')
  ]);

  // 收集编辑器中要显示的可点击素材列表（与生成逻辑一致：角色不限+场景1+站位1+深度1+上传若干，总上限18）
  const pickerImages = React.useMemo(() => {
    const list: Array<{ url: string; label: string }> = [];
    let sceneCount = 0;
    let positionViewCount = 0;
    let depthMapCount = 0;
    upstreamNodes.forEach((n) => {
      // 角色 / 道具：不限张数
      if (n.type === NodeType.CHARACTER || n.type === NodeType.ITEM) {
        const url = n.content.image || n.content.referenceImage;
        if (url) list.push({ url, label: `图${list.length + 1}` });
      }
      // 场景：最多 1 张
      if (n.type === NodeType.SCENE && sceneCount < 1) {
        const url = n.content.image || n.content.referenceImage;
        if (url) {
          list.push({ url, label: `图${list.length + 1}` });
          sceneCount++;
        }
      }
      // 3D 站位：视角图最多 1 张 + 深度图最多 1 张
      if (n.type === NodeType.POSITION_CONTROL && n.content.exports?.currentViewImage) {
        if (positionViewCount < 1) {
          const v = n.content.exports.currentViewImage;
          list.push({ url: `data:${v.mimeType};base64,${v.data}`, label: `图${list.length + 1}` });
          positionViewCount++;
        }
        if (depthMapCount < 1 && n.content.exports?.depthMapImage) {
          const d = n.content.exports.depthMapImage;
          list.push({ url: `data:${d.mimeType};base64,${d.data}`, label: `图${list.length + 1}` });
          depthMapCount++;
        }
      }
      // 上传节点：所有 uploadedUrls
      if (n.type === NodeType.UPLOAD) {
        const urls = n.content.uploadedUrls || (n.content.image ? [n.content.image] : []);
        urls.forEach((u: string) => list.push({ url: u, label: `图${list.length + 1}` }));
      }
    });
    // 总上限 18
    return list.slice(0, 18);
  }, [
    node.inputIds?.join(','),
    upstreamNodes.map(n => `${n.id}:${n.content.image || ''}:${n.content.exports?.exportedAt || ''}:${n.content.uploadedUrls?.length || 0}`).join('|')
  ]);

  let blendRefImages: string[] = [];
  if (node.content.referenceImages && node.content.referenceImages.length > 0) {
    blendRefImages = [...node.content.referenceImages];
  } else {
    const characterNodes = upstreamNodes.filter(n => n.type === NodeType.CHARACTER && getNodeOutputImage(n));
    const sceneNodes = upstreamNodes.filter(n => n.type === NodeType.SCENE && getNodeOutputImage(n));
    const positionNodes = upstreamNodes.filter(n => n.type === NodeType.POSITION_CONTROL && getNodeOutputImage(n));
    const upNodes = upstreamNodes.filter(n =>
      n.type === NodeType.UPLOAD && (n.content.uploadedUrls?.length > 0 || n.content.image)
    );
    const positionRefs: string[] = [];
    for (const pn of positionNodes) {
      const v = getNodeOutputImage(pn); if (v) positionRefs.push(v);
      const d = getPositionDepthImage(pn); if (d) positionRefs.push(d);
    }
    blendRefImages = [
      ...characterNodes.map(n => getNodeOutputImage(n)!),
      ...sceneNodes.map(n => getNodeOutputImage(n)!),
      ...positionRefs,
      ...upNodes.flatMap(n => n.content.uploadedUrls || [n.content.image].filter(Boolean))
    ];
  }

  return (
    <div className="space-y-3">
      {blendRefImages.length > 0 ? (
        <div>
          <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
            上游参考图 ({blendRefImages.length})
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {blendRefImages.slice(0, 18).map((url: string, idx: number) => {
              const badgeColor = idx < 2 ? 'bg-purple-500' : 'bg-green-500';
              return (
                <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-orange-500/20 group">
                  <img src={url} alt={`参考 ${idx + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <div className={`absolute top-0.5 left-0.5 ${badgeColor} text-white text-[8px] font-black px-1 py-0.5 rounded`}>
                    [{idx + 1}]
                  </div>
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenAnnotationEditor(url, idx, 'blend');
                      }}
                      className="p-1.5 bg-purple-500/80 backdrop-blur-md rounded-full text-white hover:bg-purple-500 transition-all"
                      title="标注编辑器"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                      </svg>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onImageClick(url);
                      }}
                      className="p-1.5 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                      title="预览"
                    >
                      <Maximize2 size="14" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {blendRefImages.length > 18 && (
            <div className="text-[10px] text-orange-400 mt-1">最多支持18张，当前只使用前18张</div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2 py-6 bg-orange-500/5 border border-orange-500/20 rounded-xl text-center">
          <div className="text-[10px] text-gray-600 font-bold uppercase tracking-widest">连接上游节点以添加参考图</div>
          <div className="text-[9px] text-gray-700">连接角色/场景/上传节点</div>
        </div>
      )}

      <div className={FORM_STYLES.fieldWrapper}>
        <div className="flex items-center justify-between">
          <label className={FORM_STYLES.label}>补充说明</label>
          <TemplateButtonsInline
            onLoadTemplate={onLoadTemplate}
            onSaveTemplate={onSaveTemplate}
          />
        </div>
        <button
          className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg hover:border-orange-500/60 hover:bg-gray-800 transition-all group"
          onClick={(e) => {
            e.stopPropagation();
            setEditingPrompt(node.content.userNote || '');
            setCursorPosition((node.content.userNote || '').length);
            setShowPromptEditor(true);
            onParamsInteraction();
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <span className="text-xs text-gray-400 group-hover:text-gray-200 truncate flex-1 text-left font-mono">
            {node.content.userNote
              ? node.content.userNote.substring(0, 50) + (node.content.userNote.length > 50 ? '...' : '')
              : '点击编辑提示词...'}
          </span>
          <svg className="w-3.5 h-3.5 text-orange-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
        </button>
        <div className="text-[9px] text-gray-500 mt-1">
          点击素材插入 [图N] 标签，描述角色姿态、镜头、构图
        </div>
      </div>

      <div className={FORM_STYLES.fieldWrapper}>
        <label className={FORM_STYLES.label}>AI模型</label>
        <select
          className={FORM_STYLES.select}
          value={node.content.model || 'gpt-image-2'}
          onChange={(e) => {
            onUpdateContent({ model: e.target.value });
            onParamsInteraction();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>

      <div className={FORM_STYLES.fieldWrapper}>
        <label className={FORM_STYLES.label}>图片比例</label>
        <select
          className={FORM_STYLES.select}
          value={node.content.aspectRatio || '16:9'}
          onChange={(e) => {
            onUpdateContent({ aspectRatio: e.target.value });
            onParamsInteraction();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <option value="16:9">16:9 横屏</option>
          <option value="9:16">9:16 竖屏</option>
          <option value="1:1">1:1 正方形</option>
          <option value="4:3">4:3 传统</option>
        </select>
      </div>

      <GenerateButton label="溶图融合" onClick={handleGenerate} nodeColor={nodeColor} />

      {/* 提示词编辑器弹窗（参照 SEEDANCE_MULTIMODAL 实现） */}
      {showPromptEditor && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowPromptEditor(false)}
          onKeyDown={(e) => {
            // 仅阻止会影响画布的全局快捷键（保存、全选），允许复制/剪切/粘贴/撤销/重做等文本编辑操作
            if (e.ctrlKey || e.metaKey) {
              if (['s'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                e.stopPropagation();
              }
            }
          }}
        >
          <div
            className="w-[700px] bg-[#1a1a1a] border border-orange-500/40 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 bg-orange-500 rounded-full animate-pulse"></div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider">编辑提示词</h3>
                <span className="text-xs text-orange-400 font-bold">溶图融合</span>
              </div>
              <button
                onClick={() => setShowPromptEditor(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mb-4">
              {/* 引用素材面板 - 常驻显示 */}
              <div className="mb-3 bg-gray-800 border border-orange-500/40 rounded-xl p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-orange-400">选择引用素材</span>
                  <span className="text-[10px] text-gray-500">
                    已引用 {(editingPrompt.match(/\[图\d+\]/g) || []).length} 次
                  </span>
                </div>
                {pickerImages.length === 0 ? (
                  <div className="text-[11px] text-gray-500 text-center py-3">暂无上游图片，请先连接节点</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {pickerImages.slice(0, 9).map((img, imgIdx) => (
                      <div
                        key={imgIdx}
                        className="relative cursor-pointer rounded-lg overflow-hidden border-2 border-gray-600 hover:border-orange-500 transition-all group"
                        style={{ width: 64, height: 64 }}
                        onClick={() => {
                          const tag = `[${img.label}]`;
                          const before = editingPrompt.slice(0, cursorPosition);
                          const after = editingPrompt.slice(cursorPosition);
                          const newPrompt = before + tag + after;
                          const newCursorPos = cursorPosition + tag.length;
                          setEditingPrompt(newPrompt);
                          setCursorPosition(newCursorPos);
                          requestAnimationFrame(() => {
                            requestAnimationFrame(() => {
                              if (promptTextareaRef.current) {
                                promptTextareaRef.current.focus();
                                promptTextareaRef.current.selectionStart = newCursorPos;
                                promptTextareaRef.current.selectionEnd = newCursorPos;
                              }
                            });
                          });
                        }}
                      >
                        <img src={img.url} alt={img.label} className="w-full h-full object-cover" />
                        <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-[9px] text-white font-bold text-center py-0.5">
                          {img.label}
                        </div>
                        <div className="absolute inset-0 bg-orange-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="relative">
                <textarea
                  ref={promptTextareaRef}
                  className="w-full h-[300px] bg-gray-900 border border-orange-500/30 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-orange-500 resize-none font-mono"
                  placeholder="描述角色在场景中的位置、姿态、动作... 点击上方素材图片可插入引用标签"
                  value={editingPrompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pos = e.target.selectionStart ?? 0;
                    setEditingPrompt(val);
                    setCursorPosition(pos);
                  }}
                  onKeyUp={(e) => {
                    setCursorPosition(e.currentTarget.selectionStart ?? 0);
                  }}
                  onClick={(e) => {
                    setCursorPosition(e.currentTarget.selectionStart ?? 0);
                    e.stopPropagation();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                <span>字符数: {editingPrompt.length}</span>
                <span>已引用 {(editingPrompt.match(/\[图\d+\]/g) || []).length} 张素材</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  onUpdateContent({ userNote: editingPrompt });
                  setShowPromptEditor(false);
                }}
                className="flex-1 bg-orange-600 hover:bg-orange-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
              >
                保存
              </button>
              <button
                onClick={() => setShowPromptEditor(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

// 内联模板按钮组件（替代从 NodeCard 传递）
const TemplateButtonsInline: React.FC<{
  onLoadTemplate: () => void;
  onSaveTemplate: () => void;
}> = ({ onLoadTemplate, onSaveTemplate }) => (
  <div className="flex gap-1">
    <button
      onClick={(e) => { e.stopPropagation(); onLoadTemplate(); }}
      className="p-1 hover:bg-gray-800 rounded text-gray-500 hover:text-blue-400 transition-all"
      title="加载模板"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="7 10 12 15 17 10"/>
        <line x1="12" y1="15" x2="12" y2="3"/>
      </svg>
    </button>
    <button
      onClick={(e) => { e.stopPropagation(); onSaveTemplate(); }}
      className="p-1 hover:bg-gray-800 rounded text-gray-500 hover:text-green-400 transition-all"
      title="保存为模板"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
        <polyline points="17 21 17 13 7 13 7 21"/>
        <polyline points="7 3 7 8 15 8"/>
      </svg>
    </button>
  </div>
);
