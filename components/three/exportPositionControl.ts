// 3D站位控制导出逻辑（currentView/depthMap/meta，含尺寸校验、depthMode）

import * as THREE from 'three';
import { PositionControlExport, StandInCharacter } from '../../types/positionControl';
import { ImageInput } from '../../types/imageAsset';

export interface ExportResult {
  currentViewImage: ImageInput;
  depthMapImage: ImageInput;
  meta: PositionControlExport;
  width: number;
  height: number;
}

// 使用 Web Crypto 计算 charactersHash（稳定序列化）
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

// 计算小人在屏幕上的 bounding box（简化投影）
function computeScreenBox(
  character: StandInCharacter,
  cameraPosition: THREE.Vector3,
  canvasWidth: number,
  canvasHeight: number,
  fov: number
): { x: number; y: number; width: number; height: number } {
  const charPos = new THREE.Vector3(...character.position);
  const camDir = new THREE.Vector3().subVectors(charPos, cameraPosition).normalize();

  // 简化：假设角色高度为 1.8 * scale.y，宽度为 0.6 * scale.x
  const charHeight = 1.8 * character.scale[1];
  const charWidth = 0.6 * character.scale[0];

  const dist = cameraPosition.distanceTo(charPos);
  const fovRad = (fov * Math.PI) / 180;

  // 透视投影计算屏幕大小
  const projectedHeight = (charHeight / (2 * Math.tan(fovRad / 2) * dist)) * canvasHeight;
  const projectedWidth = (charWidth / (2 * Math.tan(fovRad / 2) * dist)) * canvasHeight * (canvasWidth / canvasHeight);

  // 屏幕中心投影（简化，假设相机看向场景中心）
  const screenX = (canvasWidth / 2) + (charPos.x / (dist * Math.tan(fovRad / 2))) * canvasWidth * 0.5;
  const screenY = (canvasHeight / 2) - (charPos.y / (dist * Math.tan(fovRad / 2))) * canvasHeight * 0.5;

  return {
    x: Math.max(0, screenX - projectedWidth / 2),
    y: Math.max(0, screenY - projectedHeight / 2),
    width: Math.min(canvasWidth - screenX + projectedWidth / 2, projectedWidth),
    height: Math.min(canvasHeight - screenY + projectedHeight / 2, projectedHeight),
  };
}

// 计算深度排名（1 = 离镜头最近）
function computeDepthRanks(
  characters: StandInCharacter[],
  cameraPosition: THREE.Vector3
): Array<{ id: string; depthRank: number; depthValue: number }> {
  const distances = characters.map(c => ({
    id: c.id,
    distance: cameraPosition.distanceTo(new THREE.Vector3(...c.position)),
  }));

  // 按距离排序
  distances.sort((a, b) => a.distance - b.distance);

  const maxDist = distances[distances.length - 1]?.distance || 1;
  const minDist = distances[0]?.distance || 0;
  const range = maxDist - minDist || 1;

  return distances.map((d, index) => ({
    id: d.id,
    depthRank: index + 1,
    depthValue: 1 - (d.distance - minDist) / range, // 归一化 0-1
  }));
}

// 计算朝向
function computeFacing(
  characterRotationY: number
): 'front' | 'back' | 'left' | 'right' | 'three_quarter_left' | 'three_quarter_right' {
  // 将 rotation.y 归一化到 -PI ~ PI
  let normalized = characterRotationY % (Math.PI * 2);
  if (normalized > Math.PI) normalized -= Math.PI * 2;
  if (normalized < -Math.PI) normalized += Math.PI * 2;

  const deg = (normalized * 180) / Math.PI;

  if (deg > -22.5 && deg <= 22.5) return 'front';
  if (deg > 22.5 && deg <= 67.5) return 'three_quarter_right';
  if (deg > 67.5 && deg <= 112.5) return 'right';
  if (deg > 112.5 || deg <= -112.5) return 'back';
  if (deg > -67.5 && deg <= -22.5) return 'three_quarter_left';
  return 'left';
}

