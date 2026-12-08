import { sanitizeAgentConfig } from './compiler';
import type { AgentConfig, DivisionMode, HostAgentId, TopicItem } from './types';

export type RefreshPhase =
  | 'idle'
  | 'confirm'
  | 'running'
  | 'paused'
  | 'confirm_cancel'
  | 'completed'
  | 'cancelled';

export type RefreshStepStatus = 'pending' | 'running' | 'paused' | 'done' | 'skipped';

export type CancelResolution = 'keep_partial' | 'discard_all' | null;

export interface RefreshStepState {
  id: 'scan_hotlist' | 'filter_rank' | 'extract_views' | 'merge_daily';
  title: string;
  detail: string;
  durationMs: number;
  completionNote: string;
  status: RefreshStepStatus;
}

export interface RefreshPlan {
  mode: DivisionMode;
  modeLabel: string;
  hostAgentName: string;
  whatWillHappen: string;
  quotaNote: string;
  estimatedRangeText: string;
  totalDurationMs: number;
  sourcesLabel: string;
  deepCount: number;
  steps: RefreshStepState[];
}

export interface RefreshSessionState {
  phase: RefreshPhase;
  modalOpen: boolean;
  plan: RefreshPlan | null;
  currentStepIndex: number;
  elapsedMs: number;
  cancelResolution: CancelResolution;
  summaryMessage: string | null;
}

export type RefreshAction =
  | { type: 'OPEN_CONFIRM'; config: AgentConfig }
  | { type: 'START' }
  | { type: 'TICK'; deltaMs: number }
  | { type: 'COMPLETE_CURRENT_STEP' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'REQUEST_CANCEL' }
  | { type: 'CONFIRM_CANCEL_KEEP_PARTIAL' }
  | { type: 'CONFIRM_CANCEL_DISCARD_ALL' }
  | { type: 'MINIMIZE_MODAL' }
  | { type: 'REOPEN_MODAL' }
  | { type: 'CLOSE_AND_RESET' };

const HOST_NAMES: Record<HostAgentId, string> = {
  web_chat: '网页版 AI',
  claude_code: 'Claude Code',
  gemini_cli: 'Gemini CLI',
  codex: 'Codex / Cursor',
  orca: 'Orca 助手',
  antigravity: 'Antigravity',
};

const SOURCE_LABELS: Record<string, string> = {
  zhihu: '知乎热榜',
  bilibili: 'B站热门',
  xiaohongshu: '小红书热议',
  hackernews: 'Hacker News',
  weibo: '微博热搜',
  twitter: 'X / Twitter',
};

export function createInitialRefreshState(): RefreshSessionState {
  return {
    phase: 'idle',
    modalOpen: false,
    plan: null,
    currentStepIndex: 0,
    elapsedMs: 0,
    cancelResolution: null,
    summaryMessage: null,
  };
}

