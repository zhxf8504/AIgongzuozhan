import React, { useState, useCallback } from 'react';
import {
  BlendPromptConfig,
  BlendCharacterConfig,
  BlendColorBinding,
  BlendDepthRule,
  BlendLightingRule,
  BlendPositionLockStrength,
} from '../../types';
import { Plus, Trash2, ChevronDown, ChevronUp, AlertTriangle, Copy } from 'lucide-react';
import { buildBlendPrompt, getBlendPromptWarnings } from '../../utils/buildBlendPrompt';

// ============================================================
// 常量
// ============================================================

const COLOR_OPTIONS: { value: BlendColorBinding; label: string }[] = [
  { value: 'red', label: '红色人物' },
  { value: 'green', label: '绿色人物' },
  { value: 'blue', label: '蓝色人物' },
  { value: 'yellow', label: '黄色人物' },
  { value: 'purple', label: '紫色人物' },
  { value: 'orange', label: '橙色人物' },
  { value: 'white', label: '白色人物' },
  { value: 'black', label: '黑色人物' },
  { value: 'cyan', label: '青色人物' },
  { value: 'pink', label: '粉色人物' },
  { value: 'none', label: '不绑定' },
];

const DEPTH_RULE_OPTIONS: { value: BlendDepthRule; label: string }[] = [
  { value: 'darkNear_lightFar', label: '深色近，浅色远' },
  { value: 'lightNear_darkFar', label: '浅色近，深色远' },
  { value: 'spatialOnly', label: '仅控制空间，不控制明暗' },
];

const LIGHTING_RULE_OPTIONS: { value: BlendLightingRule; label: string }[] = [
  { value: 'nearDark_farBright', label: '近处暗，远处亮' },
  { value: 'nearBright_farDark', label: '近处亮，远处暗' },
  { value: 'natural', label: '自然场景光影' },
];

const POSITION_LOCK_OPTIONS: { value: BlendPositionLockStrength; label: string }[] = [
  { value: 'normal', label: '普通' },
  { value: 'strong', label: '强' },
  { value: 'veryStrong', label: '极强' },
];

const ASPECT_RATIO_OPTIONS = ['16:9', '9:16', '1:1', '4:3'];
const STYLE_OPTIONS = ['写实电影感', '动漫风格', '油画风格', '水彩风格', '赛博朋克', '中国风'];

const FORM_STYLES = {
  label: 'text-[9px] text-gray-500 font-black uppercase tracking-wider',
  sectionTitle: 'text-[10px] font-black text-orange-400 uppercase tracking-wider mb-2 flex items-center gap-1.5',
  select: 'bg-gray-900 border border-gray-800 rounded px-2 py-1.5 text-xs text-gray-300 outline-none focus:border-orange-500/60 appearance-none',
  input: 'bg-gray-900 border border-gray-800 rounded px-2 py-1.5 text-xs text-gray-300 outline-none focus:border-orange-500/60',
  row: 'flex items-center gap-2 mb-2',
  charCard: 'bg-gray-900/60 border border-gray-800 rounded-lg p-3 mb-2',
};

const MAX_CHARACTERS = 6;
const MIN_CHARACTERS = 1;

// ============================================================
// 工具函数
// ============================================================

function parseImageNumber(imageId: string): number {
  const m = imageId.match(/@图(\d+)/);
  return m ? Number(m[1]) : 999;
}

function getImageSelectOptions(imageIds: string[]) {
  return imageIds.map((id) => ({
    value: id,
    label: id,
  }));
}

// ============================================================
// 子组件：角色卡片
// ============================================================

interface CharacterRowProps {
  char: BlendCharacterConfig;
  index: number;
  imageIds: string[];
  isPrimary: boolean;
  onChange: (char: BlendCharacterConfig) => void;
  onRemove: () => void;
  canRemove: boolean;
}

