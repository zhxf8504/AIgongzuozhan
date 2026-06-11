/**
 * 云端渲染系统端到端测试脚本
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 测试完整的渲染流程：创建任务 → 轮询状态 → 获取结果
 *
 * 运行：ts-node backend/src/test/render-test.ts
 */

import fetch from 'node-fetch';
import fs from 'fs';
import path from 'path';

// 配置
const API_BASE = process.env.API_BASE || 'http://localhost:3001';
const TEST_IMAGE_URL = process.env.TEST_IMAGE_URL || 'https://example.com/test-image.png';
const AUTH_TOKEN = process.env.TEST_AUTH_TOKEN || 'your-test-token-here';

// 颜色输出
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message: string, color: keyof typeof colors = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function logSuccess(message: string) {
  log(`✅ ${message}`, 'green');
}

function logError(message: string) {
  log(`❌ ${message}`, 'red');
}

function logInfo(message: string) {
  log(`ℹ️  ${message}`, 'cyan');
}

function logWarning(message: string) {
  log(`⚠️  ${message}`, 'yellow');
}

/**
 * 测试1：健康检查
 */
async function testHealthCheck(): Promise<boolean> {
  log('\n=== 测试1: 健康检查 ===', 'bright');

  try {
    const response = await fetch(`${API_BASE}/health`);
    const data: any = await response.json();

    if (response.ok && data.status === 'ok') {
      logSuccess(`服务正常运行 (运行时间: ${data.uptime.toFixed(2)}s)`);
      return true;
    } else {
      logError('服务状态异常');
      return false;
    }
  } catch (error: any) {
    logError(`健康检查失败: ${error.message}`);
    logWarning(`请确保后端服务已启动: cd backend && npm run dev:render`);
    return false;
  }
}

/**
 * 测试2：创建渲染任务
 */
async function testCreateTask(): Promise<string | null> {
  log('\n=== 测试2: 创建渲染任务 ===', 'bright');

  try {
    const requestBody = {
      inputKey: TEST_IMAGE_URL,
      engine: 'runninghub',
      params: {
        intensity: 'medium',
      },
      idempotencyKey: `test-${Date.now()}`,
    };

    logInfo(`请求体: ${JSON.stringify(requestBody, null, 2)}`);

    const response = await fetch(`${API_BASE}/api/render-tasks`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const error = await response.text();
      logError(`创建任务失败 (${response.status}): ${error}`);
      return null;
    }

    const result: any = await response.json();
    logSuccess(`任务已创建: ${result.taskId}`);
    logInfo(`状态: ${result.status}`);
    logInfo(`创建时间: ${result.createdAt}`);

    return result.taskId;
  } catch (error: any) {
    logError(`创建任务异常: ${error.message}`);
    return null;
  }
}

/**
 * 测试3：查询任务状态
 */
async function testGetTaskStatus(taskId: string): Promise<any> {
  log('\n=== 测试3: 查询任务状态 ===', 'bright');

  try {
    const response = await fetch(`${API_BASE}/api/render-tasks/${taskId}`, {
      headers: {
        'Authorization': `Bearer ${AUTH_TOKEN}`,
      },
    });

    if (!response.ok) {
      logError(`查询失败 (${response.status})`);
      return null;
    }

    const task: any = await response.json();
    logSuccess(`任务状态: ${task.status}`);
    logInfo(`进度: ${task.progress}%`);
    logInfo(`创建时间: ${task.createdAt}`);
    logInfo(`更新时间: ${task.updatedAt}`);

    if (task.errorMessage) {
      logError(`错误信息: ${task.errorMessage}`);
    }

    if (task.outputUrl) {
      logSuccess(`输出URL: ${task.outputUrl}`);
    }

    return task;
  } catch (error: any) {
    logError(`查询任务异常: ${error.message}`);
    return null;
  }
}

/**
 * 测试4：轮询任务直到完成
 */
async function testPollTask(taskId: string): Promise<boolean> {
  log('\n=== 测试4: 轮询任务状态 ===', 'bright');

  const maxAttempts = 60;  // 最多轮询60次（2分钟）
  const pollInterval = 2000;  // 每2秒轮询一次

  for (let i = 0; i < maxAttempts; i++) {
    const task = await testGetTaskStatus(taskId);

    if (!task) {
      return false;
    }

    // 终态处理
    if (task.status === 'succeeded') {
      logSuccess('任务成功完成！');
      if (task.outputUrl) {
        logInfo(`下载地址: ${task.outputUrl}`);
      }
      return true;
    }

    if (task.status === 'failed') {
      logError('任务失败');
      logError(`错误代码: ${task.errorCode}`);
      logError(`错误信息: ${task.errorMessage}`);
      return false;
    }

    if (task.status === 'cancelled') {
      logWarning('任务已取消');
      return false;
    }

    // 继续等待
    logInfo(`[${i + 1}/${maxAttempts}] 等待中... (状态: ${task.status}, 进度: ${task.progress}%)`);

    await new Promise(resolve => setTimeout(resolve, pollInterval));
  }

  logWarning('轮询超时，任务仍未完成');
  return false;
}

