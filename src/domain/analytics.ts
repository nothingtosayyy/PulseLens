import type {
  BriefingLayoutSettings,
  ProfilePatch,
  SampledAnswer,
  TopicDomain,
  TopicItem,
  UserProfile,
  ValueAxes,
} from './types';

export const INITIAL_BRIEFING_LAYOUT: BriefingLayoutSettings = {
  columns: 2,
  density: 'comfortable',
  showExtensionStrip: true,
  autoCollapseRead: true,
  blindControversyRatio: true,
};

export interface StanceDistributionResult {
  proPct: number;
  conPct: number;
  neutralPct: number;
  sarcasmPct: number;
  totalSamples: number;
  effectiveSamples: number;
  strippedSarcasmCount: number;
  totalVotes: number;
  shannonEntropy: number; // 0..1 normalized polarization index
  polarizationLabel: string;
}

export interface BlindBoxPrediction {
  predictedStance: 'pro' | 'con' | 'neutral';
  predictedLabel: string;
  confidencePct: number;
  rationale: string;
}

export interface DampedPatchResult {
  nextProfile: UserProfile;
  appliedDeltas: Partial<ValueAxes>;
  wasDiscountedByConsensus: boolean;
  wasClamped: boolean;
}

export const MAX_SINGLE_STEP_DELTA = 0.05;
export const CONSENSUS_DISCOUNT_THRESHOLD = 0.9;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Math.round(v * 1000) / 1000));
}

function clampDelta(delta: number, maxStep = MAX_SINGLE_STEP_DELTA): { value: number; clamped: boolean } {
  if (delta > maxStep) return { value: maxStep, clamped: true };
  if (delta < -maxStep) return { value: -maxStep, clamped: true };
  return { value: Math.round(delta * 1000) / 1000, clamped: false };
}

/**
 * Deterministic local stance & vote-weighted distribution calculator (PRD §5.2).
 * Never lets an LLM hallucinate percentages or Shannon entropy.
 */
export function computeStanceDistribution(
  answers: SampledAnswer[],
  options: { mode: 'count' | 'votes'; stripSarcasm: boolean }
): StanceDistributionResult {
  const totalSamples = answers.length;
  const sarcasmAnswers = answers.filter((a) => a.isSarcasm || a.stance === 'sarcasm');
  const effective = options.stripSarcasm
    ? answers.filter((a) => !a.isSarcasm && a.stance !== 'sarcasm')
    : answers;

  const weightOf = (a: SampledAnswer) => (options.mode === 'votes' ? Math.max(1, a.votes) : 1);

  let proW = 0;
  let conW = 0;
  let neutralW = 0;
  let sarcasmW = 0;

  for (const a of effective) {
    const w = weightOf(a);
    if (a.isSarcasm || a.stance === 'sarcasm') {
      sarcasmW += w;
    } else if (a.stance === 'pro') {
      proW += w;
    } else if (a.stance === 'con') {
      conW += w;
    } else {
      neutralW += w;
    }
  }

  const denom = proW + conW + neutralW + sarcasmW;
  const totalVotes = effective.reduce((sum, a) => sum + a.votes, 0);

  if (denom === 0) {
    return {
      proPct: 0,
      conPct: 0,
      neutralPct: 0,
      sarcasmPct: 0,
      totalSamples,
      effectiveSamples: 0,
      strippedSarcasmCount: options.stripSarcasm ? sarcasmAnswers.length : 0,
      totalVotes: 0,
      shannonEntropy: 0,
      polarizationLabel: '样本不足',
    };
  }

  const proPct = Math.round((proW / denom) * 100);
  const conPct = Math.round((conW / denom) * 100);
  const sarcasmPct = options.stripSarcasm ? 0 : Math.round((sarcasmW / denom) * 100);
  const neutralPct = Math.max(0, 100 - proPct - conPct - sarcasmPct);

  // Normalized Shannon entropy over the substantive stances (pro / con / neutral)
  const substantiveTotal = proW + conW + neutralW;
  let entropy = 0;
  if (substantiveTotal > 0) {
    const probs = [proW, conW, neutralW]
      .map((w) => w / substantiveTotal)
      .filter((p) => p > 0);
    const rawH = -probs.reduce((acc, p) => acc + p * Math.log2(p), 0);
    const maxH = Math.log2(3);
    entropy = Math.round((rawH / maxH) * 100) / 100;
  }

  const polarizationLabel =
    entropy >= 0.78 ? '高度撕裂' : entropy >= 0.52 ? '分歧显著' : '相对共识';

  return {
    proPct,
    conPct,
    neutralPct,
    sarcasmPct,
    totalSamples,
    effectiveSamples: effective.length,
    strippedSarcasmCount: options.stripSarcasm ? sarcasmAnswers.length : 0,
    totalVotes,
    shannonEntropy: entropy,
    polarizationLabel,
  };
}

