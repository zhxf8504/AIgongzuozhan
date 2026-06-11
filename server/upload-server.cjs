/**
 * 图片上传服务器
 * 端口: 3002
 * 功能: 接收图片上传，保存到服务器磁盘 + 代理视频生成API
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const https = require('https');
const http = require('http');
const rateLimit = require('express-rate-limit');
const { MultiServiceTokenPool } = require('./tokenPool.cjs');

const app = express();
const PORT = 3003; // 令牌池服务器端口

// ========== 辅助函数：打印API错误详情 ==========
/**
 * 打印API错误详情（前200个字符）
 * 用于快速定位"余额不足"、"安全过滤"、"模型不支持"等错误
 */
function printAPIErrorDetail(context, errorData) {
  try {
    const errorString = typeof errorData === 'string'
      ? errorData
      : JSON.stringify(errorData);
    const preview = errorString.substring(0, 200);
    console.error(`🔍 [API Error Detail] ${context}:`);
    console.error(`   ${preview}${errorString.length > 200 ? '...' : ''}`);
  } catch (e) {
    console.error(`⚠️ [API Error Detail] 无法打印错误详情:`, e.message);
  }
}
// ==============================================

// ========== 初始化令牌池 ==========
let tokenConfig;
try {
  // 优先使用 tokenConfig.cjs（实际配置文件）
  tokenConfig = require('./tokenConfig.cjs');
  console.log('✅ 加载令牌配置: tokenConfig.cjs');
} catch (err) {
  // 如果没有找到，使用示例配置
  console.warn('⚠️  未找到 tokenConfig.cjs，使用默认配置');
  tokenConfig = {
    kegeai: [],
    volcano: ['50201278-fa96-48bf-91ef-b6b01a541ccc'], // 保留现有令牌
    minimax: [],
    runninghub: []
  };
}

// 创建全局令牌池管理器
const tokenPoolManager = new MultiServiceTokenPool(tokenConfig);
// =====================================

// 上传目录（宝塔面板标准路径）
const UPLOAD_DIR = '/www/wwwroot/uploads/images';

// 确保上传目录存在
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  console.log(`✅ 创建上传目录: ${UPLOAD_DIR}`);
}

// CORS配置
app.use(cors({
  origin: '*', // 开发阶段允许所有来源
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// ========== 速率限制配置 ==========
// 全局速率限制：防止CC攻击触发服务器防火墙
const globalLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟窗口
  max: 100, // 每个IP每分钟最多100个请求
  message: {
    success: false,
    message: '请求过于频繁，请稍后再试'
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false // 🔧 强制关闭验证，解决服务器频繁闪退问题
});

// API代理端点专用限流器（更宽松，避免误伤正常请求）
const apiProxyLimiter = rateLimit({
  windowMs: 60 * 1000, // 1分钟窗口
  max: 60, // 每个IP每分钟最多60个请求
  message: {
    success: false,
    message: 'API请求频率过高，请降低请求速度'
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: false, // 🔧 强制关闭验证，解决服务器频繁闪退问题
  // 跳过成功响应的计数（只统计失败请求）
  skipSuccessfulRequests: false,
  // 自定义键生成（根据IP + User-Agent）
  keyGenerator: (req) => {
    return req.ip + '-' + (req.headers['user-agent'] || 'unknown');
  }
});

// 应用全局速率限制
app.use(globalLimiter);
// =====================================

// 增加请求体大小限制，支持Base64图片上传和溶图功能
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 配置Multer存储
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    // 生成文件名: 时间戳-随机字符串.扩展名
    const timestamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0]; // 20250101083045
    const randomStr = Math.random().toString(36).substring(2, 10); // a3f2b9c1
    const ext = path.extname(file.originalname); // .jpg
    const filename = `${timestamp}-${randomStr}${ext}`;
    cb(null, filename);
  }
});

// 文件过滤器（只允许图片）
const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp|bmp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (extname && mimetype) {
    cb(null, true);
  } else {
    cb(new Error('只允许上传图片文件 (jpeg, jpg, png, gif, webp, bmp)'));
  }
};

// 配置Multer
const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024 // 限制50MB
  }
});

/**
 * 上传单张图片
 * POST /api/upload/image
 */
app.post('/api/upload/image', upload.single('image'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: '未检测到上传文件'
      });
    }

    // 生成访问URL
    const imageUrl = `https://juxian12345.cn/uploads/images/${req.file.filename}`;

    console.log(`✅ 图片上传成功: ${req.file.filename} (${(req.file.size / 1024).toFixed(2)} KB)`);

    res.json({
      success: true,
      message: '上传成功',
      data: {
        url: imageUrl,
        filename: req.file.filename,
        size: req.file.size,
        uploadTime: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('❌ 上传失败:', error);
    res.status(500).json({
      success: false,
      message: '上传失败',
      error: error.message
    });
  }
});

/**
 * 批量上传图片
 * POST /api/upload/images
 */
app.post('/api/upload/images', upload.array('images', 20), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: '未检测到上传文件'
      });
    }

    const uploadedFiles = req.files.map(file => ({
      url: `https://juxian12345.cn/uploads/images/${file.filename}`,
      filename: file.filename,
      size: file.size,
      uploadTime: new Date().toISOString()
    }));

    console.log(`✅ 批量上传成功: ${req.files.length} 张图片`);

    res.json({
      success: true,
      message: `成功上传 ${req.files.length} 张图片`,
      data: uploadedFiles
    });
  } catch (error) {
    console.error('❌ 批量上传失败:', error);
    res.status(500).json({
      success: false,
      message: '批量上传失败',
      error: error.message
    });
  }
});

/**
 * 健康检查
 * GET /api/upload/health
 */
app.get('/api/upload/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'upload-server',
    port: PORT,
    uploadDir: UPLOAD_DIR,
    timestamp: new Date().toISOString()
  });
});

/**
 * 获取上传统计
 * GET /api/upload/stats
 */
app.get('/api/upload/stats', (req, res) => {
  try {
    const files = fs.readdirSync(UPLOAD_DIR);
    const stats = files.map(filename => {
      const filepath = path.join(UPLOAD_DIR, filename);
      const fileStat = fs.statSync(filepath);
      return {
        filename,
        size: fileStat.size,
        uploadTime: fileStat.birthtime
      };
    });

    res.json({
      success: true,
      data: {
        totalFiles: files.length,
        totalSize: stats.reduce((sum, file) => sum + file.size, 0),
        files: stats.sort((a, b) => b.uploadTime - a.uploadTime) // 最新的在前
      }
    });
  } catch (error) {
    console.error('❌ 获取统计失败:', error);
    res.status(500).json({
      success: false,
      message: '获取统计失败',
      error: error.message
    });
  }
});

/**
 * 下载图片并返回Base64（支持重定向）
 * POST /api/download/image
 * Body: { imageUrl: "https://..." }
 * Response: { success: true, data: { base64: "data:image/jpeg;base64,..." } }
 */
app.post('/api/download/image', async (req, res) => {
  try {
    const { imageUrl } = req.body;

    // 验证URL
    if (!imageUrl || typeof imageUrl !== 'string') {
      return res.status(400).json({
        success: false,
        message: '缺少有效的图片URL'
      });
    }

    // 验证URL格式
    try {
      new URL(imageUrl);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: '无效的URL格式'
      });
    }

    console.log(`📥 开始下载图片: ${imageUrl}`);

    // 递归下载函数（支持重定向）
    const downloadImage = (url, redirectCount = 0) => {
      // 防止无限重定向
      if (redirectCount > 5) {
        console.error('❌ 重定向次数过多');
        return res.status(400).json({
          success: false,
          message: '重定向次数过多（超过5次）'
        });
      }

      const parsedUrl = new URL(url);
      const protocol = parsedUrl.protocol === 'https:' ? https : http;

      protocol.get(url, (response) => {
        const { statusCode, headers } = response;

        // 处理重定向（301, 302, 303, 307, 308）
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          console.log(`🔄 重定向 ${statusCode}: ${headers.location}`);

          // 解析重定向URL（可能是相对路径）
          const redirectUrl = new URL(headers.location, url).href;

          // 递归调用
          return downloadImage(redirectUrl, redirectCount + 1);
        }

        // 检查响应状态
        if (statusCode !== 200) {
          console.error(`❌ 下载失败: HTTP ${statusCode}`);
          return res.status(statusCode).json({
            success: false,
            message: `图片下载失败: HTTP ${statusCode}`
          });
        }

        // 收集图片数据
        const chunks = [];
        let totalSize = 0;

        response.on('data', (chunk) => {
          chunks.push(chunk);
          totalSize += chunk.length;
        });

        response.on('end', () => {
          try {
            // 合并所有 chunks
            const buffer = Buffer.concat(chunks);

            console.log(`✅ 图片下载成功: ${(totalSize / 1024 / 1024).toFixed(2)}MB`);

            // 检测图片类型（从响应头或URL扩展名）
            let mimeType = headers['content-type'] || 'image/jpeg';

            // 如果 content-type 不是图片类型，尝试从URL推断
            if (!mimeType.startsWith('image/')) {
              const ext = path.extname(parsedUrl.pathname).toLowerCase();
              const mimeTypes = {
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.png': 'image/png',
                '.gif': 'image/gif',
                '.webp': 'image/webp',
                '.bmp': 'image/bmp'
              };
              mimeType = mimeTypes[ext] || 'image/jpeg';
            }

            // 转换为Base64
            const base64 = buffer.toString('base64');
            const base64Image = `data:${mimeType};base64,${base64}`;

            console.log(`✅ Base64转换成功: ${(base64.length / 1024 / 1024).toFixed(2)}MB`);

            res.json({
              success: true,
              message: '图片下载成功',
              data: {
                base64: base64Image,
                size: totalSize,
                mimeType: mimeType
              }
            });
          } catch (error) {
            console.error('❌ Base64转换失败:', error);
            res.status(500).json({
              success: false,
              message: 'Base64转换失败',
              error: error.message
            });
          }
        });

        response.on('error', (error) => {
          console.error('❌ 下载流错误:', error);
          res.status(500).json({
            success: false,
            message: '下载流错误',
            error: error.message
          });
        });
      }).on('error', (error) => {
        console.error('❌ HTTP请求错误:', error);
        res.status(500).json({
          success: false,
          message: 'HTTP请求失败',
          error: error.message
        });
      });
    };

    // 开始下载
    downloadImage(imageUrl);

  } catch (error) {
    console.error('❌ 下载图片失败:', error);
    res.status(500).json({
      success: false,
      message: '下载图片失败',
      error: error.message
    });
  }
});

