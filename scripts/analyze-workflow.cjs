/**
 * RunningHub 工作流 JSON 分析工具
 * 自动提取可调参数节点
 *
 * 用法：node analyze-workflow.js <path-to-workflow-api.json>
 */

const fs = require('fs');
const path = require('path');

// 常见的可调参数节点类型及其用途
const KNOWN_NODE_TYPES = {
  'LoadImage': {
    description: '图片输入节点',
    adjustableFields: ['image'],
    purpose: '接收输入图片',
    isPrimary: true, // 标记为主要输入节点
  },
  'CLIPTextEncode': {
    description: '文本编码节点（提示词）',
    adjustableFields: ['text'],
    purpose: '正向/负向提示词',
    isPrimary: true,
  },
  'PrimitiveString': {
    description: '字符串输入节点',
    adjustableFields: ['value'],
    purpose: '提示词或文本配置',
    isPrimary: true,
  },
  'KSampler': {
    description: '采样器节点',
    adjustableFields: ['seed', 'steps', 'cfg', 'denoise'],
    purpose: '控制生成质量和随机性',
    isPrimary: true,
  },
  'VAEEncode': {
    description: 'VAE编码器',
    adjustableFields: [],
    purpose: '图片编码（通常不需要调整）',
    isPrimary: false,
  },
  'VAEDecode': {
    description: 'VAE解码器',
    adjustableFields: [],
    purpose: '图片解码（通常不需要调整）',
    isPrimary: false,
  },
  'ImageResizeKJ': {
    description: '图片尺寸调整',
    adjustableFields: ['width', 'height'],
    purpose: '输出图片尺寸',
    isPrimary: true,
  },
  'ImageResizeKJv2': {
    description: '图片尺寸调整v2',
    adjustableFields: ['width', 'height', 'upscale_method'],
    purpose: '输出图片尺寸和缩放方法',
    isPrimary: true,
  },
  'SaveImage': {
    description: '保存图片',
    adjustableFields: ['filename_prefix'],
    purpose: '输出文件名前缀',
    isPrimary: false,
  },
  'PreviewImage': {
    description: '预览图片',
    adjustableFields: [],
    purpose: '预览输出（通常不需要调整）',
    isPrimary: false,
  },
  'LoraLoader': {
    description: 'LoRA模型加载',
    adjustableFields: ['lora_name', 'strength_model'],
    purpose: 'LoRA模型和强度',
    isPrimary: false,
  },
  'UNETLoader': {
    description: 'UNET模型加载',
    adjustableFields: ['unet_name'],
    purpose: '基础模型选择',
    isPrimary: false,
  },
  'CLIPLoader': {
    description: 'CLIP模型加载',
    adjustableFields: ['clip_name'],
    purpose: 'CLIP模型选择',
    isPrimary: false,
  },
};

// 字段用途推断规则
const FIELD_PURPOSE_HINTS = {
  'seed': '随机种子（控制生成结果的随机性）',
  'steps': '采样步数（影响生成质量，步数越多越精细）',
  'cfg': 'CFG强度（提示词引导强度，越高越贴合提示词）',
  'denoise': '去噪强度/重绘强度（控制重绘程度，0=不变，1=完全重绘）',
  'width': '输出图片宽度',
  'height': '输出图片高度',
  'image': '输入图片文件名',
  'text': '文本提示词',
  'value': '字符串值（通常是提示词或配置）',
  'strength_model': '模型强度（LoRA影响程度）',
  'lora_name': 'LoRA模型名称',
  'unet_name': 'UNET模型名称',
  'clip_name': 'CLIP模型名称',
  'upscale_method': '缩放算法（如 lanczos、nearest）',
  'filename_prefix': '输出文件名前缀',
  'sampler_name': '采样器类型',
  'scheduler': '调度器类型',
};

/**
 * 分析工作流 JSON
 */