/**
 * EMA damping + Consensus Discounting + Single-step ±0.05 Clamping (PRD §3.3).
 */
export function applyDampedProfilePatch(
  profile: UserProfile,
  patch: ProfilePatch,
  consensusRate: number
): DampedPatchResult {
  const wasDiscountedByConsensus = consensusRate > CONSENSUS_DISCOUNT_THRESHOLD;
  let wasClamped = false;
  const appliedDeltas: Partial<ValueAxes> = {};
  const nextAxes: ValueAxes = { ...profile.axes };

  if (!wasDiscountedByConsensus) {
    const keys = Object.keys(patch.axisDeltas) as Array<keyof ValueAxes>;
    for (const k of keys) {
      const rawDelta = patch.axisDeltas[k];
      if (typeof rawDelta !== 'number' || Number.isNaN(rawDelta)) continue;
      // Scale learning rate by controversy intensity (1 - consensusRate)
      const scaled = rawDelta * Math.max(0.35, 1 - consensusRate * 0.5);
      const { value, clamped } = clampDelta(scaled);
      if (clamped) wasClamped = true;
      appliedDeltas[k] = value;
      nextAxes[k] = clamp01(profile.axes[k] + value);
    }
  }

  const nextModifiers = { ...profile.domainModifiers };
  if (!wasDiscountedByConsensus && patch.domainDeltas) {
    const dKeys = Object.keys(patch.domainDeltas) as TopicDomain[];
    for (const dk of dKeys) {
      const raw = patch.domainDeltas[dk];
      if (typeof raw !== 'number' || Number.isNaN(raw)) continue;
      const { value, clamped } = clampDelta(raw);
      if (clamped) wasClamped = true;
      nextModifiers[dk] = Math.max(-0.3, Math.min(0.3, Math.round((nextModifiers[dk] + value) * 1000) / 1000));
    }
  }

  const nextProfile: UserProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
    axes: nextAxes,
    domainModifiers: nextModifiers,
  };

  return {
    nextProfile,
    appliedDeltas,
    wasDiscountedByConsensus,
    wasClamped,
  };
}

const DOMAIN_LABELS: Record<TopicDomain, string> = {
  workplace_law: '职场与法律',
  tech_business: '科技与商业',
  society_livelihood: '社会与民生',
  culture_family: '文化与家庭',
};

const AXIS_LABELS: Record<keyof ValueAxes, [string, string]> = {
  contractVsEmpathy: ['弱者保护与情理考量', '契约精神与规则边界'],
  efficiencyVsFairness: ['公平兜底与分配正义', '市场效率与激励机制'],
  techOptimismVsCaution: ['审慎监管与安全边界', '技术演进与创新红利'],
  empiricismVsNarrative: ['公共叙事与价值直觉', '数据实证与一手证据'],
};

/**
 * Computes spoiler-free blind-box prediction from domain-scoped cognitive profile.
 */
export function evaluateBlindBoxPrediction(
  topic: TopicItem,
  profile: UserProfile
): BlindBoxPrediction {
  const { axis, proDirection, domainWeight } = topic.aiPredictionAxis;
  const baseScore = profile.axes[axis]; // 0..1
  const modifier = profile.domainModifiers[topic.domain] * domainWeight;
  const effectiveScore = clamp01(baseScore + modifier);

  // Align effectiveScore with topic's pro/con polarity
  const proAffinity = proDirection === 1 ? effectiveScore : 1 - effectiveScore;

  let predictedStance: 'pro' | 'con' | 'neutral';
  let confidencePct: number;
  if (Math.abs(proAffinity - 0.5) < 0.08) {
    predictedStance = 'neutral';
    confidencePct = Math.round(58 + (0.08 - Math.abs(proAffinity - 0.5)) * 180);
  } else if (proAffinity >= 0.58) {
    predictedStance = 'pro';
    confidencePct = Math.min(94, Math.round(55 + (proAffinity - 0.5) * 85));
  } else {
    predictedStance = 'con';
    confidencePct = Math.min(94, Math.round(55 + (0.5 - proAffinity) * 85));
  }

  const predictedLabel =
    predictedStance === 'pro'
      ? topic.proLabel ?? '支持正方'
      : predictedStance === 'con'
        ? topic.conLabel ?? '支持反方'
        : '中立观望 / 视证据而定';

  const axisPole = effectiveScore >= 0.5 ? AXIS_LABELS[axis][1] : AXIS_LABELS[axis][0];
  const rationale = `你在「${DOMAIN_LABELS[topic.domain]}」域长期倾向「${axisPole}」（当前坐标 ${Math.round(
    effectiveScore * 100
  )}/100），且偏好实证与结构化推理。`;

  return {
    predictedStance,
    predictedLabel,
    confidencePct,
    rationale,
  };
}

