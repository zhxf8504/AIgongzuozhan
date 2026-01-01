/**
 * 图片下载接口测试脚本
 * 用于测试 /api/download/image 接口是否正常工作
 */

const testDownloadAPI = async () => {
  // 测试图片 URL（使用一个公开的测试图片）
  const testImageUrl = 'https://picsum.photos/800/600';

  console.log('🧪 开始测试图片下载接口...\n');
  console.log(`📥 测试图片URL: ${testImageUrl}\n`);

  try {
    const response = await fetch('https://juxian12345.cn/api/download/image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        imageUrl: testImageUrl
      })
    });

    const data = await response.json();

    if (data.success) {
      console.log('✅ 测试成功！\n');
      console.log('📊 响应数据:');
      console.log(`  - 成功状态: ${data.success}`);
      console.log(`  - 消息: ${data.message}`);
      console.log(`  - 图片大小: ${(data.data.size / 1024 / 1024).toFixed(2)}MB`);
      console.log(`  - MIME类型: ${data.data.mimeType}`);
      console.log(`  - Base64长度: ${data.data.base64.length} 字符`);
      console.log(`  - Base64预览: ${data.data.base64.substring(0, 100)}...`);
    } else {
      console.log('❌ 测试失败！\n');
      console.log('错误信息:', data.message);
    }
  } catch (error) {
    console.error('❌ 请求错误:', error.message);
    console.error('\n可能的原因:');
    console.error('  1. 服务器未启动 (检查: pm2 status)');
    console.error('  2. Nginx未配置或未重启 (检查: nginx -t && nginx -s reload)');
    console.error('  3. 网络连接问题');
  }
};

// 运行测试
testDownloadAPI();
