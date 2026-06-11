// Three.js 场景管理：地面网格、灯光、背景

import React from 'react';
import * as THREE from 'three';

interface PositionSceneProps {
  groundEnabled?: boolean;
  gridEnabled?: boolean;
  backgroundImage?: string;
  onGroundClick?: () => void;
}

export const PositionScene: React.FC<PositionSceneProps> = ({
  groundEnabled = true,
  gridEnabled = true,
  backgroundImage,
  onGroundClick,
}) => {
  return (
    <>
      {/* 环境设置 */}
      <color attach="background" args={['#1a1a2e']} />
      <fog attach="fog" args={['#1a1a2e', 15, 30]} />

      {/* 灯光 */}
      <ambientLight intensity={0.6} />
      <directionalLight
        position={[5, 8, 5]}
        intensity={1.2}
        castShadow
      />
      <directionalLight
        position={[-3, 4, -2]}
        intensity={0.4}
        color="#8888ff"
      />

      {/* 地面网格 */}
      {groundEnabled && gridEnabled && (
        <gridHelper args={[20, 20, '#444466', '#333355']} />
      )}

      {/* 地面（不可见，用于接收阴影 + 点击空白处取消选中） */}
      {groundEnabled && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0, 0]}
          receiveShadow
          onClick={(e) => {
            e.stopPropagation();
            onGroundClick?.();
          }}
        >
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial color="#222244" />
        </mesh>
      )}

      {/* 背景图片（可选） */}
      {backgroundImage && (
        <mesh position={[0, 2, -10]}>
          <planeGeometry args={[16, 9]} />
          <meshBasicMaterial map={new THREE.TextureLoader().load(backgroundImage)} />
        </mesh>
      )}

      {/* 坐标轴辅助线（开发调试用） */}
      {process.env.NODE_ENV === 'development' && (
        <axesHelper args={[2]} />
      )}
    </>
  );
};