/**
 * 上传 Base64 图片（JSON 格式）
 * POST /api/upload/base64
 * Body: { image: "data:image/png;base64,..." }
 * Response: { success: true, data: { url: "https://...", filename: "...", size: ... } }
 */
app.post('/api/upload/base64', async (req, res) => {
  try {
    const { image } = req.body;

    if (!image || typeof image !== 'string') {
      return res.status(400).json({
        success: false,
        message: '缺少 image 字段'
      });
    }

    // 验证 Base64 格式：data:image/png;base64,xxx
    if (!image.startsWith('data:image/')) {
      return res.status(400).json({
        success: false,
        message: '无效的 Base64 图片格式，需要以 data:image/ 开头'
      });
    }

    // 解析 MIME 类型和 Base64 数据
    const matches = image.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!matches) {
      return res.status(400).json({
        success: false,
        message: '无法解析 Base64 图片数据'
      });
    }

    const mimeExt = matches[1]; // png, jpeg, webp, gif 等
    const base64Data = matches[2];

    // MIME 扩展名映射
    const extMap = { jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', bmp: 'bmp' };
    const ext = extMap[mimeExt.toLowerCase()] || mimeExt;

    // 生成文件名
    const timestamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0];
    const randomStr = Math.random().toString(36).substring(2, 10);
    const filename = `${timestamp}-${randomStr}.${ext}`;
    const filepath = path.join(UPLOAD_DIR, filename);

    // Base64 转 Buffer 并写入磁盘
    const buffer = Buffer.from(base64Data, 'base64');
    fs.writeFileSync(filepath, buffer);

    const imageUrl = `https://juxian12345.cn/uploads/images/${filename}`;
    console.log(`✅ Base64图片上传成功: ${filename} (${(buffer.length / 1024).toFixed(2)} KB)`);

    res.json({
      success: true,
      message: '上传成功',
      data: {
        url: imageUrl,
        filename: filename,
        size: buffer.length,
        uploadTime: new Date().toISOString()
      }
    });
  } catch (error) {
    console.error('❌ Base64上传失败:', error);
    res.status(500).json({
      success: false,
      message: 'Base64上传失败',
      error: error.message
    });
  }
});

/**
 * 批量上传 Base64 图片（JSON 格式）
 * POST /api/upload/batch-base64
 * Body: { images: ["data:image/png;base64,...", ...] }
 * Response: { success: true, data: [{ url, filename, size }, ...] }
 */
app.post('/api/upload/batch-base64', async (req, res) => {
  try {
    const { images } = req.body;

    if (!Array.isArray(images) || images.length === 0) {
      return res.status(400).json({
        success: false,
        message: '缺少 images 数组'
      });
    }

    if (images.length > 20) {
      return res.status(400).json({
        success: false,
        message: '每批最多20张'
      });
    }

    const results = [];
    const errors = [];

    for (let i = 0; i < images.length; i++) {
      try {
        const image = images[i];
        if (!image || typeof image !== 'string') {
          throw new Error(`第${i + 1}张图片: image不是字符串`);
        }
        // 支持 data:image/... 或 data:application/... 等任意格式
        const matches = image.match(/^data:([^;]+);base64,(.+)$/);
        if (!matches) {
          throw new Error('无效的 Base64 格式');
        }

        const mimeFull = matches[1].toLowerCase();
        const extMap = {
          'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg',
          'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp',
          'image/jfif': 'jpg', 'application/octet-stream': 'png',
        };
        const ext = extMap[mimeFull] || mimeFull.split('/')[1] || 'png';

        const timestamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0];
        const randomStr = Math.random().toString(36).substring(2, 10);
        const filename = `${timestamp}-${randomStr}-${i}.${ext}`;
        const filepath = path.join(UPLOAD_DIR, filename);

        const buffer = Buffer.from(matches[2], 'base64');
        fs.writeFileSync(filepath, buffer);

        results.push({
          url: `https://juxian12345.cn/uploads/images/${filename}`,
          filename,
          size: buffer.length
        });
      } catch (err) {
        errors.push(`第${i + 1}张: ${err.message}`);
        results.push(null);
      }
    }

    const successItems = results.filter(r => r !== null);
    console.log(`✅ 批量Base64上传: ${successItems.length}/${images.length} 成功`);

    res.json({
      success: true,
      message: `成功上传 ${successItems.length} 张图片`,
      data: successItems,
      errors: errors.length > 0 ? errors : undefined
    });
  } catch (error) {
    console.error('❌ 批量Base64上传失败:', error);
    res.status(500).json({
      success: false,
      message: '批量Base64上传失败',
      error: error.message
    });
  }
});

// 错误处理中间件
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: '文件大小超过限制（最大50MB）'
      });
    }
    return res.status(400).json({
      success: false,
      message: `上传错误: ${err.message}`
    });
  }

  res.status(500).json({
    success: false,
    message: err.message || '服务器内部错误'
  });
});

/**
 * 视频生成代理 - 火山引擎（解决CORS问题 + 令牌池）
 * POST /api/proxy/volcano/video
 * Body: { model: "doubao-seedance-1-5-pro-251215", content: [...], generate_audio: true }
 * Response: { success: true, data: { video_url: "https://..." } }
 */