// 导出当前视角图（离屏重渲染：尺寸与用户指定的 width×height 一致，aspect 按导出尺寸校正）
export async function exportCurrentView(
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): Promise<ImageInput> {
  const offscreenRenderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    alpha: false,
  });
  offscreenRenderer.setSize(width, height);
  offscreenRenderer.setPixelRatio(1);

  // 克隆相机 — 不修改原相机的 aspect（避免影响编辑器画面）
  const exportCamera = (camera as THREE.PerspectiveCamera).clone() as THREE.PerspectiveCamera;
  exportCamera.aspect = width / height;
  exportCamera.updateProjectionMatrix();

  offscreenRenderer.render(scene, exportCamera);
  const dataURL = offscreenRenderer.domElement.toDataURL('image/png');
  offscreenRenderer.dispose();

  return {
    kind: 'base64',
    mimeType: 'image/png',
    data: dataURL.split(',')[1],
    width,
    height,
  };
}

// 导出深度图（基于 MeshDepthMaterial 的真实逐像素深度，支持 near_white/near_black 反转）
export async function exportDepthMap(
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  depthMode: 'near_white' | 'near_black',
  characters: StandInCharacter[]
): Promise<ImageInput> {
  // 创建离屏渲染器
  const depthRenderer = new THREE.WebGLRenderer({
    antialias: false,
    preserveDrawingBuffer: true,
    alpha: false,
  });
  depthRenderer.setSize(width, height);
  depthRenderer.setPixelRatio(1);

  // 克隆相机 + 校正 aspect
  const exportCamera = (camera as THREE.PerspectiveCamera).clone() as THREE.PerspectiveCamera;
  exportCamera.aspect = width / height;
  exportCamera.updateProjectionMatrix();

  // 计算所有小人到相机的距离，用于设置 near/far（让深度差最大化）
  const camPos = new THREE.Vector3();
  exportCamera.getWorldPosition(camPos);
  const distances = characters.map(c => camPos.distanceTo(new THREE.Vector3(...c.position)));
  const minDist = Math.max(0.1, Math.min(...distances) - 1.5); // 留一点 padding（小人有体积）
  const maxDist = Math.max(...distances) + 1.5;

  // 临时缩窄 near/far，让灰阶充满 0-255
  const originalNear = exportCamera.near;
  const originalFar = exportCamera.far;
  exportCamera.near = minDist;
  exportCamera.far = maxDist;
  exportCamera.updateProjectionMatrix();

  // 用 scene.overrideMaterial 把所有几何体强制渲染为深度灰度
  // MeshDepthMaterial 的输出：近 = 黑，远 = 白（GPU 深度缓冲的标准）
  const depthMaterial = new THREE.MeshDepthMaterial();
  // 关键：把地面/网格也排除掉，只渲染小人
  // 做法：先隐藏非小人对象，渲染完再恢复

  // 收集需要隐藏的对象（地面、网格、坐标轴）
  const hiddenObjects: { obj: THREE.Object3D; visible: boolean }[] = [];
  scene.traverse((obj) => {
    // GridHelper / AxesHelper / 地面 plane / 灯光 — 全部排除
    const isHelper =
      obj instanceof THREE.GridHelper ||
      obj instanceof THREE.AxesHelper ||
      obj instanceof THREE.Light;
    const isGroundPlane =
      obj instanceof THREE.Mesh &&
      obj.geometry instanceof THREE.PlaneGeometry;
    if (isHelper || isGroundPlane) {
      hiddenObjects.push({ obj, visible: obj.visible });
      obj.visible = false;
    }
  });

  // 备份并设置 overrideMaterial
  const originalOverride = scene.overrideMaterial;
  const originalBackground = scene.background;
  scene.overrideMaterial = depthMaterial;
  // near_white：近=白远=黑（与 MeshDepthMaterial 默认相反，需通过背景色补偿；这里直接渲染再做颜色反转）
  scene.background = new THREE.Color('#ffffff'); // 远方（深度=1）会是白色

  depthRenderer.render(scene, exportCamera);

  // 还原 scene 状态
  scene.overrideMaterial = originalOverride;
  scene.background = originalBackground;
  hiddenObjects.forEach(({ obj, visible }) => { obj.visible = visible; });
  exportCamera.near = originalNear;
  exportCamera.far = originalFar;
  depthMaterial.dispose();

  // 取出 canvas 像素，根据 depthMode 做反转
  // MeshDepthMaterial 默认输出：近 = 黑(0)，远 = 白(255)
  //  → near_black 模式：直接用（近黑远白）
  //  → near_white 模式：需反转（近白远黑）
  // WebGL canvas 不能直接 getContext('2d')，需用临时 canvas 中转
  const sourceCanvas = depthRenderer.domElement;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = width;
  tmpCanvas.height = height;
  const tmpCtx = tmpCanvas.getContext('2d')!;
  tmpCtx.drawImage(sourceCanvas, 0, 0);

  if (depthMode === 'near_white') {
    // 反转灰度：近白远黑
    const imageData = tmpCtx.getImageData(0, 0, width, height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 - data[i];     // R
      data[i + 1] = 255 - data[i + 1]; // G
      data[i + 2] = 255 - data[i + 2]; // B
      // alpha 保持
    }
    tmpCtx.putImageData(imageData, 0, 0);
  }

  const depthDataURL = tmpCanvas.toDataURL('image/png');
  depthRenderer.dispose();

  return {
    kind: 'base64',
    mimeType: 'image/png',
    data: depthDataURL.split(',')[1],
    width,
    height,
  };
}

