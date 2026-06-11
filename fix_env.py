import os

path = '/www/wwwroot/dazzling-star/backend/dist/config/index.js'
with open(path, 'r') as f:
    content = f.read()

old = 'dotenv_1.default.config();'
new = 'dotenv_1.default.config({ path: process.cwd() + "/.env.production" });'

if old in content:
    content = content.replace(old, new)
    with open(path, 'w') as f:
        f.write(content)
    print('Fixed: config now loads .env.production')
else:
    print('Pattern not found')