app.post('/api/proxy/volcano/video', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let VOLCANO_API_KEY;
  try {
    VOLCANO_API_KEY = tokenPoolManager.getToken('volcano');
  } catch (error) {
    console.error('❌ [Volcano代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { model, content, generate_audio } = req.body;

    // 验证请求参数
    if (!model || !content || !Array.isArray(content)) {
      return res.status(400).json({
        success: false,
        message: '缺少必需参数：model, content'
      });
    }

    // 火山引擎 API 配置
    const VOLCANO_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

    console.log(`🎬 [Volcano代理] 创建视频生成任务 (${model})`);
    console.log(`   提示词: ${content.find(c => c.type === 'text')?.text?.substring(0, 50)}...`);

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    // 第一步：创建视频生成任务（方案B-P1优先级3：自动重试）
    let createTaskResponse;
    let taskId;
    const maxSubmitRetries = 3; // 最多重试3次

    for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
      try {
        console.log(`🎬 [Volcano代理] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);

        createTaskResponse = await new Promise((resolve, reject) => {
          const requestBody = JSON.stringify({
            model: model,
            content: content,
            generate_audio: generate_audio !== undefined ? generate_audio : true
          });

          const options = {
            hostname: 'ark.cn-beijing.volces.com',
            port: 443,
            path: '/api/v3/contents/generations/tasks',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${VOLCANO_API_KEY}`,
              'Content-Length': Buffer.byteLength(requestBody)
            }
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';

            apiRes.on('data', (chunk) => {
              data += chunk;
            });

            apiRes.on('end', () => {
              try {
                const parsedData = JSON.parse(data);
                resolve({ statusCode: apiRes.statusCode, data: parsedData });
              } catch (e) {
                reject(new Error('解析API响应失败: ' + e.message));
              }
            });
          });

          apiReq.on('error', (error) => {
            reject(error);
          });

          apiReq.write(requestBody);
          apiReq.end();
        });

        if (createTaskResponse.statusCode !== 200) {
          const responseText = JSON.stringify(createTaskResponse.data);

          // 🔍 打印API错误详情（前200字符）
          printAPIErrorDetail('Volcano视频提交任务', createTaskResponse.data);

          // 检测速率限制错误
          if (
            createTaskResponse.statusCode === 429 ||
            responseText.toLowerCase().includes('rate limit') ||
            responseText.toLowerCase().includes('too many')
          ) {
            console.warn(`🚫 [Volcano代理] 检测到速率限制，标记令牌`);
            tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 60000);
            tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
          } else {
            tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
          }

          throw new Error(`HTTP ${createTaskResponse.statusCode}: ${responseText}`);
        }

        // 提取任务ID（火山引擎可能返回 id, task_id, taskId 等不同字段名）
        taskId = createTaskResponse.data.id ||
                 createTaskResponse.data.data?.id ||
                 createTaskResponse.data.task_id ||
                 createTaskResponse.data.data?.task_id ||
                 createTaskResponse.data.taskId ||
                 createTaskResponse.data.data?.taskId;

        if (taskId) {
          console.log(`✅ [Volcano代理] 任务已创建: ${taskId}`);
          break; // 成功，跳出重试循环
        } else {
          throw new Error('未返回任务ID');
        }
      } catch (submitError) {
        console.error(`❌ [Volcano代理] 提交尝试 ${attempt} 失败:`, submitError.message);

        if (attempt < maxSubmitRetries) {
          const delay = attempt * 2000; // 2秒、4秒、6秒
          console.log(`⏳ [Volcano代理] ${delay / 1000}秒后重试...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          console.error('❌ [Volcano代理] 提交失败，已重试3次');
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);

          return res.status(500).json({
            success: false,
            message: '创建视频任务失败（已重试3次）',
            error: submitError.message
          });
        }
      }
    }

    if (!taskId) {
      console.error('❌ [Volcano代理] 未返回任务ID:', createTaskResponse.data);
      return res.status(500).json({
        success: false,
        message: '未返回任务ID',
        error: createTaskResponse.data
      });
    }

    // 第二步：轮询任务状态（优化：指数退避策略，最多等待10分钟）
    const maxRetries = 120; // 120次，最长10分钟
    let retryCount = 0;
    let interval = 1000; // 初始1秒
    const maxInterval = 8000; // 最大8秒
    let consecutiveErrors = 0; // 连续错误计数
    const maxConsecutiveErrors = 5; // 最多允许5次连续网络错误

    while (retryCount < maxRetries) {
      // 指数退避：首次立即，后续动态调整间隔
      if (retryCount > 0) {
        await new Promise(resolve => setTimeout(resolve, interval));
      }

      try {
        const statusResponse = await new Promise((resolve, reject) => {
          const options = {
            hostname: 'ark.cn-beijing.volces.com',
            port: 443,
            path: `/api/v3/contents/generations/tasks/${taskId}`,
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${VOLCANO_API_KEY}`
            },
            timeout: 300000 // 300秒超时（视频生成需要更长时间）
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';

            apiRes.on('data', (chunk) => {
              data += chunk;
            });

            apiRes.on('end', () => {
              try {
                const parsedData = JSON.parse(data);
                resolve({ statusCode: apiRes.statusCode, data: parsedData });
              } catch (e) {
                reject(new Error('解析状态响应失败: ' + e.message));
              }
            });
          });

          apiReq.on('error', (error) => {
            reject(error);
          });

          apiReq.on('timeout', () => {
            apiReq.destroy();
            reject(new Error('请求超时'));
          });

          apiReq.end();
        });

        // 成功获取状态，重置连续错误计数
        consecutiveErrors = 0;

        if (statusResponse.statusCode === 200) {
        const status = statusResponse.data.status || statusResponse.data.data?.status;

        // 尝试多种可能的视频URL字段名（火山引擎返回的是 content.video_url）
        const videoUrl = statusResponse.data.content?.video_url ||  // ✅ 火山引擎实际使用的路径
                        statusResponse.data.video_url ||
                        statusResponse.data.data?.video_url ||
                        statusResponse.data.data?.content?.video_url ||
                        statusResponse.data.output_video_url ||
                        statusResponse.data.data?.output_video_url ||
                        statusResponse.data.result?.video_url ||
                        statusResponse.data.data?.result?.video_url ||
                        statusResponse.data.url ||
                        statusResponse.data.data?.url;

        console.log(`🔄 [Volcano代理] 任务状态: ${status} (${retryCount + 1}/${maxRetries})`);

        // 如果状态是成功但没找到视频URL，打印完整响应用于调试
        if ((status === 'succeeded' || status === 'SUCCESS' || status === 'success') && !videoUrl) {
          console.log('🔍 [Volcano代理] 状态已成功但未找到视频URL，完整响应:', JSON.stringify(statusResponse.data, null, 2));
        }

        // 支持多种成功状态: SUCCESS, success, succeeded, completed
        if ((status === 'SUCCESS' || status === 'success' || status === 'succeeded' || status === 'completed') && videoUrl) {
          console.log(`✅ [Volcano代理] 视频生成成功: ${videoUrl}`);

          // 计算总响应时间（毫秒）
          const responseTime = Date.now() - startTime;

          // 记录成功请求（包含响应时间）
          tokenPoolManager.recordSuccess('volcano', VOLCANO_API_KEY, responseTime);

          return res.json({
            success: true,
            message: '视频生成成功',
            data: {
              video_url: videoUrl,
              task_id: taskId
            }
          });
        }

        if (status === 'FAILED' || status === 'FAIL' || status === 'failed' || status === 'error') {
          const errorMessage = statusResponse.data.error_message || statusResponse.data.data?.error_message || '未知错误';
          console.error(`❌ [Volcano代理] 视频生成失败: ${errorMessage}`);

          // 🔍 打印API错误详情（前200字符）
          printAPIErrorDetail('Volcano视频任务失败', statusResponse.data);

          // 记录失败请求
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);

          return res.status(500).json({
            success: false,
            message: '视频生成失败',
            error: errorMessage
          });
        }

        // 状态为 PROCESSING/QUEUED，动态调整轮询间隔
        if (status === 'PROCESSING' || status === 'processing') {
          interval = Math.min(interval * 1.3, maxInterval); // 处理中，间隔增长30%
        } else if (status === 'QUEUED' || status === 'queued') {
          interval = Math.min(interval * 1.5, maxInterval); // 排队中，间隔增长50%
        }
        }

      } catch (pollError) {
        // 网络错误处理：ECONNRESET, ETIMEDOUT 等
        consecutiveErrors++;
        console.warn(`⚠️ [Volcano代理] 轮询错误 (${consecutiveErrors}/${maxConsecutiveErrors}):`, pollError.message);

        // 如果连续错误次数过多，放弃轮询
        if (consecutiveErrors >= maxConsecutiveErrors) {
          console.error(`❌ [Volcano代理] 连续网络错误超过${maxConsecutiveErrors}次，停止轮询`);
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);

          return res.status(500).json({
            success: false,
            message: '网络连接不稳定，轮询失败',
            error: pollError.message,
            task_id: taskId
          });
        }

        // 否则继续重试
      }

      retryCount++;
    }

    // 超时
    console.error(`❌ [Volcano代理] 视频生成超时 (等待了${maxRetries * 5}秒)`);
    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);

    return res.status(408).json({
      success: false,
      message: '视频生成超时',
      task_id: taskId
    });

  } catch (error) {
    console.error('❌ [Volcano代理] 视频生成异常:', error);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('Volcano视频异常', error.message || error);

    // 检测是否是速率限制错误
    const errorMessage = error.message || '';
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many')
    ) {
      console.warn(`🚫 [Volcano代理] 异常中检测到速率限制`);
      tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 60000);
    }
    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);

    res.status(500).json({
      success: false,
      message: '视频生成异常',
      error: error.message
    });
  }
});

/**
 * 图片生成代理 - KegeAI（解决CORS问题 + 令牌池）
 * POST /api/proxy/kegeai/image - 生成图片
 */
