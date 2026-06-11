#!/bin/bash
psql -U postgres -d dazzling_star -f /tmp/004_update_grid_count_constraint.sql
rm -f /tmp/004_update_grid_count_constraint.sql