export function buildRefreshPlan(rawConfig: AgentConfig): RefreshPlan {
  const config = sanitizeAgentConfig(rawConfig);
  const hostAgentName = HOST_NAMES[config.hostAgent] ?? '常用 AI';
  const activeSources =
    config.sources.length > 0
      ? config.sources.map((s) => SOURCE_LABELS[s] ?? s)
      : ['知乎热榜'];
  const sourcesLabel = activeSources.join('、');
  const deepCount = config.tier2DeepCount;

  if (config.divisionMode === 'tauri_opencli_prefetch') {
    const steps: RefreshStepState[] = [
      {
        id: 'scan_hotlist',
        title: '本地拉取最新热榜与评论原文',
        detail: `直接获取 ${sourcesLabel} 的最新热榜与高赞回答纯文本（不消耗 AI 额度）`,
        durationMs: 2200,
        completionNote: `已拉取 ${activeSources.length} 个平台共 ${config.tier1ScanCount} 条最新热榜`,
        status: 'pending',
      },
      {
        id: 'filter_rank',
        title: '过滤重复热搜与玩梗灌水',
        detail: '剔除广告、纯情绪水贴，并按你的关注偏好挑出今日重点话题',
        durationMs: 1800,
        completionNote: `已过滤低质内容并筛选出 ${deepCount} 个重点话题`,
        status: 'pending',
      },
      {
        id: 'extract_views',
        title: `发给 ${hostAgentName} 一次性整理观点`,
        detail: '将清洗后的摘要包一次提交给 AI，提炼正反观点与核心结论',
        durationMs: 2400,
        completionNote: `已完成 ${deepCount} 条话题的各方观点提炼与立场比例核算`,
        status: 'pending',
      },
      {
        id: 'merge_daily',
        title: '更新今日日报卡片',
        detail: '刷新日报卡片内容，同时完整保留你已经标记的“已读”和“追踪”记录',
        durationMs: 1400,
        completionNote: '今日日报已更新完成，发现 1 条讨论风向反转提醒',
        status: 'pending',
      },
    ];
    return {
      mode: config.divisionMode,
      modeLabel: `软件先抓内容，${hostAgentName} 只做分析（省额度模式）`,
      hostAgentName,
      whatWillHappen:
        '软件会先在本地抓好干净的热榜与高赞评论，再一次性交给 AI 整理成正反观点和结论，既省额度又能快速出日报。',
      quotaNote: '预计仅消耗约 1 次 AI 对话额度',
      estimatedRangeText: '预计约 8–10 秒',
      totalDurationMs: steps.reduce((sum, s) => sum + s.durationMs, 0),
      sourcesLabel,
      deepCount,
      steps,
    };
  }

  if (config.divisionMode === 'native_public_fallback') {
    const steps: RefreshStepState[] = [
      {
        id: 'scan_hotlist',
        title: '直连获取公开热榜榜单',
        detail: `免插件获取 ${sourcesLabel} 的公开热榜标题与当前热度`,
        durationMs: 1800,
        completionNote: `已获取 ${activeSources.length} 个平台最新公开热榜排行`,
        status: 'pending',
      },
      {
        id: 'filter_rank',
        title: '去重与按你的偏好重排',
        detail: '合并跨平台重复话题，把与你最相关的新热点排到前面',
        durationMs: 1500,
        completionNote: '已完成去重并生成最新阅读优先级',
        status: 'pending',
      },
      {
        id: 'extract_views',
        title: '整理简版事件概览与核心争议',
        detail: '基于公开高赞摘要生成简版观点概览（点进单条仍可随时展开深读）',
        durationMs: 1800,
        completionNote: '已更新各话题的事件摘要与大致观点方向',
        status: 'pending',
      },
      {
        id: 'merge_daily',
        title: '同步到今日日报',
        detail: '写入最新日报卡片并保留你的已读和追踪状态',
        durationMs: 1200,
        completionNote: '公开热榜日报已刷新完毕',
        status: 'pending',
      },
    ];
    return {
      mode: config.divisionMode,
      modeLabel: '免插件直连公开热榜（零配置模式）',
      hostAgentName,
      whatWillHappen:
        '无需登录态或外部插件，直接获取各平台公开热榜并快速整理简版事件摘要与观点概览，速度最快。',
      quotaNote: '不消耗外部 AI 订阅额度',
      estimatedRangeText: '预计约 6–8 秒',
      totalDurationMs: steps.reduce((sum, s) => sum + s.durationMs, 0),
      sourcesLabel,
      deepCount,
      steps,
    };
  }

  // Default: opencli_agent_full
  const steps: RefreshStepState[] = [
    {
      id: 'scan_hotlist',
      title: `由 ${hostAgentName} 扫描最新热榜`,
      detail: `依次检查 ${sourcesLabel} 的前 ${config.tier1ScanCount} 条热榜与热度变化`,
      durationMs: 2400,
      completionNote: `已扫描 ${activeSources.length} 个平台共 ${config.tier1ScanCount} 条热榜，发现热度变动`,
      status: 'pending',
    },
    {
      id: 'filter_rank',
      title: '筛选重点话题并过滤水贴',
      detail: `结合你的个人偏好挑出 ${deepCount} 个最值得深读的话题，剔除低质灌水`,
      durationMs: 2000,
      completionNote: `已锁定 ${deepCount} 条高价值重点话题，过滤掉低质情绪贴`,
      status: 'pending',
    },
    {
      id: 'extract_views',
      title: '深度抽样各方观点并核算比例',
      detail: `对重点话题抽样高赞回答，提炼正反观点、实用要点与反方强观点`,
      durationMs: 2800,
      completionNote: '已完成各方观点汇总与正反比例核算，识别出 1 条风向反转',
      status: 'pending',
    },
    {
      id: 'merge_daily',
      title: '生成最新今日日报卡片',
      detail: '更新日报卡片展示，完整保留你此前的已读、追踪和个人偏好记录',
      durationMs: 1600,
      completionNote: '今日日报已全面更新，可立即查看最新热点与各方观点',
      status: 'pending',
    },
  ];

  return {
    mode: config.divisionMode,
    modeLabel: `全自动托管（${hostAgentName} 抓取并深度整理）`,
    hostAgentName,
    whatWillHappen: `你的 ${hostAgentName} 会自动抓取最新热榜、过滤玩梗与水贴，并为重点话题整理正反观点和比例，直接更新今日日报。`,
    quotaNote: `预计消耗约 ${1 + deepCount} 次 AI 对话额度`,
    estimatedRangeText: '预计约 9–12 秒',
    totalDurationMs: steps.reduce((sum, s) => sum + s.durationMs, 0),
    sourcesLabel,
    deepCount,
    steps,
  };
}

