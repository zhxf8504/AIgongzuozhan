// 3D站位小人几何体（sphere头 + capsule身体 + cylinder四肢）

import React, { forwardRef, useMemo } from 'react';
import * as THREE from 'three';
import { StandInCharacter } from '../../types/positionControl';

interface StandInCharacterMeshProps {
  character: StandInCharacter;
  isSelected?: boolean;
  onClick?: (e: any) => void;
  onDoubleClick?: (e: any) => void;
}

// 颜色映射
const COLOR_MAP: Record<string, string> = {
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
  yellow: '#f59e0b',
  purple: '#a855f7',
};

// 生成中文文字纹理（带描边，背景透明）
function createLabelTexture(text: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.font = 'bold 180px "Microsoft YaHei", "PingFang SC", "Heiti SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 黑色描边
  ctx.lineWidth = 16;
  ctx.strokeStyle = '#000000';
  ctx.strokeText(text, size / 2, size / 2);
  // 白色填充
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, size / 2, size / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export const StandInCharacterMesh = forwardRef<THREE.Group, StandInCharacterMeshProps>(({
  character,
  isSelected = false,
  onClick,
  onDoubleClick,
}, ref) => {
  const color = COLOR_MAP[character.color] || '#3b82f6';
  const { position, rotation, scale, pose } = character;

  // 缓存"前/背"文字纹理（仅创建一次，全实例可共享）
  const frontLabelTexture = useMemo(() => createLabelTexture('前'), []);
  const backLabelTexture = useMemo(() => createLabelTexture('背'), []);

  // standing 和 sitting 的姿态差异
  const bodyY = pose === 'sitting' ? 0.7 : 1.2;
  const bodyScaleY = pose === 'sitting' ? 0.5 : 1.0;

  return (
    <group
      ref={ref}
      position={position}
      rotation={rotation}
      scale={scale}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(e);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.(e);
      }}
    >
      {/* 头部 — sphere */}
      <mesh position={[0, bodyY + 0.35, 0]}>
        <sphereGeometry args={[0.2, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={isSelected ? '#ffffff' : '#000000'}
          emissiveIntensity={isSelected ? 0.3 : 0}
        />
      </mesh>

      {/* 眼睛 — 白色巩膜 + 黑色瞳孔（朝向 +Z 即角色正面，与腿伸出方向一致） */}
      {/* 左眼巩膜 */}
      <mesh position={[-0.07, bodyY + 0.4, 0.17]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      {/* 左眼瞳孔 */}
      <mesh position={[-0.07, bodyY + 0.4, 0.205]}>
        <sphereGeometry args={[0.022, 10, 10]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* 右眼巩膜 */}
      <mesh position={[0.07, bodyY + 0.4, 0.17]}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshStandardMaterial color="#ffffff" />
      </mesh>
      {/* 右眼瞳孔 */}
      <mesh position={[0.07, bodyY + 0.4, 0.205]}>
        <sphereGeometry args={[0.022, 10, 10]} />
        <meshBasicMaterial color="#000000" />
      </mesh>

      {/* 身体 — capsule 近似（cylinder + sphere caps） */}
      <mesh position={[0, bodyY, 0]} scale={[1, bodyScaleY, 1]}>
        <capsuleGeometry args={[0.15, 0.5, 8, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={isSelected ? '#ffffff' : '#000000'}
          emissiveIntensity={isSelected ? 0.2 : 0}
        />
      </mesh>

      {/* 胸口正反面方向标识：正面"前"（+Z）/ 背面"背"（-Z） */}
      <mesh position={[0, bodyY + 0.1, 0.16]}>
        <planeGeometry args={[0.22, 0.22]} />
        <meshBasicMaterial map={frontLabelTexture} transparent alphaTest={0.01} />
      </mesh>
      <mesh position={[0, bodyY + 0.1, -0.16]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.22, 0.22]} />
        <meshBasicMaterial map={backLabelTexture} transparent alphaTest={0.01} />
      </mesh>

      {/* 左腿 */}
      <mesh position={[-0.12, pose === 'sitting' ? 0.35 : 0.3, pose === 'sitting' ? 0.2 : 0]}>
        {pose === 'sitting' ? (
          // 坐姿：大腿水平向前
          <cylinderGeometry args={[0.06, 0.06, 0.4, 8]} />
        ) : (
          // 站姿：腿竖直
          <cylinderGeometry args={[0.06, 0.06, 0.6, 8]} />
        )}
        <meshStandardMaterial color={color} />
      </mesh>
      {pose === 'sitting' && (
        // 坐姿小腿：竖直向下
        <mesh position={[-0.12, 0.15, 0.4]}>
          <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
          <meshStandardMaterial color={color} />
        </mesh>
      )}

      {/* 右腿 */}
      <mesh position={[0.12, pose === 'sitting' ? 0.35 : 0.3, pose === 'sitting' ? 0.2 : 0]}>
        {pose === 'sitting' ? (
          <cylinderGeometry args={[0.06, 0.06, 0.4, 8]} />
        ) : (
          <cylinderGeometry args={[0.06, 0.06, 0.6, 8]} />
        )}
        <meshStandardMaterial color={color} />
      </mesh>
      {pose === 'sitting' && (
        <mesh position={[0.12, 0.15, 0.4]}>
          <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
          <meshStandardMaterial color={color} />
        </mesh>
      )}

      {/* 选中光环 */}
      {isSelected && (
        <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.4, 0.45, 32]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.6} side={2} />
        </mesh>
      )}
    </group>
  );
});

StandInCharacterMesh.displayName = 'StandInCharacterMesh';