export function computeTopicAffinityScore(topic: TopicItem, profile: UserProfile): number {
  const domainBoost = Math.abs(profile.domainModifiers[topic.domain]) * 0.45;
  const ragePenalty = topic.ragebaitRisk * profile.ragebaitSensitivity * 0.25;
  const trackBonus = topic.tracked ? 0.12 : 0;
  const mutePenalty = topic.muted ? -0.4 : 0;
  const raw = topic.baseAffinity + domainBoost + trackBonus + mutePenalty - ragePenalty;
  return Math.max(0.05, Math.min(0.99, Math.round(raw * 100) / 100));
}

export type DailySortMode = 'preference' | 'hot_rank' | 'read_time' | 'custom';

export function rankTopicsForView(
  topics: TopicItem[],
  profile: UserProfile,
  neutralMode: boolean
): TopicItem[] {
  const copy = [...topics];
  if (neutralMode) {
    return copy.sort((a, b) => a.hotRank - b.hotRank);
  }
  return copy.sort((a, b) => {
    const scoreA = computeTopicAffinityScore(a, profile);
    const scoreB = computeTopicAffinityScore(b, profile);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.hotRank - b.hotRank;
  });
}

export function sortTopicsForDaily(
  topics: TopicItem[],
  profile: UserProfile,
  sortMode: DailySortMode,
  customOrderIds: string[]
): TopicItem[] {
  const copy = [...topics];
  if (sortMode === 'hot_rank') {
    return copy.sort((a, b) => a.hotRank - b.hotRank);
  }
  if (sortMode === 'read_time') {
    return copy.sort((a, b) => {
      if (a.readMinutes !== b.readMinutes) return a.readMinutes - b.readMinutes;
      return computeTopicAffinityScore(b, profile) - computeTopicAffinityScore(a, profile);
    });
  }
  if (sortMode === 'custom' && customOrderIds.length > 0) {
    const orderIndex = new Map<string, number>();
    customOrderIds.forEach((id, i) => orderIndex.set(id, i));
    return copy.sort((a, b) => {
      const idxA = orderIndex.get(a.id);
      const idxB = orderIndex.get(b.id);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return a.hotRank - b.hotRank;
    });
  }
  // Default: 'preference'
  return rankTopicsForView(copy, profile, false);
}

export function moveTopicInOrder(
  currentOrderedIds: string[],
  topicId: string,
  direction: 'up' | 'down' | 'top'
): string[] {
  const idx = currentOrderedIds.indexOf(topicId);
  if (idx === -1) return currentOrderedIds;
  const next = [...currentOrderedIds];
  if (direction === 'top') {
    if (idx === 0) return next;
    next.splice(idx, 1);
    next.unshift(topicId);
    return next;
  }
  if (direction === 'up' && idx > 0) {
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    return next;
  }
  if (direction === 'down' && idx < next.length - 1) {
    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    return next;
  }
  return next;
}

export function reorderTopicByDrag(
  currentOrderedIds: string[],
  draggedId: string,
  targetId: string
): string[] {
  if (draggedId === targetId) return currentOrderedIds;
  const fromIdx = currentOrderedIds.indexOf(draggedId);
  const toIdx = currentOrderedIds.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return currentOrderedIds;
  const next = [...currentOrderedIds];
  next.splice(fromIdx, 1);
  next.splice(toIdx, 0, draggedId);
  return next;
}

