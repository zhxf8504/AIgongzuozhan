// SSRF 防护工具：DNS 解析、内网/保留 IP 检查、重定向限制

import dns from 'node:dns/promises';
import { URL_FETCH_TIMEOUT_MS, MAX_REDIRECTS } from '../constants/imageLimits';

// 检查 IP 是否为内网/保留/元数据地址
function isBlockedIP(ip: string): boolean {
  // 精确匹配
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1' || ip === '::' ||
      ip === '169.254.169.254') {
    return true;
  }
  // IPv4 私有/保留段
  if (/^10\./.test(ip)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (/^192\.168\./.test(ip)) return true;
  if (/^127\./.test(ip)) return true;
  if (/^169\.254\./.test(ip)) return true;
  // IPv6 loopback / link-local / unique local
  if (/^fe80:/i.test(ip)) return true;  // link-local
  if (/^fc/i.test(ip)) return true;     // fc00::/7
  if (/^fd/i.test(ip)) return true;     // fd00::/8
  return false;
}

// DNS 解析 + SSRF 校验
export async function checkUrlSSRF(url: string): Promise<string> {
  const parsed = new URL(url);
  const hostname = parsed.hostname.toLowerCase();

  // 字符串级别快速拦截
  if (hostname === 'localhost' || hostname === '127.0.0.1' ||
      hostname === '0.0.0.0' || hostname === '::1' || hostname === '[::1]' ||
      hostname === '169.254.169.254') {
    throw new Error('不允许访问内网/元数据地址');
  }

  // DNS 解析后检查 IP
  const addresses = await dns.lookup(hostname, { all: true });
  for (const addr of addresses) {
    if (isBlockedIP(addr.address)) {
      throw new Error(`域名 ${hostname} 解析到内网地址 ${addr.address}，拒绝访问`);
    }
  }

  return url;
}

// 处理 URL 重定向：最多 3 次，每次重新 SSRF 校验
export async function resolveUrlWithSSRFCheck(
  url: string,
  maxRedirects: number = MAX_REDIRECTS
): Promise<{ url: string; redirectCount: number }> {
  let currentUrl = url;
  let redirectCount = 0;

  // 第一次检查
  await checkUrlSSRF(currentUrl);

  // 先 HEAD 请求探测重定向
  let attempts = 0;
  while (attempts < maxRedirects) {
    let response = await fetch(currentUrl, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(URL_FETCH_TIMEOUT_MS),
    });

    // HEAD 返回 403/405 时降级为 GET + Range: bytes=0-0 探测
    if ([403, 405].includes(response.status)) {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { Range: 'bytes=0-0' },
        signal: AbortSignal.timeout(URL_FETCH_TIMEOUT_MS),
      });
    }

    // 3xx 重定向
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('重定向但未提供 Location 头');

      // 处理相对路径
      currentUrl = new URL(location, currentUrl).href;
      redirectCount++;

      // 每次重定向后重新 SSRF 校验
      await checkUrlSSRF(currentUrl);
      attempts++;
    } else {
      break;
    }
  }

  if (attempts >= maxRedirects) {
    throw new Error(`重定向次数超过限制 (${maxRedirects} 次)`);
  }

  return { url: currentUrl, redirectCount };
}
