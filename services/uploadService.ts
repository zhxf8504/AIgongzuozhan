/**
 * 上传服务 - 处理图片上传
 */
import { request } from './backendApi';

export interface UploadBase64Data {
  base64: string;
  filename?: string;
}

export interface UploadResponse {
  message: string;
  url: string;
  filename: string;
}

/**
 * 上传 Base64 图片
 */
export async function uploadBase64Image(data: UploadBase64Data): Promise<UploadResponse> {
  return await request<UploadResponse>('/api/upload/base64', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * 批量上传 Base64 图片
 */
export async function uploadBatchBase64Images(images: UploadBase64Data[]): Promise<UploadResponse[]> {
  const response = await request<{ message: string; files: UploadResponse[] }>('/api/upload/batch', {
    method: 'POST',
    body: JSON.stringify({ images }),
  });
  return response.files;
}