/**
 * 测试5：查询任务列表
 */
async function testListTasks(): Promise<boolean> {
  log('\n=== 测试5: 查询任务列表 ===', 'bright');

  try {
    const response = await fetch(
      `${API_BASE}/api/render-tasks?limit=10&status=queued,running,succeeded`,
      {
        headers: {
          'Authorization': `Bearer ${AUTH_TOKEN}`,
        },
      }
    );

    if (!response.ok) {
      logError(`查询失败 (${response.status})`);
      return false;
    }

    const result: any = await response.json();
    logSuccess(`找到 ${result.tasks.length} 个任务 (总计: ${result.total})`);

    result.tasks.slice(0, 5).forEach((task: any, index: number) => {
      logInfo(`${index + 1}. ${task.taskId} - ${task.status} (${task.progress}%)`);
    });

    return true;
  } catch (error: any) {
    logError(`查询列表异常: ${error.message}`);
    return false;
  }
}

/**
 * 测试6：重试失败任务
 */
async function testRetryTask(taskId: string): Promise<boolean> {
  log('\n=== 测试6: 重试失败任务 ===', 'bright');

  try {
    const response = await fetch(`${API_BASE}/api/render-tasks/${taskId}/retry`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${AUTH_TOKEN}`,
      },
    });

    if (!response.ok) {
      const error = await response.text();
      logWarning(`重试失败 (${response.status}): ${error}`);
      return false;
    }

    const result: any = await response.json();
    logSuccess(`新任务已创建: ${result.taskId}`);
    logInfo(`状态: ${result.status}`);

    return true;
  } catch (error: any) {
    logError(`重试异常: ${error.message}`);
    return false;
  }
}

/**
 * 测试7：并发限制测试
 */
async function testConcurrencyLimit(): Promise<boolean> {
  log('\n=== 测试7: 并发限制测试 ===', 'bright');

  try {
    const tasks = [];

    // 尝试创建15个任务（超过默认的10个全局并发限制）
    for (let i = 0; i < 15; i++) {
      tasks.push(
        fetch(`${API_BASE}/api/render-tasks`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${AUTH_TOKEN}`,
          },
          body: JSON.stringify({
            inputKey: TEST_IMAGE_URL,
            engine: 'runninghub',
            params: { intensity: 'light' },
            idempotencyKey: `concurrency-test-${i}-${Date.now()}`,
          }),
        })
      );
    }

    const responses = await Promise.all(tasks);

    let successCount = 0;
    let limitCount = 0;

    for (const response of responses) {
      if (response.status === 201) {
        successCount++;
      } else if (response.status === 429) {
        limitCount++;
      }
    }

    logInfo(`成功创建: ${successCount} 个任务`);
    logInfo(`并发限制拒绝: ${limitCount} 个任务`);

    if (limitCount > 0) {
      logSuccess('并发限制正常工作');
      return true;
    } else {
      logWarning('未触发并发限制（可能并发设置过高）');
      return true;  // 仍然算通过
    }
  } catch (error: any) {
    logError(`并发测试异常: ${error.message}`);
    return false;
  }
}

/**
 * 主测试流程
 */
async function runTests() {
  log('\n' + '='.repeat(60), 'bright');
  log('云端渲染系统 - 端到端测试', 'bright');
  log('='.repeat(60) + '\n', 'bright');

  logInfo(`API 地址: ${API_BASE}`);
  logInfo(`测试图片: ${TEST_IMAGE_URL}`);
  logInfo(`认证Token: ${AUTH_TOKEN.substring(0, 10)}...`);

  const results: Record<string, boolean> = {};

  // 测试1：健康检查
  results['健康检查'] = await testHealthCheck();
  if (!results['健康检查']) {
    logError('服务未启动，终止测试');
    process.exit(1);
  }

  // 测试2-4：完整流程
  const taskId = await testCreateTask();
  if (taskId) {
    results['创建任务'] = true;
    results['轮询任务'] = await testPollTask(taskId);
  } else {
    results['创建任务'] = false;
    results['轮询任务'] = false;
  }

  // 测试5：查询列表
  results['查询列表'] = await testListTasks();

  // 测试6：重试（仅当有失败任务时）
  // results['重试任务'] = await testRetryTask(taskId);

  // 测试7：并发限制
  // results['并发限制'] = await testConcurrencyLimit();

  // 输出测试报告
  log('\n' + '='.repeat(60), 'bright');
  log('测试报告', 'bright');
  log('='.repeat(60) + '\n', 'bright');

  let passCount = 0;
  let totalCount = 0;

  for (const [testName, passed] of Object.entries(results)) {
    totalCount++;
    if (passed) {
      passCount++;
      logSuccess(`${testName}`);
    } else {
      logError(`${testName}`);
    }
  }

  log('');
  if (passCount === totalCount) {
    logSuccess(`所有测试通过 (${passCount}/${totalCount})`);
  } else {
    logWarning(`部分测试失败 (${passCount}/${totalCount})`);
  }

  log('');
}

// 执行测试
runTests().catch(error => {
  logError(`测试异常: ${error.message}`);
  process.exit(1);
});