app.post('/api/proxy/kegeai/image', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let KEGEAI_API_KEY;
  try {
    KEGEAI_API_KEY = tokenPoolManager.getToken('kegeai');
  } catch (error) {
    console.error('❌ [KegeAI图片代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { prompt, model, aspectRatio, imageSize, referenceImages, numberOfImages, contents, generationConfig } = req.body;

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    console.log(`🎨 [KegeAI图片代理] 生成图片 (${model})`);
    console.log(`   提示词: ${prompt?.substring(0, 50)}...`);
    console.log(`   使用令牌: ${KEGEAI_API_KEY.substring(0, 10)}...`);

    // 检测是否是 Gemini 模型（使用不同的 API 端点）
    const isGeminiModel = model && model.includes('gemini');
    let requestBody, options;

    if (isGeminiModel) {
      // Gemini 模型：使用 /v1beta/models/{model}:generateContent
      console.log('   [Gemini 格式] 使用原生 API');

      requestBody = JSON.stringify({
        contents: contents || [{ parts: [{ text: prompt }] }],
        generationConfig: generationConfig || {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: {
            aspectRatio: aspectRatio || '1:1'
          }
        }
      });

      options = {
        hostname: 'api.kegeai.top',
        port: 443,
        path: `/v1beta/models/${model}:generateContent?key=${KEGEAI_API_KEY}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(requestBody)
        },
        timeout: 300000 // 300秒超时（图片生成需要更长时间）
      };
    } else {
      // 普通模型：使用 /v1/images/generations
      console.log('   [OpenAI 格式] 使用标准 API');

      requestBody = JSON.stringify({
        model,
        prompt,
        n: numberOfImages || 1,
        size: imageSize || '1024x1024',
        aspect_ratio: aspectRatio,
        reference_images: referenceImages || []
      });

      options = {
        hostname: 'api.kegeai.top',
        port: 443,
        path: '/v1/images/generations',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${KEGEAI_API_KEY}`,
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(requestBody)
        },
        timeout: 300000 // 300秒超时（图片生成需要更长时间）
      };
    }

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析API响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.write(requestBody);
      apiReq.end();
    });

    if (apiResponse.statusCode !== 200) {
      console.error(`❌ [KegeAI图片代理] 生成失败: HTTP ${apiResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('KegeAI图片生成', apiResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(apiResponse.data);
      if (
        apiResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [KegeAI图片代理] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('kegeai', KEGEAI_API_KEY, 60000);
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      } else {
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      }

      return res.status(apiResponse.statusCode).json(apiResponse.data);
    }

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('kegeai', KEGEAI_API_KEY, responseTime);
    console.log(`✅ [KegeAI图片代理] 图片生成成功`);

    return res.status(200).json(apiResponse.data);
  } catch (error) {
    console.error('❌ [KegeAI图片代理] 请求失败:', error.message);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('KegeAI图片异常', error.message || error);

    tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
    return res.status(500).json({
      success: false,
      message: '生成图片失败',
      error: error.message
    });
  }
});

/**
 * 地表最强视频生成代理 - Seedance 2.0 多模态参考生视频
 * POST /api/proxy/volcano/seedance-multimodal
 * Body: { model, content, duration, ratio, generate_audio, watermark }
 * Response: { success: true, data: { taskId, video_url } }
 */
app.post('/api/proxy/volcano/seedance-multimodal', apiProxyLimiter, async (req, res) => {
  let VOLCANO_API_KEY;
  try {
    VOLCANO_API_KEY = tokenPoolManager.getToken('volcano');
  } catch (error) {
    console.error('❌ [地表最强代理] 获取令牌失败:', error.message);
    return res.status(500).json({ success: false, message: '令牌池错误：' + error.message });
  }

  try {
    const { model, content, duration, ratio, generate_audio, watermark } = req.body;

    if (!model || !content || !Array.isArray(content) || content.length === 0) {
      return res.status(400).json({ success: false, message: '缺少必需参数：model, content' });
    }

    // 验证参考图数量（最多9张）
    const imageItems = content.filter(c => c.type === 'image_url');
    if (imageItems.length > 9) {
      return res.status(400).json({ success: false, message: '最多支持9张参考图片' });
    }

    const VOLCANO_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
    const startTime = Date.now();

    console.log(`⚡ [地表最强代理] Seedance 2.0 多模态参考生视频`);
    console.log(`   模型: ${model}, 参考图: ${imageItems.length}张, 时长: ${duration}s, 比例: ${ratio}`);

    // 构建请求体
    const requestBodyObj = {
      model,
      content,
      generate_audio: generate_audio !== false,
      watermark: watermark === true,
      ...(duration && { duration }),
      ...(ratio && { ratio })
    };

    const requestBody = JSON.stringify(requestBodyObj);

    // 第一步：创建视频生成任务（最多重试3次）
    let taskId;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log(`⚡ [地表最强代理] 提交任务 (尝试 ${attempt}/3)...`);

        const createResp = await new Promise((resolve, reject) => {
          const options = {
            hostname: 'ark.cn-beijing.volces.com',
            port: 443,
            path: '/api/v3/contents/generations/tasks',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${VOLCANO_API_KEY}`,
              'Content-Length': Buffer.byteLength(requestBody)
            }
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';
            apiRes.on('data', (chunk) => { data += chunk; });
            apiRes.on('end', () => {
              try { resolve({ statusCode: apiRes.statusCode, data: JSON.parse(data) }); }
              catch (e) { reject(new Error('解析响应失败: ' + e.message)); }
            });
          });

          apiReq.on('error', reject);
          apiReq.write(requestBody);
          apiReq.end();
        });

        if (createResp.statusCode !== 200) {
          printAPIErrorDetail('地表最强提交任务', createResp.data);
          if (createResp.statusCode === 429) {
            tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 60000);
          }
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
          throw new Error(`HTTP ${createResp.statusCode}: ${JSON.stringify(createResp.data)}`);
        }

        taskId = createResp.data.id ||
                 createResp.data.data?.id ||
                 createResp.data.task_id ||
                 createResp.data.taskId;

        if (taskId) {
          console.log(`✅ [地表最强代理] 任务创建成功: ${taskId}`);
          break;
        } else {
          throw new Error('未返回任务ID');
        }

      } catch (submitErr) {
        console.error(`❌ [地表最强代理] 提交尝试 ${attempt} 失败:`, submitErr.message);
        if (attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 2000));
        } else {
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
          return res.status(500).json({ success: false, message: '创建视频任务失败（已重试3次）', error: submitErr.message });
        }
      }
    }

    if (!taskId) {
      return res.status(500).json({ success: false, message: '未获取到任务ID' });
    }

    // 第二步：轮询任务状态（最多等待15分钟，适配15秒长视频）
    const maxRetries = 180;
    let interval = 2000;
    const maxInterval = 10000;

    for (let i = 0; i < maxRetries; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, interval));
      interval = Math.min(interval * 1.2, maxInterval);

      try {
        const statusResp = await new Promise((resolve, reject) => {
          const options = {
            hostname: 'ark.cn-beijing.volces.com',
            port: 443,
            path: `/api/v3/contents/generations/tasks/${taskId}`,
            method: 'GET',
            headers: { 'Authorization': `Bearer ${VOLCANO_API_KEY}` },
            timeout: 30000
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';
            apiRes.on('data', (chunk) => { data += chunk; });
            apiRes.on('end', () => {
              try { resolve({ statusCode: apiRes.statusCode, data: JSON.parse(data) }); }
              catch (e) { reject(new Error('解析状态响应失败')); }
            });
          });

          apiReq.on('error', reject);
          apiReq.on('timeout', () => { apiReq.destroy(); reject(new Error('请求超时')); });
          apiReq.end();
        });

        if (statusResp.statusCode !== 200) continue;

        const status = statusResp.data.status || statusResp.data.data?.status;
        const videoUrl = statusResp.data.content?.video_url ||
                        statusResp.data.video_url ||
                        statusResp.data.data?.video_url ||
                        statusResp.data.data?.content?.video_url;

        console.log(`⚡ [地表最强代理] 状态: ${status} (${i + 1}/${maxRetries})`);

        if ((status === 'succeeded' || status === 'success' || status === 'SUCCESS' || status === 'completed') && videoUrl) {
          const responseTime = Date.now() - startTime;
          tokenPoolManager.recordSuccess('volcano', VOLCANO_API_KEY, responseTime);
          console.log(`✅ [地表最强代理] 视频生成成功: ${videoUrl}`);
          return res.json({ success: true, message: '视频生成成功', data: { video_url: videoUrl, task_id: taskId } });
        }

        if ((status === 'succeeded' || status === 'success' || status === 'SUCCESS') && !videoUrl) {
          console.log('🔍 [地表最强代理] 状态成功但未找到视频URL，完整响应:', JSON.stringify(statusResp.data, null, 2));
        }

        if (status === 'FAILED' || status === 'failed' || status === 'error') {
          const errMsg = statusResp.data.error_message || statusResp.data.data?.error_message || '未知错误';
          tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
          return res.status(500).json({ success: false, message: '视频生成失败', error: errMsg });
        }

      } catch (pollErr) {
        console.warn(`⚠️ [地表最强代理] 轮询异常 (${i + 1}):`, pollErr.message);
      }
    }

    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
    return res.status(504).json({ success: false, message: '视频生成超时（超过15分钟）' });

  } catch (error) {
    console.error('❌ [地表最强代理] 异常:', error.message);
    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
    return res.status(500).json({ success: false, message: '地表最强生成失败', error: error.message });
  }
});

/**
 * 图片生成代理 - Volcano（解决CORS问题 + 令牌池）
 * POST /api/proxy/volcano/image - 生成图片
 */
