/**
 * 令牌配置文件（示例）
 *
 * 使用说明：
 * 1. 复制此文件并重命名为 tokenConfig.js
 * 2. 在各服务数组中添加你的多个API密钥
 * 3. tokenConfig.js 会被 .gitignore 忽略，不会上传到代码仓库
 *
 * 建议：
 * - 每个服务至少配置 2-3 个令牌
 * - 令牌越多，速率限制容量越大
 * - 可以使用不同账号的令牌
 */

module.exports = {
  // KegeAI API 令牌
  kegeai: [
    'your-kegeai-token-1',
    'your-kegeai-token-2',
    'your-kegeai-token-3',
    // 添加更多 KegeAI 令牌...
  ],

  // 火山引擎 API 令牌
  volcano: [
    '50201278-fa96-48bf-91ef-b6b01a541ccc', // 现有令牌
    'your-volcano-token-2',
    'your-volcano-token-3',
    // 添加更多火山引擎令牌...
  ],

  // 海螺(MiniMax) API 令牌
  minimax: [
    'your-minimax-token-1',
    'your-minimax-token-2',
    'your-minimax-token-3',
    // 添加更多 MiniMax 令牌...
  ]
};
