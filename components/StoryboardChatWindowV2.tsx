/**
 * Seedance 2.0 分镜系统对话窗口
 * v3.11.0: 四阶段工作流（阶段顺序重排）
 *   阶段一：导演分析
 *   阶段二：服化道设计
 *   阶段三：分镜编写（依赖 1+2）
 *   阶段四：故事分镜（依赖 3，按节拍每节拍一张）
 */

import React, { useState, useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, CheckCircle, XCircle, Clock, X } from 'lucide-react';
import * as StoryboardAPI from '../services/storyboardService';
import InspirationChat from './InspirationChat';

interface StoryboardChatWindowV2Props {
  onConsumePoints: (amount: number, description?: string) => Promise<boolean>;
}

// 三阶段状态类型
type StageStatus = 'idle' | 'running' | 'completed' | 'error';

interface StageInfo {
  id: 'director_analysis' | 'art_design' | 'storyboard_grid' | 'storyboard_writing';
  label: string;
  description: string;
  status: StageStatus;
  businessReview?: 'pending' | 'pass' | 'fail';
  complianceReview?: 'pending' | 'pass' | 'fail';
  errorMessage?: string;
}

const StoryboardChatWindowV2: React.FC<StoryboardChatWindowV2Props> = ({
  onConsumePoints
}) => {
  // ===== UI 状态 =====
  const [isExpanded, setIsExpanded] = useState(true);
  const [showInspiration, setShowInspiration] = useState(false);

  // ===== 项目配置 =====
  const [projectName, setProjectName] = useState('');
  const [scriptText, setScriptText] = useState('');
  const [visualStyle, setVisualStyle] = useState('真人写实');
  const [targetMedium, setTargetMedium] = useState('short_drama');
  const [episode, setEpisode] = useState('ep01');

  // ===== 项目状态 =====
  const [projectId, setProjectId] = useState<number | null>(null);
  const [currentProject, setCurrentProject] = useState<StoryboardAPI.StoryboardProject | null>(null);
  const [projectList, setProjectList] = useState<StoryboardAPI.StoryboardProject[]>([]);
  const [showProjectList, setShowProjectList] = useState(false);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  type TabType = 'projects' | 'new' | 'director' | 'art' | 'storyboard_grid' | 'storyboard';
  const [activeTab, setActiveTab] = useState<TabType>('projects');

  // ===== 四阶段状态（v3.11.0：分镜编写 在前，故事分镜 在后）=====
  const [stages, setStages] = useState<StageInfo[]>([
    {
      id: 'director_analysis',
      label: '阶段一：导演分析',
      description: '剧情拆解 + 导演讲戏 + 人物场景清单',
      status: 'idle'
    },
    {
      id: 'art_design',
      label: '阶段二：服化道设计',
      description: '人物设定 + 场景环境 + 素材引用ID分配',
      status: 'idle'
    },
    {
      id: 'storyboard_writing',
      label: '阶段三：分镜编写',
      description: 'Seedance 2.0 提示词生成（含@引用语法）',
      status: 'idle'
    },
    {
      id: 'storyboard_grid',
      label: '阶段四：故事分镜',
      description: '按节拍生成（每节拍一张分镜，格数=该节拍 segments 数）',
      status: 'idle'
    }
  ]);

  // ===== 输出数据 =====
  const [directorAnalysis, setDirectorAnalysis] = useState<StoryboardAPI.DirectorAnalysis | null>(null);
  const [characters, setCharacters] = useState<StoryboardAPI.CharacterPrompt[]>([]);
  const [scenes, setScenes] = useState<StoryboardAPI.ScenePrompt[]>([]);
  // v3.11.0：故事分镜从单条改为数组（每节拍一张），并标记是否为旧版只读
  const [storyboardGrids, setStoryboardGrids] = useState<StoryboardAPI.StoryboardGrid[]>([]);
  const [isStoryboardLegacyReadonly, setIsStoryboardLegacyReadonly] = useState(false);
  const [seedancePrompts, setSeedancePrompts] = useState<StoryboardAPI.SeedancePromptData | null>(null);

  // ===== 审核反馈 =====
  const [reviewFeedback, setReviewFeedback] = useState<string>('');

  // ===== 通知系统（替代alert）=====
  const [notification, setNotification] = useState<{
    visible: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: ''
  });

  const showNotification = useCallback((
    type: 'success' | 'error' | 'warning' | 'info',
    title: string,
    message: string
  ) => {
    console.log(`[通知] ${type}: ${title} - ${message}`);
    setNotification({ visible: true, type, title, message });
  }, []);

  const hideNotification = useCallback(() => {
    setNotification(prev => ({ ...prev, visible: false }));
  }, []);

  // 自动隐藏通知（5秒后）
  useEffect(() => {
    if (notification.visible) {
      const timer = setTimeout(() => {
        hideNotification();
      }, 5000); // 5秒后自动消失
      return () => clearTimeout(timer);
    }
  }, [notification.visible, hideNotification]);

  // ===== 视觉风格选项 =====
  const visualStyleOptions = [
    '真人写实',
    '3D CG',
    '皮克斯',
    '迪士尼',
    '国漫',
    '日漫',
    '韩漫',
    '邵氏武侠片',
    '中国水墨画',
    '暗黑神话',
    '自定义'
  ];

  // ===== 目标媒介选项 =====
  const targetMediumOptions = [
    { value: 'short_drama', label: '短剧' },
    { value: 'movie', label: '电影' },
    { value: 'comic_drama', label: '漫剧' },
    { value: 'mv', label: 'MV' },
    { value: 'ad', label: '广告' }
  ];

  // ===== 更新阶段状态 =====
  const updateStageStatus = useCallback((
    stageId: StageInfo['id'],
    updates: Partial<StageInfo>
  ) => {
    setStages(prev =>
      prev.map(stage =>
        stage.id === stageId ? { ...stage, ...updates } : stage
      )
    );
  }, []);

  // ===== 清空生成数据状态 =====
  const clearGeneratedStates = useCallback(() => {
    console.log('[状态清空] 清空所有生成数据状态');
    setDirectorAnalysis(null);
    setCharacters([]);
    setScenes([]);
    setStoryboardGrids([]);
    setIsStoryboardLegacyReadonly(false);
    setSeedancePrompts(null);
    setReviewFeedback('');
    // 重置所有阶段状态为 idle（v3.11.0 顺序：分镜编写 在前，故事分镜 在后）
    setStages([
      {
        id: 'director_analysis',
        label: '阶段一：导演分析',
        description: '剧情拆解 + 导演讲戏 + 人物场景清单',
        status: 'idle'
      },
      {
        id: 'art_design',
        label: '阶段二：服化道设计',
        description: '人物设定 + 场景环境 + 素材引用ID分配',
        status: 'idle'
      },
      {
        id: 'storyboard_writing',
        label: '阶段三：分镜编写',
        description: 'Seedance 2.0 提示词生成（含@引用语法）',
        status: 'idle'
      },
      {
        id: 'storyboard_grid',
        label: '阶段四：故事分镜',
        description: '按节拍生成（每节拍一张分镜，格数=该节拍 segments 数）',
        status: 'idle'
      }
    ]);
  }, []);

  // ===== 创建项目 =====
  const handleCreateProject = useCallback(async () => {
    if (!projectName.trim() || !scriptText.trim()) {
      showNotification('warning', '信息不完整', '请输入项目名称和剧本内容');
      return;
    }

    try {
      const project = await StoryboardAPI.createProject({
        name: projectName,
        visual_style: visualStyle,
        target_medium: targetMedium,
        script_files: [
          {
            episode,
            filename: `${episode}.md`,
            content: scriptText
          }
        ]
      });

      // 🔧 修复：创建新项目后清空旧项目的生成数据状态
      clearGeneratedStates();

      setProjectId(project.id);
      setCurrentProject(project);

      console.log('✅ 项目创建成功:', project);
      showNotification('success', '创建成功', `项目 ID: ${project.id}`);

      // 自动切换到导演分析tab
      setActiveTab('director');
    } catch (error: any) {
      console.error('❌ 项目创建失败:', error);
      showNotification('error', '创建失败', error.response?.data?.message || error.message);
    }
  }, [projectName, scriptText, visualStyle, targetMedium, episode, showNotification, clearGeneratedStates]);

  // ===== 加载项目列表 =====
  const handleLoadProjectList = useCallback(async () => {
    setIsLoadingProjects(true);
    try {
      const result = await StoryboardAPI.getProjects(1, 20);
      setProjectList(result.projects);
      setShowProjectList(true);
      console.log('✅ 项目列表加载成功:', result);
    } catch (error: any) {
      console.error('❌ 项目列表加载失败:', error);
      showNotification('error', '加载失败', error.response?.data?.error || error.message);
    } finally {
      setIsLoadingProjects(false);
    }
  }, [showNotification]);

  // ===== 加载现有项目 =====
  const handleLoadProject = useCallback(async (project: StoryboardAPI.StoryboardProject) => {
    console.log('[StoryboardV2] 开始加载项目:', project.id, project.name);

    // 🔧 修复：加载项目前先清空旧项目的生成数据状态
    clearGeneratedStates();

    try {
      const fullProject = await StoryboardAPI.getProject(project.id);

      console.log('[StoryboardV2] 项目数据获取成功:', fullProject);
      setProjectId(fullProject.id);
      setCurrentProject(fullProject);
      setProjectName(fullProject.name);
      setVisualStyle(fullProject.visual_style);
      setTargetMedium(fullProject.target_medium);
      const currentEpisode = fullProject.current_episode || 'ep01';
      setEpisode(currentEpisode);

      // 加载剧本内容
      if (fullProject.script_files_json && fullProject.script_files_json.length > 0) {
        setScriptText(fullProject.script_files_json[0].content);
      }

      // 🔍 自动加载三个阶段的历史记录
      console.log('[StoryboardV2] 开始加载历史记录...');

      // 并发查询四个阶段
      const [directorResp, charactersResp, gridResp, seedanceResp] = await Promise.allSettled([
        StoryboardAPI.getDirectorAnalysis(fullProject.id, currentEpisode).catch(() => null),
        StoryboardAPI.listCharacters(fullProject.id).catch(() => null),
        StoryboardAPI.getStoryboardGrid(fullProject.id, currentEpisode).catch(() => null),
        StoryboardAPI.getSeedancePrompts(fullProject.id, currentEpisode).catch(() => null)
      ]);

      // 处理导演分析历史记录
      if (directorResp.status === 'fulfilled' && directorResp.value) {
        const directorData = directorResp.value;
        console.log('[历史记录] 导演分析已存在:', directorData);
        setDirectorAnalysis(directorData);
        updateStageStatus('director_analysis', {
          status: 'completed',
          businessReview: directorData.business_review_status,
          complianceReview: directorData.compliance_review_status
        });
      } else {
        console.log('[历史记录] 导演分析不存在');
      }

      // 处理服化道设计历史记录
      if (charactersResp.status === 'fulfilled' && charactersResp.value) {
        const charactersData = charactersResp.value;
        console.log('[历史记录] 服化道设计已存在:', charactersData);

        // 检查是否有角色或场景数据
        if (charactersData.characters?.length > 0 || charactersData.scenes?.length > 0) {
          setCharacters(charactersData.characters || []);
          setScenes(charactersData.scenes || []);

          // 如果有角色数据，使用第一个角色的审核状态
          if (charactersData.characters?.length > 0) {
            const firstChar = charactersData.characters[0];
            // 安全检查：确保字段存在
            if (firstChar && typeof firstChar === 'object') {
              updateStageStatus('art_design', {
                status: 'completed',
                businessReview: firstChar.business_review_status || 'pending',
                complianceReview: firstChar.compliance_review_status || 'pending'
              });
            } else {
              console.warn('[历史记录] 角色数据格式异常:', firstChar);
            }
          }
        }
      } else {
        console.log('[历史记录] 服化道设计不存在');
      }

      // 处理故事分镜历史记录（v3.11.0：返回 { grids: [...], is_legacy_readonly }）
      if (gridResp.status === 'fulfilled' && gridResp.value) {
        const gridResponse = gridResp.value;
        const grids = gridResponse.grids || [];
        const isLegacy = gridResponse.is_legacy_readonly || false;
        console.log('[历史记录] 故事分镜已存在:', grids.length, '条', isLegacy ? '(旧版只读)' : '(按节拍)');
        if (grids.length > 0) {
          setStoryboardGrids(grids);
          setIsStoryboardLegacyReadonly(isLegacy);
          const first = grids[0];
          updateStageStatus('storyboard_grid', {
            status: 'completed',
            businessReview: first.business_review_status,
            complianceReview: first.compliance_review_status
          });
        }
      } else {
        console.log('[历史记录] 故事分镜不存在');
      }

      // 处理分镜编写历史记录
      if (seedanceResp.status === 'fulfilled' && seedanceResp.value) {
        const seedanceData = seedanceResp.value;
        console.log('[历史记录] 分镜编写已存在:', seedanceData);

        // 🔧 修复：检查数据格式并正确处理
        if (seedanceData) {
          // 确保数据格式正确
          const prompts_json = seedanceData.prompts_json || seedanceData;

          if (Array.isArray(prompts_json) && prompts_json.length > 0) {
            // 如果seedanceData本身就是完整对象（有id, project_id等字段），直接使用
            // 否则需要手动构造
            const formattedData: StoryboardAPI.SeedancePromptData = seedanceData.id ?
              seedanceData as StoryboardAPI.SeedancePromptData :
              {
                id: 0,
                project_id: fullProject.id,
                episode: currentEpisode,
                prompts_json: prompts_json,
                asset_mapping_json: seedanceData.asset_mapping_json || {},
                total_beats: prompts_json.length,
                total_duration_seconds: 0,
                character_count: 0,
                scene_count: 0,
                business_review_status: seedanceData.business_review_status || 'pending',
                compliance_review_status: seedanceData.compliance_review_status || 'pending',
                created_at: seedanceData.created_at || new Date().toISOString()
              };

            console.log('[历史记录] 格式化后的分镜数据:', formattedData);
            setSeedancePrompts(formattedData);

            // 从后端返回的数据中获取审核状态
            updateStageStatus('storyboard_writing', {
              status: 'completed',
              businessReview: formattedData.business_review_status || 'pending',
              complianceReview: formattedData.compliance_review_status || 'pending'
            });
          }
        }
      } else {
        console.log('[历史记录] 分镜编写不存在');
      }

      setShowProjectList(false);
      console.log('✅ 项目加载成功（含历史记录）:', fullProject);
      showNotification('success', '加载成功', `项目「${fullProject.name}」`);
    } catch (error: any) {
      console.error('❌ 项目加载失败:', error);
      showNotification('error', '加载失败', error.response?.data?.error || error.message);
    }
  }, [showNotification, updateStageStatus, clearGeneratedStates]);

  // ===== 删除项目 =====
  const handleDeleteProject = useCallback(async (project: StoryboardAPI.StoryboardProject, e: React.MouseEvent) => {
    e.stopPropagation(); // 阻止冒泡，避免触发加载项目
    if (!window.confirm(`确定要删除项目「${project.name}」吗？此操作不可撤销。`)) return;
    try {
      await StoryboardAPI.deleteProject(project.id);
      setProjectList(prev => prev.filter(p => p.id !== project.id));
      showNotification('success', '删除成功', `项目「${project.name}」已删除`);
    } catch (error: any) {
      showNotification('error', '删除失败', error.response?.data?.error || error.message);
    }
  }, [showNotification]);

  // ===== 清空项目生成数据 =====
  const handleClearGeneratedData = useCallback(async (projectId: number, projectName: string) => {
    if (!window.confirm(
      `⚠️ 警告：此操作将删除项目「${projectName}」的所有生成数据，包括：\n\n` +
      `• 导演分析\n` +
      `• 服化道设计（角色+场景）\n` +
      `• 故事分镜（N宫格叙事提示词）\n` +
      `• Seedance 分镜\n` +
      `• 审核日志\n\n` +
      `此操作不可撤销！确定要继续吗？`
    )) {
      return;
    }

    try {
      showNotification('info', '清空数据', '正在清空项目生成数据...');

      const result = await StoryboardAPI.clearProjectGeneratedData(projectId);

      console.log('[清空数据] 成功:', result);

      showNotification(
        'success',
        '清空成功',
        `已清空 ${result.deleted.total} 条记录`
      );

      // 如果当前正在查看该项目，重置状态
      if (currentProject && currentProject.id === projectId) {
        clearGeneratedStates();
      }
    } catch (error: any) {
      console.error('[清空数据] 失败:', error);
      showNotification(
        'error',
        '清空失败',
        error.response?.data?.message || error.message || '未知错误'
      );
    }
  }, [currentProject, showNotification, clearGeneratedStates]);

  // 组件加载时自动获取项目列表
  useEffect(() => {
    handleLoadProjectList();
  }, [handleLoadProjectList]);

  // ===== 阶段一：生成导演分析 =====
  const handleGenerateDirectorAnalysis = useCallback(async (forceRegenerate = false) => {
    if (!projectId) {
      showNotification('warning', '缺少项目', '请先创建项目');
      return;
    }

    updateStageStatus('director_analysis', { status: 'running' });

    try {
      const result = await StoryboardAPI.generateDirectorAnalysis(projectId, episode, { force: forceRegenerate });

      // 🔧 修复：检查返回的数据是否为空
      const hasBreakdown = result.analysis?.script_breakdown_json && result.analysis.script_breakdown_json.length > 0;
      const hasNotes = result.analysis?.director_notes_json && result.analysis.director_notes_json.length > 0;
      const hasData = hasBreakdown || hasNotes;

      // 如果是历史记录但数据为空，提示用户并重置状态
      if (result.from_history && !hasData) {
        console.warn('[导演分析] 历史记录为空，可能是数据异常');
        updateStageStatus('director_analysis', {
          status: 'error',
          errorMessage: '历史数据为空，请重新生成'
        });
        showNotification('warning', '数据异常', '历史记录为空，请点击"🔄 重新生成"');
        return;
      }

      // 检查是否是历史记录
      if (result.from_history && !forceRegenerate) {
        console.log('[导演分析] 加载历史记录，不扣点数');
        showNotification('info', '导演分析', '已加载历史记录（未扣点数）');
      } else {
        // 新生成或强制重新生成，消耗点数
        const consumed = await onConsumePoints(20, `Seedance 2.0 导演分析 - ${episode}`);
        if (!consumed) {
          updateStageStatus('director_analysis', {
            status: 'error',
            errorMessage: '点数不足'
          });
          return;
        }
      }

      setDirectorAnalysis(result.analysis);
      updateStageStatus('director_analysis', {
        status: 'completed',
        businessReview: result.review.business_review.result,
        complianceReview: result.review.compliance_review.result
      });

      setReviewFeedback(result.review.combined_feedback);

      console.log('✅ 导演分析完成:', result);

      // 🔧 修复：生成完成后自动切换到导演分析tab，让用户能立即看到结果
      setActiveTab('director');

      // 如果审核全部通过，自动进入下一阶段
      if (result.review.all_passed) {
        showNotification('success', '导演分析完成', result.from_history ? '已加载历史记录' : '审核通过，可以进入下一阶段');
      } else {
        showNotification('warning', '导演分析完成', `审核未通过:\n${result.review.combined_feedback}`);
      }
    } catch (error: any) {
      console.error('❌ 导演分析失败:', error);
      updateStageStatus('director_analysis', {
        status: 'error',
        errorMessage: error.response?.data?.message || error.message
      });
      showNotification('error', '导演分析失败', error.response?.data?.message || error.message);
    }
  }, [projectId, episode, onConsumePoints, updateStageStatus, showNotification]);

  // ===== 阶段二：生成服化道设计 =====
  const handleGenerateArtDesign = useCallback(async (forceRegenerate = false) => {
    if (!projectId || !directorAnalysis) {
      showNotification('warning', '缺少前置条件', '请先完成导演分析');
      return;
    }

    // 检查导演分析是否通过审核
    const directorStage = stages.find(s => s.id === 'director_analysis');
    if (directorStage?.businessReview !== 'pass' || directorStage?.complianceReview !== 'pass') {
      showNotification('warning', '审核未通过', '导演分析未通过审核，请修改后重新提交');
      return;
    }

    updateStageStatus('art_design', { status: 'running' });

    try {
      const result = await StoryboardAPI.generateArtDesign(projectId, episode, { force: forceRegenerate });

      // 🔧 修复：检查返回的数据是否为空
      const hasCharacters = result.characters && result.characters.length > 0;
      const hasScenes = result.scenes && result.scenes.length > 0;
      const hasData = hasCharacters || hasScenes;

      // 如果是历史记录但数据为空，提示用户并重置状态
      if (result.from_history && !hasData) {
        console.warn('[服化道设计] 历史记录为空，可能是数据异常');
        updateStageStatus('art_design', {
          status: 'error',
          errorMessage: '历史数据为空，请重新生成'
        });
        showNotification('warning', '数据异常', '历史记录为空，请点击"🔄 重新生成"');
        return;
      }

      // 检查是否是历史记录
      if (result.from_history && !forceRegenerate) {
        console.log('[服化道设计] 加载历史记录，不扣点数');
        showNotification('info', '服化道设计', '已加载历史记录（未扣点数）');
      } else {
        // 新生成或强制重新生成，消耗点数
        const assetCount = (result.characters?.length || 0) + (result.scenes?.length || 0);
        const points = assetCount * 20;

        const consumed = await onConsumePoints(points, `Seedance 2.0 服化道设计 - ${episode}`);
        if (!consumed) {
          updateStageStatus('art_design', {
            status: 'error',
            errorMessage: '点数不足'
          });
          return;
        }
      }

      setCharacters(result.characters || []);
      setScenes(result.scenes || []);
      updateStageStatus('art_design', {
        status: 'completed',
        businessReview: result.review.business_review.result,
        complianceReview: result.review.compliance_review.result
      });

      setReviewFeedback(result.review.combined_feedback);

      console.log('✅ 服化道设计完成:', result);

      // 🔧 修复：生成完成后自动切换到服化道设计tab，让用户能立即看到结果
      setActiveTab('art');

      if (result.review.all_passed) {
        showNotification('success', '服化道设计完成', result.from_history ? '已加载历史记录' : '审核通过，可以进入下一阶段');
      } else {
        showNotification('warning', '服化道设计完成', `审核未通过:\n${result.review.combined_feedback}`);
      }
    } catch (error: any) {
      console.error('❌ 服化道设计失败:', error);

      // 特殊处理：缺少场景提示词
      if (error.response?.data?.error_code === 'MISSING_SCENES') {
        updateStageStatus('art_design', {
          status: 'error',
          errorMessage: '缺少场景清单'
        });
        showNotification(
          'error',
          '无法生成服化道',
          '导演分析中缺少场景清单。请返回导演分析阶段，确保AI生成了至少一个场景描述。'
        );
        return;
      }

      updateStageStatus('art_design', {
        status: 'error',
        errorMessage: error.response?.data?.message || error.message
      });
      showNotification('error', '服化道设计失败', error.response?.data?.message || error.message);
    }
  }, [projectId, directorAnalysis, episode, stages, onConsumePoints, updateStageStatus, showNotification]);

  // ===== 阶段四（v3.11.0）：生成故事分镜 - 依赖分镜编写 =====
  const handleGenerateStoryboardGrid = useCallback(async (forceRegenerate = false) => {
    if (!projectId) {
      showNotification('warning', '缺少项目', '请先选择项目');
      return;
    }
    if (!seedancePrompts || !Array.isArray(seedancePrompts.prompts_json) || seedancePrompts.prompts_json.length === 0) {
      showNotification('warning', '缺少前置条件', '请先完成分镜编写');
      return;
    }

    // 依赖检查：分镜编写阶段必须通过审核（stages[2] 是分镜编写）
    const writingStage = stages.find(s => s.id === 'storyboard_writing');
    if (writingStage?.businessReview !== 'pass' || writingStage?.complianceReview !== 'pass') {
      showNotification('warning', '审核未通过', '分镜编写未通过审核，请修改后重新提交');
      return;
    }

    updateStageStatus('storyboard_grid', { status: 'running' });

    try {
      const result = await StoryboardAPI.generateStoryboardGrid(projectId, episode, { force: forceRegenerate });

      // 旧数据只读模式
      if (result.is_legacy_readonly) {
        setStoryboardGrids(result.grids || []);
        setIsStoryboardLegacyReadonly(true);
        const first = result.grids?.[0];
        if (first) {
          updateStageStatus('storyboard_grid', {
            status: 'completed',
            businessReview: first.business_review_status,
            complianceReview: first.compliance_review_status
          });
        }
        showNotification('info', '故事分镜（旧版）', '检测到旧版整集一张记录，已只读加载（不可重新生成）');
        setActiveTab('storyboard_grid');
        return;
      }

      if (result.from_history && !forceRegenerate) {
        showNotification('info', '故事分镜', '已加载历史记录（未扣点数）');
      } else {
        // v3.11.0：节拍数 × 20 点
        const beatCount = seedancePrompts.prompts_json.length;
        const points = beatCount * 20;
        const consumed = await onConsumePoints(points, `故事分镜（${beatCount} 节拍）- ${episode}`);
        if (!consumed) {
          updateStageStatus('storyboard_grid', { status: 'error', errorMessage: '点数不足' });
          return;
        }
      }

      setStoryboardGrids(result.grids || []);
      setIsStoryboardLegacyReadonly(false);
      updateStageStatus('storyboard_grid', {
        status: 'completed',
        businessReview: result.review.business_review.result,
        complianceReview: result.review.compliance_review.result
      });
      setReviewFeedback(result.review.combined_feedback);
      setActiveTab('storyboard_grid');

      if (result.review.all_passed) {
        showNotification('success', '故事分镜完成', result.from_history ? '已加载历史记录' : `已生成 ${result.grids?.length || 0} 张分镜，审核通过`);
      } else {
        showNotification('warning', '故事分镜完成', `审核未通过:\n${result.review.combined_feedback}`);
      }
    } catch (error: any) {
      console.error('❌ 故事分镜失败:', error);
      updateStageStatus('storyboard_grid', {
        status: 'error',
        errorMessage: error.response?.data?.message || error.response?.data?.error || error.message
      });
      showNotification('error', '故事分镜失败', error.response?.data?.message || error.response?.data?.error || error.message);
    }
  }, [projectId, seedancePrompts, episode, stages, onConsumePoints, updateStageStatus, showNotification]);

  // ===== 阶段三（v3.11.0）：生成 Seedance 提示词（分镜编写）- 依赖服化道 =====
  const handleGenerateSeedancePrompts = useCallback(async (forceRegenerate = false) => {
    console.log('[Seedance生成] 开始执行...');

    if (!projectId || !directorAnalysis || characters.length === 0 || scenes.length === 0) {
      console.warn('[Seedance生成] 前置条件未满足');
      showNotification('warning', '缺少前置条件', '请先完成服化道设计');
      return;
    }

    // v3.11.0：分镜编写依赖服化道（不再依赖故事分镜）
    const artStage = stages.find(s => s.id === 'art_design');
    if (artStage?.businessReview !== 'pass' || artStage?.complianceReview !== 'pass') {
      console.warn('[Seedance生成] 服化道未通过审核');
      showNotification('warning', '审核未通过', '服化道设计未通过审核，请修改后重新提交');
      return;
    }

    updateStageStatus('storyboard_writing', { status: 'running' });
    console.log('[Seedance生成] 状态已更新为running');

    try {
      console.log('[Seedance生成] 调用API...');
      const result = await StoryboardAPI.generateSeedancePrompts(projectId, episode, { force: forceRegenerate });
      console.log('[Seedance生成] API调用成功:', result);

      // 🔧 修复：检查返回的数据是否为空
      const promptsArray = Array.isArray(result.prompts) ? result.prompts : (result.prompts?.prompts_json || []);
      const hasData = promptsArray.length > 0;

      // 如果是历史记录但数据为空，提示用户并重置状态
      if (result.from_history && !hasData) {
        console.warn('[分镜编写] 历史记录为空，可能是数据异常');
        updateStageStatus('storyboard_writing', {
          status: 'error',
          errorMessage: '历史数据为空，请重新生成'
        });
        showNotification('warning', '数据异常', '历史记录为空，请点击"🔄 重新生成"');
        return;
      }

      // 检查是否是历史记录
      if (result.from_history && !forceRegenerate) {
        console.log('[分镜编写] 加载历史记录，不扣点数');
        showNotification('info', '分镜编写', '已加载历史记录（未扣点数）');
      } else {
        // 新生成或强制重新生成，消耗点数（固定20点）
        const points = 20;
        console.log(`[Seedance生成] 需要消耗点数: ${points} (固定费用)`);

        const consumed = await onConsumePoints(points, `Seedance 2.0 分镜编写 - ${episode}`);
        if (!consumed) {
          console.warn('[Seedance生成] 点数消耗失败');
          updateStageStatus('storyboard_writing', {
            status: 'error',
            errorMessage: '点数不足'
          });
          return;
        }
      }

      // 使用try-catch包裹状态更新，防止渲染错误
      try {
        console.log('[Seedance生成] 更新状态...');
        console.log('[Seedance生成] API返回数据:', result);

        // 🔧 修复：重新组装数据为正确的格式
        const promptsData: StoryboardAPI.SeedancePromptData = {
          id: result.prompts?.id || 0,
          project_id: projectId,
          episode: episode,
          prompts_json: Array.isArray(result.prompts) ? result.prompts : (result.prompts?.prompts_json || []),
          asset_mapping_json: result.prompts?.asset_mapping_json || {},
          total_beats: Array.isArray(result.prompts) ? result.prompts.length : (result.prompts?.total_beats || 0),
          total_duration_seconds: result.prompts?.total_duration_seconds || 0,
          character_count: result.prompts?.character_count || 0,
          scene_count: result.prompts?.scene_count || 0,
          business_review_status: result.review.business_review.result,
          compliance_review_status: result.review.compliance_review.result,
          created_at: result.prompts?.created_at || new Date().toISOString()
        };

        console.log('[Seedance生成] 组装后的数据:', promptsData);
        setSeedancePrompts(promptsData);
        updateStageStatus('storyboard_writing', {
          status: 'completed',
          businessReview: result.review.business_review.result,
          complianceReview: result.review.compliance_review.result
        });
        setReviewFeedback(result.review.combined_feedback);
        console.log('[Seedance生成] 状态更新完成');
      } catch (stateError: any) {
        console.error('[Seedance生成] 状态更新失败:', stateError);
        throw stateError; // 重新抛出让外层catch处理
      }

      console.log('✅ Seedance 提示词完成:', result);

      // 🔧 修复：生成完成后自动切换到分镜编写tab，让用户能立即看到结果
      setActiveTab('storyboard');
      console.log('[Seedance生成] 已自动切换到分镜编写tab');

      // 显示成功提示
      if (result.review.all_passed) {
        console.log('[Seedance生成] 全部审核通过，显示成功提示');
        showNotification('success', 'Seedance 提示词生成完成', result.from_history ? '已加载历史记录' : '全部审核通过！');
      } else {
        console.warn('[Seedance生成] 审核未全部通过');
        showNotification('warning', 'Seedance 提示词生成完成', `审核未通过:\n${result.review.combined_feedback}`);
      }
      console.log('[Seedance生成] 流程完成');
    } catch (error: any) {
      console.error('❌ Seedance 提示词生成失败:', error);
      updateStageStatus('storyboard_writing', {
        status: 'error',
        errorMessage: error.response?.data?.message || error.message || '未知错误'
      });
      showNotification('error', 'Seedance 提示词生成失败', error.response?.data?.message || error.message || '未知错误');
    }
  }, [projectId, directorAnalysis, characters, scenes, episode, stages, onConsumePoints, updateStageStatus, showNotification]);

  // ===== 调试：监控关键状态变化 =====
  useEffect(() => {
    console.log('[StoryboardV2 生命周期] 组件已挂载');
    return () => {
      console.log('[StoryboardV2 生命周期] 组件被卸载！');
    };
  }, []);

  useEffect(() => {
    console.log('[StoryboardV2 状态] activeTab:', activeTab, 'projectId:', projectId, 'isExpanded:', isExpanded);
  }, [activeTab, projectId, isExpanded]);

  useEffect(() => {
    if (seedancePrompts) {
      console.log('[StoryboardV2 数据] seedancePrompts 已更新:', seedancePrompts);
      console.log('[StoryboardV2 数据] prompts_json 类型:', typeof seedancePrompts.prompts_json, 'isArray:', Array.isArray(seedancePrompts.prompts_json));
      if (Array.isArray(seedancePrompts.prompts_json)) {
        console.log('[StoryboardV2 数据] prompts_json 长度:', seedancePrompts.prompts_json.length);
      }
    }
  }, [seedancePrompts]);

  // ===== 重新生成处理函数 =====
  const handleRegenerateStage = useCallback(async (stageId: StageInfo['id']) => {
    if (!window.confirm('确定要重新生成吗？这将删除旧数据并重新扣除点数。')) {
      return;
    }

    try {
      switch (stageId) {
        case 'director_analysis':
          await handleGenerateDirectorAnalysis(true); // force=true
          break;
        case 'art_design':
          await handleGenerateArtDesign(true);
          break;
        case 'storyboard_grid':
          await handleGenerateStoryboardGrid(true);
          break;
        case 'storyboard_writing':
          await handleGenerateSeedancePrompts(true);
          break;
      }
    } catch (error: any) {
      console.error('[重新生成] 失败:', error);
      showNotification('error', '重新生成失败', error.message);
    }
  }, [handleGenerateDirectorAnalysis, handleGenerateArtDesign, handleGenerateStoryboardGrid, handleGenerateSeedancePrompts, showNotification]);

  // ===== 渲染阶段指示器 =====
  const renderStageIndicator = (stage: StageInfo, index: number) => {
    const getStatusIcon = () => {
      switch (stage.status) {
        case 'completed':
          return <CheckCircle className="w-5 h-5 text-green-400" />;
        case 'running':
          return <Clock className="w-5 h-5 text-blue-400 animate-spin" />;
        case 'error':
          return <XCircle className="w-5 h-5 text-red-400" />;
        default:
          return <div className="w-5 h-5 rounded-full border-2 border-gray-600" />;
      }
    };

    const getReviewBadge = (reviewType: 'business' | 'compliance') => {
      const status = reviewType === 'business' ? stage.businessReview : stage.complianceReview;
      if (!status || stage.status !== 'completed') return null;

      const colors = {
        pass: 'bg-green-900/30 text-green-300 border border-green-700/50',
        fail: 'bg-red-900/30 text-red-300 border border-red-700/50',
        pending: 'bg-yellow-900/30 text-yellow-300 border border-yellow-700/50'
      };

      return (
        <span className={`text-xs px-2 py-0.5 rounded ${colors[status]}`}>
          {reviewType === 'business' ? '业务' : '合规'}: {status}
        </span>
      );
    };

    return (
      <div key={stage.id} className="flex items-start gap-3 mb-4">
        <div className="flex-shrink-0 mt-1">{getStatusIcon()}</div>
        <div className="flex-1">
          <div className="font-medium text-gray-100">{stage.label}</div>
          <div className="text-sm text-gray-400 mb-1">{stage.description}</div>
          {stage.status === 'completed' && (
            <div className="flex gap-2 mt-1">
              {getReviewBadge('business')}
              {getReviewBadge('compliance')}
            </div>
          )}
          {stage.status === 'completed' && (
            <button
              onClick={() => handleRegenerateStage(stage.id)}
              className="mt-2 text-sm text-orange-400 hover:text-orange-300 underline"
            >
              🔄 重新生成
            </button>
          )}
          {stage.status === 'error' && (
            <div className="text-sm text-red-400 mt-1">错误: {stage.errorMessage}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`
        fixed left-0 top-40 h-[calc(100vh-10rem)] bg-[#1a1a1a] shadow-xl border-r border-gray-800
        transition-all duration-300 ease-in-out z-30 flex flex-col
        ${isExpanded ? 'w-96' : 'w-12'}
      `}
    >
      {/* 折叠/展开按钮 */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="absolute -right-3 top-4 w-6 h-6 bg-gray-800 border border-gray-700 rounded-full
                   flex items-center justify-center hover:bg-gray-700 shadow-sm z-10"
        title={isExpanded ? '折叠' : '展开'}
      >
        {isExpanded ? (
          <ChevronLeft className="w-4 h-4 text-gray-300" />
        ) : (
          <ChevronRight className="w-4 h-4 text-gray-300" />
        )}
      </button>

      {isExpanded && (
        <>
          {/* 标题栏 */}
          <div className="flex-shrink-0 p-4 border-b border-gray-800">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                <h2 className="text-lg font-semibold text-gray-100">Seedance 2.0</h2>
              </div>
              <button
                onClick={() => setShowInspiration(!showInspiration)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  showInspiration
                    ? 'bg-purple-600 text-white'
                    : 'bg-gray-800 text-gray-400 hover:text-gray-200 hover:bg-gray-700'
                }`}
                title="灵感对话"
              >
                灵感
              </button>
            </div>
            <p className="text-sm text-gray-400">四阶段专业分镜生成（v3.11.0）</p>
          </div>

          {/* 滚动内容区 */}
          {showInspiration ? (
            <div className="flex-1 min-h-0">
              <InspirationChat onClose={() => setShowInspiration(false)} />
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Tab 导航栏 - 上下两排居中 */}
            <div className="flex flex-col gap-2">
              {/* 第一排：项目管理 */}
              <div className="flex gap-2 justify-center">
                {[
                  { key: 'projects', label: '项目' },
                  { key: 'new',      label: '新建项目' },
                ].map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => {
                      setActiveTab(tab.key as TabType);
                      if (tab.key === 'projects') {
                        setShowProjectList(true);
                        handleLoadProjectList();
                      }
                    }}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      activeTab === tab.key
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* 第二排：四阶段工作流（v3.11.0：分镜编写 在前，故事分镜 在后）*/}
              <div className="flex gap-2 justify-center">
                {[
                  { key: 'director', label: '导演分析' },
                  { key: 'art',      label: '服化道' },
                  { key: 'storyboard', label: '分镜编写' },
                  { key: 'storyboard_grid', label: '故事分镜' },
                ].map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => {
                      setActiveTab(tab.key as TabType);
                    }}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      activeTab === tab.key
                        ? 'bg-purple-600 text-white'
                        : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* ── 项目列表 ── */}
            {activeTab === 'projects' && (
              <div className="space-y-3 bg-gray-900/50 p-4 rounded-lg border border-gray-800">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-medium text-gray-100">我的项目</h3>
                  <button
                    onClick={handleLoadProjectList}
                    disabled={isLoadingProjects}
                    className="text-sm text-purple-400 hover:text-purple-300"
                  >
                    {isLoadingProjects ? '加载中...' : '刷新'}
                  </button>
                </div>

                {isLoadingProjects ? (
                  <div className="text-center py-8 text-gray-400">加载中...</div>
                ) : projectList.length === 0 ? (
                  <div className="text-center py-8 text-gray-400">
                    还没有项目，点击「新建项目」开始创建
                  </div>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {projectList.map((project) => (
                      <div
                        key={project.id}
                        onClick={async () => {
                          await handleLoadProject(project);
                          setActiveTab('director');
                        }}
                        className="p-3 bg-gray-800 rounded-lg border border-gray-700 cursor-pointer
                                 hover:border-purple-500 transition-colors"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-gray-100">{project.name}</div>
                            <div className="text-sm text-gray-400 mt-1">
                              {project.visual_style} · {
                                targetMediumOptions.find(opt => opt.value === project.target_medium)?.label
                              } · {project.total_episodes}集
                            </div>
                            <div className="text-xs text-gray-500 mt-1">
                              创建时间: {new Date(project.created_at).toLocaleString('zh-CN')}
                            </div>
                          </div>
                          <div className="ml-2 flex flex-col items-end gap-1 shrink-0">
                            <div className="text-xs px-2 py-1 bg-purple-900/50 text-purple-300 rounded">
                              ID: {project.id}
                            </div>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleClearGeneratedData(project.id, project.name);
                              }}
                              className="text-xs px-2 py-1 bg-orange-900/50 text-orange-400 rounded
                                       hover:bg-orange-800/70 hover:text-orange-300 transition-colors"
                              title="清空所有生成数据"
                            >
                              清空数据
                            </button>
                            <button
                              onClick={(e) => handleDeleteProject(project, e)}
                              className="text-xs px-2 py-1 bg-red-900/50 text-red-400 rounded
                                       hover:bg-red-800/70 hover:text-red-300 transition-colors"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ── 新建项目 ── */}
            {activeTab === 'new' && (
              <div className="space-y-3 bg-gray-900/50 p-4 rounded-lg border border-gray-800">
                <h3 className="font-medium text-gray-100 mb-3">项目配置</h3>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    项目名称
                  </label>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-gray-100
                             focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    placeholder="例如：测试剧本01"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    视觉风格
                  </label>
                  <select
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-gray-100
                             focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    {visualStyleOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    目标媒介
                  </label>
                  <select
                    value={targetMedium}
                    onChange={(e) => setTargetMedium(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-gray-100
                             focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    {targetMediumOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    集数标识
                  </label>
                  <input
                    type="text"
                    value={episode}
                    onChange={(e) => setEpisode(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-gray-100
                             focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    placeholder="例如：ep01"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-1">
                    剧本内容
                  </label>
                  <textarea
                    value={scriptText}
                    onChange={(e) => setScriptText(e.target.value)}
                    rows={6}
                    className="w-full px-3 py-2 bg-gray-800 border border-gray-700 rounded-md text-gray-100
                             focus:ring-2 focus:ring-purple-500 focus:border-transparent font-mono text-sm"
                    placeholder="输入剧本内容..."
                  />
                </div>

                <button
                  onClick={handleCreateProject}
                  className="w-full py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700
                           transition-colors font-medium"
                >
                  创建项目
                </button>
              </div>
            )}

            {/* 当前项目信息条（非项目/新建tab时始终显示） */}
            {projectId && currentProject && activeTab !== 'projects' && activeTab !== 'new' && (
              <div className="bg-gray-900/50 p-3 rounded-lg border border-gray-800 text-sm">
                <div className="flex items-center justify-between">
                  <div className="text-gray-300">
                    <span className="font-medium text-gray-100">{currentProject.name}</span>
                    <span className="ml-2 text-gray-500">· {episode}</span>
                  </div>
                  <button
                    onClick={() => { setProjectId(null); setCurrentProject(null); setActiveTab('projects'); handleLoadProjectList(); }}
                    className="text-xs text-purple-400 hover:text-purple-300"
                  >
                    ← 切换项目
                  </button>
                </div>
              </div>
            )}

            {/* ── 导演分析 tab ── */}
            {activeTab === 'director' && (
              <div className="space-y-3">
                {!projectId ? (
                  <div className="text-center py-8 text-gray-400 bg-gray-900/50 rounded-lg border border-gray-800">
                    请先在「项目」中选择一个项目
                  </div>
                ) : (
                  <>
                    {/* 数据管理面板 */}
                    {projectId && currentProject && (
                      <div className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-sm font-medium text-gray-300">数据管理</h3>
                            <p className="text-xs text-gray-500 mt-1">
                              清空所有阶段的生成数据，保留项目基本信息
                            </p>
                          </div>
                          <button
                            onClick={() => handleClearGeneratedData(projectId, currentProject.name)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm"
                          >
                            清空数据
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 阶段指示器 */}
                    <div className="space-y-2 bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <h3 className="font-medium text-gray-100 mb-2">阶段状态</h3>
                      {renderStageIndicator(stages[0], 0)}
                    </div>

                    {/* 审核反馈 */}
                    {reviewFeedback && (
                      <div className="bg-yellow-900/20 p-3 rounded-lg border border-yellow-700/50">
                        <h4 className="font-medium text-yellow-300 mb-2">审核反馈</h4>
                        <div className="text-sm text-yellow-200 whitespace-pre-line">{reviewFeedback}</div>
                      </div>
                    )}

                    <button
                      onClick={() => handleGenerateDirectorAnalysis()}
                      disabled={stages[0].status === 'running' || stages[0].status === 'completed'}
                      className="w-full py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700
                               transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {stages[0].status === 'running' ? '生成中...' : stages[0].status === 'completed' ? '已完成' : '开始导演分析'}
                    </button>

                    {directorAnalysis && directorAnalysis.script_breakdown_json && Array.isArray(directorAnalysis.script_breakdown_json) && (
                      <details className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                        <summary className="font-medium text-gray-100 cursor-pointer">
                          分析结果 ({directorAnalysis.script_breakdown_json.length} 个节拍)
                        </summary>
                        <pre className="mt-2 text-xs overflow-x-auto bg-gray-950 p-2 rounded text-gray-300">
                          {JSON.stringify(directorAnalysis, null, 2)}
                        </pre>
                      </details>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── 服化道设计 tab ── */}
            {activeTab === 'art' && (
              <div className="space-y-3">
                {!projectId ? (
                  <div className="text-center py-8 text-gray-400 bg-gray-900/50 rounded-lg border border-gray-800">
                    请先在「项目」中选择一个项目
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <h3 className="font-medium text-gray-100 mb-2">阶段状态</h3>
                      {renderStageIndicator(stages[1], 1)}
                    </div>

                    <button
                      onClick={() => handleGenerateArtDesign()}
                      disabled={stages[0].status !== 'completed' || stages[1].status === 'running' || stages[1].status === 'completed'}
                      className="w-full py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700
                               transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {stages[1].status === 'running' ? '生成中...' : stages[1].status === 'completed' ? '已完成' : stages[0].status !== 'completed' ? '需先完成导演分析' : '开始服化道设计'}
                    </button>

                    {characters.length > 0 && (
                      <details className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                        <summary className="font-medium text-gray-100 cursor-pointer">人物设定 ({characters.length} 个)</summary>
                        <div className="mt-2 space-y-2">
                          {characters.map((char) => (
                            <details key={char.id} className="text-sm border-l-2 border-purple-500 pl-2">
                              <summary className="font-medium text-gray-200 cursor-pointer">
                                {char.asset_ref_id} - {char.character_name}
                              </summary>
                              <div className="text-gray-300 text-xs mt-2 whitespace-pre-wrap">
                                {char.prompt_text || '(无内容)'}
                              </div>
                            </details>
                          ))}
                        </div>
                      </details>
                    )}

                    {scenes.length > 0 && (
                      <details className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                        <summary className="font-medium text-gray-100 cursor-pointer">场景设定 ({scenes.length} 个)</summary>
                        <div className="mt-2 space-y-2">
                          {scenes.map((scene) => (
                            <details key={scene.id} className="text-sm border-l-2 border-blue-500 pl-2">
                              <summary className="font-medium text-gray-200 cursor-pointer">
                                {scene.asset_ref_id} - {scene.scene_name}
                              </summary>
                              <div className="text-gray-300 text-xs mt-2 whitespace-pre-wrap">
                                {scene.prompt_text || '(无内容)'}
                              </div>
                            </details>
                          ))}
                        </div>
                      </details>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── 分镜编写 tab（v3.11.0：阶段三，依赖服化道）── */}
            {activeTab === 'storyboard' && (
              <div className="space-y-3">
                {!projectId ? (
                  <div className="text-center py-8 text-gray-400 bg-gray-900/50 rounded-lg border border-gray-800">
                    请先在「项目」中选择一个项目
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <h3 className="font-medium text-gray-100 mb-2">阶段状态</h3>
                      {renderStageIndicator(stages[2], 2)}
                    </div>

                    <button
                      onClick={() => handleGenerateSeedancePrompts()}
                      disabled={stages[1].status !== 'completed' || stages[2].status === 'running' || stages[2].status === 'completed'}
                      className="w-full py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700
                               transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {stages[2].status === 'running' ? '生成中...' : stages[2].status === 'completed' ? '已完成' : stages[1].status !== 'completed' ? '需先完成服化道' : '开始分镜编写'}
                    </button>

                    {seedancePrompts && seedancePrompts.prompts_json && Array.isArray(seedancePrompts.prompts_json) && seedancePrompts.prompts_json.length > 0 && (
                      <details className="bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                        <summary className="font-medium text-gray-100 cursor-pointer">
                          Seedance 提示词 ({seedancePrompts.prompts_json.length} 个节拍)
                        </summary>
                        <div className="mt-2 space-y-3 max-h-96 overflow-y-auto">
                          {seedancePrompts.prompts_json.map((beat, beatIdx) => {
                            try {
                              const totalSegments = beat.segments?.length || 0;
                              return (
                                <details key={beatIdx} className="bg-gray-800/50 p-2 rounded border border-gray-700">
                                  <summary className="font-medium text-gray-200 cursor-pointer">
                                    节拍 {beat.beatIndex || beatIdx + 1}
                                    <span className="text-gray-500 text-xs ml-2">
                                      ({totalSegments} 个片段)
                                    </span>
                                  </summary>
                                  <div className="mt-2 space-y-2 pl-2">
                                    {beat.segments && beat.segments.length > 0 ? (
                                      beat.segments.map((segment, segIdx) => (
                                        <div key={segIdx} className="border-l-2 border-green-500 pl-3 py-1">
                                          <div className="text-gray-400 text-xs font-medium mb-1">
                                            片段 {segment.segmentIndex || segIdx + 1}
                                          </div>
                                          <div className="text-gray-300 text-xs whitespace-pre-wrap">
                                            {segment.prompt || '(无内容)'}
                                          </div>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-gray-500 text-xs">无片段数据</div>
                                    )}
                                  </div>
                                </details>
                              );
                            } catch (renderError) {
                              console.error(`[渲染错误] 节拍 #${beatIdx} 渲染失败:`, renderError, beat);
                              return (
                                <div key={beatIdx} className="text-sm border-l-2 border-red-500 pl-2 text-red-400">
                                  节拍 #{beatIdx + 1} 渲染错误
                                </div>
                              );
                            }
                          })}
                        </div>
                      </details>
                    )}
                  </>
                )}
              </div>
            )}

            {/* ── 故事分镜 tab（v3.11.0：阶段四，按节拍每节拍一张）── */}
            {activeTab === 'storyboard_grid' && (
              <div className="space-y-3">
                {!projectId ? (
                  <div className="text-center py-8 text-gray-400 bg-gray-900/50 rounded-lg border border-gray-800">
                    请先在「项目」中选择一个项目
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 bg-gray-900/50 p-3 rounded-lg border border-gray-800">
                      <h3 className="font-medium text-gray-100 mb-2">阶段状态</h3>
                      {renderStageIndicator(stages[3], 3)}
                    </div>

                    {/* 旧版只读提示 */}
                    {isStoryboardLegacyReadonly && (
                      <div className="bg-amber-900/20 p-3 rounded-lg border border-amber-700/50 text-sm">
                        <div className="font-medium text-amber-200 mb-1">⚠️ 旧版数据（只读）</div>
                        <div className="text-amber-100/80 text-xs">
                          该集为 v3.7.x 旧版「整集一张 N 宫格」记录，按 v3.11.0 策略仅供查看，不允许重新生成。
                        </div>
                      </div>
                    )}

                    {!isStoryboardLegacyReadonly && (
                      <button
                        onClick={() => handleGenerateStoryboardGrid()}
                        disabled={stages[2].status !== 'completed' || stages[3].status === 'running' || stages[3].status === 'completed'}
                        className="w-full py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700
                                 transition-colors font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        {stages[3].status === 'running'
                          ? '生成中...'
                          : stages[3].status === 'completed'
                            ? '已完成'
                            : stages[2].status !== 'completed'
                              ? '需先完成分镜编写'
                              : `开始故事分镜（按节拍 ${seedancePrompts?.prompts_json?.length || 0} 张，${(seedancePrompts?.prompts_json?.length || 0) * 30} 点）`}
                      </button>
                    )}

                    {/* 故事分镜列表（按节拍展示，每节拍一张卡片）*/}
                    {storyboardGrids.length > 0 && (
                      <details className="bg-gray-900/50 p-3 rounded-lg border border-gray-800" open>
                        <summary className="font-medium text-gray-100 cursor-pointer">
                          故事分镜（共 {storyboardGrids.length} 张
                          {isStoryboardLegacyReadonly ? '，旧版整集' : '，按节拍'}）
                        </summary>
                        <div className="mt-3 space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                          {storyboardGrids.map((grid, idx) => (
                            <details
                              key={grid.id || idx}
                              className="bg-gray-800/50 p-2 rounded border border-gray-700"
                              open={idx === 0}
                            >
                              <summary className="font-medium text-gray-200 cursor-pointer flex items-center gap-2">
                                <span className="text-purple-300">
                                  {grid.is_per_beat
                                    ? `节拍 ${grid.beat_index ?? idx + 1}`
                                    : `整集分镜 #${idx + 1}`}
                                </span>
                                <span className="text-xs text-gray-400">
                                  {grid.grid_count} 格 · {grid.total_beats} 节拍
                                </span>
                              </summary>
                              <div className="mt-2 space-y-2 pl-2">
                                <div className="border-l-2 border-purple-500 pl-3 py-1 bg-gray-900/40 rounded">
                                  <div className="text-gray-300 text-xs whitespace-pre-wrap">
                                    {grid.grid_prompt_text || '(无内容)'}
                                  </div>
                                </div>
                                {grid.beats_mapping && grid.beats_mapping.length > 0 && (
                                  <details className="text-sm">
                                    <summary className="font-medium text-gray-300 cursor-pointer text-xs">
                                      节拍映射 ({grid.beats_mapping.length} 个)
                                    </summary>
                                    <div className="mt-2 space-y-1 pl-2">
                                      {grid.beats_mapping.map((b, i) => (
                                        <div key={i} className="text-xs text-gray-400 border-l border-gray-700 pl-2">
                                          <span className="text-green-400">{b.beat_id}</span> - {b.scene_name}
                                          {b.description && <div className="text-gray-500 mt-0.5">{b.description}</div>}
                                        </div>
                                      ))}
                                    </div>
                                  </details>
                                )}
                              </div>
                            </details>
                          ))}
                        </div>
                      </details>
                    )}
                  </>
                )}
              </div>
            )}
            </div>
          )}
        </>
      )}

      {/* 通知Toast（替代alert） */}
      {notification.visible && (
        <div
          className="fixed top-20 left-1/2 transform -translate-x-1/2 z-[10001] max-w-md w-full mx-4
                     animate-[slideDown_0.3s_ease-out]"
        >
          <div
            className={`
              rounded-lg shadow-2xl border-2 p-4 backdrop-blur-sm
              ${notification.type === 'success' ? 'bg-green-900/90 border-green-600' : ''}
              ${notification.type === 'error' ? 'bg-red-900/90 border-red-600' : ''}
              ${notification.type === 'warning' ? 'bg-yellow-900/90 border-yellow-600' : ''}
              ${notification.type === 'info' ? 'bg-blue-900/90 border-blue-600' : ''}
            `}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <h3 className={`
                  font-bold text-lg mb-1
                  ${notification.type === 'success' ? 'text-green-200' : ''}
                  ${notification.type === 'error' ? 'text-red-200' : ''}
                  ${notification.type === 'warning' ? 'text-yellow-200' : ''}
                  ${notification.type === 'info' ? 'text-blue-200' : ''}
                `}>
                  {notification.title}
                </h3>
                <p className={`
                  text-sm whitespace-pre-line
                  ${notification.type === 'success' ? 'text-green-100' : ''}
                  ${notification.type === 'error' ? 'text-red-100' : ''}
                  ${notification.type === 'warning' ? 'text-yellow-100' : ''}
                  ${notification.type === 'info' ? 'text-blue-100' : ''}
                `}>
                  {notification.message}
                </p>
              </div>
              <button
                onClick={hideNotification}
                className={`
                  ml-4 p-1 rounded hover:bg-white/10 transition-colors
                  ${notification.type === 'success' ? 'text-green-200' : ''}
                  ${notification.type === 'error' ? 'text-red-200' : ''}
                  ${notification.type === 'warning' ? 'text-yellow-200' : ''}
                  ${notification.type === 'info' ? 'text-blue-200' : ''}
                `}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoryboardChatWindowV2;
