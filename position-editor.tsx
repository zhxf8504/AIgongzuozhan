
import React, { useEffect, useState, useCallback } from 'react';
import ReactDOM from 'react-dom/client';
import { PositionControlEditor } from './components/three/PositionControlEditor';
import { PositionNodeData } from './types/positionControl';

// 从 URL hash 中解析 initialData
function parseInitialData(): PositionNodeData {
  const hash = window.location.hash.substring(1);
  if (hash) {
    try {
      return JSON.parse(decodeURIComponent(atob(hash)));
    } catch {
      // fall through to default
    }
  }
  return {
    nodeType: 'position_control',
    characters: [],
    camera: { position: [0, 2.2, 8], rotation: [0, 0, 0], fov: 45 },
    environment: { groundEnabled: true, gridEnabled: true },
    depthMode: 'near_white',
    exportSettings: {
      width: 1280,
      height: 720,
      aspectRatio: '16:9',
      linkedToBlendAspectRatio: false,
      source: 'manual',
    },
    exports: undefined,
    dirty: false,
    lastEditedAt: new Date().toISOString(),
    lastExportedAt: undefined,
    exportSnapshot: undefined,
  };
}

function EditorPage() {
  const [initialData] = useState<PositionNodeData>(parseInitialData);

  // 保存并通知父窗口
  const handleSave = useCallback((data: PositionNodeData) => {
    // 通知父窗口（主应用）
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: 'POSITION_EDITOR_SAVE', data: { ...data, nodeType: 'position_control' } },
        window.location.origin
      );
    }
    window.close();
  }, []);

  // 取消并通知父窗口
  const handleCancel = useCallback(() => {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'POSITION_EDITOR_CANCEL' }, window.location.origin);
    }
    window.close();
  }, []);

  // 窗口关闭时通知父窗口
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage({ type: 'POSITION_EDITOR_CANCEL' }, window.location.origin);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // blendNodeAspectRatio 从 hash 中获取
  const blendAspectRatio = (() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('blendAspectRatio') || undefined;
  })();

  return (
    <PositionControlEditor
      initialData={initialData}
      onSave={handleSave}
      onCancel={handleCancel}
      blendNodeAspectRatio={blendAspectRatio}
    />
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <EditorPage />
  </React.StrictMode>
);
