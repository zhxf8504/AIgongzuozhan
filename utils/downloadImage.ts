/**
 * 下载图片工具函数
 * 支持 URL 和 Base64 格式
 */

/**
 * 下载单张图片
 * @param imageUrl - 图片 URL 或 Base64 字符串
 * @param filename - 文件名（可选）
 */
export const downloadImage = async (imageUrl: string, filename?: string): Promise<void> => {
  try {
    let blob: Blob;

    // 判断是 Base64 还是 URL
    if (imageUrl.startsWith('data:')) {
      // Base64 格式
      const response = await fetch(imageUrl);
      blob = await response.blob();
    } else {
      // URL 格式：通过后端代理下载（避免 CORS）
      const response = await fetch(imageUrl);

      if (!response.ok) {
        throw new Error(`下载失败: ${response.statusText}`);
      }

      blob = await response.blob();
    }

    // 生成文件名
    const defaultFilename = filename || `image-${Date.now()}.jpg`;

    // 创建下载链接
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultFilename;
    document.body.appendChild(a);
    a.click();

    // 清理
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    console.log(`✅ 图片已保存: ${defaultFilename}`);
  } catch (error) {
    console.error('下载图片失败:', error);
    throw error;
  }
};

/**
 * 批量下载图片（打包成 ZIP）
 * @param imageUrls - 图片 URL 数组
 * @param zipFilename - ZIP 文件名
 */
export const downloadImagesAsZip = async (imageUrls: string[], zipFilename?: string): Promise<void> => {
  // 这里可以集成 JSZip 库实现批量下载
  // 暂时使用逐个下载的方式
  for (let i = 0; i < imageUrls.length; i++) {
    await downloadImage(imageUrls[i], `image-${i + 1}.jpg`);
    // 添加延迟避免浏览器阻止多次下载
    await new Promise(resolve => setTimeout(resolve, 300));
  }
};