const CharacterRow: React.FC<CharacterRowProps> = ({
  char,
  index,
  imageIds,
  isPrimary,
  onChange,
  onRemove,
  canRemove,
}) => {
  const imageOptions = getImageSelectOptions(imageIds).filter((opt) => opt.value !== '@图1');

  return (
    <div className={FORM_STYLES.charCard}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-orange-300">{char.roleName}</span>
        <button
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          disabled={!canRemove}
          className={`p-1 rounded transition-all ${
            canRemove
              ? 'text-gray-500 hover:text-red-400 hover:bg-red-500/10'
              : 'text-gray-700 cursor-not-allowed'
          }`}
          title={canRemove ? '删除角色' : '至少需要保留 1 个角色'}
        >
          <Trash2 size={12} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* 角色参考图 */}
        <div className="flex flex-col gap-1">
          <label className={FORM_STYLES.label}>角色参考图</label>
          <select
            className={FORM_STYLES.select}
            value={char.imageId}
            onChange={(e) => { e.stopPropagation(); onChange({ ...char, imageId: e.target.value }); }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <option value="">请选择</option>
            {imageOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>

        {/* 绑定位置 */}
        <div className="flex flex-col gap-1">
          <label className={FORM_STYLES.label}>绑定位置</label>
          <select
            className={FORM_STYLES.select}
            value={char.bindTo}
            onChange={(e) => { e.stopPropagation(); onChange({ ...char, bindTo: e.target.value as BlendColorBinding }); }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {COLOR_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 动作描述 */}
      <div className="flex flex-col gap-1 mt-2">
        <label className={FORM_STYLES.label}>
          动作描述 <span className="text-gray-600">(可选)</span>
        </label>
        <input
          className={`${FORM_STYLES.input} w-full`}
          placeholder="描述角色姿态、动作（为空则使用默认自然动作）"
          value={char.action}
          onChange={(e) => { e.stopPropagation(); onChange({ ...char, action: e.target.value }); }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        />
      </div>

      {/* 主参考标记 */}
      <div className="flex items-center gap-2 mt-2">
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => { e.stopPropagation(); onChange({ ...char }); }}
            onClick={(e) => e.stopPropagation()}
            className="accent-orange-500"
          />
          <span className="text-[10px] text-gray-400">主参考图</span>
        </label>
      </div>
    </div>
  );
};

// ============================================================
// 主组件：BlendPromptConfigPanel
// ============================================================

interface BlendPromptConfigPanelProps {
  config: BlendPromptConfig;
  imageIds: string[];
  onChange: (config: BlendPromptConfig) => void;
  onSave: () => void;
  onCancel: () => void;
}

export const BlendPromptConfigPanel: React.FC<BlendPromptConfigPanelProps> = ({
  config,
  imageIds,
  onChange,
  onSave,
  onCancel,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [showWarningConfirm, setShowWarningConfirm] = useState(false);
  // 手动编辑模式：本地 state 接管，避免依赖 config.advancedPromptEnabled
  const [manualEditMode, setManualEditMode] = useState<boolean>(!!config.advancedPromptEnabled);
  const [manualEditText, setManualEditText] = useState<string>(config.advancedPromptText || '');

  // ========== 基础设置变更 ==========
  const updateField = useCallback(<K extends keyof BlendPromptConfig>(
    field: K,
    value: BlendPromptConfig[K]
  ) => {
    onChange({ ...config, [field]: value });
  }, [config, onChange]);

  const setPrimaryImageForCharacter = useCallback((charId: string, isPrimary: boolean) => {
    if (isPrimary) {
      const char = config.characters.find((c) => c.id === charId);
      if (char) {
        onChange({ ...config, primaryImageId: char.imageId });
      }
    } else {
      // 不取消主参考，至少需要一个
    }
  }, [config, onChange]);

  // ========== 角色管理 ==========
  const addCharacter = useCallback(() => {
    if (config.characters.length >= MAX_CHARACTERS) return;

    const nextIndex = config.characters.length + 1;
    const colorOptions: BlendColorBinding[] = ['red', 'green', 'blue', 'yellow', 'purple', 'orange'];
    const nextColor = colorOptions[Math.min(nextIndex - 1, colorOptions.length - 1)];
    const unusedImageIds = imageIds.filter(
      (id) =>
        id !== '@图1' &&
        id !== config.sceneImageId &&
        id !== config.depthMapId &&
        !config.characters.some((c) => c.imageId === id)
    );
    const defaultImageId = unusedImageIds[Math.min(nextIndex - 1, unusedImageIds.length - 1)] || imageIds[nextIndex] || '';

    const newChar: BlendCharacterConfig = {
      id: `char_${Date.now()}_${nextIndex}`,
      roleIndex: nextIndex,
      roleName: `角色${nextIndex}`,
      imageId: defaultImageId,
      bindTo: nextColor,
      action: '',
    };

    onChange({ ...config, characters: [...config.characters, newChar] });
  }, [config, imageIds, onChange]);

  const updateCharacter = useCallback((charId: string, updatedChar: BlendCharacterConfig) => {
    onChange({
      ...config,
      characters: config.characters.map((c) => (c.id === charId ? updatedChar : c)),
    });
  }, [config, onChange]);

  const removeCharacter = useCallback((charId: string) => {
    if (config.characters.length <= MIN_CHARACTERS) return;
    const newChars = config.characters
      .filter((c) => c.id !== charId)
      .map((c, idx) => ({ ...c, roleIndex: idx + 1 }));
    onChange({ ...config, characters: newChars });
  }, [config, onChange]);

  const isComplexScene = config.characters.length >= 5;

  // ========== 保存处理 ==========
  const handleSave = useCallback(() => {
    const resolvedPrompt = buildBlendPrompt(config);
    const warns = getBlendPromptWarnings(config);

    if (warns.length > 0) {
      setWarnings(warns);
      setShowWarningConfirm(true);
      return;
    }

    onSave();
  }, [config, onSave]);

  const handleConfirmSave = useCallback(() => {
    setShowWarningConfirm(false);
    onSave();
  }, [onSave]);

  // ========== 高级模式预览 ==========
  const resolvedPromptText = showAdvanced ? buildBlendPrompt(config) : '';

  return (
    <div className="flex flex-col max-h-[75vh]">
      {/* 可滚动内容区 */}
      <div className="flex-1 overflow-y-auto px-1">
        {/* ========== 一、基础设置 ========== */}
        <div className="mb-4">
          <div className={FORM_STYLES.sectionTitle}>
            <span>一</span>
            <span>基础设置</span>
          </div>

          <div className="space-y-2 bg-gray-900/40 rounded-lg p-3 border border-gray-800">
            {/* 站位主图（固定） */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>站位主图 / 编辑底图</label>
              <div className="flex items-center gap-2">
                <span className="text-xs text-orange-300 font-bold">@图1</span>
                <span className="text-[9px] text-gray-600">(固定，不可修改)</span>
              </div>
            </div>

            {/* 遮罩图 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>遮罩图</label>
              <select
                className={FORM_STYLES.select}
                value={config.maskImageId ? 'uploaded' : 'auto'}
                onChange={(e) => {
                  e.stopPropagation();
                  // 简化处理：仅标记是否需要遮罩
                  updateField('maskImageId', e.target.value === 'auto' ? null : config.maskImageId);
                }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <option value="auto">自动生成</option>
                <option value="uploaded">用户上传</option>
              </select>
            </div>

            {/* 主参考图 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>主参考图</label>
              <select
                className={FORM_STYLES.select}
                value={config.primaryImageId}
                onChange={(e) => { e.stopPropagation(); updateField('primaryImageId', e.target.value); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {getImageSelectOptions(imageIds).filter((opt) => opt.value !== '@图1').map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* 场景参考图 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>场景参考图</label>
              <select
                className={FORM_STYLES.select}
                value={config.sceneImageId}
                onChange={(e) => { e.stopPropagation(); updateField('sceneImageId', e.target.value); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {getImageSelectOptions(imageIds).filter((opt) => opt.value !== '@图1').map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* 深度图 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>深度图</label>
              <select
                className={FORM_STYLES.select}
                value={config.depthMapId}
                onChange={(e) => { e.stopPropagation(); updateField('depthMapId', e.target.value); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {getImageSelectOptions(imageIds).filter((opt) => opt.value !== '@图1').map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* 画面比例 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>画面比例</label>
              <select
                className={FORM_STYLES.select}
                value={config.aspectRatio}
                onChange={(e) => { e.stopPropagation(); updateField('aspectRatio', e.target.value); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {ASPECT_RATIO_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>

            {/* 画面风格 */}
            <div className={FORM_STYLES.row}>
              <label className={FORM_STYLES.label} style={{ minWidth: 120 }}>画面风格</label>
              <select
                className={FORM_STYLES.select}
                value={config.style}
                onChange={(e) => { e.stopPropagation(); updateField('style', e.target.value); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {STYLE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* ========== 二、角色绑定与动作 ========== */}
        <div className="mb-4">
          <div className={FORM_STYLES.sectionTitle}>
            <span>二</span>
            <span>角色绑定与动作</span>
            <span className="ml-auto text-[9px] text-gray-500">
              {config.characters.length} / {MAX_CHARACTERS}
            </span>
          </div>

          {/* 复杂场景提示 */}
          {isComplexScene && (
            <div className="mb-2 bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-3 py-2 flex items-start gap-2">
              <AlertTriangle size={12} className="text-yellow-500 mt-0.5 flex-shrink-0" />
              <span className="text-[10px] text-yellow-400">
                当前为复杂多人场景，生成稳定性可能下降，建议减少角色数量或简化动作描述。
              </span>
            </div>
          )}

          {/* 角色列表 */}
          {config.characters.map((char, idx) => (
            <CharacterRow
              key={char.id}
              char={char}
              index={idx}
              imageIds={imageIds}
              isPrimary={char.imageId === config.primaryImageId}
              onChange={(updated) => {
                updateCharacter(char.id, updated);
                // 如果这个角色的图片被设为主参考图
                if (updated.imageId === config.primaryImageId) {
                  // 主参考不变
                }
              }}
              onRemove={() => removeCharacter(char.id)}
              canRemove={config.characters.length > MIN_CHARACTERS}
            />
          ))}

          {/* 添加角色按钮 */}
          <button
            onClick={(e) => { e.stopPropagation(); addCharacter(); }}
            disabled={config.characters.length >= MAX_CHARACTERS}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border-2 border-dashed text-xs font-bold uppercase tracking-wider transition-all ${
              config.characters.length >= MAX_CHARACTERS
                ? 'border-gray-800 text-gray-700 cursor-not-allowed'
                : 'border-gray-700 text-gray-400 hover:border-orange-500/60 hover:text-orange-400'
            }`}
          >
            <Plus size={14} />
            <span>添加角色</span>
            {config.characters.length >= MAX_CHARACTERS && (
              <span className="text-[9px] text-gray-600 ml-2">(最多 6 个角色)</span>
            )}
          </button>
        </div>

        {/* ========== 三、空间与光影控制 ========== */}
        <div className="mb-4">
          <div className={FORM_STYLES.sectionTitle}>
            <span>三</span>
            <span>空间与光影控制</span>
          </div>

          <div className="space-y-3 bg-gray-900/40 rounded-lg p-3 border border-gray-800">
            <div className="grid grid-cols-2 gap-3">
              {/* 深度规则 */}
              <div className="flex flex-col gap-1">
                <label className={FORM_STYLES.label}>深度规则</label>
                <select
                  className={FORM_STYLES.select}
                  value={config.depthRule}
                  onChange={(e) => { e.stopPropagation(); updateField('depthRule', e.target.value as BlendDepthRule); }}
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {DEPTH_RULE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              {/* 光影规则 */}
              <div className="flex flex-col gap-1">
                <label className={FORM_STYLES.label}>光影规则</label>
                <select
                  className={FORM_STYLES.select}
                  value={config.lightingRule}
                  onChange={(e) => { e.stopPropagation(); updateField('lightingRule', e.target.value as BlendLightingRule); }}
                  onClick={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {LIGHTING_RULE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* 位置锁定强度（V4 新增） */}
            <div className="flex flex-col gap-1">
              <label className={FORM_STYLES.label}>位置锁定强度（V4）</label>
              <select
                className={`${FORM_STYLES.select} ${
                  (config.positionLockStrength || 'strong') === 'veryStrong'
                    ? 'border-red-500/60 text-red-300'
                    : (config.positionLockStrength || 'strong') === 'strong'
                    ? 'border-orange-500/60 text-orange-300'
                    : ''
                }`}
                value={config.positionLockStrength || 'strong'}
                onChange={(e) => { e.stopPropagation(); updateField('positionLockStrength', e.target.value as BlendPositionLockStrength); }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                {POSITION_LOCK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              {(config.positionLockStrength || 'strong') === 'veryStrong' && (
                <span className="text-[9px] text-red-400 mt-1">
                  ⚠️ 极强模式：位置优先级高于画面美观，角色必须优先服从站位图和深度图
                </span>
              )}
              {(config.positionLockStrength || 'strong') === 'strong' && (
                <span className="text-[9px] text-orange-400 mt-1">
                  强模式：角色位置和前后关系是强约束，不可为了构图美感而偏移
                </span>
              )}
              {(config.positionLockStrength || 'strong') === 'normal' && (
                <span className="text-[9px] text-gray-500 mt-1">
                  普通模式：AI 有适度自由度，但位置图和深度图仍为参考
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ========== 四、高级提示词设置 ========== */}
        <div className="mb-4">
          <button
            className="w-full flex items-center justify-between px-3 py-2 bg-gray-900/40 border border-gray-800 rounded-lg hover:border-orange-500/40 transition-all"
            onClick={(e) => { e.stopPropagation(); setShowAdvanced(!showAdvanced); }}
          >
            <span className={FORM_STYLES.sectionTitle + ' mb-0'}>
              <span>四</span>
              <span>高级提示词设置</span>
            </span>
            {showAdvanced ? <ChevronUp size={16} className="text-gray-500" /> : <ChevronDown size={16} className="text-gray-500" />}
          </button>

          {showAdvanced && (
            <div className="mt-2 bg-gray-900/60 rounded-lg p-3 border border-gray-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] text-gray-400 font-bold">
                  完整提示词预览
                  {manualEditMode && (
                    <span className="ml-2 text-orange-400">（手动编辑模式）</span>
                  )}
                </span>
                <button
                  className="flex items-center gap-1 text-[10px] text-gray-500 hover:text-orange-400 transition-all"
                  onClick={(e) => {
                    e.stopPropagation();
                    const textToCopy = manualEditMode ? manualEditText : resolvedPromptText;
                    navigator.clipboard.writeText(textToCopy).catch(() => {});
                  }}
                >
                  <Copy size={10} />
                  复制
                </button>
              </div>
              {manualEditMode ? (
                <textarea
                  className="w-full h-[250px] bg-gray-950 border border-orange-500/40 rounded-lg p-3 text-[10px] text-gray-200 font-mono whitespace-pre-wrap overflow-y-auto leading-relaxed focus:outline-none focus:border-orange-500"
                  value={manualEditText}
                  onChange={(e) => {
                    e.stopPropagation();
                    setManualEditText(e.target.value);
                    updateField('advancedPromptText', e.target.value);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  spellCheck={false}
                />
              ) : (
                <pre className="w-full h-[250px] bg-gray-950 border border-gray-800 rounded-lg p-3 text-[10px] text-gray-300 font-mono whitespace-pre-wrap overflow-y-auto leading-relaxed">
                  {resolvedPromptText}
                </pre>
              )}
              <div className="mt-2 flex items-start gap-2 bg-orange-500/5 border border-orange-500/20 rounded-lg px-3 py-2">
                <AlertTriangle size={10} className="text-orange-400 mt-0.5 flex-shrink-0" />
                <span className="text-[9px] text-orange-400/80">
                  高级模式会覆盖系统自动生成的提示词。修改不当可能导致人物身份、位置绑定、深度控制或光影规则失效。
                </span>
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  className="flex-1 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-[10px] font-bold rounded-lg uppercase tracking-wider transition-all"
                  onClick={(e) => {
                    e.stopPropagation();
                    // 手动编辑模式：本地 state + 同步父 config
                    setManualEditMode(true);
                    setManualEditText(resolvedPromptText);
                    updateField('advancedPromptEnabled', true);
                    updateField('advancedPromptText', resolvedPromptText);
                  }}
                >
                  手动编辑
                </button>
                <button
                  className="flex-1 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-[10px] font-bold rounded-lg uppercase tracking-wider transition-all"
                  onClick={(e) => {
                    e.stopPropagation();
                    // 恢复默认：关闭本地编辑 + 同步父 config
                    setManualEditMode(false);
                    setManualEditText('');
                    updateField('advancedPromptEnabled', false);
                    updateField('advancedPromptText', '');
                  }}
                >
                  恢复默认模板
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ========== 底部按钮 ========== */}
      <div className="flex gap-3 pt-3 border-t border-gray-800 mt-2">
        <button
          onClick={(e) => { e.stopPropagation(); handleSave(); }}
          className="flex-1 bg-orange-600 hover:bg-orange-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
        >
          保存配置
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onCancel(); }}
          className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
        >
          取消
        </button>
      </div>

      {/* ========== 警告确认弹窗 ========== */}
      {showWarningConfirm && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 backdrop-blur-sm" onClick={() => setShowWarningConfirm(false)}>
          <div
            className="w-[500px] bg-[#1a1a1a] border border-yellow-500/40 rounded-2xl shadow-2xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle size={20} className="text-yellow-400" />
              <h3 className="text-sm font-black text-yellow-400 uppercase tracking-wider">配置警告</h3>
            </div>
            <div className="mb-4 max-h-[300px] overflow-y-auto">
              {warnings.map((w, i) => (
                <div key={i} className="text-xs text-gray-300 mb-1.5 flex items-start gap-2">
                  <span className="text-yellow-500 mt-0.5">•</span>
                  <span>{w}</span>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-gray-500 mb-4">是否确认继续？</p>
            <div className="flex gap-3">
              <button
                onClick={(e) => { e.stopPropagation(); handleConfirmSave(); }}
                className="flex-1 bg-yellow-600 hover:bg-yellow-500 text-white text-xs font-bold py-2.5 rounded-lg uppercase tracking-wider transition-all"
              >
                确认继续
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); setShowWarningConfirm(false); }}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold py-2.5 rounded-lg uppercase tracking-wider transition-all"
              >
                返回修改
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
