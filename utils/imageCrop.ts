/**
 * 从宫格图中切割出指定格子的单张图片
 * @param imageUrl 完整的宫格图URL（Base64或HTTP URL）
 * @param gridIndex 格子索引（1-based，1-9）
 * @param gridCols 宫格列数（2或3）
 * @param gridRows 宫格行数（2或3）
 * @returns 切割后的单张图片的Base64 URL
 */
export async function cropGridCell(
  imageUrl: string,
  gridIndex: number,
  gridCols: number,
  gridRows: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    // 创建图片对象
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        // 计算格子位置（gridIndex是1-based）
        const cellIndex = gridIndex - 1;
        const row = Math.floor(cellIndex / gridCols);
        const col = cellIndex % gridCols;

        // 计算每个格子的尺寸
        const cellWidth = img.width / gridCols;
        const cellHeight = img.height / gridRows;

        // 计算格子的起始位置
        const startX = col * cellWidth;
        const startY = row * cellHeight;

        // 创建canvas并切割
        const canvas = document.createElement('canvas');
        canvas.width = cellWidth;
        canvas.height = cellHeight;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          reject(new Error('无法创建Canvas上下文'));
          return;
        }

        // 绘制切割后的图片
        ctx.drawImage(
          img,
          startX, startY, cellWidth, cellHeight, // 源图片的切割区域
          0, 0, cellWidth, cellHeight            // 目标canvas的绘制区域
        );

        // 转换为Base64
        const croppedImageUrl = canvas.toDataURL('image/png', 1.0);

        console.log('✂️ 图片切割成功:', {
          原图尺寸: `${img.width}x${img.height}`,
          格子位置: `行${row} 列${col}`,
          切割区域: `${startX},${startY} -> ${cellWidth}x${cellHeight}`,
          切割后大小: `${croppedImageUrl.length} 字符`
        });

        resolve(croppedImageUrl);
      } catch (error) {
        console.error('图片切割失败:', error);
        reject(error);
      }
    };

    img.onerror = (error) => {
      console.error('图片加载失败:', error);
      reject(new Error('图片加载失败'));
    };

    // 加载图片
    img.src = imageUrl;
  });
}