app.post('/api/proxy/volcano/image', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let VOLCANO_API_KEY;
  try {
    VOLCANO_API_KEY = tokenPoolManager.getToken('volcano');
  } catch (error) {
    console.error('❌ [Volcano图片代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { model, prompt, size, response_format, stream, watermark, image, sequential_image_generation } = req.body;

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    console.log(`🎨 [Volcano图片代理] 生成图片 (${model})`);
    console.log(`   提示词: ${prompt?.substring(0, 50)}...`);
    console.log(`   使用令牌: ${VOLCANO_API_KEY.substring(0, 10)}...`);
    if (image && Array.isArray(image)) {
      console.log(`   参考图数量: ${image.length}`);
      // 计算总大小（Base64）
      const totalSize = image.reduce((sum, img) => sum + (img?.length || 0), 0);
      console.log(`   参考图总大小: ${(totalSize / 1024 / 1024).toFixed(2)} MB`);
    }

    // 构建火山引擎图片生成API的请求体
    const requestBody = JSON.stringify({
      model,
      prompt,
      size,
      response_format,
      stream,
      watermark,
      image,
      sequential_image_generation
    });

    console.log(`   请求体大小: ${(requestBody.length / 1024 / 1024).toFixed(2)} MB`);

    const options = {
      hostname: 'ark.cn-beijing.volces.com',
      port: 443,
      path: '/api/v3/images/generations',  // 使用图片生成端点
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${VOLCANO_API_KEY}`,
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 120000 // 添加120秒超时（图片生成可能需要较长时间）
    };

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析API响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.on('timeout', () => {
        apiReq.destroy();
        reject(new Error('火山引擎API请求超时（120秒）'));
      });

      apiReq.write(requestBody);
      apiReq.end();
    });

    if (apiResponse.statusCode !== 200) {
      console.error(`❌ [Volcano图片代理] 生成失败: HTTP ${apiResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('Volcano图片生成', apiResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(apiResponse.data);
      if (
        apiResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [Volcano图片代理] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 60000);
        tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
      } else {
        tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
      }

      return res.status(apiResponse.statusCode).json(apiResponse.data);
    }

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('volcano', VOLCANO_API_KEY, responseTime);
    console.log(`✅ [Volcano图片代理] 图片生成成功`);

    return res.status(200).json(apiResponse.data);
  } catch (error) {
    console.error('❌ [Volcano图片代理] 请求失败:', error.message);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('Volcano图片异常', error.message || error);

    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
    return res.status(500).json({
      success: false,
      message: '生成图片失败',
      error: error.message
    });
  }
});

/**
 * 视频生成代理 - KegeAI（解决CORS问题 + 令牌池）
 * POST /api/proxy/kegeai/video/create - 创建视频任务
 * GET /api/proxy/kegeai/video/query?id=xxx - 查询视频状态
 */
app.post('/api/proxy/kegeai/video/create', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let KEGEAI_API_KEY;
  try {
    KEGEAI_API_KEY = tokenPoolManager.getToken('kegeai');
  } catch (error) {
    console.error('❌ [KegeAI代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { prompt, model, images, enhance_prompt, enable_upsample, aspect_ratio } = req.body;

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    console.log(`🎬 [KegeAI代理] 创建视频任务 (${model})`);
    console.log(`   提示词: ${prompt?.substring(0, 50)}...`);

    const requestBody = JSON.stringify({
      prompt,
      model,
      images: images || [],
      enhance_prompt: enhance_prompt !== undefined ? enhance_prompt : true,
      enable_upsample: enable_upsample !== undefined ? enable_upsample : true,
      aspect_ratio: aspect_ratio || '9:16'
    });

    const options = {
      hostname: 'api.kegeai.top',
      port: 443,
      path: '/v1/video/create',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${KEGEAI_API_KEY}`,
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 300000 // 300秒超时（视频创建需要更长时间）
    };

    const createTaskResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析API响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.write(requestBody);
      apiReq.end();
    });

    if (createTaskResponse.statusCode !== 200) {
      console.error(`❌ [KegeAI代理] 创建任务失败: HTTP ${createTaskResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('KegeAI视频创建', createTaskResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(createTaskResponse.data);
      if (
        createTaskResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [KegeAI代理] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('kegeai', KEGEAI_API_KEY, 60000);
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      } else {
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      }

      return res.status(createTaskResponse.statusCode).json({
        success: false,
        message: '创建视频任务失败',
        error: createTaskResponse.data
      });
    }

    // 提取任务ID
    const taskId = createTaskResponse.data.id || createTaskResponse.data.task_id;

    if (!taskId) {
      console.error('❌ [KegeAI代理] 未返回任务ID:', createTaskResponse.data);
      return res.status(500).json({
        success: false,
        message: '未返回任务ID',
        error: createTaskResponse.data
      });
    }

    console.log(`✅ [KegeAI代理] 任务已创建: ${taskId}`);

    // 记录成功（包含响应时间）
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('kegeai', KEGEAI_API_KEY, responseTime);

    return res.json({
      success: true,
      message: '任务已创建',
      data: {
        id: taskId,
        task_id: taskId
      }
    });

  } catch (error) {
    console.error('❌ [KegeAI代理] 创建任务异常:', error);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('KegeAI视频创建异常', error.message || error);

    const errorMessage = error.message || '';
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many')
    ) {
      console.warn(`🚫 [KegeAI代理] 异常中检测到速率限制`);
      tokenPoolManager.markRateLimited('kegeai', KEGEAI_API_KEY, 60000);
    }
    tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);

    res.status(500).json({
      success: false,
      message: '创建任务异常',
      error: error.message
    });
  }
});

app.get('/api/proxy/kegeai/video/query', async (req, res) => {
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({
      success: false,
      message: '缺少任务ID'
    });
  }

  // 从令牌池获取令牌
  let KEGEAI_API_KEY;
  try {
    KEGEAI_API_KEY = tokenPoolManager.getToken('kegeai');
  } catch (error) {
    console.error('❌ [KegeAI代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    const options = {
      hostname: 'api.kegeai.top',
      port: 443,
      path: `/v1/video/query?id=${id}`,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${KEGEAI_API_KEY}`,
        'Accept': 'application/json'
      },
      timeout: 300000 // 300秒超时（视频查询需要更长时间）
    };

    const statusResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析状态响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.on('timeout', () => {
        apiReq.destroy();
        reject(new Error('请求超时'));
      });

      apiReq.end();
    });

    if (statusResponse.statusCode === 200) {
      // 记录成功（包含响应时间）
      const responseTime = Date.now() - startTime;
      tokenPoolManager.recordSuccess('kegeai', KEGEAI_API_KEY, responseTime);

      return res.json({
        success: true,
        data: statusResponse.data
      });
    } else {
      console.error(`❌ [KegeAI代理] 查询状态失败: HTTP ${statusResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('KegeAI视频查询', statusResponse.data);

      tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);

      return res.status(statusResponse.statusCode).json({
        success: false,
        message: '查询状态失败',
        error: statusResponse.data
      });
    }

  } catch (error) {
    console.error('❌ [KegeAI代理] 查询状态异常:', error);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('KegeAI视频查询异常', error.message || error);

    tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);

    res.status(500).json({
      success: false,
      message: '查询状态异常',
      error: error.message
    });
  }
});

/**
 * 获取令牌池统计信息
 * GET /api/tokens/stats
 */
app.get('/api/tokens/stats', (req, res) => {
  try {
    const stats = tokenPoolManager.getAllStats();
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '获取令牌池统计失败',
      error: error.message
    });
  }
});

/**
 * 打印令牌池统计到控制台
 * POST /api/tokens/print-stats
 */
app.post('/api/tokens/print-stats', (req, res) => {
  try {
    tokenPoolManager.printAllStats();
    res.json({
      success: true,
      message: '统计信息已打印到控制台'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: '打印统计信息失败',
      error: error.message
    });
  }
});

/**
 * 文本生成代理 - KegeAI（解决CORS问题 + 令牌池）
 * POST /api/proxy/kegeai/text
 * Body: { model: "gpt-5.2", messages: [...], max_tokens: 2048, temperature: 0.7 }
 * Response: { choices: [{ message: { content: "..." } }] }
 */
app.post('/api/proxy/kegeai/text', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let KEGEAI_API_KEY;
  try {
    KEGEAI_API_KEY = tokenPoolManager.getToken('kegeai');
  } catch (error) {
    console.error('❌ [KegeAI文本代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { model, messages, max_tokens, temperature, response_format } = req.body;

    // 验证请求参数
    if (!model || !messages || !Array.isArray(messages)) {
      return res.status(400).json({
        success: false,
        message: '缺少必需参数：model, messages'
      });
    }

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    console.log(`💬 [KegeAI文本代理] 文本生成 (${model})`);
    console.log(`   消息数量: ${messages.length}`);
    console.log(`   使用令牌: ${KEGEAI_API_KEY.substring(0, 10)}...`);

    const requestBody = JSON.stringify({
      model,
      messages,
      max_tokens: max_tokens || 2048,
      temperature: temperature !== undefined ? temperature : 0.7,
      ...(response_format && { response_format })
    });

    const options = {
      hostname: 'api.kegeai.top',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${KEGEAI_API_KEY}`,
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 300000 // 300秒超时（分镜生成需要更长时间）
    };

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析API响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.on('timeout', () => {
        apiReq.destroy();
        reject(new Error('KegeAI文本API请求超时（300秒）'));
      });

      apiReq.write(requestBody);
      apiReq.end();
    });

    if (apiResponse.statusCode !== 200) {
      console.error(`❌ [KegeAI文本代理] 生成失败: HTTP ${apiResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('KegeAI文本生成', apiResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(apiResponse.data);
      if (
        apiResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [KegeAI文本代理] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('kegeai', KEGEAI_API_KEY, 60000);
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      } else {
        tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
      }

      return res.status(apiResponse.statusCode).json(apiResponse.data);
    }

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('kegeai', KEGEAI_API_KEY, responseTime);
    console.log(`✅ [KegeAI文本代理] 文本生成成功`);

    return res.status(200).json(apiResponse.data);
  } catch (error) {
    console.error('❌ [KegeAI文本代理] 请求失败:', error.message);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('KegeAI文本异常', error.message || error);

    tokenPoolManager.recordFailure('kegeai', KEGEAI_API_KEY);
    return res.status(500).json({
      success: false,
      message: '文本生成失败',
      error: error.message
    });
  }
});

/**
 * 文本生成代理 - Volcano（解决CORS问题 + 令牌池）
 * POST /api/proxy/volcano/text
 * Body: { model: "doubao-seed-1-6-vision-250815", messages: [...], max_completion_tokens: 4096 }
 * Response: { choices: [{ message: { content: "..." } }] }
 */
app.post('/api/proxy/volcano/text', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let VOLCANO_API_KEY;
  try {
    VOLCANO_API_KEY = tokenPoolManager.getToken('volcano');
  } catch (error) {
    console.error('❌ [Volcano文本代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { model, messages, max_completion_tokens, reasoning_effort, response_format } = req.body;

    // 验证请求参数
    if (!model || !messages || !Array.isArray(messages)) {
      return res.status(400).json({
        success: false,
        message: '缺少必需参数：model, messages'
      });
    }

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    console.log(`💬 [Volcano文本代理] 文本生成 (${model})`);
    console.log(`   消息数量: ${messages.length}`);
    console.log(`   使用令牌: ${VOLCANO_API_KEY.substring(0, 10)}...`);

    const requestBody = JSON.stringify({
      model,
      messages,
      max_completion_tokens: max_completion_tokens || 4096,
      ...(reasoning_effort && { reasoning_effort }),
      ...(response_format && { response_format })
    });

    const options = {
      hostname: 'ark.cn-beijing.volces.com',
      port: 443,
      path: '/api/v3/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${VOLCANO_API_KEY}`,
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 240000 // 240秒超时（剧本分析需要更长时间）
    };

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';

        apiRes.on('data', (chunk) => {
          data += chunk;
        });

        apiRes.on('end', () => {
          try {
            const parsedData = JSON.parse(data);
            resolve({ statusCode: apiRes.statusCode, data: parsedData });
          } catch (e) {
            reject(new Error('解析API响应失败: ' + e.message));
          }
        });
      });

      apiReq.on('error', (error) => {
        reject(error);
      });

      apiReq.on('timeout', () => {
        apiReq.destroy();
        reject(new Error('Volcano文本API请求超时（240秒）'));
      });

      apiReq.write(requestBody);
      apiReq.end();
    });

    if (apiResponse.statusCode !== 200) {
      console.error(`❌ [Volcano文本代理] 生成失败: HTTP ${apiResponse.statusCode}`);

      // 🔍 打印API错误详情（前200字符）
      printAPIErrorDetail('Volcano文本生成', apiResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(apiResponse.data);
      if (
        apiResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [Volcano文本代理] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 60000);
        tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
      } else {
        tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
      }

      return res.status(apiResponse.statusCode).json(apiResponse.data);
    }

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('volcano', VOLCANO_API_KEY, responseTime);
    console.log(`✅ [Volcano文本代理] 文本生成成功`);

    return res.status(200).json(apiResponse.data);
  } catch (error) {
    console.error('❌ [Volcano文本代理] 请求失败:', error.message);

    // 🔍 打印API错误详情（前200字符）
    printAPIErrorDetail('Volcano文本异常', error.message || error);

    tokenPoolManager.recordFailure('volcano', VOLCANO_API_KEY);
    return res.status(500).json({
      success: false,
      message: '文本生成失败',
      error: error.message
    });
  }
});