export function searchArchive(
  topics: TopicItem[],
  query: string,
  filters: { archetype?: TopicItem['archetype'] | 'all'; onlyTracked?: boolean }
): TopicItem[] {
  const q = query.trim().toLowerCase();
  return topics.filter((topic) => {
    if (filters.archetype && filters.archetype !== 'all' && topic.archetype !== filters.archetype) {
      return false;
    }
    if (filters.onlyTracked && !topic.tracked) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      topic.title,
      topic.oneLineFact,
      topic.source,
      ...topic.answers.map((a) => `${a.author} ${a.coreClaim} ${a.quote} ${a.fullText}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function getDomainLabel(domain: TopicDomain): string {
  return DOMAIN_LABELS[domain];
}

export type CategoryFilter = 'all' | TopicItem['archetype'];

export interface ArchetypeMeta {
  id: TopicItem['archetype'];
  label: string;
  shortDesc: string;
  extensionBadge: string;
  detailModuleTitle: string;
  detailModuleHint: string;
  dotClass: string;
  accentTextClass: string;
  extensionBgClass: string;
  extensionRingClass: string;
}

export const ARCHETYPE_ORDER: TopicItem['archetype'][] = [
  'controversy',
  'analysis',
  'playbook',
  'breaking',
];

export const ARCHETYPE_META: Record<TopicItem['archetype'], ArchetypeMeta> = {
  controversy: {
    id: 'controversy',
    label: '正反热议',
    shortDesc: '多方立场交锋与争议焦点',
    extensionBadge: '正反热议 · 专属视角',
    detailModuleTitle: '正反热议 · 立场分析与盲盒',
    detailModuleHint: '该话题存在明显观点对立，因此专属展开争议由来、立场盲盒、全网比例与对立面强观点。',
    dotClass: 'bg-[var(--select)]',
    accentTextClass: 'text-select-text',
    extensionBgClass: 'bg-select-soft/45',
    extensionRingClass: 'ring-[var(--select)]/25',
  },
  analysis: {
    id: 'analysis',
    label: '深度解读',
    shortDesc: '拆解背后原因与行业预期',
    extensionBadge: '深度解读 · 专属判断',
    detailModuleTitle: '深度解读 · 归因拆解与行内视角',
    detailModuleHint: '该话题重在看懂因果与趋势，因此不强行堆砌事件时间线，直接展开原因权重、前景预期与业内洞察。',
    dotClass: 'bg-fg',
    accentTextClass: 'text-fg',
    extensionBgClass: 'bg-subtle',
    extensionRingClass: 'ring-border',
  },
  playbook: {
    id: 'playbook',
    label: '实用指南',
    shortDesc: '高共识行动步骤与避坑清单',
    extensionBadge: '实用指南 · 避坑提醒',
    detailModuleTitle: '实用指南 · 行动清单与避坑卡',
    detailModuleHint: '该话题结论高度一致、重在可执行，因此不展示事件经过，直接展开核心前提、可勾选步骤与致命误区。',
    dotClass: 'bg-[var(--success)]',
    accentTextClass: 'text-success-text',
    extensionBgClass: 'bg-success-soft/60',
    extensionRingClass: 'ring-[var(--success)]/25',
  },
  breaking: {
    id: 'breaking',
    label: '事件进展',
    shortDesc: '时间脉络、多方核验与待解悬念',
    extensionBadge: '事件进展 · 核查线索',
    detailModuleTitle: '事件进展 · 时间脉络、信源核查与悬念',
    detailModuleHint: '该事件仍在持续发酵，因此专属展开按时间排序的事件经过、多方说法核查表与尚未明朗的问题。',
    dotClass: 'bg-[var(--warning)]',
    accentTextClass: 'text-warning-text',
    extensionBgClass: 'bg-warning-soft/65',
    extensionRingClass: 'ring-[var(--warning)]/25',
  },
};

export interface TopicHeaderMetric {
  label: string;
  value: string;
}

/**
 * Computes the 4 genuinely universal header facts shown in the fixed top canvas
 * for every topic regardless of category.
 */
export function buildTopicHeaderLedger(topic: TopicItem): TopicHeaderMetric[] {
  let signalLabel = '核心态势';
  let signalValue = '';

  if (topic.archetype === 'controversy') {
    const dist = computeStanceDistribution(topic.answers, { mode: 'votes', stripSarcasm: true });
    signalLabel = '讨论分歧';
    signalValue = `${dist.polarizationLabel} · ${dist.effectiveSamples} 条有效观点`;
  } else if (topic.archetype === 'analysis') {
    signalLabel = '业内预期';
    if (typeof topic.optimismIndex === 'number') {
      signalValue =
        topic.optimismIndex >= 60
          ? `偏看好（${topic.optimismIndex}%）`
          : topic.optimismIndex <= 45
            ? `偏谨慎（${topic.optimismIndex}%）`
            : `观点分化（${topic.optimismIndex}%）`;
    } else {
      signalValue = `${topic.attributions?.length ?? topic.answers.length} 项核心归因`;
    }
  } else if (topic.archetype === 'playbook') {
    signalLabel = '全网共识';
    signalValue = `一致度 ${Math.round(topic.consensusRate * 100)}% · ${topic.playbookSteps?.length ?? 0} 步清单`;
  } else {
    const confirmed = (topic.crossSources ?? []).filter((c) => c.verification === 'confirmed').length;
    const pending = (topic.crossSources ?? []).filter((c) => c.verification !== 'confirmed').length;
    signalLabel = '核实进度';
    signalValue = `已核实 ${confirmed} 项 · 待确认 ${pending} 项`;
  }

  return [
    { label: '全网热度', value: topic.heatLabel },
    { label: '预计深读', value: `约 ${topic.readMinutes} 分钟` },
    {
      label: '信息深度',
      value: topic.tier === 'tier1_deep' ? `完整版 · ${topic.answers.length} 条精选回答` : `简版速览 · ${topic.answers.length} 条精选回答`,
    },
    { label: signalLabel, value: signalValue },
  ];
}

export function filterTopicsByArchetype(
  topics: TopicItem[],
  category: CategoryFilter
): TopicItem[] {
  if (category === 'all') return topics;
  return topics.filter((t) => t.archetype === category);
}

export interface UnifiedCardSlot {
  label: string;
  summary: string;
  percent?: number;
  tone?: 'default' | 'accent';
  stanceKey?: 'pro' | 'con';
  votes?: number;
  sampleCount?: number;
  topAuthor?: string;
  topQuote?: string;
}

export interface UnifiedCardBrief {
  coreHeading: string;
  coreMetric: string;
  hiddenCoreMetric?: string;
  slots: UnifiedCardSlot[];
  extension: {
    kicker: string;
    text: string;
    hiddenText?: string;
    tone: 'select' | 'warning' | 'success' | 'neutral';
  };
}

function cleanShortLabel(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  return raw.replace(/（.*?）/g, '').trim() || fallback;
}

/**
 * Extracts a uniform 2-column core summary + 1 category-specific extension signal
 * for every topic archetype so Daily Briefing cards share one scannable visual rhythm.
 */
export function buildUnifiedCardBrief(topic: TopicItem): UnifiedCardBrief {
  if (topic.archetype === 'controversy') {
    const dist = computeStanceDistribution(topic.answers, {
      mode: 'votes',
      stripSarcasm: true,
    });
    const conAnswers = topic.answers
      .filter((a) => a.stance === 'con' && !a.isSarcasm)
      .sort((a, b) => b.votes - a.votes);
    const proAnswers = topic.answers
      .filter((a) => a.stance === 'pro' && !a.isSarcasm)
      .sort((a, b) => b.votes - a.votes);
    const topCon = conAnswers[0];
    const topPro = proAnswers[0];
    const conVotes = conAnswers.reduce((acc, a) => acc + a.votes, 0);
    const proVotes = proAnswers.reduce((acc, a) => acc + a.votes, 0);

    const slots: UnifiedCardSlot[] = [
      {
        label: `反方 · ${cleanShortLabel(topic.conLabel, '反对观点')}`,
        summary: topCon?.coreClaim ?? '高赞主流认为应坚持既有规则边界。',
        percent: dist.conPct,
        tone: 'default',
        stanceKey: 'con',
        votes: conVotes,
        sampleCount: conAnswers.length,
        topAuthor: topCon ? `${topCon.author}（${topCon.authorTag}）` : undefined,
        topQuote: topCon?.quote,
      },
      {
        label: `正方 · ${cleanShortLabel(topic.proLabel, '支持观点')}`,
        summary: topPro?.coreClaim ?? '另一派呼吁结合具体情境给予救济。',
        percent: dist.proPct,
        tone: 'accent',
        stanceKey: 'pro',
        votes: proVotes,
        sampleCount: proAnswers.length,
        topAuthor: topPro ? `${topPro.author}（${topPro.authorTag}）` : undefined,
        topQuote: topPro?.quote,
      },
    ];

    const extensionText = topic.reversal
      ? `风向反转：${topic.reversal.currentMajority}`
      : `当前分歧程度：${dist.polarizationLabel}（正反合计 ${dist.proPct + dist.conPct}%）`;

    return {
      coreHeading: '核心观点对比',
      coreMetric: `${dist.polarizationLabel} · ${dist.effectiveSamples} 条代表观点`,
      hiddenCoreMetric: `比例已隐藏 · 共 ${dist.effectiveSamples} 条有效观点`,
      slots,
      extension: {
        kicker: '正反热议 · 风向',
        text: extensionText,
        hiddenText: '已隐藏风向比例，悬浮可预览详情，支持任一方后展开',
        tone: 'select',
      },
    };
  }

  if (topic.archetype === 'analysis') {
    const factors = (topic.attributions ?? []).slice(0, 2);
    const fallbackAnswers = topic.answers.filter((a) => !a.isSarcasm).slice(0, 2);
    const slots: UnifiedCardSlot[] =
      factors.length > 0
        ? factors.map((f, idx) => ({
            label: f.label,
            summary: f.summary,
            percent: f.weight,
            tone: idx === 0 ? 'accent' : 'default',
          }))
        : fallbackAnswers.map((a, idx) => ({
            label: `核心视角 ${idx + 1} · ${a.authorTag}`,
            summary: a.coreClaim,
            tone: idx === 0 ? 'accent' : 'default',
          }));

    const optimism = topic.optimismIndex;
    const moodText =
      typeof optimism === 'number'
        ? optimism >= 60
          ? `业内前景偏乐观（看好指数 ${optimism}%）`
          : optimism <= 45
            ? `业内前景偏谨慎（看好指数 ${optimism}%）`
            : `业内看法分化（看好指数 ${optimism}%）`
        : '点开详情查看完整归因与业内视角';

    return {
      coreHeading: '核心归因要点',
      coreMetric:
        typeof optimism === 'number'
          ? optimism >= 60
            ? '业内偏乐观'
            : optimism <= 45
              ? '业内偏谨慎'
              : '观点分化'
          : '原因拆解',
      slots,
      extension: {
        kicker: '深度解读 · 预期',
        text: moodText,
        tone: 'neutral',
      },
    };
  }

  if (topic.archetype === 'playbook') {
    const steps = (topic.playbookSteps ?? []).slice(0, 2);
    const slots: UnifiedCardSlot[] = steps.map((s, idx) => ({
      label: `0${idx + 1} ${s.phase.replace(/^.*?·\s*/, '')}`,
      summary: s.action,
      tone: idx === 0 ? 'accent' : 'default',
    }));
    const pitfall = topic.pitfalls?.[0];

    return {
      coreHeading: '核心做法要点',
      coreMetric: `全网一致度 ${Math.round(topic.consensusRate * 100)}%`,
      slots,
      extension: {
        kicker: '实用指南 · 避坑',
        text: pitfall
          ? `切忌：${pitfall.title.replace(/^致命误区\s*\d+：\s*/, '')}`
          : '点开详情查看完整可勾选行动清单',
        tone: 'warning',
      },
    };
  }

  // Breaking
  const latestEvent = topic.factsTimeline[topic.factsTimeline.length - 1];
  const primarySource = topic.crossSources?.[0];
  const secondarySource = topic.crossSources?.[1];
  const confirmedCount = (topic.crossSources ?? []).filter(
    (r) => r.verification === 'confirmed'
  ).length;
  const pendingCount = (topic.crossSources ?? []).filter(
    (r) => r.verification !== 'confirmed'
  ).length;

  const slots: UnifiedCardSlot[] = [
    {
      label: latestEvent ? `最新核实 · ${latestEvent.time}` : '最新进展',
      summary: latestEvent?.detail ?? primarySource?.claim ?? topic.oneLineFact,
      tone: 'accent',
    },
    {
      label: secondarySource ? `各方回应 · ${secondarySource.source}` : '权威信源',
      summary:
        secondarySource?.claim ??
        primarySource?.claim ??
        topic.answers[0]?.coreClaim ??
        '持续跟进各方公开回应中。',
      tone: 'default',
    },
  ];

  return {
    coreHeading: '最新进展要点',
    coreMetric: `已核实 ${confirmedCount} 项 · 待确认 ${pendingCount} 项`,
    slots,
    extension: {
      kicker: '事件进展 · 悬念',
      text: topic.openQuestions?.[0] ?? '更多后续进展与核实表可在深读页查看',
      tone: 'warning',
    },
  };
}

