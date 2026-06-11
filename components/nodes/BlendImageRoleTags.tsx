import React, { useMemo } from 'react';
import { BlendPromptConfig } from '../../types';

// ============================================================
// 素材缩略图下方用途标签
// ============================================================

interface BlendImageRoleTagsProps {
  imageIds: string[];
  config: BlendPromptConfig | null;
}

/**
 * 根据溶图 v3 配置，为每个素材生成用途标签
 */
export const BlendImageRoleTags: React.FC<BlendImageRoleTagsProps> = ({ imageIds, config }) => {
  const roleTags = useMemo(() => {
    if (!config) {
      // 没有配置时，显示默认编号
      return imageIds.map((id, idx) => ({
        imageId: id,
        tags: [`图${idx + 1}`],
      }));
    }

    return imageIds.map((id) => {
      const tags: string[] = [];
      const imageNum = getImageNumber(id);

      // @图1 固定标签
      if (id === config.baseImageId) {
        tags.push(`图${imageNum}`);
        tags.push('站位主图');
        tags.push('编辑底图');
        tags.push('mask作用对象');
        return { imageId: id, tags };
      }

      // 角色图
      const char = config.characters.find((c) => c.imageId === id);
      if (char) {
        const isPrimary = char.imageId === config.primaryImageId;
        tags.push(`图${imageNum}`);
        tags.push(char.roleName);
        if (isPrimary) tags.push('主参考');
        if (char.bindTo !== 'none') {
          const colorLabel = colorLabelMap[char.bindTo] || char.bindTo;
          tags.push(`绑定${colorLabel}`);
        }
        return { imageId: id, tags };
      }

      // 场景图
      if (id === config.sceneImageId) {
        tags.push(`图${imageNum}`);
        tags.push('场景图');
        return { imageId: id, tags };
      }

      // 深度图
      if (id === config.depthMapId) {
        tags.push(`图${imageNum}`);
        tags.push('深度图');
        return { imageId: id, tags };
      }

      // 主参考图（如果既不是角色图也不是特殊图）
      if (id === config.primaryImageId) {
        tags.push(`图${imageNum}`);
        tags.push('主参考图');
        return { imageId: id, tags };
      }

      // 遮罩图
      if (config.maskImageId && id === config.maskImageId) {
        tags.push(`图${imageNum}`);
        tags.push('遮罩图');
        return { imageId: id, tags };
      }

      // 未使用
      tags.push(`图${imageNum}`);
      tags.push('未使用');

      return { imageId: id, tags };
    });
  }, [imageIds, config]);

  if (roleTags.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {roleTags.map(({ imageId, tags }) => (
        <div
          key={imageId}
          className="bg-gray-900/80 border border-gray-800 rounded-md px-2 py-1 flex items-center gap-1"
        >
          <span className="text-[10px] font-black text-orange-400">{tags[0]}</span>
          <span className="text-[9px] text-gray-500">|</span>
          {tags.slice(1).map((tag, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="text-[8px] text-gray-600">|</span>}
              <span
                className={`text-[9px] font-bold ${
                  tag.includes('站位') || tag.includes('mask')
                    ? 'text-orange-300'
                    : tag.includes('场景')
                    ? 'text-green-400'
                    : tag.includes('深度')
                    ? 'text-blue-400'
                    : tag.includes('主参考')
                    ? 'text-yellow-300'
                    : tag.includes('未使用')
                    ? 'text-gray-600'
                    : 'text-gray-400'
                }`}
              >
                {tag}
              </span>
            </React.Fragment>
          ))}
        </div>
      ))}
    </div>
  );
};

// ============================================================
// 工具函数
// ============================================================

const colorLabelMap: Record<string, string> = {
  red: '红色',
  green: '绿色',
  blue: '蓝色',
  yellow: '黄色',
  purple: '紫色',
  orange: '橙色',
  white: '白色',
  black: '黑色',
  cyan: '青色',
  pink: '粉色',
  none: '',
};

function getImageNumber(imageId: string): number {
  const m = imageId.match(/@图(\d+)/);
  return m ? Number(m[1]) : 999;
}