/**
 * 视频生成代理 - MiniMax（解决CORS问题 + 令牌池）
 * POST /api/proxy/minimax/video
 * Body: { model: "MiniMax-Hailuo-2.3", prompt: "...", duration: 6, resolution: "1080P" }
 * Response: { success: true, data: { video_url: "https://..." } }
 */
app.post('/api/proxy/minimax/video', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let MINIMAX_API_KEY;
  try {
    MINIMAX_API_KEY = tokenPoolManager.getToken('minimax');
  } catch (error) {
    console.error('❌ [MiniMax代理] 获取令牌失败:', error.message);
    return res.status(500).json({
      success: false,
      message: '令牌池错误：' + error.message
    });
  }

  try {
    const { model, prompt, duration, resolution, first_frame_image, last_frame_image, prompt_optimizer } = req.body;

    // 验证请求参数
    if (!model || !prompt) {
      return res.status(400).json({
        success: false,
        message: '缺少必需参数：model, prompt'
      });
    }

    console.log(`🎬 [MiniMax代理] 创建视频生成任务 (${model})`);
    console.log(`   提示词: ${prompt.substring(0, 50)}...`);
    console.log(`   使用令牌: ${MINIMAX_API_KEY.substring(0, 10)}...`);

    // 记录开始时间（用于计算响应时间）
    const startTime = Date.now();

    // 第一步：创建视频生成任务（自动重试）
    let createTaskResponse;
    let taskId;
    const maxSubmitRetries = 3; // 最多重试3次

    for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
      try {
        console.log(`🎬 [MiniMax代理] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);

        const requestBody = JSON.stringify({
          model: model,
          prompt: prompt,
          duration: duration || 6,
          resolution: resolution || '1080P',
          prompt_optimizer: prompt_optimizer !== undefined ? prompt_optimizer : true,
          ...(first_frame_image && { first_frame_image }),
          ...(last_frame_image && { last_frame_image })
        });

        createTaskResponse = await new Promise((resolve, reject) => {
          const options = {
            hostname: 'api.minimaxi.com',
            port: 443,
            path: '/v1/video_generation',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${MINIMAX_API_KEY}`,
              'Content-Length': Buffer.byteLength(requestBody)
            }
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';

            apiRes.on('data', (chunk) => {
              data += chunk;
            });

            apiRes.on('end', () => {
              try {
                const parsedData = JSON.parse(data);
                resolve({ statusCode: apiRes.statusCode, data: parsedData });
              } catch (e) {
                reject(new Error('解析API响应失败: ' + e.message));
              }
            });
          });

          apiReq.on('error', (error) => {
            reject(error);
          });

          apiReq.write(requestBody);
          apiReq.end();
        });

        if (createTaskResponse.statusCode !== 200) {
          console.error(`❌ [MiniMax代理] HTTP ${createTaskResponse.statusCode}`);
          printAPIErrorDetail('MiniMax视频提交任务', createTaskResponse.data);

          // 检测速率限制错误
          const responseText = JSON.stringify(createTaskResponse.data);
          if (
            createTaskResponse.statusCode === 429 ||
            responseText.toLowerCase().includes('rate limit') ||
            responseText.toLowerCase().includes('too many')
          ) {
            console.warn(`🚫 [MiniMax代理] 检测到速率限制，标记令牌`);
            tokenPoolManager.markRateLimited('minimax', MINIMAX_API_KEY, 60000);
            tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);
          } else {
            tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);
          }

          throw new Error(`HTTP ${createTaskResponse.statusCode}: ${responseText}`);
        }

        // 提取任务ID
        taskId = createTaskResponse.data.task_id;

        if (taskId) {
          console.log(`✅ [MiniMax代理] 任务已创建: ${taskId}`);
          break; // 成功，跳出重试循环
        } else {
          // 检查是否有 base_resp 错误信息
          if (createTaskResponse.data.base_resp) {
            const baseResp = createTaskResponse.data.base_resp;
            console.error(`❌ [MiniMax代理] API错误 - 状态码: ${baseResp.status_code}, 消息: ${baseResp.status_msg}`);
            throw new Error(`MiniMax API错误: ${baseResp.status_msg} (${baseResp.status_code})`);
          }
          throw new Error('未返回任务ID');
        }
      } catch (submitError) {
        console.error(`❌ [MiniMax代理] 提交尝试 ${attempt} 失败:`, submitError.message);

        if (attempt < maxSubmitRetries) {
          const delay = attempt * 2000; // 2秒、4秒、6秒
          console.log(`⏳ [MiniMax代理] ${delay / 1000}秒后重试...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          console.error('❌ [MiniMax代理] 提交失败，已重试3次');
          tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);

          return res.status(500).json({
            success: false,
            message: '创建视频任务失败（已重试3次）',
            error: submitError.message
          });
        }
      }
    }

    if (!taskId) {
      console.error('❌ [MiniMax代理] 未返回任务ID:', createTaskResponse.data);
      return res.status(500).json({
        success: false,
        message: '未返回任务ID',
        error: createTaskResponse.data
      });
    }

    // 第二步：轮询任务状态（优化：指数退避策略，最多等待10分钟）
    const maxRetries = 120; // 120次，最长10分钟
    let retryCount = 0;
    let interval = 1000; // 初始1秒
    const maxInterval = 8000; // 最大8秒
    let consecutiveErrors = 0; // 连续错误计数
    const maxConsecutiveErrors = 5; // 最多允许5次连续网络错误

    while (retryCount < maxRetries) {
      // 指数退避：首次立即，后续动态调整间隔
      if (retryCount > 0) {
        await new Promise(resolve => setTimeout(resolve, interval));
      }

      try {
        const statusResponse = await new Promise((resolve, reject) => {
          const options = {
            hostname: 'api.minimaxi.com',
            port: 443,
            path: `/v1/query/video_generation?task_id=${taskId}`,
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${MINIMAX_API_KEY}`
            },
            timeout: 300000 // 300秒超时（视频生成需要更长时间）
          };

          const apiReq = https.request(options, (apiRes) => {
            let data = '';

            apiRes.on('data', (chunk) => {
              data += chunk;
            });

            apiRes.on('end', () => {
              try {
                const parsedData = JSON.parse(data);
                resolve({ statusCode: apiRes.statusCode, data: parsedData });
              } catch (e) {
                reject(new Error('解析状态响应失败: ' + e.message));
              }
            });
          });

          apiReq.on('error', (error) => {
            reject(error);
          });

          apiReq.on('timeout', () => {
            apiReq.destroy();
            reject(new Error('请求超时'));
          });

          apiReq.end();
        });

        // 成功获取状态，重置连续错误计数
        consecutiveErrors = 0;

        if (statusResponse.statusCode === 200) {
          const status = statusResponse.data.status;
          const fileId = statusResponse.data.file_id;

          console.log(`🔄 [MiniMax代理] 任务状态: ${status} (${retryCount + 1}/${maxRetries})`);

          // 支持多种成功状态: Success, success, SUCCESS
          if ((status === 'Success' || status === 'success' || status === 'SUCCESS') && fileId) {
            // 第三步：获取文件下载链接
            const downloadResponse = await new Promise((resolve, reject) => {
              const options = {
                hostname: 'api.minimaxi.com',
                port: 443,
                path: `/v1/files/retrieve?file_id=${fileId}`,
                method: 'GET',
                headers: {
                  'Authorization': `Bearer ${MINIMAX_API_KEY}`
                }
              };

              const apiReq = https.request(options, (apiRes) => {
                let data = '';

                apiRes.on('data', (chunk) => {
                  data += chunk;
                });

                apiRes.on('end', () => {
                  try {
                    const parsedData = JSON.parse(data);
                    resolve({ statusCode: apiRes.statusCode, data: parsedData });
                  } catch (e) {
                    reject(new Error('解析下载响应失败: ' + e.message));
                  }
                });
              });

              apiReq.on('error', (error) => {
                reject(error);
              });

              apiReq.end();
            });

            if (downloadResponse.statusCode === 200) {
              const videoUrl = downloadResponse.data.file?.download_url;

              if (videoUrl) {
                console.log(`✅ [MiniMax代理] 视频生成成功: ${videoUrl}`);

                // 计算总响应时间（毫秒）
                const responseTime = Date.now() - startTime;

                // 记录成功请求（包含响应时间）
                tokenPoolManager.recordSuccess('minimax', MINIMAX_API_KEY, responseTime);

                return res.json({
                  success: true,
                  message: '视频生成成功',
                  data: {
                    video_url: videoUrl,
                    task_id: taskId
                  }
                });
              }
            }
          }

          if (status === 'Fail' || status === 'Failed' || status === 'failed') {
            const errorMessage = statusResponse.data.error_message || '未知错误';
            console.error(`❌ [MiniMax代理] 视频生成失败: ${errorMessage}`);

            printAPIErrorDetail('MiniMax视频任务失败', statusResponse.data);

            // 记录失败请求
            tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);

            return res.status(500).json({
              success: false,
              message: '视频生成失败',
              error: errorMessage
            });
          }

          // 状态为 Processing/Queued，动态调整轮询间隔
          if (status === 'Processing' || status === 'processing') {
            interval = Math.min(interval * 1.3, maxInterval); // 处理中，间隔增长30%
          } else if (status === 'Queued' || status === 'queued') {
            interval = Math.min(interval * 1.5, maxInterval); // 排队中，间隔增长50%
          }
        }

      } catch (pollError) {
        // 网络错误处理：ECONNRESET, ETIMEDOUT 等
        consecutiveErrors++;
        console.warn(`⚠️ [MiniMax代理] 轮询错误 (${consecutiveErrors}/${maxConsecutiveErrors}):`, pollError.message);

        // 如果连续错误次数过多，放弃轮询
        if (consecutiveErrors >= maxConsecutiveErrors) {
          console.error(`❌ [MiniMax代理] 连续网络错误超过${maxConsecutiveErrors}次，停止轮询`);
          tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);

          return res.status(500).json({
            success: false,
            message: '网络连接不稳定，轮询失败',
            error: pollError.message,
            task_id: taskId
          });
        }

        // 否则继续重试
      }

      retryCount++;
    }

    // 超时
    console.error(`❌ [MiniMax代理] 视频生成超时 (等待了${maxRetries * 5}秒)`);
    tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);

    return res.status(408).json({
      success: false,
      message: '视频生成超时',
      task_id: taskId
    });

  } catch (error) {
    console.error('❌ [MiniMax代理] 视频生成异常:', error);

    printAPIErrorDetail('MiniMax视频异常', error.message || error);

    // 检测是否是速率限制错误
    const errorMessage = error.message || '';
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many')
    ) {
      console.warn(`🚫 [MiniMax代理] 异常中检测到速率限制`);
      tokenPoolManager.markRateLimited('minimax', MINIMAX_API_KEY, 60000);
    }
    tokenPoolManager.recordFailure('minimax', MINIMAX_API_KEY);

    res.status(500).json({
      success: false,
      message: '视频生成异常',
      error: error.message
    });
  }
});

