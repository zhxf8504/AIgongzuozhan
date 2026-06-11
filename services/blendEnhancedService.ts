// 增强版溶图 API 调用

import { getToken } from './backendApi';
import { GenerateBlendRequest, GenerateBlendResponse } from '../types/imageAsset';

export async function generateBlendImageEnhanced(request: GenerateBlendRequest): Promise<GenerateBlendResponse> {
  const response = await fetch('/api/blend-enhanced', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
    },
    body: JSON.stringify({ ...request, debug: import.meta.env.DEV }),
  });
  return await response.json();
}