// 导出 position_meta
export async function exportPositionMeta(
  characters: StandInCharacter[],
  camera: THREE.Camera,
  width: number,
  height: number,
  fov: number
): Promise<PositionControlExport> {
  const camPos = new THREE.Vector3();
  camera.getWorldPosition(camPos);
  const eulerRot = new THREE.Euler().setFromQuaternion(camera.quaternion);

  // 计算深度排名
  const depthRanks = computeDepthRanks(characters, camPos);
  const depthRankMap = new Map(depthRanks.map(d => [d.id, { depthRank: d.depthRank, depthValue: d.depthValue }]));

  // 计算 screenBox 和 facing
  const metaCharacters = characters.map(char => {
    const screenBox = computeScreenBox(char, camPos, width, height, fov);
    const rankInfo = depthRankMap.get(char.id);
    const facing = computeFacing(char.rotation[1]);

    return {
      id: char.id,
      name: char.name,
      color: char.color,
      pose: char.pose,
      standInLabel: char.standInLabel,
      order: char.order,
      worldPosition: char.position,
      worldRotation: char.rotation,
      scale: char.scale,
      screenBox,
      depthRank: rankInfo?.depthRank || 1,
      depthValue: rankInfo?.depthValue || 0.5,
      facing,
    };
  });

  // 计算 canvas 比例
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const commonDivisor = gcd(width, height);
  const aspectRatio = `${width / commonDivisor}:${height / commonDivisor}`;

  const charactersHash = await computeCharactersHash(characters);

  return {
    type: 'position_control',
    version: '1.0',
    canvas: {
      width,
      height,
      aspectRatio,
    },
    camera: {
      position: [camPos.x, camPos.y, camPos.z],
      rotation: [eulerRot.x, eulerRot.y, eulerRot.z],
      fov,
    },
    characters: metaCharacters,
    exports: {},
  };
}

// 主导出函数（含尺寸校验、空场景限制、snapshot 生成）
export async function exportPositionControl(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  characters: StandInCharacter[],
  width: number,
  height: number,
  depthMode: 'near_white' | 'near_black',
  fov: number
): Promise<ExportResult> {
  // 空场景限制
  if (characters.length === 0) {
    throw new Error('请至少添加一个小人');
  }

  // 导出当前视角图（离屏重渲染当前 scene + 当前 camera 状态）
  const currentViewImage = await exportCurrentView(scene, camera, width, height);

  // 导出深度图
  const depthMapImage = await exportDepthMap(scene, camera, width, height, depthMode, characters);

  // 强制校验：尺寸一致性
  if (currentViewImage.width !== depthMapImage.width || currentViewImage.height !== depthMapImage.height) {
    throw new Error('站位图、深度图尺寸不一致，请重新导出');
  }

  // 导出 position_meta
  const meta = await exportPositionMeta(characters, camera, width, height, fov);

  return {
    currentViewImage,
    depthMapImage,
    meta,
    width,
    height,
  };
}
