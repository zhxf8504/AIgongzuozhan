/**
 * 定时清理超过24小时的图片
 * 运行方式: node cleanup-old-images.js
 * 或配置cron定时任务
 */

const fs = require('fs');
const path = require('path');

const UPLOAD_DIR = '/www/wwwroot/uploads/images'; // 宝塔面板标准路径
const MAX_AGE_HOURS = 24; // 24小时

/**
 * 清理过期图片
 */
function cleanupOldImages() {
  try {
    if (!fs.existsSync(UPLOAD_DIR)) {
      console.log(`⚠️ 上传目录不存在: ${UPLOAD_DIR}`);
      return;
    }

    const now = Date.now();
    const maxAgeMs = MAX_AGE_HOURS * 60 * 60 * 1000; // 24小时转毫秒
    const files = fs.readdirSync(UPLOAD_DIR);

    let deletedCount = 0;
    let totalSize = 0;

    files.forEach(filename => {
      const filepath = path.join(UPLOAD_DIR, filename);
      const stats = fs.statSync(filepath);

      // 计算文件年龄
      const fileAge = now - stats.birthtimeMs;

      // 如果超过24小时，删除
      if (fileAge > maxAgeMs) {
        try {
          fs.unlinkSync(filepath);
          deletedCount++;
          totalSize += stats.size;
          console.log(`🗑️ 删除过期图片: ${filename} (${(fileAge / 1000 / 60 / 60).toFixed(1)}小时前)`);
        } catch (err) {
          console.error(`❌ 删除失败: ${filename}`, err.message);
        }
      }
    });

    if (deletedCount > 0) {
      console.log(`
✅ 清理完成
  - 删除文件: ${deletedCount} 个
  - 释放空间: ${(totalSize / 1024 / 1024).toFixed(2)} MB
  - 执行时间: ${new Date().toLocaleString('zh-CN')}
      `);
    } else {
      console.log(`✅ 无过期文件需要清理 (${new Date().toLocaleString('zh-CN')})`);
    }
  } catch (error) {
    console.error('❌ 清理过程出错:', error);
  }
}

// 如果直接运行此脚本，执行清理
if (require.main === module) {
  console.log(`
╔════════════════════════════════════════╗
║     图片清理任务                       ║
╚════════════════════════════════════════╝

📁 目录: ${UPLOAD_DIR}
⏰ 清理规则: 超过 ${MAX_AGE_HOURS} 小时的图片
  `);
  cleanupOldImages();
}

// 导出函数供其他脚本调用
module.exports = cleanupOldImages;