export function countCompletedSteps(plan: RefreshPlan | null): number {
  if (!plan) return 0;
  return plan.steps.filter((s) => s.status === 'done').length;
}

export function computeRefreshProgressPct(state: RefreshSessionState): number {
  if (!state.plan || state.plan.steps.length === 0) return 0;
  if (state.phase === 'completed') return 100;
  const completed = countCompletedSteps(state.plan);
  const total = state.plan.steps.length;
  // Blend completed steps with elapsed ratio for smooth bar without ever hitting 100% prematurely
  const stepBase = (completed / total) * 100;
  const timeRatio =
    state.plan.totalDurationMs > 0
      ? Math.min(96, (state.elapsedMs / state.plan.totalDurationMs) * 100)
      : 0;
  return Math.min(98, Math.round(Math.max(stepBase, timeRatio)));
}

export function computeRemainingSeconds(state: RefreshSessionState): number {
  if (!state.plan) return 0;
  if (state.phase === 'completed' || state.phase === 'cancelled') return 0;
  const remainingMs = state.plan.steps
    .filter((s) => s.status !== 'done' && s.status !== 'skipped')
    .reduce((sum, s) => sum + s.durationMs, 0);
  // Subtract partial elapsed inside current step approximately via total remaining
  const totalRem = Math.max(0, state.plan.totalDurationMs - state.elapsedMs);
  return Math.max(1, Math.ceil(Math.min(remainingMs, totalRem) / 1000));
}

