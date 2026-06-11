ALTER TABLE storyboard_grids DROP CONSTRAINT IF EXISTS storyboard_grids_grid_count_check;
ALTER TABLE storyboard_grids ADD CONSTRAINT storyboard_grids_grid_count_check CHECK (grid_count > 0);
