/**
 * KegeAI Service (集成 Token 池)
 * 封装 KegeAI API 调用（OpenAI 兼容接口）
 * 模型：gpt-5.2
 * 使用智能 Token 池进行负载均衡和容错
 */

import axios from 'axios';
import * as path from 'path';

const KEGE_BASE_URL = process.env.KEGE_BASE_URL || 'https://api.kegeai.top/v1';

// 引入 Token 池系统（CommonJS 模块）
const tokenPoolPath = path.resolve(__dirname, '../../../server/tokenPool.cjs');
const tokenConfigPath = path.resolve(__dirname, '../../../server/tokenConfig.cjs');

let tokenPoolManager: any = null;

try {
  const { MultiServiceTokenPool } = require(tokenPoolPath);
  const tokenConfig = require(tokenConfigPath);

  tokenPoolManager = new MultiServiceTokenPool(tokenConfig);
  console.log('✅ KegeAI Token 池已初始化');
} catch (error) {
  console.error('❌ Token 池初始化失败:', error);
  console.warn('⚠️  将回退到使用环境变量中的单个 API Key');
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
  top_p?: number;
  stream?: boolean;
  timeout?: number; // 自定义超时（毫秒），默认 120000
}

interface ChatCompletionResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: string;
      content: string;
    };
    finish_reason: string;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class KegeAIService {
  /**
   * 调用 KegeAI Chat Completion API (gpt-5.2)
   * 自动使用 Token 池进行负载均衡
   */
  static async chat(request: ChatCompletionRequest): Promise<string> {
    const startTime = Date.now();
    let currentToken: string | null = null;

    try {
      // 从 Token 池获取可用 Token
      currentToken = tokenPoolManager
        ? tokenPoolManager.getToken('kegeai')
        : process.env.KEGE_API_KEY || '';

      if (!currentToken) {
        throw new Error('No KegeAI API Key available');
      }

      // 调用 API
      const response = await axios.post<ChatCompletionResponse>(
        `${KEGE_BASE_URL}/chat/completions`,
        {
          model: request.model || 'gpt-5.2',
          messages: request.messages,
          temperature: request.temperature ?? 0.7,
          max_tokens: request.max_tokens ?? 8192,
          top_p: request.top_p ?? 1.0,
          stream: false
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${currentToken}`
          },
          timeout: request.timeout || 120000 // 默认120秒，导演分析等长任务可传更大值
        }
      );

      // 记录成功
      const responseTime = Date.now() - startTime;
      if (tokenPoolManager && currentToken) {
        tokenPoolManager.recordSuccess('kegeai', currentToken, responseTime);
      }

      if (response.data.choices && response.data.choices.length > 0) {
        return response.data.choices[0].message.content;
      }

      throw new Error('No response from KegeAI API');

    } catch (error: any) {
      // 记录失败
      if (tokenPoolManager && currentToken) {
        // 检查是否是速率限制错误
        if (error.response?.status === 429 || error.response?.data?.error?.type === 'rate_limit_error') {
          console.warn('🚫 KegeAI API 速率限制，Token 已标记并阻止 60 秒');
          tokenPoolManager.markRateLimited('kegeai', currentToken, 60000);
        } else {
          tokenPoolManager.recordFailure('kegeai', currentToken);
        }
      }

      console.error('KegeAI API Error:', {
        message: error.message,
        response: error.response?.data,
        status: error.response?.status
      });

      throw new Error(`KegeAI API call failed: ${error.message}`);
    }
  }

  /**
   * 快捷方法：单次问答
   */
  static async ask(
    systemPrompt: string,
    userPrompt: string,
    options?: { temperature?: number; max_tokens?: number }
  ): Promise<string> {
    return this.chat({
      model: 'gpt-5.2',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: options?.temperature,
      max_tokens: options?.max_tokens
    });
  }

  /**
   * 获取 Token 池统计信息（调试用）
   */
  static getPoolStats() {
    if (!tokenPoolManager) {
      return null;
    }
    return tokenPoolManager.getAllStats();
  }

  /**
   * 打印 Token 池统计信息（调试用）
   */
  static printPoolStats() {
    if (tokenPoolManager) {
      tokenPoolManager.printAllStats();
    }
  }
}

export const kegeaiService = KegeAIService;
