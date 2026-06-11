/**
 * 腾讯云短信服务
 */
import * as tencentcloud from 'tencentcloud-sdk-nodejs-sms';
import { config } from '../config';

class SmsService {
  private client: InstanceType<typeof tencentcloud.sms.v20210111.Client> | null = null;

  private initClient() {
    if (this.client) return;

    const smsConfig = config.sms;
    if (!smsConfig.secretId || !smsConfig.secretKey) {
      console.warn('[SMS] 未配置腾讯云短信服务 SecretId/SecretKey，跳过初始化');
      return;
    }

    this.client = new tencentcloud.sms.v20210111.Client({
      credential: {
        secretId: smsConfig.secretId,
        secretKey: smsConfig.secretKey,
      },
      region: 'ap-beijing',
      profile: {
        signMethod: 'HmacSHA256',
        httpProfile: {
          endpoint: 'sms.tencentcloudapi.com',
        },
      },
    });
  }

  /**
   * 发送短信验证码
   * @param phone 手机号（自动添加 +86 前缀）
   * @param code 验证码
   */
  async sendVerifyCode(phone: string, code: string): Promise<boolean> {
    this.initClient();

    // 未配置短信服务，使用模拟验证码（仅开发环境）
    if (!this.client) {
      if (config.nodeEnv === 'development') {
        console.log(`[SMS DEV] 模拟发送验证码 ${code} 到 ${phone}`);
        return true;
      }
      console.error('[SMS] 短信服务未初始化');
      return false;
    }

    try {
      // 确保手机号格式正确（腾讯云需要 +86 前缀）
      const phoneNumber = phone.startsWith('+') ? phone : `+86${phone}`;

      const req = {
        PhoneNumberSet: [phoneNumber],
        SmsSdkAppId: config.sms.sdkAppId,
        SignName: config.sms.signName,
        TemplateId: config.sms.templateId,
        TemplateParamSet: [code, '5'], // 验证码和有效时间（5分钟）
      };

      const response = await this.client.SendSms(req);

      const status = response?.SendStatusSet?.[0];
      console.log(`[SMS] 发送验证码到 ${phoneNumber}:`, status?.Code, status?.Message);

      return status?.Code === 'Ok';
    } catch (error: any) {
      console.error('[SMS] 发送失败:', error.message);
      return false;
    }
  }
}

export const smsService = new SmsService();