export function reduceRefreshState(
  state: RefreshSessionState,
  action: RefreshAction
): RefreshSessionState {
  switch (action.type) {
    case 'OPEN_CONFIRM': {
      // If a paused session already exists, reopen it instead of overwriting progress!
      if (state.phase === 'paused' || state.phase === 'running' || state.phase === 'confirm_cancel') {
        return {
          ...state,
          modalOpen: true,
        };
      }
      const plan = buildRefreshPlan(action.config);
      return {
        phase: 'confirm',
        modalOpen: true,
        plan,
        currentStepIndex: 0,
        elapsedMs: 0,
        cancelResolution: null,
        summaryMessage: null,
      };
    }

    case 'START': {
      if (!state.plan) return state;
      const steps = state.plan.steps.map((s, idx) => ({
        ...s,
        status: (idx === 0 ? 'running' : 'pending') as RefreshStepStatus,
      }));
      return {
        ...state,
        phase: 'running',
        modalOpen: true,
        plan: { ...state.plan, steps },
        currentStepIndex: 0,
        elapsedMs: 0,
        cancelResolution: null,
        summaryMessage: null,
      };
    }

    case 'TICK': {
      if (state.phase !== 'running' || !state.plan) return state;
      return {
        ...state,
        elapsedMs: Math.min(state.plan.totalDurationMs, state.elapsedMs + action.deltaMs),
      };
    }

    case 'COMPLETE_CURRENT_STEP': {
      if (state.phase !== 'running' || !state.plan) return state;
      const idx = state.currentStepIndex;
      const isLast = idx >= state.plan.steps.length - 1;
      const steps = state.plan.steps.map((s, i) => {
        if (i === idx) return { ...s, status: 'done' as RefreshStepStatus };
        if (!isLast && i === idx + 1) return { ...s, status: 'running' as RefreshStepStatus };
        return s;
      });

      if (isLast) {
        return {
          ...state,
          phase: 'completed',
          plan: { ...state.plan, steps },
          elapsedMs: state.plan.totalDurationMs,
          summaryMessage: '今日热榜已更新完毕，最新事件与各方观点已同步到日报卡片，你的已读与追踪记录已完整保留。',
        };
      }

      return {
        ...state,
        plan: { ...state.plan, steps },
        currentStepIndex: idx + 1,
      };
    }

    case 'PAUSE': {
      if (state.phase !== 'running' || !state.plan) return state;
      const steps = state.plan.steps.map((s, i) =>
        i === state.currentStepIndex ? { ...s, status: 'paused' as RefreshStepStatus } : s
      );
      return {
        ...state,
        phase: 'paused',
        plan: { ...state.plan, steps },
      };
    }

    case 'RESUME': {
      if ((state.phase !== 'paused' && state.phase !== 'confirm_cancel') || !state.plan) {
        return state;
      }
      // Keep every 'done' step untouched; resume strictly from currentStepIndex
      const steps = state.plan.steps.map((s, i) =>
        i === state.currentStepIndex ? { ...s, status: 'running' as RefreshStepStatus } : s
      );
      return {
        ...state,
        phase: 'running',
        modalOpen: true,
        plan: { ...state.plan, steps },
      };
    }

    case 'REQUEST_CANCEL': {
      if (!state.plan) return createInitialRefreshState();
      if (state.phase !== 'running' && state.phase !== 'paused') {
        return state;
      }
      const completedCount = countCompletedSteps(state.plan);
      if (completedCount === 0) {
        const steps = state.plan.steps.map((s) => ({
          ...s,
          status: (s.status === 'done' ? 'done' : 'skipped') as RefreshStepStatus,
        }));
        return {
          ...state,
          phase: 'cancelled',
          plan: { ...state.plan, steps },
          cancelResolution: 'discard_all',
          summaryMessage: '已取消本次刷新，尚未写入任何新数据，今日日报保持原样。',
        };
      }

      // Freeze current step while asking user how to handle already-fetched progress
      const steps = state.plan.steps.map((s, i) =>
        i === state.currentStepIndex && s.status === 'running'
          ? { ...s, status: 'paused' as RefreshStepStatus }
          : s
      );
      return {
        ...state,
        phase: 'confirm_cancel',
        modalOpen: true,
        plan: { ...state.plan, steps },
      };
    }

    case 'CONFIRM_CANCEL_KEEP_PARTIAL': {
      if (state.phase !== 'confirm_cancel' || !state.plan) return state;
      const completedCount = countCompletedSteps(state.plan);
      const steps = state.plan.steps.map((s) => ({
        ...s,
        status: (s.status === 'done' ? 'done' : 'skipped') as RefreshStepStatus,
      }));
      return {
        ...state,
        phase: 'cancelled',
        plan: { ...state.plan, steps },
        cancelResolution: 'keep_partial',
        summaryMessage: `已中止后续步骤，并保留前 ${completedCount} 步获取的最新热榜进度（未消耗剩余 AI 额度，原有深度观点保持完整）。`,
      };
    }

    case 'CONFIRM_CANCEL_DISCARD_ALL': {
      if (state.phase !== 'confirm_cancel' || !state.plan) return state;
      const steps = state.plan.steps.map((s) => ({
        ...s,
        status: 'skipped' as RefreshStepStatus,
      }));
      return {
        ...state,
        phase: 'cancelled',
        plan: { ...state.plan, steps },
        cancelResolution: 'discard_all',
        summaryMessage: '已彻底取消本次刷新并丢弃暂存数据，今日日报已保持刷新前的原样。',
      };
    }

    case 'MINIMIZE_MODAL': {
      return {
        ...state,
        modalOpen: false,
      };
    }

    case 'REOPEN_MODAL': {
      if (state.phase === 'idle') return state;
      return {
        ...state,
        modalOpen: true,
      };
    }

    case 'CLOSE_AND_RESET': {
      return createInitialRefreshState();
    }

    default:
      return state;
  }
}

export function applyRefreshOutcomeToTopics(
  topics: TopicItem[],
  outcome: 'full' | 'partial'
): TopicItem[] {
  const timeTag = new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return topics.map((t) => ({
    ...t,
    // Always preserve user's read / tracked / muted state!
    updatedAt:
      outcome === 'full'
        ? `${timeTag} 刚刚更新`
        : `${timeTag} 榜单已刷新（观点沿用上一版）`,
  }));
}
