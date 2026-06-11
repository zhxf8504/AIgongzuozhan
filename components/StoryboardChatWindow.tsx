/**
 * 分镜AI对话窗口
 * v3.3.0: 固定在画布左侧，支持折叠/展开，生成分镜提示词
 */

import React, { useState, useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import {
  StoryboardChatState,
  GenerationStep,
  BeatBreakdown,
  BeatBoardPrompt,
  SequenceBoardPrompt,
  MotionPromptResult
} from '../types/storyboard';
import {
  generateBeatBreakdown,
  generateBeatBoardPrompt,
  generateSequenceBoardPrompt,
  generateMotionPrompts
} from '../services/storyboardGenerationService';

interface StoryboardChatWindowProps {
  onConsumePoints: (amount: number, description?: string) => Promise<boolean>;
}

const StoryboardChatWindow: React.FC<StoryboardChatWindowProps> = ({
  onConsumePoints
}) => {
  // ===== 从 localStorage 恢复数据的辅助函数 =====
  const loadFromStorage = <T,>(key: string, defaultValue: T): T => {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : defaultValue;
    } catch (error) {
      console.error(`恢复 ${key} 失败:`, error);
      return defaultValue;
    }
  };

  // ===== 状态管理 =====
  const [isExpanded, setIsExpanded] = useState(true);

  // 输入状态（从 localStorage 恢复）
  const [scriptText, setScriptText] = useState(() => loadFromStorage('storyboard_scriptText', ''));
  const [visualStyle, setVisualStyle] = useState(() => loadFromStorage('storyboard_visualStyle', '国漫'));
  const [targetMedium, setTargetMedium] = useState(() => loadFromStorage('storyboard_targetMedium', '漫剧'));
  const [aspectRatio, setAspectRatio] = useState(() => loadFromStorage('storyboard_aspectRatio', '16:9'));

  // 生成步骤状态
  const [steps, setSteps] = useState<GenerationStep[]>([
    { name: 'beatBreakdown', label: '节拍拆解', status: 'idle', progress: 0 },
    { name: 'beatBoard', label: '九宫格提示词', status: 'idle', progress: 0 },
    { name: 'sequenceBoard', label: '四宫格提示词', status: 'idle', progress: 0 },
    { name: 'motionPrompts', label: '动态提示词', status: 'idle', progress: 0 }
  ]);

  // 输出数据状态（从 localStorage 恢复）
  const [beatBreakdown, setBeatBreakdown] = useState<BeatBreakdown | null>(() =>
    loadFromStorage<BeatBreakdown | null>('storyboard_beatBreakdown', null)
  );
  const [beatBoardPrompt, setBeatBoardPrompt] = useState<BeatBoardPrompt | null>(() =>
    loadFromStorage<BeatBoardPrompt | null>('storyboard_beatBoardPrompt', null)
  );
  const [sequenceBoardPrompt, setSequenceBoardPrompt] = useState<SequenceBoardPrompt | null>(() =>
    loadFromStorage<SequenceBoardPrompt | null>('storyboard_sequenceBoardPrompt', null)
  );
  const [motionPromptResult, setMotionPromptResult] = useState<MotionPromptResult | null>(() =>
    loadFromStorage<MotionPromptResult | null>('storyboard_motionPromptResult', null)
  );

  // 选择哪些九宫格需要生成四宫格
  const [selectedSequenceGrids, setSelectedSequenceGrids] = useState<number[]>([]);
  const [isSequenceConfirmed, setIsSequenceConfirmed] = useState(false);

  // v3.5.0: 暂停/重启功能
  const [isPaused, setIsPaused] = useState(false);
  const abortControllerRef = React.useRef<AbortController | null>(null);


  // 当前激活的标签页
  const [activeTab, setActiveTab] = useState<'beatBoard' | 'sequenceBoard' | 'motionPrompts'>('beatBoard');

  const toggleSequenceGrid = useCallback((gridIndex: number) => {
    setSelectedSequenceGrids(prev =>
      prev.includes(gridIndex)
        ? prev.filter(item => item !== gridIndex)
        : [...prev, gridIndex].sort((a, b) => a - b)
    );
  }, []);

  const handleSelectAllSequenceGrids = useCallback(() => {
    if (!beatBoardPrompt) {
      return;
    }
    setSelectedSequenceGrids(beatBoardPrompt.scenes.map(scene => scene.gridIndex));
  }, [beatBoardPrompt]);

  const handleClearSequenceSelection = useCallback(() => {
    setSelectedSequenceGrids([]);
  }, []);


  // ===== 更新步骤状态的辅助函数 =====
  const updateStepStatus = useCallback((
    stepName: 'beatBreakdown' | 'beatBoard' | 'sequenceBoard' | 'motionPrompts',
    status: 'idle' | 'loading' | 'completed' | 'failed',
    progress: number = 0,
    error?: string
  ) => {
    setSteps(prev => prev.map(step =>
      step.name === stepName
        ? { ...step, status, progress, error }
        : step
    ));
  }, []);

  // ===== 自动保存到 localStorage =====
  // 保存输入状态
  useEffect(() => {
    try {
      localStorage.setItem('storyboard_scriptText', JSON.stringify(scriptText));
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        console.warn('⚠️ localStorage 配额超出，清理旧数据...');
        // 清理大数据项为剧本文本腾出空间
        ['storyboard_sequenceBoardPrompt', 'storyboard_motionPromptResult', 'storyboard_beatBoardPrompt'].forEach(key => {
          try {
            localStorage.removeItem(key);
            console.log(`🗑️ 已清理: ${key}`);
          } catch (e) {}
        });
        // 重试保存
        try {
          localStorage.setItem('storyboard_scriptText', JSON.stringify(scriptText));
        } catch (retryError) {
          console.log('ℹ️ scriptText 未缓存（配额不足）');
        }
      } else {
        console.error('保存 scriptText 失败:', error);
      }
    }
  }, [scriptText]);

  useEffect(() => {
    try {
      localStorage.setItem('storyboard_visualStyle', JSON.stringify(visualStyle));
    } catch (error) {
      console.error('保存 visualStyle 失败:', error);
    }
  }, [visualStyle]);

  useEffect(() => {
    try {
      localStorage.setItem('storyboard_targetMedium', JSON.stringify(targetMedium));
    } catch (error) {
      console.error('保存 targetMedium 失败:', error);
    }
  }, [targetMedium]);

  useEffect(() => {
    try {
      localStorage.setItem('storyboard_aspectRatio', JSON.stringify(aspectRatio));
    } catch (error) {
      console.error('保存 aspectRatio 失败:', error);
    }
  }, [aspectRatio]);

  // 保存输出数据状态
  useEffect(() => {
    try {
      localStorage.setItem('storyboard_beatBreakdown', JSON.stringify(beatBreakdown));
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        console.warn('⚠️ localStorage 配额超出，清理旧数据...');
        // 清理较大的数据项
        ['storyboard_sequenceBoardPrompt', 'storyboard_motionPromptResult'].forEach(key => {
          try {
            localStorage.removeItem(key);
            console.log(`🗑️ 已清理: ${key}`);
          } catch (e) {}
        });
        console.log('ℹ️ beatBreakdown 未缓存（配额不足）');
      } else {
        console.error('保存 beatBreakdown 失败:', error);
      }
    }
  }, [beatBreakdown]);

  useEffect(() => {
    try {
      localStorage.setItem('storyboard_beatBoardPrompt', JSON.stringify(beatBoardPrompt));
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        console.warn('⚠️ localStorage 配额超出，清理旧数据...');
        // 清理更大的数据项
        ['storyboard_sequenceBoardPrompt', 'storyboard_motionPromptResult'].forEach(key => {
          try {
            localStorage.removeItem(key);
            console.log(`🗑️ 已清理: ${key}`);
          } catch (e) {}
        });
        // 如果仍然超出，尝试重新保存（自动触发进一步清理）
        try {
          localStorage.setItem('storyboard_beatBoardPrompt', JSON.stringify(beatBoardPrompt));
        } catch (retryError) {
          console.log('ℹ️ beatBoardPrompt 未缓存（配额不足），但不影响功能');
        }
      } else {
        console.error('保存 beatBoardPrompt 失败:', error);
      }
    }
  }, [beatBoardPrompt]);

  useEffect(() => {
    try {
      localStorage.setItem('storyboard_sequenceBoardPrompt', JSON.stringify(sequenceBoardPrompt));
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        console.warn('⚠️ localStorage 配额超出，清理旧数据...');
        // 清理历史缓存
        ['storyboard_beatBoardPrompt', 'storyboard_beatBreakdown', 'storyboard_motionPromptResult'].forEach(key => {
          localStorage.removeItem(key);
        });
        console.log('ℹ️ sequenceBoardPrompt 未缓存（数据过大）');
      } else {
        console.error('保存 sequenceBoardPrompt 失败:', error);
      }
    }
  }, [sequenceBoardPrompt]);

  // v3.6.0 智能存储：自动清理旧数据避免配额超出
  useEffect(() => {
    if (!motionPromptResult) return;

    try {
      localStorage.setItem('storyboard_motionPromptResult', JSON.stringify(motionPromptResult));
    } catch (error: any) {
      if (error.name === 'QuotaExceededError') {
        console.warn('⚠️ localStorage 配额超出，正在清理旧数据...');

        // 清理策略：按数据大小从大到小清理
        const keysToClean = [
          'storyboard_sequenceBoardPrompt',  // 四宫格提示词（最大）
          'storyboard_beatBoardPrompt',      // 九宫格提示词
          'storyboard_beatBreakdown',        // 节拍拆解
          'storyboard_scriptText'            // 剧本文本
        ];

        // 清理旧数据
        keysToClean.forEach(key => {
          try {
            localStorage.removeItem(key);
            console.log(`🗑️ 已清理: ${key}`);
          } catch (e) {
            // 忽略清理错误
          }
        });

        // 重试存储（不存储，避免再次超出配额）
        // 动态提示词不是必须缓存的数据，失败后不影响功能
        console.log('ℹ️ motionPromptResult 未缓存（数据过大），但不影响功能使用');
      } else {
        console.error('保存 motionPromptResult 失败:', error);
      }
    }
  }, [motionPromptResult]);

  // ===== v3.5.0: 暂停/重启功能 =====

  // 暂停生成
  const handlePause = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsPaused(true);

      // 将当前loading步骤标记为idle
      setSteps(prev => prev.map(step =>
        step.status === 'loading' ? { ...step, status: 'idle', progress: 0 } : step
      ));

      console.log('⏸ 用户手动暂停生成');
    }
  }, []);

  // 获取下一个需要执行的步骤
  const getNextStepToRun = useCallback((): 'beatBreakdown' | 'beatBoard' | 'sequenceBoard' | 'motionPrompts' | null => {
    // 如果步骤1未完成或失败，从步骤1开始
    if (!beatBreakdown || steps[0].status === 'failed') {
      return 'beatBreakdown';
    }

    // 如果步骤2未完成或失败，从步骤2开始
    if (!beatBoardPrompt || steps[1].status === 'failed') {
      return 'beatBoard';
    }

    // 如果步骤3未完成或失败，从步骤3开始
    if (!sequenceBoardPrompt || steps[2].status === 'failed') {
      return 'sequenceBoard';
    }

    // 如果步骤4未完成或失败，从步骤4开始
    if (!motionPromptResult || steps[3].status === 'failed') {
      return 'motionPrompts';
    }

    return null; // 全部完成
  }, [beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, motionPromptResult, steps]);

  // 从断点重试
  const handleRetryFromBreakpoint = useCallback(async () => {
    const nextStep = getNextStepToRun();

    if (!nextStep) {
      alert('所有步骤已完成');
      return;
    }

    console.log(`🔄 从断点重试，下一步: ${nextStep}`);
    setIsPaused(false);

    try {
      if (nextStep === 'beatBreakdown') {
        // 从步骤1开始（完全重新生成）
        console.log('从步骤1（节拍拆解）开始重新生成');
        await handleGenerate();
      } else if (nextStep === 'beatBoard') {
        // 从步骤2开始（复用步骤1结果）
        console.log('从步骤2（九宫格）继续，复用步骤1结果');
        updateStepStatus('beatBoard', 'loading', 10);

        const beatBoard = await generateBeatBoardPrompt(beatBreakdown!, scriptText);

        setBeatBoardPrompt(beatBoard);
        updateStepStatus('beatBoard', 'completed', 100);
        console.log('✅ 步骤2（九宫格）完成');
      } else if (nextStep === 'sequenceBoard') {
        // 从步骤3开始（复用步骤1+2结果）
        console.log('从步骤3（四宫格）继续，复用步骤1+2结果');

        if (!isSequenceConfirmed || selectedSequenceGrids.length === 0) {
          alert('请先选择并确认要生成四宫格的格子');
          return;
        }

        updateStepStatus('sequenceBoard', 'loading', 0);
        const sequenceBoard = await generateSequenceBoardPrompt(
          beatBoardPrompt!,
          scriptText,
          selectedSequenceGrids
        );
        setSequenceBoardPrompt(sequenceBoard);
        updateStepStatus('sequenceBoard', 'completed', 100);

        // 自动继续步骤4
        updateStepStatus('motionPrompts', 'loading', 0);
        const motionPrompts = await generateMotionPrompts(beatBoardPrompt!, sequenceBoard, scriptText);
        setMotionPromptResult(motionPrompts);
        updateStepStatus('motionPrompts', 'completed', 100);
        console.log('✅ 步骤3+4完成');
      } else if (nextStep === 'motionPrompts') {
        // 从步骤4开始（复用步骤1+2+3结果）
        console.log('从步骤4（动态提示词）继续，复用步骤1+2+3结果');
        updateStepStatus('motionPrompts', 'loading', 0);
        const motionPrompts = await generateMotionPrompts(
          beatBoardPrompt!,
          sequenceBoardPrompt!,
          scriptText
        );
        setMotionPromptResult(motionPrompts);
        updateStepStatus('motionPrompts', 'completed', 100);
        console.log('✅ 步骤4（动态提示词）完成');
      }
    } catch (error: any) {
      console.error(`❌ 重试步骤 ${nextStep} 失败:`, error);
      updateStepStatus(nextStep, 'failed', 0, error.message);
      alert(`重试失败：${error.message}\n\n已保留成功步骤的结果，可再次点击"从断点重试"`);
    }
  }, [getNextStepToRun, beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, scriptText, selectedSequenceGrids, isSequenceConfirmed, updateStepStatus]);

  // 单步重试
  const handleRetrySingleStep = useCallback(async (
    stepName: 'beatBreakdown' | 'beatBoard' | 'sequenceBoard' | 'motionPrompts'
  ) => {
    console.log(`🔄 单步重试: ${stepName}`);
    setIsPaused(false);

    try {
      if (stepName === 'beatBreakdown') {
        // 重试步骤1
        updateStepStatus('beatBreakdown', 'loading', 10);
        const breakdown = await generateBeatBreakdown(
          scriptText,
          visualStyle,
          targetMedium,
          aspectRatio
        );
        setBeatBreakdown(breakdown);
        updateStepStatus('beatBreakdown', 'completed', 100);
        console.log('✅ 步骤1重试成功');
      } else if (stepName === 'beatBoard') {
        // 重试步骤2
        if (!beatBreakdown) {
          alert('缺少步骤1数据，请先完成步骤1');
          return;
        }
        updateStepStatus('beatBoard', 'loading', 10);
        const beatBoard = await generateBeatBoardPrompt(beatBreakdown, scriptText);
        setBeatBoardPrompt(beatBoard);
        updateStepStatus('beatBoard', 'completed', 100);
        console.log('✅ 步骤2重试成功');
      } else if (stepName === 'sequenceBoard') {
        // 重试步骤3
        if (!beatBoardPrompt) {
          alert('缺少步骤2数据，请先完成步骤2');
          return;
        }
        if (!isSequenceConfirmed || selectedSequenceGrids.length === 0) {
          alert('请先选择并确认要生成四宫格的格子');
          return;
        }
        updateStepStatus('sequenceBoard', 'loading', 0);
        const sequenceBoard = await generateSequenceBoardPrompt(
          beatBoardPrompt,
          scriptText,
          selectedSequenceGrids
        );
        setSequenceBoardPrompt(sequenceBoard);
        updateStepStatus('sequenceBoard', 'completed', 100);
        console.log('✅ 步骤3重试成功');
      } else if (stepName === 'motionPrompts') {
        // 重试步骤4
        if (!beatBoardPrompt || !sequenceBoardPrompt) {
          alert('缺少步骤2或步骤3数据，请先完成前面的步骤');
          return;
        }
        updateStepStatus('motionPrompts', 'loading', 0);
        const motionPrompts = await generateMotionPrompts(
          beatBoardPrompt,
          sequenceBoardPrompt,
          scriptText
        );
        setMotionPromptResult(motionPrompts);
        updateStepStatus('motionPrompts', 'completed', 100);
        console.log('✅ 步骤4重试成功');
      }
    } catch (error: any) {
      console.error(`❌ 单步重试 ${stepName} 失败:`, error);
      updateStepStatus(stepName, 'failed', 0, error.message);
      alert(`重试失败：${error.message}`);
    }
  }, [scriptText, visualStyle, targetMedium, aspectRatio, beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, selectedSequenceGrids, isSequenceConfirmed, updateStepStatus]);

  // ===== 主生成流程 =====
  const handleGenerate = useCallback(async () => {
    if (!scriptText.trim()) {
      alert('请输入剧本内容');
      return;
    }

    try {
      // v3.5.0: 创建AbortController
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsPaused(false);

      setSequenceBoardPrompt(null);
      setMotionPromptResult(null);
      setIsSequenceConfirmed(false);
      setSelectedSequenceGrids([]);

      // 第一步：生成节拍拆解
      updateStepStatus('beatBreakdown', 'loading', 10);

      // v3.5.0: 检查是否被中断
      if (controller.signal.aborted) {
        console.log('⏸ 步骤1被中断');
        return;
      }

      const breakdown = await generateBeatBreakdown(
        scriptText,
        visualStyle,
        targetMedium,
        aspectRatio
      );

      setBeatBreakdown(breakdown);
      updateStepStatus('beatBreakdown', 'completed', 100);

      // 第二步：生成Beat Board九宫格
      updateStepStatus('beatBoard', 'loading', 10);

      // v3.5.0: 检查是否被中断
      if (controller.signal.aborted) {
        console.log('⏸ 步骤2被中断');
        return;
      }

      const beatBoard = await generateBeatBoardPrompt(breakdown, scriptText);

      setBeatBoardPrompt(beatBoard);
      updateStepStatus('beatBoard', 'completed', 100);

      console.log('✅ 九宫格提示词生成完成，等待用户确认');

      // v3.5.0: 完成后清除AbortController引用
      abortControllerRef.current = null;
    } catch (error: any) {
      console.error('❌ 生成失败:', error);

      // v3.5.0: 区分abort错误和其他错误
      if (error.name === 'AbortError') {
        console.log('⏸ 生成已被用户中断');
        return;
      }

      // 找到当前正在执行的步骤并标记为失败
      const currentStep = steps.find(s => s.status === 'loading');
      if (currentStep) {
        updateStepStatus(currentStep.name, 'failed', 0, error.message);
      }

      alert(`生成失败：${error.message}\n\n已保留成功步骤的结果，点击"从断点重试"可继续生成`);

      // v3.5.0: 清除AbortController引用
      abortControllerRef.current = null;
    }
  }, [scriptText, visualStyle, targetMedium, aspectRatio, steps, updateStepStatus]);

  const handleGenerateSequenceBoard = useCallback(async () => {
    if (!beatBoardPrompt) {
      alert('请先生成九宫格提示词');
      return;
    }

    if (!isSequenceConfirmed) {
      alert('请先确认要生成四宫格的格子');
      return;
    }

    try {
      // v3.5.0: 创建AbortController
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsPaused(false);

      // 第三步：生成四宫格
      updateStepStatus('sequenceBoard', 'loading', 0);

      // v3.5.0: 检查是否被中断
      if (controller.signal.aborted) {
        console.log('⏸ 步骤3被中断');
        return;
      }

      const sequenceBoard = await generateSequenceBoardPrompt(
        beatBoardPrompt,
        scriptText,
        selectedSequenceGrids
      );

      setSequenceBoardPrompt(sequenceBoard);
      updateStepStatus('sequenceBoard', 'completed', 100);

      // 第四步：生成动态提示词
      updateStepStatus('motionPrompts', 'loading', 0);

      // v3.5.0: 检查是否被中断
      if (controller.signal.aborted) {
        console.log('⏸ 步骤4被中断');
        return;
      }

      const motionPrompts = await generateMotionPrompts(beatBoardPrompt, sequenceBoard, scriptText);
      setMotionPromptResult(motionPrompts);
      updateStepStatus('motionPrompts', 'completed', 100);

      // v3.5.0: 完成后清除AbortController引用
      abortControllerRef.current = null;
    } catch (error: any) {
      console.error('❌ 生成失败:', error);

      // v3.5.0: 区分abort错误和其他错误
      if (error.name === 'AbortError') {
        console.log('⏸ 生成已被用户中断');
        return;
      }

      // 找到当前正在执行的步骤并标记为失败
      const currentStep = steps.find(s => s.status === 'loading');
      if (currentStep) {
        updateStepStatus(currentStep.name, 'failed', 0, error.message);
      } else {
        // 如果没有loading步骤，可能是sequenceBoard或motionPrompts失败
        updateStepStatus('sequenceBoard', 'failed', 0, error.message);
      }

      alert(`生成失败：${error.message}\n\n已保留成功步骤的结果，点击"从断点重试"可继续生成`);

      // v3.5.0: 清除AbortController引用
      abortControllerRef.current = null;
    }
  }, [beatBoardPrompt, scriptText, selectedSequenceGrids, isSequenceConfirmed, steps, updateStepStatus]);


  return (
    <div
      className={`fixed left-0 top-40 h-[calc(100vh-10rem)] bg-[#1a1a1a] border-r border-gray-800 shadow-2xl z-50 transition-all duration-300 ${
        isExpanded ? 'w-[400px]' : 'w-[100px]'
      }`}
    >
      {/* 折叠/展开按钮 */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-12 bg-[#1a1a1a] border border-gray-800 rounded-r-lg flex items-center justify-center hover:bg-gray-800 transition-colors z-10"
        title={isExpanded ? '折叠' : '展开'}
      >
        {isExpanded ? <ChevronLeft size={16} className="text-gray-400" /> : <ChevronRight size={16} className="text-gray-400" />}
      </button>

      {/* 折叠状态：只显示竖向标签 */}
      {!isExpanded && (
        <div className="h-full flex flex-col items-center justify-center">
          <div className="writing-mode-vertical text-sm font-bold text-gray-400 tracking-widest">
            AI分镜生成
          </div>
          <Sparkles size={24} className="text-purple-500 mt-4" />
        </div>
      )}

      {/* 展开状态：完整界面 */}
      {isExpanded && (
        <div className="h-full flex flex-col">
          {/* 标题栏 */}
          <div className="h-16 bg-gradient-to-r from-purple-900/30 to-blue-900/30 border-b border-gray-800 flex items-center justify-between px-4">
            <div className="flex items-center gap-2">
              <Sparkles size={20} className="text-purple-400" />
              <h2 className="text-lg font-bold text-white">AI分镜生成</h2>
            </div>
          </div>

          {/* 内容区域 */}
          <div className="flex-1 overflow-hidden flex flex-col">
            {/* 剧本输入区域 */}
            <div className="p-4 border-b border-gray-800">
              <label className="block text-sm font-bold text-gray-300 mb-2">
                剧本内容
              </label>
              <textarea
                className="w-full h-32 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white resize-none focus:outline-none focus:ring-2 focus:ring-purple-500"
                placeholder="请输入剧本或梗概..."
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
              />

              {/* 基本信息选择 */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">视觉风格</label>
                  <select
                    className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    value={visualStyle}
                    onChange={(e) => setVisualStyle(e.target.value)}
                  >
                    <option value="国漫">国漫</option>
                    <option value="日漫">日漫</option>
                    <option value="韩漫">韩漫</option>
                    <option value="3D CG">3D CG</option>
                    <option value="真人写实">真人写实</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">目标媒介</label>
                  <select
                    className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    value={targetMedium}
                    onChange={(e) => setTargetMedium(e.target.value)}
                  >
                    <option value="漫剧">漫剧</option>
                    <option value="短剧">短剧</option>
                    <option value="电影">电影</option>
                    <option value="MV">MV</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 mb-1">画幅比例</label>
                  <select
                    className="w-full bg-gray-900 border border-gray-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-purple-500"
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value)}
                  >
                    <option value="16:9">16:9 横屏</option>
                    <option value="9:16">9:16 竖屏</option>
                  </select>
                </div>
              </div>

              {/* 生成按钮 */}
              <div className="flex gap-2 mt-3">
                <button
                  onClick={handleGenerate}
                  disabled={steps.some(s => s.status === 'loading')}
                  className="flex-1 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 disabled:from-gray-700 disabled:to-gray-700 text-white text-sm font-bold py-2 rounded-lg transition-all disabled:cursor-not-allowed"
                >
                  {steps.some(s => s.status === 'loading') ? '生成中...' : '读取并生成（九宫格）'}
                </button>

                {/* v3.5.0: 暂停按钮（生成中显示） */}
                {steps.some(s => s.status === 'loading') && (
                  <button
                    onClick={handlePause}
                    className="px-4 bg-yellow-600 hover:bg-yellow-500 text-white text-sm font-bold py-2 rounded-lg transition-all"
                    title="暂停生成"
                  >
                    ⏸ 暂停
                  </button>
                )}
              </div>

            </div>

            {/* 生成进度和输出区域 */}
            <div className="flex-1 overflow-y-auto p-4">
              {/* 生成进度 */}
              {steps.some(s => s.status !== 'idle') && (
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-gray-300 mb-3">生成进度</h3>
                  <div className="space-y-2">
                    {steps.map((step, index) => (
                      <div key={step.name} className="flex items-center gap-2">
                        {/* 步骤序号 */}
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          step.status === 'completed' ? 'bg-green-600 text-white' :
                          step.status === 'loading' ? 'bg-blue-600 text-white animate-pulse' :
                          step.status === 'failed' ? 'bg-red-600 text-white' :
                          'bg-gray-700 text-gray-400'
                        }`}>
                          {index + 1}
                        </div>

                        {/* 步骤名称和状态 */}
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className={`text-xs font-medium ${
                              step.status === 'completed' ? 'text-green-400' :
                              step.status === 'loading' ? 'text-blue-400' :
                              step.status === 'failed' ? 'text-red-400' :
                              'text-gray-500'
                            }`}>
                              {step.label}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-gray-500">
                                {step.status === 'completed' && '✓ 完成'}
                                {step.status === 'loading' && '生成中...'}
                                {step.status === 'failed' && '✗ 失败'}
                              </span>

                              {/* v3.5.0: 单步重试按钮 */}
                              {step.status === 'failed' && (
                                <button
                                  onClick={() => handleRetrySingleStep(step.name)}
                                  className="text-xs text-blue-400 hover:text-blue-300 transition-colors"
                                  title="重试此步骤"
                                >
                                  🔄 重试
                                </button>
                              )}
                            </div>
                          </div>

                          {/* 进度条 */}
                          {step.status === 'loading' && (
                            <div className="mt-1 h-1 bg-gray-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-500 transition-all duration-300"
                                style={{ width: `${step.progress}%` }}
                              />
                            </div>
                          )}

                          {/* 错误信息 */}
                          {step.status === 'failed' && step.error && (
                            <div className="mt-1 text-xs text-red-400">
                              {step.error}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* v3.5.0: 从断点重试按钮（失败后显示） */}
                  {steps.some(s => s.status === 'failed') && (
                    <div className="mt-3 p-3 bg-red-900/20 border border-red-700 rounded-lg">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-red-400">
                          生成失败，已保留成功步骤的结果
                        </span>
                        <button
                          onClick={handleRetryFromBreakpoint}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-all"
                        >
                          🔄 从断点重试
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 提示词输出区域 */}
              {(beatBoardPrompt || sequenceBoardPrompt || motionPromptResult) && (
                <div>
                  <h3 className="text-sm font-bold text-gray-300 mb-3">生成结果</h3>

                  {/* 标签页切换 */}
                  <div className="flex gap-2 mb-3">
                    <button
                      onClick={() => setActiveTab('beatBoard')}
                      className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg transition-all ${
                        activeTab === 'beatBoard'
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                      }`}
                    >
                      九宫格
                    </button>
                     <button
                       onClick={() => setActiveTab('sequenceBoard')}
                       disabled={!sequenceBoardPrompt}
                       className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg transition-all ${
                         activeTab === 'sequenceBoard'
                           ? 'bg-purple-600 text-white'
                           : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                       } ${!sequenceBoardPrompt ? 'opacity-50 cursor-not-allowed' : ''}`}
                     >
                       四宫格
                     </button>

                     <button
                       onClick={() => setActiveTab('motionPrompts')}
                       disabled={!motionPromptResult}
                       className={`flex-1 px-3 py-2 text-xs font-bold rounded-lg transition-all ${
                         activeTab === 'motionPrompts'
                           ? 'bg-purple-600 text-white'
                           : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                       } ${!motionPromptResult ? 'opacity-50 cursor-not-allowed' : ''}`}
                     >
                       动态提示词
                     </button>

                  </div>

                  {/* 九宫格提示词内容 */}
                  {activeTab === 'beatBoard' && beatBoardPrompt && (
                    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-gray-300">
                          包含 {beatBoardPrompt.scenes.length} 个场景
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(beatBoardPrompt.fullText);
                              alert('已复制到剪贴板');
                            }}
                            className="px-2 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-all"
                          >
                            复制全部
                          </button>
                          <button
                            onClick={() => {
                              const blob = new Blob([beatBoardPrompt.fullText], { type: 'text/markdown' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `beat-board-prompt-${Date.now()}.md`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-2 py-1 bg-green-600 hover:bg-green-500 text-white text-xs rounded transition-all"
                          >
                            导出
                          </button>
                        </div>
                      </div>

                      <div className="mb-3 rounded-lg border border-gray-800 bg-[#151515] p-3">
                        <div className="text-xs font-bold text-gray-300 mb-2">选择需要生成四宫格的格子</div>
                        <div className="grid grid-cols-3 gap-2">
                          {beatBoardPrompt.scenes.map(scene => {
                            const checked = selectedSequenceGrids.includes(scene.gridIndex);
                            return (
                              <button
                                key={scene.gridIndex}
                                type="button"
                                onClick={() => toggleSequenceGrid(scene.gridIndex)}
                                className={`rounded border px-2 py-2 text-xs font-semibold transition-all ${checked ? 'border-purple-500 bg-purple-600/20 text-purple-200' : 'border-gray-700 bg-gray-800 text-gray-400 hover:bg-gray-700'}`}
                              >
                                格{scene.gridIndex}
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <div className="text-xs text-gray-400">
                            已选 {selectedSequenceGrids.length} 个
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={handleSelectAllSequenceGrids}
                              className="px-2 py-1 text-xs rounded bg-gray-800 text-gray-300 hover:bg-gray-700"
                            >
                              全选
                            </button>
                            <button
                              type="button"
                              onClick={handleClearSequenceSelection}
                              className="px-2 py-1 text-xs rounded bg-gray-800 text-gray-300 hover:bg-gray-700"
                            >
                              清空
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={selectedSequenceGrids.length === 0}
                          onClick={() => setIsSequenceConfirmed(true)}
                          className="mt-3 w-full rounded bg-purple-600 py-2 text-xs font-bold text-white transition-all disabled:cursor-not-allowed disabled:bg-gray-700"
                        >
                          {isSequenceConfirmed ? '已确认，可生成四宫格' : '确认生成四宫格'}
                        </button>
                        <button
                          type="button"
                          disabled={!isSequenceConfirmed || steps.some(step => step.status === 'loading')}
                          onClick={handleGenerateSequenceBoard}
                          className="mt-2 w-full rounded bg-blue-600 py-2 text-xs font-bold text-white transition-all disabled:cursor-not-allowed disabled:bg-gray-700"
                        >
                          生成四宫格提示词
                        </button>
                      </div>

                      <div className="max-h-96 overflow-y-auto">
                        <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono">
                          {beatBoardPrompt.fullText}
                        </pre>
                      </div>
                    </div>

                  )}

                  {/* 四宫格提示词内容 */}
                  {activeTab === 'sequenceBoard' && sequenceBoardPrompt && (
                    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-gray-300">
                          包含 {sequenceBoardPrompt.groups.length} 组（共 {sequenceBoardPrompt.groups.length * 4} 个场景）
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(sequenceBoardPrompt.fullText);
                              alert('已复制到剪贴板');
                            }}
                            className="px-2 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-all"
                          >
                            复制全部
                          </button>
                          <button
                            onClick={() => {
                              const blob = new Blob([sequenceBoardPrompt.fullText], { type: 'text/markdown' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `sequence-board-prompt-${Date.now()}.md`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-2 py-1 bg-green-600 hover:bg-green-500 text-white text-xs rounded transition-all"
                          >
                            导出
                          </button>
                        </div>
                      </div>
                      <div className="max-h-96 overflow-y-auto">
                        <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono">
                          {sequenceBoardPrompt.fullText}
                        </pre>
                      </div>
                    </div>
                  )}

                  {/* 动态提示词内容 */}
                  {activeTab === 'motionPrompts' && motionPromptResult && (
                    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-gray-300">
                          包含 {motionPromptResult.prompts.length} 个动态提示词
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(motionPromptResult.fullText);
                              alert('已复制到剪贴板');
                            }}
                            className="px-2 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded transition-all"
                          >
                            复制全部
                          </button>
                          <button
                            onClick={() => {
                              const blob = new Blob([motionPromptResult.fullText], { type: 'text/markdown' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `motion-prompts-${Date.now()}.md`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-2 py-1 bg-green-600 hover:bg-green-500 text-white text-xs rounded transition-all"
                          >
                            导出
                          </button>
                        </div>
                      </div>
                      <div className="max-h-96 overflow-y-auto">
                        <pre className="text-xs text-gray-300 whitespace-pre-wrap font-mono">
                          {motionPromptResult.fullText}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoryboardChatWindow;
