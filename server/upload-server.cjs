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

const app = express();
const PORT = 3002;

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

app.use(express.json());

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
 * 视频生成代理 - 火山引擎（解决CORS问题）
 * POST /api/proxy/volcano/video
 * Body: { model: "doubao-seedance-1-5-pro-251215", content: [...], generate_audio: true }
 * Response: { success: true, data: { video_url: "https://..." } }
 */
app.post('/api/proxy/volcano/video', async (req, res) => {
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
    const VOLCANO_API_KEY = '50201278-fa96-48bf-91ef-b6b01a541ccc';
    const VOLCANO_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

    console.log(`🎬 [Volcano代理] 创建视频生成任务 (${model})`);
    console.log(`   提示词: ${content.find(c => c.type === 'text')?.text?.substring(0, 50)}...`);

    // 第一步：创建视频生成任务
    const createTaskResponse = await new Promise((resolve, reject) => {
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
      console.error(`❌ [Volcano代理] 创建任务失败: HTTP ${createTaskResponse.statusCode}`);
      return res.status(createTaskResponse.statusCode).json({
        success: false,
        message: '创建视频任务失败',
        error: createTaskResponse.data
      });
    }

    // 提取任务ID（火山引擎可能返回 id, task_id, taskId 等不同字段名）
    let taskId = createTaskResponse.data.id ||
                 createTaskResponse.data.data?.id ||
                 createTaskResponse.data.task_id ||
                 createTaskResponse.data.data?.task_id ||
                 createTaskResponse.data.taskId ||
                 createTaskResponse.data.data?.taskId;

    if (!taskId) {
      console.error('❌ [Volcano代理] 未返回任务ID:', createTaskResponse.data);
      return res.status(500).json({
        success: false,
        message: '未返回任务ID',
        error: createTaskResponse.data
      });
    }

    console.log(`✅ [Volcano代理] 任务已创建: ${taskId}`);

    // 第二步：轮询任务状态（最多等待10分钟）
    const maxRetries = 120; // 120次 × 5秒 = 10分钟
    let retryCount = 0;

    while (retryCount < maxRetries) {
      await new Promise(resolve => setTimeout(resolve, 5000)); // 等待5秒

      const statusResponse = await new Promise((resolve, reject) => {
        const options = {
          hostname: 'ark.cn-beijing.volces.com',
          port: 443,
          path: `/api/v3/contents/generations/tasks/${taskId}`,
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${VOLCANO_API_KEY}`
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
              reject(new Error('解析状态响应失败: ' + e.message));
            }
          });
        });

        apiReq.on('error', (error) => {
          reject(error);
        });

        apiReq.end();
      });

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
          return res.status(500).json({
            success: false,
            message: '视频生成失败',
            error: errorMessage
          });
        }

        // 状态为 PROCESSING/QUEUED，继续等待
      }

      retryCount++;
    }

    // 超时
    console.error(`❌ [Volcano代理] 视频生成超时 (等待了${maxRetries * 5}秒)`);
    return res.status(408).json({
      success: false,
      message: '视频生成超时',
      task_id: taskId
    });

  } catch (error) {
    console.error('❌ [Volcano代理] 视频生成异常:', error);
    res.status(500).json({
      success: false,
      message: '视频生成异常',
      error: error.message
    });
  }
});

// 启动服务器
app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║     图片上传下载服务器已启动           ║
╚════════════════════════════════════════╝

📌 端口: ${PORT}
📁 上传目录: ${UPLOAD_DIR}
🌐 访问地址: http://localhost:${PORT}

接口列表:
  POST /api/upload/image       - 单张图片上传
  POST /api/upload/images      - 批量上传（最多20张）
  POST /api/download/image     - 下载图片并转Base64
  POST /api/proxy/volcano/video - 火山引擎视频生成代理
  GET  /api/upload/health      - 健康检查
  GET  /api/upload/stats       - 上传统计

配合Nginx反向代理使用:
  https://juxian12345.cn/api/upload/...
  https://juxian12345.cn/api/download/...
  https://juxian12345.cn/api/proxy/...
  `);
});