// ============================================================
// RunningHub 标准模型API代理（使用令牌池）
// POST /api/proxy/runninghub/wan27/create  - 创建万相2.7视频任务
// POST /api/proxy/runninghub/query         - 查询任务状态
// ============================================================
const RUNNINGHUB_BASE = 'www.runninghub.cn';

/**
 * 将外部图片URL下载后上传到 RunningHub，返回 RunningHub CDN URL
 * 解决 RunningHub 无法下载我方服务器图片的问题
 * @param {string} imageUrl - 外部图片URL
 * @param {string} apiKey - RunningHub API密钥
 */
async function reuploadImageToRunningHub(imageUrl, apiKey) {
  return new Promise((resolve, reject) => {
    // 根据URL选择 http 还是 https
    const lib = imageUrl.startsWith('https') ? https : http;

    lib.get(imageUrl, { timeout: 30000 }, (imgRes) => {
      if (imgRes.statusCode !== 200) {
        return reject(new Error(`下载图片失败: HTTP ${imgRes.statusCode} - ${imageUrl}`));
      }

      const chunks = [];
      imgRes.on('data', chunk => chunks.push(chunk));
      imgRes.on('error', reject);
      imgRes.on('end', () => {
        const imageBuffer = Buffer.concat(chunks);

        // 根据Content-Type或URL后缀确定文件名
        const contentType = imgRes.headers['content-type'] || 'image/jpeg';
        const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
        const ext = extMap[contentType.split(';')[0].trim()] || imageUrl.split('.').pop()?.split('?')[0] || 'jpg';
        const filename = `upload_${Date.now()}.${ext}`;

        // 构建 multipart/form-data 请求体
        const boundary = '----RunningHubBoundary' + Date.now();
        const header = Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`
        );
        const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
        const body = Buffer.concat([header, imageBuffer, footer]);

        const options = {
          hostname: RUNNINGHUB_BASE,
          port: 443,
          path: '/openapi/v2/media/upload/binary',
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
            'Content-Length': body.length
          },
          timeout: 60000
        };

        const uploadReq = https.request(options, (uploadRes) => {
          let data = '';
          uploadRes.on('data', chunk => { data += chunk; });
          uploadRes.on('end', () => {
            try {
              const result = JSON.parse(data);
              if (result.code === 0 && result.data?.download_url) {
                console.log(`  ✅ RunningHub上传成功: ${result.data.download_url}`);
                resolve(result.data.download_url);
              } else {
                reject(new Error(`RunningHub上传失败: ${JSON.stringify(result)}`));
              }
            } catch (e) {
              reject(new Error('解析RunningHub上传响应失败: ' + data));
            }
          });
        });

        uploadReq.on('error', reject);
        uploadReq.on('timeout', () => { uploadReq.destroy(); reject(new Error('上传到RunningHub超时')); });
        uploadReq.write(body);
        uploadReq.end();
      });
    }).on('error', reject).on('timeout', () => reject(new Error(`下载图片超时: ${imageUrl}`)));
  });
}

/**
 * POST /api/proxy/runninghub/wan27/create
 * 调用万相2.7 reference-to-video 模型API创建视频生成任务
 */
app.post('/api/proxy/runninghub/wan27/create', apiProxyLimiter, async (req, res) => {
  // 从令牌池获取令牌
  let RUNNINGHUB_API_KEY;
  try {
    RUNNINGHUB_API_KEY = tokenPoolManager.getToken('runninghub');
  } catch (error) {
    console.error('❌ [RunningHub WAN2.7] 获取令牌失败:', error.message);
    return res.status(500).json({ success: false, message: '令牌池错误：' + error.message });
  }

  try {
    const { prompt, imageUrls, videoUrls, audioUrl, negativePrompt, resolution, duration, aspectRatio, promptExtend, seed } = req.body;

    if (!prompt) return res.status(400).json({ success: false, message: '缺少必填参数: prompt' });
    if (!resolution) return res.status(400).json({ success: false, message: '缺少必填参数: resolution' });
    if (!duration) return res.status(400).json({ success: false, message: '缺少必填参数: duration' });
    if (!aspectRatio) return res.status(400).json({ success: false, message: '缺少必填参数: aspectRatio' });

    const startTime = Date.now();

    console.log(`🎬 [RunningHub WAN2.7] 创建视频任务`);
    console.log(`   提示词: ${prompt.substring(0, 80)}...`);
    console.log(`   图片数量: ${imageUrls?.length || 0}, 视频数量: ${videoUrls?.length || 0}`);
    console.log(`   参数: ${resolution} ${duration}s ${aspectRatio}`);
    console.log(`   使用令牌: ${RUNNINGHUB_API_KEY.substring(0, 4)}***${RUNNINGHUB_API_KEY.substring(RUNNINGHUB_API_KEY.length - 4)}`);

    // 🔧 将所有图片URL预上传到 RunningHub，避免RunningHub无法下载外部链接的问题
    let finalImageUrls = imageUrls || [];
    if (finalImageUrls.length > 0) {
      console.log(`📤 [RunningHub WAN2.7] 开始预上传 ${finalImageUrls.length} 张图片到RunningHub...`);
      const uploadResults = await Promise.allSettled(
        finalImageUrls.map(url => reuploadImageToRunningHub(url, RUNNINGHUB_API_KEY))
      );
      finalImageUrls = uploadResults.map((result, idx) => {
        if (result.status === 'fulfilled') {
          return result.value;
        } else {
          console.warn(`  ⚠️ 第${idx + 1}张图片预上传失败，使用原URL: ${result.reason?.message}`);
          return finalImageUrls[idx]; // 失败时退回原URL
        }
      });
      console.log(`✅ [RunningHub WAN2.7] 图片预上传完成，最终URLs:`, finalImageUrls);
    }

    const requestBody = JSON.stringify({
      prompt,
      imageUrls: finalImageUrls,
      videoUrls: videoUrls || [],
      audioUrl: audioUrl || null,
      negativePrompt: negativePrompt || null,
      resolution,
      duration: String(duration),
      aspectRatio,
      promptExtend: promptExtend !== undefined ? promptExtend : false,
      seed: seed || null
    });

    const options = {
      hostname: RUNNINGHUB_BASE,
      port: 443,
      path: '/openapi/v2/alibaba/wan-2.7/reference-to-video',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RUNNINGHUB_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 30000
    };

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';
        apiRes.on('data', chunk => { data += chunk; });
        apiRes.on('end', () => {
          try { resolve({ statusCode: apiRes.statusCode, data: JSON.parse(data) }); }
          catch (e) { reject(new Error('解析响应失败: ' + e.message)); }
        });
      });
      apiReq.on('error', reject);
      apiReq.on('timeout', () => { apiReq.destroy(); reject(new Error('请求超时')); });
      apiReq.write(requestBody);
      apiReq.end();
    });

    if (apiResponse.statusCode !== 200) {
      console.error(`❌ [RunningHub WAN2.7] 创建失败: HTTP ${apiResponse.statusCode}`, apiResponse.data);

      // 检测速率限制错误
      const responseText = JSON.stringify(apiResponse.data);
      if (
        apiResponse.statusCode === 429 ||
        responseText.toLowerCase().includes('rate limit') ||
        responseText.toLowerCase().includes('too many')
      ) {
        console.warn(`🚫 [RunningHub WAN2.7] 检测到速率限制，标记令牌`);
        tokenPoolManager.markRateLimited('runninghub', RUNNINGHUB_API_KEY, 60000);
        tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);
      } else {
        tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);
      }

      return res.status(apiResponse.statusCode).json({ success: false, ...apiResponse.data });
    }

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('runninghub', RUNNINGHUB_API_KEY, responseTime);

    console.log(`✅ [RunningHub WAN2.7] 任务创建成功: taskId=${apiResponse.data.taskId}, status=${apiResponse.data.status}`);
    return res.json(apiResponse.data);

  } catch (error) {
    console.error(`❌ [RunningHub WAN2.7] 创建任务异常:`, error.message);

    // 检测速率限制错误
    const errorMessage = error.message || '';
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many')
    ) {
      console.warn(`🚫 [RunningHub WAN2.7] 异常中检测到速率限制`);
      tokenPoolManager.markRateLimited('runninghub', RUNNINGHUB_API_KEY, 60000);
    }
    tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);

    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/proxy/runninghub/query
 * 查询RunningHub任务状态（通用，适用于模型API创建的任务）
 */
app.post('/api/proxy/runninghub/query', async (req, res) => {
  // 从令牌池获取令牌
  let RUNNINGHUB_API_KEY;
  try {
    RUNNINGHUB_API_KEY = tokenPoolManager.getToken('runninghub');
  } catch (error) {
    console.error('❌ [RunningHub Query] 获取令牌失败:', error.message);
    return res.status(500).json({ success: false, message: '令牌池错误：' + error.message });
  }

  try {
    const { taskId } = req.body;
    if (!taskId) return res.status(400).json({ success: false, message: '缺少 taskId' });

    const startTime = Date.now();

    const requestBody = JSON.stringify({ taskId });
    const options = {
      hostname: RUNNINGHUB_BASE,
      port: 443,
      path: '/openapi/v2/query',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RUNNINGHUB_API_KEY}`,
        'Content-Length': Buffer.byteLength(requestBody)
      },
      timeout: 15000
    };

    const apiResponse = await new Promise((resolve, reject) => {
      const apiReq = https.request(options, (apiRes) => {
        let data = '';
        apiRes.on('data', chunk => { data += chunk; });
        apiRes.on('end', () => {
          try { resolve({ statusCode: apiRes.statusCode, data: JSON.parse(data) }); }
          catch (e) { reject(new Error('解析响应失败: ' + e.message)); }
        });
      });
      apiReq.on('error', reject);
      apiReq.on('timeout', () => { apiReq.destroy(); reject(new Error('查询超时')); });
      apiReq.write(requestBody);
      apiReq.end();
    });

    console.log(`📡 [RunningHub Query] taskId=${taskId} status=${apiResponse.data?.status}`);

    // 成功，记录令牌使用
    const responseTime = Date.now() - startTime;
    tokenPoolManager.recordSuccess('runninghub', RUNNINGHUB_API_KEY, responseTime);

    return res.json(apiResponse.data);

  } catch (error) {
    console.error(`❌ [RunningHub Query] 查询异常:`, error.message);

    // 检测速率限制错误
    const errorMessage = error.message || '';
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many')
    ) {
      console.warn(`🚫 [RunningHub Query] 异常中检测到速率限制`);
      tokenPoolManager.markRateLimited('runninghub', RUNNINGHUB_API_KEY, 60000);
    }
    tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);

    return res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * POST /api/proxy/runninghub/workflow/create
 * RunningHub 工作流任务创建
 */
app.post('/api/proxy/runninghub/workflow/create', apiProxyLimiter, async (req, res) => {
  let RUNNINGHUB_API_KEY;
  try {
    RUNNINGHUB_API_KEY = tokenPoolManager.getToken('runninghub');
  } catch (error) {
    console.error('获取令牌失败:', error.message);
    return res.status(500).json({ success: false, message: '令牌池错误：' + error.message });
  }
  try {
    const { workflowId, nodeInfoList } = req.body;
    if (!workflowId) return res.status(400).json({ success: false, message: '缺少workflowId' });
    if (!nodeInfoList || !Array.isArray(nodeInfoList)) return res.status(400).json({ success: false, message: '缺少nodeInfoList' });
    console.log('[RunningHub Workflow] workflowId=' + workflowId + ' nodes=' + nodeInfoList.length);
    const startTime = Date.now();
    const requestBody = JSON.stringify({ apiKey: RUNNINGHUB_API_KEY, workflowId, nodeInfoList });
    const options = { hostname: RUNNINGHUB_BASE, port: 443, path: '/task/openapi/create', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(requestBody) }, timeout: 30000 };
    const apiResponse = await new Promise((resolve, reject) => {
      const r = https.request(options, (s) => { let d=''; s.on('data',c=>d+=c); s.on('end',()=>{ try{ resolve({statusCode:s.statusCode,data:JSON.parse(d)}); }catch(e){ reject(e); } }); });
      r.on('error',reject); r.on('timeout',()=>{ r.destroy(); reject(new Error('超时')); });
      r.write(requestBody); r.end();
    });
    if (apiResponse.statusCode !== 200 || apiResponse.data.code !== 0) {
      const msg = apiResponse.data.message || apiResponse.data.msg || 'HTTP '+apiResponse.statusCode;
      console.error('[RunningHub Workflow] 失败:', msg);
      tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);
      return res.status(apiResponse.statusCode||500).json({ success:false, message:msg, ...apiResponse.data });
    }
    const taskId = apiResponse.data.data && apiResponse.data.data.taskId;
    tokenPoolManager.recordSuccess('runninghub', RUNNINGHUB_API_KEY, Date.now()-startTime);
    console.log('[RunningHub Workflow] 成功 taskId=' + taskId);
    return res.json({ taskId, status: 'processing', ...(apiResponse.data.data||{}) });
  } catch (error) {
    console.error('[RunningHub Workflow] 异常:', error.message);
    tokenPoolManager.recordFailure('runninghub', RUNNINGHUB_API_KEY);
    return res.status(500).json({ success: false, message: error.message });
  }
});

// 404 处理中间件（必须放在所有路由之后）
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `接口不存在: ${req.method} ${req.path}`,
    availableEndpoints: [
      'POST /api/upload/image',
      'POST /api/upload/images',
      'POST /api/download/image',
      'POST /api/proxy/volcano/video',
      'POST /api/proxy/volcano/image',
      'POST /api/proxy/volcano/text',
      'POST /api/proxy/minimax/video',
      'POST /api/proxy/kegeai/image',
      'POST /api/proxy/kegeai/video/create',
      'GET  /api/proxy/kegeai/video/query',
      'POST /api/proxy/kegeai/text',
      'POST /api/proxy/runninghub/wan27/create',
      'POST /api/proxy/runninghub/query',
      'POST /api/proxy/runninghub/workflow/create',
      'GET  /api/upload/health',
      'GET  /api/upload/stats',
      'GET  /api/tokens/stats',
      'POST /api/tokens/print-stats'
    ]
  });
});

