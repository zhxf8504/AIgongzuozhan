#!/usr/bin/env python3
"""
Nginx限流配置添加脚本
为站点配置文件添加限流规则
"""

import re

def add_limit_to_location(config, location_pattern, limit_lines):
    """
    在指定的location块中添加限流配置

    Args:
        config: 配置文件内容
        location_pattern: location块的匹配模式（正则）
        limit_lines: 要添加的限流配置行（列表）

    Returns:
        更新后的配置内容
    """
    # 构造匹配整个location块的正则
    pattern = f'({location_pattern}' + r'\s*\{)(.*?)(\})'

    def replace_func(match):
        before = match.group(1)
        content = match.group(2)
        after = match.group(3)

        # 检查是否已经有限流配置
        if 'limit_conn' in content or 'limit_req' in content:
            print(f"  ⚠️  {location_pattern} 已有限流配置，跳过")
            return match.group(0)

        # 在location块开头添加限流配置
        limit_config = '\n        ' + '\n        '.join(limit_lines) + '\n'
        new_content = limit_config + content

        print(f"  ✅  已为 {location_pattern} 添加限流配置")
        return before + new_content + after

    return re.sub(pattern, replace_func, config, flags=re.DOTALL)

def main():
    config_file = '/www/server/panel/vhost/nginx/juxian12345.cn.conf'

    print("🔧 开始添加Nginx限流配置...")
    print()

    # 读取配置文件
    with open(config_file, 'r', encoding='utf-8') as f:
        config = f.read()

    # 定义各location块的限流配置
    locations = [
        {
            'pattern': r'location /api/upload',
            'limits': [
                '# ============ 限流配置 ============',
                'limit_conn perip 10;'
            ]
        },
        {
            'pattern': r'location /api/download',
            'limits': [
                '# ============ 限流配置 ============',
                'limit_conn perip 10;'
            ]
        },
        {
            'pattern': r'location \^~ /api/tokens',
            'limits': [
                '# ============ 限流配置 ============',
                'limit_conn perip 5;'
            ]
        }
    ]

    # 应用所有限流配置
    for loc in locations:
        config = add_limit_to_location(config, loc['pattern'], loc['limits'])

    # 处理 /api/proxy - 需要拆分为视频和图片API
    # 这个比较复杂，需要完全重写这个location块

    # 先检查是否已经有 /api/proxy/(kegeai|volcano)/video 的location
    if 'location ~ ^/api/proxy/(kegeai|minimax|pollo|volcano)/video' not in config:
        print("  🔨  拆分 /api/proxy 为视频和图片API...")

        # 找到 location ^~ /api/proxy 块
        proxy_pattern = r'(    # ============ 令牌池服务API配置.*?)(    # 视频生成代理API\s+location \^~ /api/proxy \{.*?\})(.*?)(    # 令牌池统计API)'

        new_proxy_blocks = '''    # 视频生成代理API - 严格限流
    location ~ ^/api/proxy/(kegeai|minimax|pollo|volcano)/video {
        # ============ 视频API限流（30人团队优化 - v3.0.2）============
        limit_conn perip 5;
        limit_req zone=video_api burst=2 nodelay;
        limit_req_status 429;
        limit_conn_status 429;

        proxy_pass http://127.0.0.1:3003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;

        # 超时配置（视频生成需要更长时间：10分钟）
        client_max_body_size 100M;
        proxy_connect_timeout 600;
        proxy_send_timeout 600;
        proxy_read_timeout 600;
        send_timeout 600;
    }

    # 图片生成代理API - 中等限流
    location ~ ^/api/proxy/(kegeai|volcano)/image {
        # ============ 图片API限流（30人团队优化 - v3.0.2）============
        limit_conn perip 10;
        limit_req zone=image_api burst=5 nodelay;
        limit_req_status 429;
        limit_conn_status 429;

        proxy_pass http://127.0.0.1:3003;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;

        # 超时配置
        client_max_body_size 100M;
        proxy_connect_timeout 120;
        proxy_send_timeout 120;
        proxy_read_timeout 120;
        send_timeout 120;
    }

    # 文本生成代理API（通用）
    location ~ ^/api/proxy/(kegeai|volcano)/text {
        # ============ 限流配置 ============
        limit_conn perip 10;

        proxy_pass http://127.0.0.1:3003;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 超时配置
        proxy_connect_timeout 120;
        proxy_send_timeout 120;
        proxy_read_timeout 120;
        send_timeout 120;
    }
'''

        config = re.sub(proxy_pattern, r'\1' + new_proxy_blocks + '\n\n\4', config, flags=re.DOTALL)
        print("  ✅  已拆分 /api/proxy 并添加限流配置")
    else:
        print("  ⚠️  /api/proxy 已拆分，跳过")

    print()

    # 写入新配置
    with open(config_file, 'w', encoding='utf-8') as f:
        f.write(config)

    print("✅ 所有限流配置添加完成！")
    print()
    print("📝 下一步：")
    print("   1. 测试配置：nginx -t")
    print("   2. 重启Nginx：nginx -s reload")

if __name__ == '__main__':
    main()
