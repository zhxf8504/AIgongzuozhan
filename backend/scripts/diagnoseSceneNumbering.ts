/**
 * 场景编号一致性诊断脚本
 *
 * 用法：
 *   npx ts-node scripts/diagnoseSceneNumbering.ts <projectId> <episode>
 *
 * 示例：
 *   npx ts-node scripts/diagnoseSceneNumbering.ts 123 Episode1
 */

import { Pool } from 'pg';
import { SeedancePromptService } from '../src/services/SeedancePromptService';
import { CharacterPromptModel, ScenePromptModel } from '../src/models/AssetPromptModels';
import { DirectorAnalysisModel } from '../src/models/DirectorAnalysisModel';
import { config } from '../src/config';

// 数据库连接配置
const pool = new Pool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.database,
  user: config.database.user,
  password: config.database.password
});

/**
 * 主诊断函数
 */
async function diagnoseSceneNumbering(projectId: number, episode: string) {
  console.log('='.repeat(80));
  console.log('场景编号一致性诊断');
  console.log('='.repeat(80));
  console.log(`项目ID: ${projectId}`);
  console.log(`剧集: ${episode}`);
  console.log('='.repeat(80));
  console.log('');

  try {
    // 1. 获取导演分析中的原始场景顺序
    console.log('【步骤1】读取导演分析中的原始场景列表');
    console.log('-'.repeat(80));

    const analysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);
    if (!analysis || !analysis.scenes_json) {
      console.error('❌ 找不到对应导演分析或场景信息');
      return;
    }

    const originalScenes = analysis.scenes_json;
    console.log(`✅ 找到 ${originalScenes.length} 个原始场景：`);
    originalScenes.forEach((s: any, i: number) => {
      console.log(`  位置${i + 1}: ID=${s.scene_id}, 名称=${s.name}`);
    });
    console.log('');

    // 2. 获取角色和场景提示词
    console.log('【步骤2】读取角色和场景提示词');
    console.log('-'.repeat(80));

    const characters = await CharacterPromptModel.listByProject(projectId);
    const scenes = await ScenePromptModel.listByProject(projectId);

    console.log(`✅ 找到 ${characters.length} 个角色提示词：`);
    characters.forEach((c: any) => {
      console.log(`  ID=${c.id}, 角色名=${c.character_name}, 引用ID=${c.asset_ref_id || '未分配'}`);
    });
    console.log('');

    console.log(`✅ 找到 ${scenes.length} 个场景提示词：`);
    scenes.forEach((s: any) => {
      console.log(`  ID=${s.id}, 场景名=${s.scene_name}, 引用ID=${s.asset_ref_id || '未分配'}`);
    });
    console.log('');

    // 3. 构建素材映射（会触发服务中的日志打印）
    console.log('【步骤3】构建素材映射（九宫格位置映射）');
    console.log('-'.repeat(80));

    const mapping = SeedancePromptService['buildAssetMapping'](characters, scenes, originalScenes);
    console.log('');

    // 4. 验证九宫格映射
    console.log('【步骤4】验证九宫格映射完整性');
    console.log('-'.repeat(80));

    const gridScene = scenes.find(s => s.scene_id === 'all_scenes_grid');
    if (!gridScene) {
      console.warn('⚠️  未找到九宫格场景（scene_id=all_scenes_grid）');
    } else if (!gridScene.asset_ref_id) {
      console.warn('⚠️  九宫格场景未分配素材引用ID');
    } else {
      const gridMapping = mapping[gridScene.asset_ref_id];
      if (!gridMapping || !gridMapping.gridPositions) {
        console.error('❌ 九宫格映射缺失或不完整');
      } else {
        const gridPositions = gridMapping.gridPositions;
        console.log(`✅ 九宫格映射完整（${gridPositions.length}/9）：`);

        // 检查位置映射与原始场景的对应关系
        let mismatchCount = 0;
        for (let i = 0; i < Math.min(originalScenes.length, 9); i++) {
          const expectedName = originalScenes[i].name;
          const actualName = gridPositions[i]?.sceneName;
          const match = expectedName === actualName;
          const icon = match ? '✅' : '❌';
          console.log(`  位置${i + 1}: ${icon} 期望=${expectedName}, 实际=${actualName}`);
          if (!match) mismatchCount++;
        }

        if (mismatchCount === 0) {
          console.log('');
          console.log('🎉 九宫格位置映射与原始场景顺序完全一致！');
        } else {
          console.log('');
          console.error(`❌ 发现 ${mismatchCount} 处不一致！`);
        }
      }
    }
    console.log('');

    // 5. 验证素材引用ID分配
    console.log('【步骤5】验证素材引用ID分配');
    console.log('-'.repeat(80));

    const unassignedCharacters = characters.filter((c: any) => !c.asset_ref_id);
    const unassignedScenes = scenes.filter((s: any) => !s.asset_ref_id);

    if (unassignedCharacters.length === 0 && unassignedScenes.length === 0) {
      console.log('✅ 所有角色和场景都已分配素材引用ID');
    } else {
      if (unassignedCharacters.length > 0) {
        console.warn(`⚠️  ${unassignedCharacters.length} 个角色未分配素材引用ID：`);
        unassignedCharacters.forEach((c: any) => {
          console.warn(`  - ${c.character_name} (ID=${c.id})`);
        });
      }
      if (unassignedScenes.length > 0) {
        console.warn(`⚠️  ${unassignedScenes.length} 个场景未分配素材引用ID：`);
        unassignedScenes.forEach((s: any) => {
          console.warn(`  - ${s.scene_name} (ID=${s.id})`);
        });
      }
    }
    console.log('');

    // 6. 总结
    console.log('='.repeat(80));
    console.log('诊断完成');
    console.log('='.repeat(80));
    console.log('');
    console.log('💡 提示：');
    console.log('  - 如果发现不一致，请使用 force=true 参数重新生成服化道和分镜');
    console.log('  - 详细排查步骤请参考：backend/SCENE-NUMBERING-DIAGNOSIS-GUIDE.md');
    console.log('');

  } catch (error) {
    console.error('❌ 诊断过程中发生错误：', error);
    throw error;
  } finally {
    // 关闭数据库连接
    await pool.end();
  }
}

// 命令行参数解析
const args = process.argv.slice(2);

if (args.length < 2) {
  console.error('用法: npx ts-node scripts/diagnoseSceneNumbering.ts <projectId> <episode>');
  console.error('示例: npx ts-node scripts/diagnoseSceneNumbering.ts 123 Episode1');
  process.exit(1);
}

const projectId = parseInt(args[0]);
const episode = args[1];

if (isNaN(projectId)) {
  console.error('错误: projectId 必须是数字');
  process.exit(1);
}

// 执行诊断
diagnoseSceneNumbering(projectId, episode).catch(error => {
  console.error('诊断失败:', error);
  process.exit(1);
});
