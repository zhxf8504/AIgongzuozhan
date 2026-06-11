#!/bin/bash
# Deploy backend: fix nested dist/dist issue from Windows zip, update DB constraint, restart

# 1. Fix the dist directory - files were extracted into dist/dist/ due to Windows backslashes
cd /www/wwwroot/dazzling-star/backend
rm -rf dist

# Re-unzip to correct location (the zip has paths like dist/services/...)
cd /tmp
mkdir -p /www/wwwroot/dazzling-star/backend/dist
unzip -o /tmp/backend-dist.zip -d /www/wwwroot/dazzling-star/backend/
rm -f /tmp/backend-dist.zip

# 2. Verify
test -f /www/wwwroot/dazzling-star/backend/dist/server.js && echo "server.js OK" || echo "server.js MISSING"

# 3. Update DB constraint
psql -U postgres -d dazzling_star -c "ALTER TABLE storyboard_grids DROP CONSTRAINT IF EXISTS storyboard_grids_grid_count_check"
psql -U postgres -d dazzling_star -c "ALTER TABLE storyboard_grids ADD CONSTRAINT storyboard_grids_grid_count_check CHECK (grid_count > 0)"
echo "DB constraint updated"

# 4. Restart backend
cd /www/wwwroot/dazzling-star/backend
pm2 restart dazzling-star-backend --update-env

echo "=== Deploy complete ==="
pm2 list
