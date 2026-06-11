/**
 * 火山AI服务 - 用于分镜系统的 AI 生成
 * 使用火山引擎的 doubao-seed-1-6-vision-250815 模型
 */

import axios from 'axios';
import { config } from '../config';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | MessageContent[];
}

export interface MessageContent {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: {
    url: string;
  };
}

export interface ChatCompletionResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: {
    index: number;
    message: {
      role: string;
      content: string;
      reasoning_content?: string;  // 添加 reasoning_content 字段
    };
    finish_reason: string;
  }[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class VolcanoAIService {
  private static readonly MODEL = 'doubao-seed-1-6-vision-250815';
  private static readonly BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';
  private static readonly TIMEOUT = 300000; // 300秒（导演分析内容复杂，需要更长时间）
  private static readonly MAX_RETRIES = 2;

  /**
   * 调用火山AI chat completion
   */
  static async chatCompletion(
    messages: ChatMessage[],
    temperature: number = 0.7,
    maxTokens: number = 16384  // 增加到16384，确保导演分析内容完整输出
  ): Promise<string> {
    let lastError: any;

    for (let attempt = 1; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        console.log(`[VolcanoAI] 尝试 ${attempt}/${this.MAX_RETRIES} - 模型: ${this.MODEL}`);
        console.log(`[VolcanoAI] 消息数量: ${messages.length}`);

        // 输出用户提示词的前500字符用于调试
        const userMessage = messages.find(m => m.role === 'user');
        if (userMessage && typeof userMessage.content === 'string') {
          console.log('[VolcanoAI] 用户提示词预览 (前500字):', userMessage.content.substring(0, 500));
        }

        const response = await axios.post<ChatCompletionResponse>(
          `${this.BASE_URL}/chat/completions`,
          {
            model: this.MODEL,
            messages,
            temperature,
            max_completion_tokens: maxTokens,
            thinking: { type: 'disabled' }  // 禁用思维链推理，避免推理文本混入 content 导致 JSON 解析失败
          },
          {
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${config.ai.volcano.apiKey}`
            },
            timeout: this.TIMEOUT
          }
        );

        if (!response.data.choices || response.data.choices.length === 0) {
          throw new Error('API 响应中没有 choices');
        }

        const choice = response.data.choices[0];
        const message = choice.message;

        // 优先获取 content，如果为空则尝试 reasoning_content
        let content = message.content || '';
        if (!content && message.reasoning_content) {
          content = message.reasoning_content;
          console.log('[VolcanoAI] 内容来自 reasoning_content 字段');
        }

        // 如果两个字段都为空，抛出错误
        if (!content || content.trim().length === 0) {
          console.error('[VolcanoAI] AI 返回的内容为空，完整响应:', JSON.stringify(response.data, null, 2));
          throw new Error('AI 返回的内容为空');
        }

        const finishReason = choice.finish_reason || 'unknown';
        console.log(`[VolcanoAI] ✅ 生成成功，返回 ${content.length} 字符`);
        console.log(`[VolcanoAI] Token 使用: ${response.data.usage.total_tokens} (completion: ${response.data.usage.completion_tokens})`);
        console.log(`[VolcanoAI] finish_reason: ${finishReason}`);

        if (finishReason === 'length') {
          console.warn('[VolcanoAI] ⚠️ 输出因 token 限制被截断！');
        }

        return content;
      } catch (error: any) {
        lastError = error;
        console.error(`[VolcanoAI] ❌ 尝试 ${attempt} 失败:`, error.message);

        // 如果是401/403认证错误，不重试
        if (error.response?.status === 401 || error.response?.status === 403) {
          console.error('[VolcanoAI] ❌ 认证失败，请检查 API Key');
          throw new Error(`火山AI认证失败: ${error.response?.data?.error?.message || '无效的 API Key'}`);
        }

        if (attempt < this.MAX_RETRIES) {
          const delay = 2000 * attempt; // 递增延迟
          console.log(`[VolcanoAI] 等待 ${delay}ms 后重试...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    // 所有重试都失败
    console.error('[VolcanoAI] ❌ 所有重试均失败');
    throw new Error(`火山AI API 调用失败: ${lastError?.message || '未知错误'}`);
  }

  /**
   * 简化的单轮对话方法
   */
  static async generate(
    systemPrompt: string,
    userPrompt: string,
    temperature: number = 0.7,
    maxTokens: number = 16384  // 添加max_tokens参数
  ): Promise<string> {
    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    return this.chatCompletion(messages, temperature, maxTokens);
  }
}