function analyzeWorkflow(jsonPath) {
  console.log('🔍 开始分析工作流 JSON...\n');
  console.log(`📂 文件路径: ${jsonPath}\n`);

  // 读取 JSON 文件
  const jsonContent = fs.readFileSync(jsonPath, 'utf-8');
  const workflow = JSON.parse(jsonContent);

  // 统计信息
  const stats = {
    totalNodes: 0,
    primaryInputNodes: [],
    adjustableNodes: [],
    otherNodes: [],
  };

  // 遍历所有节点
  for (const [nodeId, nodeData] of Object.entries(workflow)) {
    stats.totalNodes++;

    const classType = nodeData.class_type;
    const inputs = nodeData.inputs || {};
    const meta = nodeData._meta || {};

    const nodeInfo = KNOWN_NODE_TYPES[classType] || {
      description: '未知节点类型',
      adjustableFields: [],
      purpose: '需要手动确认',
      isPrimary: false,
    };

    // 提取所有可能的可调字段
    const adjustableFields = [];
    for (const [fieldName, fieldValue] of Object.entries(inputs)) {
      // 跳过引用其他节点的字段（数组格式 [nodeId, outputIndex]）
      if (Array.isArray(fieldValue)) continue;

      // 如果字段在已知可调字段列表中，或者是基本类型值
      if (
        nodeInfo.adjustableFields.includes(fieldName) ||
        (typeof fieldValue === 'string' || typeof fieldValue === 'number')
      ) {
        adjustableFields.push({
          fieldName,
          currentValue: fieldValue,
          purpose: FIELD_PURPOSE_HINTS[fieldName] || '需要手动确认用途',
        });
      }
    }

    const nodeRecord = {
      nodeId,
      classType,
      title: meta.title || classType,
      description: nodeInfo.description,
      purpose: nodeInfo.purpose,
      adjustableFields,
    };

    // 分类节点
    if (classType === 'LoadImage') {
      stats.primaryInputNodes.push(nodeRecord);
    } else if (nodeInfo.isPrimary && adjustableFields.length > 0) {
      stats.adjustableNodes.push(nodeRecord);
    } else {
      stats.otherNodes.push(nodeRecord);
    }
  }

  // 输出分析结果
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('📊 工作流统计');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log(`总节点数: ${stats.totalNodes}`);
  console.log(`主要输入节点: ${stats.primaryInputNodes.length}`);
  console.log(`可调参数节点: ${stats.adjustableNodes.length}`);
  console.log(`其他节点: ${stats.otherNodes.length}`);
  console.log('');

  // 输出主要输入节点（图片输入）
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('📷 主要输入节点（图片输入）');
  console.log('═══════════════════════════════════════════════════════════════');
  if (stats.primaryInputNodes.length === 0) {
    console.log('⚠️  未找到 LoadImage 节点');
  } else {
    stats.primaryInputNodes.forEach((node) => {
      console.log(`\n✅ 节点 ID: ${node.nodeId}`);
      console.log(`   类型: ${node.classType}`);
      console.log(`   标题: ${node.title}`);
      console.log(`   用途: ${node.purpose}`);
      node.adjustableFields.forEach((field) => {
        console.log(`   - 字段: ${field.fieldName}`);
        console.log(`     当前值: ${field.currentValue}`);
        console.log(`     用途: ${field.purpose}`);
      });
    });
  }
  console.log('');

  // 输出可调参数节点
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('⚙️  可调参数节点（推荐暴露给用户）');
  console.log('═══════════════════════════════════════════════════════════════');
  if (stats.adjustableNodes.length === 0) {
    console.log('⚠️  未找到可调参数节点');
  } else {
    stats.adjustableNodes.forEach((node) => {
      console.log(`\n✅ 节点 ID: ${node.nodeId}`);
      console.log(`   类型: ${node.classType}`);
      console.log(`   标题: ${node.title}`);
      console.log(`   说明: ${node.description}`);
      console.log(`   用途: ${node.purpose}`);
      console.log(`   可调字段:`);
      node.adjustableFields.forEach((field) => {
        console.log(`   - ${field.fieldName}`);
        console.log(`     当前值: ${field.currentValue}`);
        console.log(`     用途: ${field.purpose}`);
      });
    });
  }
  console.log('');

  // 输出其他节点（仅列表）
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('📋 其他节点（通常不需要调整）');
  console.log('═══════════════════════════════════════════════════════════════');
  stats.otherNodes.forEach((node) => {
    console.log(`- 节点 ${node.nodeId}: ${node.classType} (${node.title})`);
  });
  console.log('');

  // 生成配置建议
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('💡 配置建议（复制到文档中）');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('\n### 节点参数映射\n');
  console.log('| 参数用途 | 节点 ID | 字段名 | 节点类型 | 当前值 |');
  console.log('|---------|--------|-------|----------|--------|');

  // 图片输入
  stats.primaryInputNodes.forEach((node) => {
    node.adjustableFields.forEach((field) => {
      console.log(
        `| 图片输入 | ${node.nodeId} | ${field.fieldName} | ${node.classType} | ${field.currentValue} |`
      );
    });
  });

  // 可调参数
  stats.adjustableNodes.forEach((node) => {
    node.adjustableFields.forEach((field) => {
      console.log(
        `| ${field.purpose} | ${node.nodeId} | ${field.fieldName} | ${node.classType} | ${field.currentValue} |`
      );
    });
  });

  console.log('\n✅ 分析完成！');
  console.log('\n📝 请根据以上建议，确认哪些参数需要暴露给用户调整。');
}

// 命令行入口
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('❌ 请提供工作流 JSON 文件路径');
    console.error('用法: node analyze-workflow.js <path-to-workflow-api.json>');
    console.error('\n示例:');
    console.error('  node analyze-workflow.js "F:\\AI生产力\\.claude\\wan 2.2 超强细节重绘_api.json"');
    process.exit(1);
  }

  const jsonPath = path.resolve(args[0]);
  if (!fs.existsSync(jsonPath)) {
    console.error(`❌ 文件不存在: ${jsonPath}`);
    process.exit(1);
  }

  try {
    analyzeWorkflow(jsonPath);
  } catch (error) {
    console.error('❌ 分析失败:', error.message);
    process.exit(1);
  }
}

module.exports = { analyzeWorkflow };