// 启动服务器（显式支持 IPv6）
app.listen(PORT, '::', () => {
  console.log(`
╔════════════════════════════════════════╗
║     图片上传下载服务器已启动           ║
╚════════════════════════════════════════╝

📌 端口: ${PORT}
📁 上传目录: ${UPLOAD_DIR}
🌐 访问地址:
   - IPv4: http://0.0.0.0:${PORT}
   - IPv6: http://[::]:${PORT}
   - Localhost: http://localhost:${PORT}

接口列表:
  POST /api/upload/image         - 单张图片上传
  POST /api/upload/images        - 批量上传（最多20张）
  POST /api/download/image       - 下载图片并转Base64
  POST /api/proxy/volcano/video  - 火山引擎视频生成代理
  POST /api/proxy/kegeai/video/create - KegeAI创建视频任务
  GET  /api/proxy/kegeai/video/query  - KegeAI查询视频状态
  POST /api/proxy/runninghub/wan27/create - RunningHub万相2.7创建
  POST /api/proxy/runninghub/workflow/create - RunningHub工作流创建
  POST /api/proxy/runninghub/query  - RunningHub任务状态查询
  GET  /api/upload/health        - 健康检查
  GET  /api/upload/stats         - 上传统计
  GET  /api/tokens/stats         - 令牌池统计信息
  POST /api/tokens/print-stats   - 打印令牌池统计到控制台

配合Nginx反向代理使用:
  https://juxian12345.cn/api/upload/...
  https://juxian12345.cn/api/download/...
  https://juxian12345.cn/api/proxy/...
  https://juxian12345.cn/api/tokens/...

稳定性优化:
  ✅ 限流配置已禁用验证（validate: false）
  ✅ 所有 API 错误包含详细日志（前200字符）
  ✅ 支持 IPv4 + IPv6 双栈监听
  ✅ 404 路由处理已启用
  `);
});
