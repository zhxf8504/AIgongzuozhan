#!/bin/bash
# Deploy script: fix dist directory, update DB constraint, restart backend

cd /www/wwwroot/dazzling-star/backend

# 1. Remove existing dist and extract fresh
rm -rf dist
cd /tmp
unzip -o backend-dist.zip -d /www/wwwroot/dazzling-star/backend/
rm -f backend-dist.zip

# 2. Fix nested dist/dist if created by Windows backslashes
if [ -d "/www/wwwroot/dazzling-star/backend/dist/dist" ]; then
  cp -r /www/wwwroot/dazzling-star/backend/dist/dist/* /www/wwwroot/dazzling-star/backend/dist/
  rm -rf /www/wwwroot/dazzling-star/backend/dist/dist
fi

# 3. Verify
test -f /www/wwwroot/dazzling-star/backend/dist/server.js && echo "server.js OK" || echo "server.js MISSING"

# 4. Update DB constraint
psql -U postgres -d dazzling_star -c "ALTER TABLE storyboard_grids DROP CONSTRAINT IF EXISTS storyboard_grids_grid_count_check"
psql -U postgres -d dazzling_star -c "ALTER TABLE storyboard_grids ADD CONSTRAINT storyboard_grids_grid_count_check CHECK (grid_count > 0)"
echo "DB constraint updated"

# 5. Restart
cd /www/wwwroot/dazzling-star/backend
pm2 restart dazzling-star-backend --update-env

echo "=== Deploy complete ==="
pm2 list
