/**
 * UnifiedAIService 测试用例
 * 验证图片生成和 Base64 提取功能
 */

import { UnifiedAIService } from '../services/unifiedAIService';

// 测试图片生成
export async function testImageGeneration() {
  console.log('=== 测试图片生成 ===');

  try {
    const prompt = '一位身穿白色连衣裙的年轻女性，长发飘逸，在阳光明媚的海边微笑';

    const imageDataUrl = await UnifiedAIService.generateImage(prompt, {
      aspectRatio: '1:1',
      provider: 'kegeai',
      model: 'gemini-3-pro-image-preview'
    });

    if (imageDataUrl) {
      console.log('✅ 图片生成成功');
      console.log('Data URL 长度:', imageDataUrl.length);
      console.log('Data URL 前缀:', imageDataUrl.substring(0, 50));

      // 可以将 imageDataUrl 直接设置为 <img> 的 src
      return imageDataUrl;
    } else {
      console.error('❌ 图片生成失败：未返回数据');
      return null;
    }
  } catch (error) {
    console.error('❌ 图片生成异常:', error);
    return null;
  }
}

// 测试不同宽高比
export async function testAspectRatios() {
  console.log('=== 测试不同宽高比 ===');

  const prompt = '一只可爱的小猫';
  const ratios: Array<'1:1' | '9:16' | '16:9'> = ['1:1', '9:16', '16:9'];

  for (const ratio of ratios) {
    try {
      console.log(`测试 ${ratio}...`);
      const result = await UnifiedAIService.generateImage(prompt, {
        aspectRatio: ratio
      });

      if (result) {
        console.log(`✅ ${ratio} 生成成功`);
      } else {
        console.log(`❌ ${ratio} 生成失败`);
      }
    } catch (error) {
      console.error(`❌ ${ratio} 异常:`, error);
    }
  }
}

// 运行所有测试
export async function runAllTests() {
  await testImageGeneration();
  // await testAspectRatios(); // 可选，需要更多 API 调用
}
