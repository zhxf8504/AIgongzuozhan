// 3D站位控制全屏编辑器（左面板 + 中间画布 + 右面板 + 底部操作栏）

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { PositionControlExport, PositionNodeData, StandInCharacter } from '../../types/positionControl';
import { ImageInput } from '../../types/imageAsset';
import { PositionScene } from './PositionScene';
import { StandInCharacterMesh } from './StandInCharacterMesh';
import { CAMERA_PRESETS, STANDIN_COLORS, POSE_LABELS } from './CameraPresets';
import { exportPositionControl } from './exportPositionControl';

// 生成唯一 ID
function generateId(): string {
  return `char_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
}

// 坐标系标注提示
const AXIS_LABELS = 'X = 左右（左负右正） | Y = 上下（上正下负） | Z = 前后（前负后正） | Y轴旋转 = 朝向';

interface PositionControlEditorProps {
  initialData: PositionNodeData;
  onSave: (data: PositionNodeData) => void;
  onCancel: () => void;
  blendNodeAspectRatio?: string;
}

export const PositionControlEditor: React.FC<PositionControlEditorProps> = ({
  initialData,
  onSave,
  onCancel,
  blendNodeAspectRatio,
}) => {
  // 使用 draft（撤销/重做支持）
  const [draft, setDraft] = useState<PositionNodeData>(() => structuredClone(initialData));
  const [history, setHistory] = useState<PositionNodeData[]>([]);
  const [future, setFuture] = useState<PositionNodeData[]>([]);
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [showEditor, setShowEditor] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(450);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const glRef = useRef<HTMLCanvasElement | null>(null);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const characterMeshRefs = useRef<Map<string, THREE.Group>>(new Map());
  const [selectedMesh, setSelectedMesh] = useState<THREE.Group | null>(null);
  // 变换模式：translate（平移） / rotate（旋转）— 双击小人切换
  const [transformMode, setTransformMode] = useState<'translate' | 'rotate'>('translate');

  // 当 selectedCharId 改变时，从 ref Map 取出对应 mesh 给 TransformControls
  useEffect(() => {
    if (!selectedCharId) {
      setSelectedMesh(null);
      return;
    }
    // 等待 ref 就绪（小人 mesh 渲染完成）
    const tryAttach = () => {
      const mesh = characterMeshRefs.current.get(selectedCharId);
      if (mesh) {
        setSelectedMesh(mesh);
      } else {
        // mesh 尚未挂载，下一帧重试
        requestAnimationFrame(tryAttach);
      }
    };
    tryAttach();
  }, [selectedCharId, draft.characters.length]);

  // 相机状态
  const [cameraPos, setCameraPos] = useState<[number, number, number]>(draft.camera.position);
  const [cameraFov, setCameraFov] = useState(draft.camera.fov);

  // 撤销/重做
  const pushToHistory = useCallback(() => {
    setHistory(prev => [...prev, structuredClone(draft)]);
    setFuture([]);
  }, [draft]);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory(h => h.slice(0, -1));
    setFuture(f => [structuredClone(draft), ...f]);
    setDraft(prev);
  }, [draft, history]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture(f => f.slice(1));
    setHistory(h => [...h, structuredClone(draft)]);
    setDraft(next);
  }, [draft, future]);

  // 添加小人
  const addCharacter = useCallback(() => {
    pushToHistory();
    const colors: StandInCharacter['color'][] = ['red', 'green', 'blue', 'yellow', 'purple'];
    const poses: StandInCharacter['pose'][] = ['standing', 'sitting'];
    const color = colors[draft.characters.length % colors.length];
    const pose = poses[draft.characters.length % poses.length];
    const colorInfo = STANDIN_COLORS[color];
    const poseLabel = POSE_LABELS[pose];

    const newChar: StandInCharacter = {
      id: generateId(),
      name: `小人${draft.characters.length + 1}`,
      color,
      colorHex: colorInfo.hex,
      pose,
      position: [0, 0, -draft.characters.length * 2],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      standInLabel: `${colorInfo.label}${poseLabel}小人`,
      order: draft.characters.length,
    };
    setDraft(d => ({
      ...d,
      characters: [...d.characters, newChar],
      dirty: true,
      lastEditedAt: new Date().toISOString(),
    }));
  }, [draft, pushToHistory]);

  // 删除小人
  const deleteCharacter = useCallback((id: string) => {
    pushToHistory();
    setDraft(d => ({
      ...d,
      characters: d.characters.filter(c => c.id !== id),
      dirty: true,
      lastEditedAt: new Date().toISOString(),
    }));
    if (selectedCharId === id) setSelectedCharId(null);
  }, [selectedCharId, pushToHistory]);

  // 更新小人属性
  const updateCharacter = useCallback((id: string, updates: Partial<StandInCharacter>) => {
    setDraft(d => {
      const newChars = d.characters.map(c => {
        if (c.id !== id) return c;
        const updated = { ...c, ...updates };
        // 更新 standInLabel
        const colorInfo = STANDIN_COLORS[updated.color];
        const poseLabel = POSE_LABELS[updated.pose];
        updated.standInLabel = `${colorInfo.label}${poseLabel}小人`;
        return updated;
      });
      return {
        ...d,
        characters: newChars,
        dirty: true,
        lastEditedAt: new Date().toISOString(),
      };
    });
  }, []);

  // 选择相机预设
  const applyCameraPreset = useCallback((presetKey: string) => {
    const preset = CAMERA_PRESETS[presetKey];
    if (!preset) return;
    pushToHistory();

    // 命令式：直接操作 three.js 相机和 OrbitControls
    // 因为 <Canvas camera={...}> 只在挂载时读取一次，且 OrbitControls 在 makeDefault 模式下
    // 完全主导相机位置（每帧 update() 会覆盖 React 设置）
    if (cameraRef.current) {
      cameraRef.current.position.set(preset.position[0], preset.position[1], preset.position[2]);
      cameraRef.current.fov = preset.fov;
      cameraRef.current.updateProjectionMatrix();
    }
    if (orbitRef.current) {
      orbitRef.current.target.set(preset.target[0], preset.target[1], preset.target[2]);
      orbitRef.current.update();
    }

    // 同步 React state（用于参数显示和导出快照）
    setCameraPos(preset.position);
    setCameraFov(preset.fov);
    setDraft(d => ({
      ...d,
      camera: {
        ...d.camera,
        position: preset.position,
        fov: preset.fov,
        preset: presetKey,
      },
      dirty: true,
      lastEditedAt: new Date().toISOString(),
    }));
  }, [pushToHistory]);

  // 导出
  const handleExport = useCallback(async () => {
    setExportError(null);
    setExportSuccess(false);
    setIsExporting(true);

    try {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) {
        throw new Error('3D 渲染器未就绪，请稍后再试');
      }

      if (draft.characters.length === 0) {
        throw new Error('请至少添加一个小人');
      }

      // 扣除点数（导出站位图+深度图时扣除 230 点）
      const token = localStorage.getItem('dazzling_star_token');
      const consumeRes = await fetch('/api/points/consume', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: 230, description: '导出3D站位图+深度图' }),
      });

      if (!consumeRes.ok) {
        const errData = await consumeRes.json().catch(() => ({}));
        throw new Error(errData.error || `点数扣除失败（HTTP ${consumeRes.status}），请检查余额`);
      }

      const result = await exportPositionControl(
        rendererRef.current,
        sceneRef.current,
        cameraRef.current,
        draft.characters,
        width,
        height,
        draft.depthMode,
        cameraFov,
      );

      const currentViewInput: ImageInput = result.currentViewImage;
      const depthMapInput: ImageInput = result.depthMapImage;

      // 计算 exportSnapshot
      const charactersHash = await computeCharactersHash(draft.characters);

      setDraft(d => ({
        ...d,
        exports: {
          currentViewImage: currentViewInput,
          depthMapImage: depthMapInput,
          meta: result.meta,
          exportedAt: new Date().toISOString(),
        },
        exportSnapshot: {
          camera: {
            position: cameraPos,
            rotation: draft.camera.rotation,
            fov: cameraFov,
          },
          charactersHash,
          exportedAt: new Date().toISOString(),
        },
        dirty: false,
        lastExportedAt: new Date().toISOString(),
        lastEditedAt: new Date().toISOString(),
      }));

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (err) {
      // 如果是生图阶段失败（点数已扣但导出异常），退回点数
      if (err instanceof Error && err.message.includes('3D 渲染器') === false && err.message.includes('请至少添加') === false) {
        const token = localStorage.getItem('dazzling_star_token');
        fetch('/api/points/refund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify({ amount: 230, description: '导出站位图+深度图失败退回点数' }),
        }).catch(() => {});
      }
      setExportError(err instanceof Error ? err.message : '导出失败');
    } finally {
      setIsExporting(false);
    }
  }, [draft, width, height, cameraPos, cameraFov]);

  // 保存并返回
  const handleSave = useCallback(() => {
    onSave({
      ...draft,
      camera: {
        ...draft.camera,
        position: cameraPos,
        fov: cameraFov,
      },
    });
  }, [draft, cameraPos, cameraFov, onSave]);

  // 根据 blend 比例初始化尺寸
  useEffect(() => {
    if (blendNodeAspectRatio && draft.exportSettings.linkedToBlendAspectRatio) {
      const aspectMap: Record<string, [number, number]> = {
        '16:9': [1280, 720],
        '9:16': [720, 1280],
        '1:1': [1024, 1024],
        '4:3': [1024, 768],
        '3:4': [768, 1024],
      };
      const [w, h] = aspectMap[blendNodeAspectRatio] || [1280, 720];
      setWidth(w);
      setHeight(h);
    }
  }, []);

  const selectedChar = draft.characters.find(c => c.id === selectedCharId) || null;

  return (
    <div className="fixed inset-0 z-[9999] bg-gray-950 flex flex-col">
      {/* 顶部标题栏 */}
      <div className="flex items-center justify-between px-4 py-2 bg-gray-900 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-white">3D站位控制编辑器</span>
          {draft.dirty && (
            <span className="text-[10px] bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded font-bold">
              已修改未导出
            </span>
          )}
          <span className="text-[10px] text-gray-500">{AXIS_LABELS}</span>
          {selectedCharId && (
            <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
              transformMode === 'rotate'
                ? 'bg-purple-500/20 text-purple-400'
                : 'bg-blue-500/20 text-blue-400'
            }`}>
              {transformMode === 'rotate' ? '🔄 旋转模式（双击切换）' : '↔ 平移模式（双击切到旋转）'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="px-2 py-1 text-[11px] bg-gray-800 hover:bg-gray-700 disabled:opacity-30 text-gray-300 rounded"
          >
            撤销
          </button>
          <button
            onClick={handleRedo}
            disabled={future.length === 0}
            className="px-2 py-1 text-[11px] bg-gray-800 hover:bg-gray-700 disabled:opacity-30 text-gray-300 rounded"
          >
            重做
          </button>
          <button
            onClick={onCancel}
            className="px-3 py-1 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-300 rounded"
          >
            取消
          </button>
          <button
            onClick={handleSave}
            className="px-3 py-1 text-[11px] bg-blue-600 hover:bg-blue-500 text-white rounded font-bold"
          >
            保存并返回
          </button>
        </div>
      </div>

      {/* 主体三栏布局 */}
      <div className="flex flex-1 overflow-hidden">
        {/* 左面板：小人列表 */}
        <div className="w-56 bg-gray-900 border-r border-gray-800 overflow-y-auto p-3 space-y-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] text-gray-400 font-bold">小人列表 ({draft.characters.length})</span>
            <button
              onClick={addCharacter}
              className="px-2 py-0.5 text-[10px] bg-blue-600 hover:bg-blue-500 text-white rounded"
            >
              + 添加
            </button>
          </div>

          {draft.characters.map((char) => (
            <div
              key={char.id}
              className={`p-2 rounded cursor-pointer border transition-all ${
                selectedCharId === char.id
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-gray-700 hover:border-gray-600'
              }`}
              onClick={() => setSelectedCharId(char.id)}
            >
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: char.colorHex }} />
                <span className="text-[11px] text-white font-bold">{char.name}</span>
              </div>
              <div className="text-[9px] text-gray-500 mt-1">{char.standInLabel}</div>
              <button
                onClick={(e) => { e.stopPropagation(); deleteCharacter(char.id); }}
                className="mt-1 text-[9px] text-red-400 hover:text-red-300"
              >
                删除
              </button>
            </div>
          ))}

          {draft.characters.length === 0 && (
            <div className="text-[10px] text-gray-600 text-center py-4">
              点击「+ 添加」创建小人
            </div>
          )}
        </div>

        {/* 中间画布：Three.js */}
        <div className="flex-1 min-w-[500px] relative bg-gray-950">
          <Canvas
            shadows
            camera={{ position: [...draft.camera.position], fov: draft.camera.fov, near: 0.1, far: 100 }}
            onCreated={({ gl, scene, camera }) => {
              rendererRef.current = gl;
              sceneRef.current = scene;
              cameraRef.current = camera as THREE.PerspectiveCamera;
            }}
          >
            <PositionScene
              groundEnabled={draft.environment.groundEnabled}
              gridEnabled={draft.environment.gridEnabled}
              onGroundClick={() => {
                // 点击空白地面 — 清除选中并恢复平移模式
                setSelectedCharId(null);
                setTransformMode('translate');
              }}
            />

            {draft.characters.map(char => (
              <StandInCharacterMesh
                key={char.id}
                ref={(node) => {
                  if (node) {
                    characterMeshRefs.current.set(char.id, node);
                  } else {
                    characterMeshRefs.current.delete(char.id);
                  }
                }}
                character={char}
                isSelected={char.id === selectedCharId}
                onClick={() => {
                  // 单击小人 — 选中（保持当前变换模式）
                  if (selectedCharId !== char.id) {
                    setSelectedCharId(char.id);
                    setTransformMode('translate');
                  }
                }}
                onDoubleClick={() => {
                  // 双击小人 — 选中 + 切换到旋转模式
                  setSelectedCharId(char.id);
                  setTransformMode('rotate');
                }}
              />
            ))}

            <OrbitControls
              ref={orbitRef}
              makeDefault
              enablePan
              enableZoom
              enableRotate
              mouseButtons={{
                LEFT: THREE.MOUSE.ROTATE,
                MIDDLE: THREE.MOUSE.PAN,
                RIGHT: THREE.MOUSE.PAN,
              }}
            />

            {selectedChar && selectedMesh && (
              <SelectedCharacterTransform
                targetMesh={selectedMesh}
                character={selectedChar}
                orbitRef={orbitRef}
                mode={transformMode}
                onUpdate={updateCharacter}
                onDragEnd={pushToHistory}
              />
            )}
          </Canvas>

          {/* 画布底部操作栏 */}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-gray-900/90 backdrop-blur-sm px-4 py-2 rounded-lg border border-gray-700">
            <button
              onClick={handleExport}
              disabled={isExporting || draft.characters.length === 0}
              className="px-3 py-1.5 text-[11px] bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white rounded font-bold"
            >
              {isExporting ? '导出中...' : '导出站位图 + 深度图'}
            </button>
            <div className="text-[10px] text-gray-400">
              {width} × {height} | {draft.depthMode === 'near_white' ? '近白远黑' : '近黑远白'}
            </div>
          </div>

          {/* 导出状态提示 */}
          {exportError && (
            <div className="absolute top-3 right-3 bg-red-500/20 border border-red-500/50 text-red-400 text-[11px] px-3 py-2 rounded">
              {exportError}
            </div>
          )}
          {exportSuccess && (
            <div className="absolute top-3 right-3 bg-green-500/20 border border-green-500/50 text-green-400 text-[11px] px-3 py-2 rounded">
              导出成功！
            </div>
          )}

          {/* 导出状态预览 */}
          {draft.exports?.currentViewImage && draft.exports?.depthMapImage && (
            <div className="absolute top-3 left-3 flex gap-2">
              <div className="bg-gray-900/90 border border-gray-700 rounded p-1">
                <div className="text-[9px] text-gray-500 mb-1">视角图</div>
                <img
                  src={draft.exports.currentViewImage.kind === 'base64'
                    ? `data:image/png;base64,${draft.exports.currentViewImage.data}`
                    : ''}
                  alt="视角图"
                  className="w-32 h-auto rounded"
                />
              </div>
              <div className="bg-gray-900/90 border border-gray-700 rounded p-1">
                <div className="text-[9px] text-gray-500 mb-1">深度图</div>
                <img
                  src={draft.exports.depthMapImage?.kind === 'base64'
                    ? `data:image/png;base64,${draft.exports.depthMapImage.data}`
                    : ''}
                  alt="深度图"
                  className="w-32 h-auto rounded"
                />
              </div>
            </div>
          )}
        </div>

        {/* 右面板：相机预设 + 选中参数 */}
        <div className="w-60 bg-gray-900 border-l border-gray-800 overflow-y-auto p-3 space-y-4">
          {/* 相机预设 */}
          <div>
            <span className="text-[11px] text-gray-400 font-bold mb-2 block">相机预设</span>
            <div className="space-y-1">
              {Object.entries(CAMERA_PRESETS).map(([key, preset]) => (
                <button
                  key={key}
                  onClick={() => applyCameraPreset(key)}
                  className={`w-full text-left px-2 py-1.5 text-[11px] rounded border transition-all ${
                    draft.camera.preset === key
                      ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                      : 'border-gray-700 hover:border-gray-600 text-gray-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* FOV */}
          <div>
            <label className="text-[10px] text-gray-500 font-bold mb-1 block">FOV: {cameraFov}°</label>
            <input
              type="range"
              min={20}
              max={80}
              value={cameraFov}
              onChange={(e) => {
                const v = Number(e.target.value);
                setCameraFov(v);
                // 命令式同步到 three.js 相机（state 单独无法生效）
                if (cameraRef.current) {
                  cameraRef.current.fov = v;
                  cameraRef.current.updateProjectionMatrix();
                }
                setDraft(d => ({
                  ...d,
                  camera: { ...d.camera, fov: v },
                  dirty: true,
                  lastEditedAt: new Date().toISOString(),
                }));
              }}
              className="w-full accent-blue-500"
            />
          </div>

          {/* depthMode */}
          <div>
            <span className="text-[11px] text-gray-400 font-bold mb-2 block">深度模式</span>
            <div className="flex gap-1">
              <button
                onClick={() => setDraft(d => ({
                  ...d,
                  depthMode: 'near_white',
                  dirty: true,
                  lastEditedAt: new Date().toISOString(),
                }))}
                className={`flex-1 px-2 py-1 text-[10px] rounded border ${
                  draft.depthMode === 'near_white'
                    ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                    : 'border-gray-700 text-gray-400'
                }`}
              >
                近白远黑
              </button>
              <button
                onClick={() => setDraft(d => ({
                  ...d,
                  depthMode: 'near_black',
                  dirty: true,
                  lastEditedAt: new Date().toISOString(),
                }))}
                className={`flex-1 px-2 py-1 text-[10px] rounded border ${
                  draft.depthMode === 'near_black'
                    ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                    : 'border-gray-700 text-gray-400'
                }`}
              >
                近黑远白
              </button>
            </div>
          </div>

          {/* 选中参数 */}
          {selectedChar && (
            <div className="space-y-2">
              <span className="text-[11px] text-gray-400 font-bold block">
                选中小人: {selectedChar.name}
              </span>

              <div>
                <label className="text-[10px] text-gray-500 font-bold mb-1 block">名称</label>
                <input
                  type="text"
                  value={selectedChar.name}
                  onChange={(e) => updateCharacter(selectedChar.id, { name: e.target.value })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-[11px] text-white"
                />
              </div>

              <div>
                <label className="text-[10px] text-gray-500 font-bold mb-1 block">颜色</label>
                <div className="flex gap-1">
                  {Object.entries(STANDIN_COLORS).map(([key, info]) => (
                    <button
                      key={key}
                      onClick={() => updateCharacter(selectedChar.id, { color: key as StandInCharacter['color'], colorHex: info.hex })}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${
                        selectedChar.color === key ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: info.hex }}
                      title={info.label}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] text-gray-500 font-bold mb-1 block">姿态</label>
                <select
                  value={selectedChar.pose}
                  onChange={(e) => updateCharacter(selectedChar.id, { pose: e.target.value as StandInCharacter['pose'] })}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-[11px] text-white"
                >
                  {Object.entries(POSE_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-gray-500 font-bold block">位置 X/Y/Z</label>
                <div className="grid grid-cols-3 gap-1">
                  {(['position', 'rotation', 'scale'] as const).map((prop) => (
                    <div key={prop}>
                      <span className="text-[9px] text-gray-600">{prop === 'position' ? '位置' : prop === 'rotation' ? '旋转' : '缩放'}</span>
                      <div className="space-y-0.5">
                        {[0, 1, 2].map(idx => (
                          <input
                            key={idx}
                            type="number"
                            step={0.1}
                            value={selectedChar[prop][idx]}
                            onChange={(e) => {
                              const arr = [...selectedChar[prop]] as [number, number, number];
                              arr[idx] = Number(e.target.value);
                              pushToHistory();
                              updateCharacter(selectedChar.id, { [prop]: arr });
                            }}
                            className="w-full bg-gray-800 border border-gray-700 rounded px-1 py-0.5 text-[10px] text-white"
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!selectedChar && (
            <div className="text-[10px] text-gray-600 text-center py-4">
              点击画布或列表中的小人以编辑参数
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Three.js 辅助组件：选中小人的 TransformControls（B+C 方案：附加模式 + OrbitControls 联动）
function SelectedCharacterTransform({
  targetMesh,
  character,
  orbitRef,
  mode,
  onUpdate,
  onDragEnd,
}: {
  targetMesh: THREE.Group;
  character: StandInCharacter;
  orbitRef: React.RefObject<OrbitControlsImpl | null>;
  mode: 'translate' | 'rotate';
  onUpdate: (id: string, updates: Partial<StandInCharacter>) => void;
  onDragEnd: () => void;
}) {
  const transformRef = useRef<any>(null);
  const isDraggingRef = useRef(false);

  // 同步当前 mesh 的 transform 回 React state
  const syncTransform = useCallback(() => {
    if (!targetMesh) return;
    const { position, rotation, scale } = targetMesh;
    onUpdate(character.id, {
      position: [position.x, position.y, position.z],
      rotation: [rotation.x, rotation.y, rotation.z],
      scale: [scale.x, scale.y, scale.z],
    });
  }, [targetMesh, character.id, onUpdate]);

  // 监听 dragging-changed：拖动开始/结束时禁用/启用 OrbitControls
  useEffect(() => {
    const controls = transformRef.current;
    if (!controls) return;

    const handleDraggingChanged = (event: { value: boolean }) => {
      if (orbitRef.current) {
        orbitRef.current.enabled = !event.value;
      }
      if (event.value) {
        // 开始拖动 — 推入历史栈（仅一次）
        isDraggingRef.current = true;
        onDragEnd(); // 推入当前状态作为撤销点
      } else if (isDraggingRef.current) {
        // 拖动结束 — 最后一次同步
        isDraggingRef.current = false;
        syncTransform();
      }
    };

    const handleObjectChange = () => {
      // 拖动过程中实时同步
      if (isDraggingRef.current) {
        syncTransform();
      }
    };

    controls.addEventListener('dragging-changed', handleDraggingChanged);
    controls.addEventListener('objectChange', handleObjectChange);

    return () => {
      controls.removeEventListener('dragging-changed', handleDraggingChanged);
      controls.removeEventListener('objectChange', handleObjectChange);
    };
  }, [syncTransform, onDragEnd, orbitRef]);

  return (
    <TransformControls
      ref={transformRef}
      object={targetMesh}
      mode={mode}
      showX
      showY
      showZ
      size={1.2}
    />
  );
}

// 计算 charactersHash（与 exportPositionControl 一致）
async function computeCharactersHash(characters: StandInCharacter[]): Promise<string> {
  const stableData = characters.map(c => ({
    id: c.id,
    name: c.name,
    color: c.color,
    pose: c.pose,
    position: c.position,
    rotation: c.rotation,
    scale: c.scale,
  }));
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(stableData));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
