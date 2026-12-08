import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  FileText,
  GitCompare,
  HelpCircle,
  Layers,
  MessageSquare,
  Scale,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Checkbox,
  DonutChart,
  GenerationProgress,
  Input,
  Progress,
  RollingNumber,
  StatusIcon,
  Switch,
  Tabs,
  Timeline,
} from './uistacks';
import { runPulseAgUiAction, type AgUiStepTrace } from '../agent/pulseAgUiClient';
import {
  ARCHETYPE_META,
  ARCHETYPE_ORDER,
  buildTopicHeaderLedger,
  computeStanceDistribution,
  evaluateBlindBoxPrediction,
  filterTopicsByArchetype,
  getDomainLabel,
  type CategoryFilter,
} from '../domain/analytics';
import type {
  ClaimMicroFeedback,
  SampledAnswer,
  TopicItem,
  UserProfile,
  UserStanceChoice,
} from '../domain/types';

interface TopicWorkbenchViewProps {
  topics: TopicItem[];
  selectedTopicId: string;
  categoryFilter: CategoryFilter;
  onChangeCategoryFilter: (cat: CategoryFilter) => void;
  profile: UserProfile;
  neutralMode: boolean;
  stripSarcasmDefault: boolean;
  steelmanEnabled: boolean;
  userStances: Record<string, UserStanceChoice>;
  claimFeedback: Record<string, ClaimMicroFeedback>;
  predictionChecks: Record<string, 'hit' | 'miss'>;
  lastDampingNotice: string | null;
  onSelectTopic: (topicId: string) => void;
  onRecordStance: (topic: TopicItem, choice: UserStanceChoice) => void;
  onRecordClaimFeedback: (answerId: string, fb: ClaimMicroFeedback) => void;
  onCheckPrediction: (topic: TopicItem, result: 'hit' | 'miss', missReason?: string) => void;
  onUpgradeTopicTier: (topicId: string) => void;
  onToggleTrack: (topicId: string) => void;
  onInspectCitation: (answer: SampledAnswer) => void;
}

const FRIENDLY_STEP_NAMES: Record<string, string> = {
  opencli_stratified_sampling: '正在读取高赞与最新回答',
  deterministic_distribution_calc: '正在统计各方观点比例',
  fts5_grounded_qa: '正在翻阅相关回答整理答复',
  synthesize_social_take: '正在按你的风格润色发言',
};

function formatFriendlyCopilotError(raw: string | null): string | undefined {
  if (!raw) return undefined;
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return 'AI 服务当前访问高峰，暂时繁忙，请稍等几秒后点击重试。';
  }
  if (/429|quota|rate limit/i.test(raw)) {
    return '请求频率过高，请稍后再试。';
  }
  if (/network|fetch|timeout|ECONN/i.test(raw)) {
    return '网络连接波动，未能顺利收到回复，请点击重试。';
  }
  if (raw.trim().startsWith('{')) {
    return 'AI 服务暂时不可用，请稍后点击重试。';
  }
  return raw;
}

export function TopicWorkbenchView({
  topics,
  selectedTopicId,
  categoryFilter,
  onChangeCategoryFilter,
  profile,
  neutralMode,
  stripSarcasmDefault,
  steelmanEnabled,
  userStances,
  claimFeedback,
  predictionChecks,
  lastDampingNotice,
  onSelectTopic,
  onRecordStance,
  onRecordClaimFeedback,
  onCheckPrediction,
  onUpgradeTopicTier,
  onToggleTrack,
  onInspectCitation,
}: TopicWorkbenchViewProps) {
  const filteredRailTopics = useMemo(
    () => filterTopicsByArchetype(topics, categoryFilter),
    [topics, categoryFilter]
  );

  const topic =
    filteredRailTopics.find((t) => t.id === selectedTopicId) ??
    filteredRailTopics[0] ??
    topics.find((t) => t.id === selectedTopicId) ??
    topics[0];

  const handleRailCategorySelect = (nextCategory: CategoryFilter) => {
    onChangeCategoryFilter(nextCategory);
    const nextList = filterTopicsByArchetype(topics, nextCategory);
    if (nextList.length > 0 && !nextList.some((item) => item.id === selectedTopicId)) {
      onSelectTopic(nextList[0].id);
    }
  };

  const [weightMode, setWeightMode] = useState<'votes' | 'count'>('votes');
  const [stripSarcasm, setStripSarcasm] = useState<boolean>(stripSarcasmDefault);
  const [revealedBlindBox, setRevealedBlindBox] = useState<Record<string, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  const [deepDiveLoading, setDeepDiveLoading] = useState(false);
  const [deepDiveSteps, setDeepDiveSteps] = useState<AgUiStepTrace[]>([]);
  const [deepDiveNote, setDeepDiveNote] = useState<string | null>(null);

  const [qaInput, setQaInput] = useState('');
  const [agUiLoading, setAgUiLoading] = useState(false);
  const [agUiModeLabel, setAgUiModeLabel] = useState<string>('');
  const [agUiSteps, setAgUiSteps] = useState<AgUiStepTrace[]>([]);
  const [agUiOutput, setAgUiOutput] = useState<string>('');
  const [agUiError, setAgUiError] = useState<string | null>(null);
  const [dockResultOpen, setDockResultOpen] = useState(true);

  useEffect(() => {
    setDeepDiveSteps([]);
    setDeepDiveNote(null);
    setAgUiSteps([]);
    setAgUiOutput('');
    setAgUiError(null);
    setDockResultOpen(true);
  }, [topic?.id]);

  const distribution = useMemo(
    () =>
      topic
        ? computeStanceDistribution(topic.answers, {
            mode: weightMode,
            stripSarcasm,
          })
        : null,
    [topic, weightMode, stripSarcasm]
  );

  const prediction = useMemo(
    () => (topic ? evaluateBlindBoxPrediction(topic, profile) : null),
    [topic, profile]
  );

  const headerLedger = useMemo(
    () => (topic ? buildTopicHeaderLedger(topic) : []),
    [topic]
  );

  if (!topic || !distribution || !prediction) {
    return null;
  }

  const currentStance = userStances[topic.id];
  const isBlindBoxOpen = Boolean(revealedBlindBox[topic.id] || currentStance);
  const currentPredCheck = predictionChecks[topic.id];

  const findAnswerById = (id: string) => topic.answers.find((a) => a.answerId === id);

  const buildTopicContextString = () => {
    const facts = topic.factsTimeline.map((f) => `- [${f.time}] ${f.title}：${f.detail}`).join('\n');
    const ans = topic.answers
      .map((a) => `- [#${a.answerId}] ${a.author}（${a.votes}赞，${a.stance}）：${a.coreClaim}`)
      .join('\n');
    return `标题：${topic.title}\n事实摘要：${topic.oneLineFact}\n时间线：\n${facts}\n代表样本：\n${ans}`;
  };

  const buildProfileContextString = () =>
    `看重契约规则=${Math.round(profile.axes.contractVsEmpathy * 100)}/100, 看重市场效率=${Math.round(
      profile.axes.efficiencyVsFairness * 100
    )}/100, 支持技术创新=${Math.round(
      profile.axes.techOptimismVsCaution * 100
    )}/100, 偏好数据实证=${Math.round(profile.axes.empiricismVsNarrative * 100)}/100`;

  const handleTriggerDeepDive = async () => {
    setDeepDiveLoading(true);
    setDeepDiveSteps([]);
    setDeepDiveNote(null);

    const outcome = await runPulseAgUiAction({
      action: 'deep_dive',
      forwardedProps: {
        topicId: topic.id,
        topicTitle: topic.title,
        sampleCount: 50,
      },
      callbacks: {
        onStep: (step) => {
          setDeepDiveSteps((prev) => {
            const exists = prev.some((p) => p.stepName === step.stepName);
            return exists
              ? prev.map((p) => (p.stepName === step.stepName ? step : p))
              : [...prev, step];
          });
        },
        onStateSnapshot: (snap) => {
          if (snap.upgradedTopicId === topic.id) {
            onUpgradeTopicTier(topic.id);
          }
        },
      },
    });

    if (outcome.text) {
      setDeepDiveNote('已为你展开完整观点分布与代表原回答。');
    }
    onUpgradeTopicTier(topic.id);
    setDeepDiveLoading(false);
  };

  const handleRunAgUiCopilot = async (action: 'followup_qa' | 'social_take') => {
    const prompt =
      action === 'social_take'
        ? `请基于当前话题《${topic.title}》，按照我的个人偏好提炼 3 句适合群聊或会议发表的得体看法。`
        : qaInput.trim();
    if (!prompt) return;

    setAgUiLoading(true);
    setDockResultOpen(true);
    setAgUiModeLabel(action === 'social_take' ? '3 句群聊 / 开会参考发言' : '话题追问解答');
    setAgUiSteps([]);
    setAgUiOutput('');
    setAgUiError(null);

    const outcome = await runPulseAgUiAction({
      action,
      userPrompt: prompt,
      forwardedProps: {
        topicContext: buildTopicContextString(),
        profileContext: buildProfileContextString(),
      },
      callbacks: {
        onStep: (step) => {
          setAgUiSteps((prev) => {
            const exists = prev.some((p) => p.stepName === step.stepName);
            return exists
              ? prev.map((p) => (p.stepName === step.stepName ? step : p))
              : [...prev, step];
          });
        },
        onTextDelta: (_delta, acc) => {
          setAgUiOutput(acc);
        },
        onError: (msg) => {
          setAgUiError(msg);
        },
      },
    });

    if (outcome.error) setAgUiError(outcome.error);
    if (action === 'followup_qa') setQaInput('');
    setAgUiLoading(false);
  };

  const handleStancePick = (choice: UserStanceChoice) => {
    onRecordStance(topic, choice);
    setRevealedBlindBox((prev) => ({ ...prev, [topic.id]: true }));
  };

  const archetypeMeta = ARCHETYPE_META[topic.archetype];
  const hasDockResult = agUiSteps.length > 0 || Boolean(agUiOutput) || Boolean(agUiError) || agUiLoading;

  return (
    <div className="flex-1 flex flex-col xl:flex-row min-h-[calc(100vh-3.5rem)] min-w-0">
      {/* Left Docked Topic Switcher Rail (Fixed Structural Sidebar) */}
      <aside className="xl:w-[304px] shrink-0 border-b xl:border-b-0 xl:border-r border-border bg-surface/75 flex flex-col xl:sticky xl:top-14 xl:h-[calc(100vh-3.5rem)]">
        <div className="px-4 py-3 border-b border-border space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-fg">今日热点列表</span>
            <span className="text-xs font-mono-tabular text-fg-subtle">
              {filteredRailTopics.length} / {topics.length} 条
            </span>
          </div>
          {/* Compact Category Filter Strip */}
          <div
            role="group"
            aria-label="按分类筛选热点列表"
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              onClick={() => handleRailCategorySelect('all')}
              className={`px-2 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-fg text-[var(--inverse-fg)]'
                  : 'bg-subtle text-fg-muted hover:text-fg'
              }`}
            >
              全部
            </button>
            {ARCHETYPE_ORDER.map((id) => {
              const m = ARCHETYPE_META[id];
              const active = categoryFilter === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleRailCategorySelect(id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-[8px] text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-select-soft text-select-text ring-1 ring-inset ring-[var(--select)]/35'
                      : 'bg-subtle text-fg-muted hover:text-fg'
                  }`}
                >
                  <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${m.dotClass}`} />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-border overflow-y-auto max-h-60 xl:max-h-none xl:flex-1">
          {filteredRailTopics.map((item) => {
            const active = item.id === topic.id;
            const itemMeta = ARCHETYPE_META[item.archetype];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTopic(item.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--select)] ${
                  active ? 'bg-select-soft/55' : 'hover:bg-subtle'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-fg-subtle mb-1">
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      active ? 'text-select-text' : itemMeta.accentTextClass
                    }`}
                  >
                    <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${itemMeta.dotClass}`} />
                    {itemMeta.label}
                  </span>
                  <span>{item.tier === 'tier1_deep' ? '完整版' : '简版'}</span>
                </div>
                <div
                  className={`text-sm leading-snug line-clamp-2 ${
                    active ? 'font-semibold text-fg' : 'font-medium text-fg-muted'
                  }`}
                >
                  {item.title}
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-fg-subtle">
                  <span>{getDomainLabel(item.domain)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{item.heatLabel}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Full-Bleed Inspection Stage (3-Layer Architecture) */}
      <section className="flex-1 min-w-0 flex flex-col">
        {/* LAYER 1: Embedded Full-Width Base Document Canvas (Strictly Universal Topic Overview — No Forced Timeline) */}
        <header className="w-full bg-surface border-b border-border px-5 sm:px-8 py-6">
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${archetypeMeta.accentTextClass}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full ${archetypeMeta.dotClass}`}
                    />
                    {archetypeMeta.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{topic.source}</span>
                  <span aria-hidden="true">·</span>
                  <span>{getDomainLabel(topic.domain)}</span>
                  <span aria-hidden="true">·</span>
                  <span>话题概览</span>
                </div>
                <Button
                  variant={topic.tracked ? 'outline' : 'secondary'}
                  size="xs"
                  leadingIcon={<Bookmark />}
                  onClick={() => onToggleTrack(topic.id)}
                  className={
                    topic.tracked ? '!bg-select-soft !text-select-text !border-transparent' : ''
                  }
                >
                  {topic.tracked ? '已追踪后续进展' : '追踪后续'}
                </Button>
              </div>

              <h1 className="text-xl lg:text-2xl font-semibold tracking-[-0.02em] text-fg leading-snug">
                {topic.title}
              </h1>

              <p className="text-sm text-fg-muted leading-relaxed">{topic.oneLineFact}</p>
            </div>

            {/* Universal 4-item Overview Ledger (Every topic naturally has heat, read time, depth, and room-reading) */}
            <dl className="pt-4 border-t border-border/80 grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-3">
              {headerLedger.map((item) => (
                <div key={item.label} className="space-y-0.5 min-w-0">
                  <dt className="text-[11px] font-medium text-fg-subtle">{item.label}</dt>
                  <dd className="text-xs sm:text-sm font-semibold text-fg font-mono-tabular truncate">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </header>

        {/* LAYER 2: Scrollable Content Area (Band 2A: Category-Specific Specialty Module + Band 2B: Universal Evidence) */}
        <div className="flex-1 px-5 sm:px-8 py-6">
          <div className="max-w-5xl mx-auto space-y-8">
            {deepDiveNote && <AlertBanner variant="success" title={deepDiveNote} />}

            {/* BAND 2A: Category-Specific Extension Module (Visually framed specialty zone) */}
            <section
              aria-label={`${archetypeMeta.label}专属分析模块`}
              className={`rounded-[24px] p-4 sm:p-6 ring-1 ring-inset space-y-5 ${archetypeMeta.extensionBgClass} ${archetypeMeta.extensionRingClass}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${archetypeMeta.dotClass}`}
                    />
                    <span>{archetypeMeta.detailModuleTitle}</span>
                  </div>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    {archetypeMeta.detailModuleHint}
                  </p>
                </div>
                <span className={`text-xs font-medium shrink-0 ${archetypeMeta.accentTextClass}`}>
                  按「{archetypeMeta.label}」分类扩展
                </span>
              </div>

              {topic.tier === 'tier2_quick' ? (
                <Card variant="elevated" padding="lg">
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                          <Layers className="w-4 h-4 text-select-text" />
                          <span>当前为简版速览（按需展开完整「{archetypeMeta.label}」工具）</span>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">
                          点击右侧按钮即可抓齐高赞与最新回答，解锁该分类的完整交互分析，下方代表回答仍可直接浏览。
                        </p>
                      </div>
                      <div className="shrink-0">
                        <Button
                          variant="primary"
                          size="sm"
                          loading={deepDiveLoading}
                          onClick={handleTriggerDeepDive}
                        >
                          {deepDiveLoading ? '正在展开分析...' : '展开完整分析'}
                        </Button>
                      </div>
                    </div>

                    {deepDiveSteps.length > 0 && (
                      <div className="p-3.5 rounded-[14px] bg-subtle ring-1 ring-inset ring-border space-y-2">
                        {deepDiveSteps.map((s) => (
                          <div
                            key={s.stepName}
                            className="flex items-center gap-2 text-xs text-fg-muted"
                          >
                            <StatusIcon
                              status={s.status === 'done' ? 'done' : 'in-progress'}
                              size={16}
                              label={s.status === 'done' ? '已完成' : '进行中'}
                            />
                            <span>{FRIENDLY_STEP_NAMES[s.stepName] ?? s.stepName}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              ) : (
                <>

            {/* ARCHETYPE A: CONTROVERSY */}
            {topic.archetype === 'controversy' && (
              <div className="space-y-6">
                {/* Optional Dispute Context & Reversal (Only when the controversy involves a dated case or sentiment shift) */}
                {(topic.reversal || topic.factsTimeline.length > 0) && (
                  <Card variant="elevated" padding="lg">
                    <div className="space-y-4">
                      {topic.reversal && (
                        <div className="p-3.5 rounded-[14px] bg-select-soft/55 ring-1 ring-inset ring-[var(--select)]/25 text-xs text-fg-muted space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-select-text">
                            <GitCompare className="w-3.5 h-3.5" />
                            <span>舆论风向变化（{topic.reversal.previousTime} → 今日）</span>
                          </div>
                          <p>
                            之前大家主要认为：{topic.reversal.previousMajority}；现在变为：
                            {topic.reversal.currentMajority}。{topic.reversal.shiftReason}
                          </p>
                        </div>
                      )}

                      {topic.factsTimeline.length > 0 && (
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold text-fg">争议由来与关键节点</h2>
                            <span className="text-xs text-fg-subtle">
                              先对齐事实前提，再看立场交锋
                            </span>
                          </div>
                          <Timeline
                            aria-label="争议由来时间线"
                            events={topic.factsTimeline.map((ev, i) => ({
                              id: `${ev.time}_${i}`,
                              title: ev.title,
                              time: ev.time,
                              body: ev.detail,
                              tone: i === topic.factsTimeline.length - 1 ? 'select' : 'neutral',
                            }))}
                          />
                        </div>
                      )}
                    </div>
                  </Card>
                )}

                {/* Spoiler-Free Blind Box */}
                {!neutralMode && (
                  <Card variant="elevated" padding="lg">
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                            <Compass className="w-4 h-4 text-select-text" />
                            <span>猜猜你会站在哪一边？</span>
                          </div>
                          <p className="text-xs text-fg-subtle">
                            为免提前剧透影响你的判断，先选出你的直觉看法，再揭晓 AI 猜得准不准。
                          </p>
                        </div>
                        {!isBlindBoxOpen && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              setRevealedBlindBox((prev) => ({ ...prev, [topic.id]: true }))
                            }
                          >
                            直接看 AI 猜测
                          </Button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant={currentStance === 'pro' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => handleStancePick('pro')}
                        >
                          支持正方（{topic.proLabel ?? '支持'}）
                        </Button>
                        <Button
                          variant={currentStance === 'con' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => handleStancePick('con')}
                        >
                          支持反方（{topic.conLabel ?? '反对'}）
                        </Button>
                        <Button
                          variant={currentStance === 'neutral' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => handleStancePick('neutral')}
                        >
                          保持中立
                        </Button>
                        <Button
                          variant={currentStance === 'watch' ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() => handleStancePick('watch')}
                        >
                          只是吃瓜
                        </Button>
                      </div>

                      {isBlindBoxOpen && (
                        <div className="p-4 rounded-[16px] bg-select-soft/60 ring-1 ring-inset ring-[var(--select)]/30 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-sm font-semibold text-fg">
                              AI 猜测：
                              <span className="text-select-text ml-1">
                                你有 {prediction.confidencePct}% 可能会选「{prediction.predictedLabel}」
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                variant={currentPredCheck === 'hit' ? 'primary' : 'secondary'}
                                size="xs"
                                onClick={() => onCheckPrediction(topic, 'hit')}
                              >
                                猜中了
                              </Button>
                              <Button
                                variant={currentPredCheck === 'miss' ? 'primary' : 'secondary'}
                                size="xs"
                                onClick={() =>
                                  onCheckPrediction(topic, 'miss', '这件事情况比较特殊')
                                }
                              >
                                猜偏了
                              </Button>
                            </div>
                          </div>
                          <p className="text-xs text-fg-muted leading-relaxed">
                            理由：{prediction.rationale}
                          </p>
                          {lastDampingNotice && (
                            <p className="text-xs text-success-text font-medium">
                              {lastDampingNotice}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>
                )}

                {/* Stance Distribution */}
                <Card variant="elevated" padding="lg">
                  <div className="space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h2 className="text-sm font-semibold text-fg flex items-center gap-2">
                          <Scale className="w-4 h-4 text-fg-subtle" />
                          全网网友怎么看
                        </h2>
                        <div className="text-xs text-fg-subtle font-mono-tabular">
                          统计 {distribution.effectiveSamples} 条有效回答 · 共{' '}
                          {distribution.totalVotes.toLocaleString()} 赞 · 讨论分歧：
                          {distribution.polarizationLabel}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <Tabs
                          variant="pill"
                          size="sm"
                          label="统计口径"
                          value={weightMode}
                          onValueChange={(v) => setWeightMode(v as 'votes' | 'count')}
                          items={[
                            { value: 'votes', label: '按点赞数看' },
                            { value: 'count', label: '按回答条数看' },
                          ]}
                        />

                        <Switch
                          label="过滤玩梗抖机灵"
                          size="sm"
                          checked={stripSarcasm}
                          onCheckedChange={setStripSarcasm}
                        />
                      </div>
                    </div>

                    {(() => {
                      const basis =
                        weightMode === 'votes'
                          ? Math.max(1, distribution.totalVotes)
                          : Math.max(1, distribution.effectiveSamples);
                      const slices = [
                        {
                          label: `支持正方 · ${topic.proLabel ?? '支持'}`,
                          value: Math.round((distribution.proPct / 100) * basis),
                        },
                        {
                          label: `支持反方 · ${topic.conLabel ?? '反对'}`,
                          value: Math.round((distribution.conPct / 100) * basis),
                        },
                        {
                          label: '中立 / 折中建议',
                          value: Math.round((distribution.neutralPct / 100) * basis),
                        },
                        ...(!stripSarcasm && distribution.sarcasmPct > 0
                          ? [
                              {
                                label: '玩梗抖机灵',
                                value: Math.round((distribution.sarcasmPct / 100) * basis),
                              },
                            ]
                          : []),
                      ].filter((s) => s.value > 0);

                      return (
                        <DonutChart
                          slices={slices}
                          totalLabel={weightMode === 'votes' ? '有效赞数' : '有效回答'}
                          format={(v) =>
                            weightMode === 'votes'
                              ? `${Math.round(v).toLocaleString()} 赞`
                              : `${Math.round(v)} 条`
                          }
                          size={160}
                          thickness={20}
                          className="!bg-subtle !shadow-none !p-4 ring-1 ring-inset ring-border"
                        />
                      );
                    })()}

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      <div className="p-3.5 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
                        <div className="text-fg-subtle mb-1">支持正方</div>
                        <RollingNumber
                          value={distribution.proPct}
                          format={(v) => `${Math.round(v)}%`}
                          size="md"
                          delta={false}
                          announce={false}
                          className="[&_span]:text-select-text"
                        />
                        <div className="text-fg-subtle truncate mt-1">
                          {topic.proLabel ?? '支持正方'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
                        <div className="text-fg-subtle mb-1">支持反方</div>
                        <RollingNumber
                          value={distribution.conPct}
                          format={(v) => `${Math.round(v)}%`}
                          size="md"
                          delta={false}
                          announce={false}
                        />
                        <div className="text-fg-subtle truncate mt-1">
                          {topic.conLabel ?? '支持反方'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
                        <div className="text-fg-subtle mb-1">中立 / 折中</div>
                        <RollingNumber
                          value={distribution.neutralPct}
                          format={(v) => `${Math.round(v)}%`}
                          size="md"
                          delta={false}
                          announce={false}
                          className="[&_span]:text-fg-muted"
                        />
                        <div className="text-fg-subtle mt-1">建议完善配套</div>
                      </div>
                      <div className="p-3.5 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
                        <div className="text-fg-subtle mb-1">
                          {stripSarcasm ? '已过滤玩梗水贴' : '玩梗抖机灵占比'}
                        </div>
                        <RollingNumber
                          value={
                            stripSarcasm
                              ? distribution.strippedSarcasmCount
                              : distribution.sarcasmPct
                          }
                          format={(v) =>
                            stripSarcasm ? `${Math.round(v)} 条` : `${Math.round(v)}%`
                          }
                          size="md"
                          delta={false}
                          announce={false}
                          className="[&_span]:text-warning-text"
                        />
                        <div className="text-fg-subtle mt-1">
                          {stripSarcasm ? '未计入严肃观点' : '当前包含在统计内'}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>

                {/* Steelman Card */}
                {steelmanEnabled && !neutralMode && topic.steelman && (
                  <Card variant="elevated" padding="lg">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-select-text">
                          <Sparkles className="w-4 h-4" />
                          <span>换个角度听听 · 对立面最有理的声音</span>
                        </div>
                        {findAnswerById(topic.steelman.citedAnswerId) && (
                          <button
                            type="button"
                            onClick={() =>
                              onInspectCitation(findAnswerById(topic.steelman!.citedAnswerId)!)
                            }
                            className="text-xs font-medium text-select-text hover:underline"
                          >
                            看这条原回答
                          </button>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-fg">
                        {topic.steelman.headline}
                      </h3>
                      <p className="text-sm text-fg-muted leading-relaxed">
                        {topic.steelman.reasoning}
                      </p>
                      <div className="text-xs text-fg-subtle pt-1">
                        推荐理由：{topic.steelman.whyFitsYourMindset}
                      </div>
                    </div>
                  </Card>
                )}
              </div>
            )}

            {/* ARCHETYPE B: ANALYSIS */}
            {topic.archetype === 'analysis' && topic.attributions && (
              <div className="space-y-6">
                <Card variant="elevated" padding="lg">
                  <div className="space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-fg">主要原因拆解</h2>
                        <p className="text-xs text-fg-subtle mt-0.5">
                          根据高赞回答和业内人士讨论整理出的核心原因占比。
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant={currentStance === 'insightful' ? 'primary' : 'secondary'}
                          size="xs"
                          onClick={() => onRecordStance(topic, 'insightful')}
                        >
                          很有启发
                        </Button>
                        <Button
                          variant={currentStance === 'known' ? 'primary' : 'secondary'}
                          size="xs"
                          onClick={() => onRecordStance(topic, 'known')}
                        >
                          早已知道
                        </Button>
                        <Button
                          variant={currentStance === 'skeptical' ? 'primary' : 'secondary'}
                          size="xs"
                          onClick={() => onRecordStance(topic, 'skeptical')}
                        >
                          不太认同
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-4">
                      {topic.attributions.map((attr) => {
                        const cited = findAnswerById(attr.citedAnswerId);
                        return (
                          <div key={attr.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-sm">
                              <span className="font-medium text-fg">{attr.label}</span>
                              <div className="flex items-center gap-3 shrink-0">
                                {cited && (
                                  <button
                                    type="button"
                                    onClick={() => onInspectCitation(cited)}
                                    className="text-xs text-select-text hover:underline"
                                  >
                                    看原回答
                                  </button>
                                )}
                                <span className="font-mono-tabular font-semibold text-fg w-10 text-right">
                                  {attr.weight}%
                                </span>
                              </div>
                            </div>
                            <Progress
                              value={attr.weight}
                              max={100}
                              tone="accent"
                              size="md"
                              showValue={false}
                              aria-label={attr.label}
                            />
                            <p className="text-xs text-fg-muted">{attr.summary}</p>
                          </div>
                        );
                      })}
                    </div>

                    {typeof topic.optimismIndex === 'number' && (
                      <div className="pt-4 border-t border-border space-y-2">
                        <Progress
                          value={topic.optimismIndex}
                          max={100}
                          tone="accent"
                          size="md"
                          label="大家对前景的态度：偏谨慎 ↔ 偏看好"
                          valueText={
                            topic.optimismIndex >= 60
                              ? `整体偏看好 (${topic.optimismIndex}%)`
                              : topic.optimismIndex <= 45
                                ? `整体偏谨慎 (${topic.optimismIndex}%)`
                                : `看法分化 (${topic.optimismIndex}%)`
                          }
                        />
                        <div className="flex justify-between text-xs text-fg-subtle">
                          <span>比较谨慎</span>
                          <span>观望居多</span>
                          <span>比较乐观</span>
                        </div>
                      </div>
                    )}

                    {/* Concise Industry Context (No forced event timeline for analytical topics) */}
                    {topic.factsTimeline.length > 0 && (
                      <div className="pt-4 border-t border-border space-y-2">
                        <div className="text-xs font-semibold text-fg-subtle">相关行业现状参考</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {topic.factsTimeline.map((ctx, i) => (
                            <div
                              key={`${ctx.time}_${i}`}
                              className="p-3 rounded-[12px] bg-subtle ring-1 ring-inset ring-border space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-fg">{ctx.title}</span>
                                <span className="font-mono-tabular text-fg-subtle shrink-0">
                                  {ctx.time}
                                </span>
                              </div>
                              <p className="text-xs text-fg-muted leading-relaxed">{ctx.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Card>

                {topic.insiderInsights && topic.insiderInsights.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {topic.insiderInsights.map((ins, i) => {
                      const cited = findAnswerById(ins.citedAnswerId);
                      return (
                        <Card key={i} variant="elevated" padding="md">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-fg">
                                行内人视角 · {ins.author}
                              </span>
                              {cited && (
                                <button
                                  type="button"
                                  onClick={() => onInspectCitation(cited)}
                                  className="text-select-text hover:underline"
                                >
                                  看原回答
                                </button>
                              )}
                            </div>
                            <div className="text-xs text-fg-subtle">{ins.role}</div>
                            <p className="text-sm text-fg-muted leading-relaxed">{ins.takeaway}</p>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ARCHETYPE C: PLAYBOOK */}
            {topic.archetype === 'playbook' && topic.playbookSteps && (
              <div className="space-y-6">
                {/* Key Principle Callout (Replaces forced timeline — playbooks need the core rule, not a chronology) */}
                {topic.factsTimeline[0] && (
                  <div className="rounded-[18px] bg-surface ring-1 ring-inset ring-[var(--success)]/30 px-4 py-3.5 flex flex-col sm:flex-row sm:items-start gap-2.5">
                    <span className="text-xs font-semibold text-success-text shrink-0 sm:mt-0.5">
                      核心前提
                    </span>
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-fg">{topic.factsTimeline[0].title}</div>
                      <p className="text-fg-muted leading-relaxed">
                        {topic.factsTimeline[0].detail}
                      </p>
                    </div>
                  </div>
                )}

                <Card variant="elevated" padding="lg">
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-fg">
                          实用行动清单（可逐条勾选记牢）
                        </h2>
                        <p className="text-xs text-fg-subtle mt-0.5">
                          提炼自一线专业人士的公认正确做法。
                        </p>
                      </div>
                      <span className="text-xs text-success-text font-medium">
                        全网公认做法（一致度 {Math.round(topic.consensusRate * 100)}%）
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {topic.playbookSteps.map((step) => {
                        const done = Boolean(checkedSteps[step.id]);
                        const cited = findAnswerById(step.citedAnswerId);
                        return (
                          <div
                            key={step.id}
                            className={`p-3.5 rounded-[14px] ring-1 ring-inset transition-colors space-y-2 ${
                              done
                                ? 'ring-[var(--success)]/35 bg-success-soft'
                                : 'ring-border bg-subtle'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pl-7">
                              <span className="text-xs font-mono-tabular font-semibold text-select-text">
                                {step.phase}
                              </span>
                              {cited && (
                                <button
                                  type="button"
                                  onClick={() => onInspectCitation(cited)}
                                  className="text-xs text-select-text hover:underline"
                                >
                                  看原回答
                                </button>
                              )}
                            </div>
                            <Checkbox
                              checked={done}
                              onCheckedChange={(checked) =>
                                setCheckedSteps((prev) => ({
                                  ...prev,
                                  [step.id]: checked,
                                }))
                              }
                              label={
                                <span className={done ? 'line-through text-fg-subtle' : 'font-semibold text-fg'}>
                                  {step.action}
                                </span>
                              }
                              description={step.rationale}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Card>

                {topic.pitfalls && topic.pitfalls.length > 0 && (
                  <div className="rounded-[20px] ring-1 ring-inset ring-[var(--warning)]/35 bg-warning-soft p-5 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-warning-text">
                      <ShieldAlert className="w-4 h-4" />
                      <span>千万别踩的致命误区</span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {topic.pitfalls.map((pit) => {
                        const cited = findAnswerById(pit.citedAnswerId);
                        return (
                          <div
                            key={pit.id}
                            className="p-3.5 rounded-[14px] bg-surface ring-1 ring-inset ring-[var(--warning)]/25 space-y-1.5"
                          >
                            <div className="text-xs font-semibold text-warning-text">
                              {pit.title}
                            </div>
                            <p className="text-xs text-fg-muted leading-relaxed">{pit.risk}</p>
                            {cited && (
                              <button
                                type="button"
                                onClick={() => onInspectCitation(cited)}
                                className="text-xs text-select-text hover:underline"
                              >
                                看原回答
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ARCHETYPE D: BREAKING */}
            {topic.archetype === 'breaking' && topic.crossSources && (
              <div className="space-y-6">
                {/* Chronological Event Timeline belongs specifically to developing events */}
                {topic.factsTimeline.length > 0 && (
                  <Card variant="elevated" padding="lg">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-fg">事件推进时间线</h2>
                        <span className="text-xs text-fg-subtle">按时间顺序梳理已发生节点</span>
                      </div>
                      <Timeline
                        aria-label="事件推进时间线"
                        events={topic.factsTimeline.map((ev, i) => ({
                          id: `${ev.time}_${i}`,
                          title: ev.title,
                          time: ev.time,
                          body: ev.detail,
                          tone: i === topic.factsTimeline.length - 1 ? 'select' : 'neutral',
                        }))}
                      />
                    </div>
                  </Card>
                )}

                <Card variant="elevated" padding="lg">
                  <div className="space-y-4">
                    <h2 className="text-sm font-semibold text-fg">各方说法对照表</h2>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-border text-fg-subtle">
                            <th className="py-2.5 pr-4 font-medium">消息来源</th>
                            <th className="py-2.5 pr-4 font-medium">主要说法</th>
                            <th className="py-2.5 pr-4 font-medium whitespace-nowrap">可信度</th>
                            <th className="py-2.5 font-medium text-right whitespace-nowrap">时间</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {topic.crossSources.map((row, idx) => (
                            <tr key={idx}>
                              <td className="py-3 pr-4 font-semibold text-fg whitespace-nowrap">
                                {row.source}
                              </td>
                              <td className="py-3 pr-4 text-fg-muted leading-relaxed">
                                {row.claim}
                              </td>
                              <td className="py-3 pr-4 whitespace-nowrap">
                                {row.verification === 'confirmed' && (
                                  <Badge tone="success" variant="soft" size="sm" dot>
                                    官方已证实
                                  </Badge>
                                )}
                                {row.verification === 'partial' && (
                                  <Badge tone="warning" variant="soft" size="sm" dot>
                                    单方回应
                                  </Badge>
                                )}
                                {row.verification === 'disputed' && (
                                  <Badge tone="danger" variant="soft" size="sm" dot>
                                    与通报不符
                                  </Badge>
                                )}
                              </td>
                              <td className="py-3 text-right font-mono-tabular text-fg-subtle whitespace-nowrap">
                                {row.timestamp}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </Card>

                {topic.openQuestions && topic.openQuestions.length > 0 && (
                  <Card variant="elevated" padding="lg">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                        <HelpCircle className="w-4 h-4 text-select-text" />
                        <span>目前还没说清的几个问题</span>
                      </div>
                      <ol className="space-y-2 list-decimal list-inside text-sm text-fg-muted">
                        {topic.openQuestions.map((q, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {q}
                          </li>
                        ))}
                      </ol>
                    </div>
                  </Card>
                )}
              </div>
            )}

                </>
              )}
            </section>

            {/* BAND 2B: Universal Representative Evidence Cards (Always present on every topic) */}
            <section aria-label="精选代表回答" className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-fg">精选代表回答</h2>
                  <span className="text-xs text-fg-subtle">· 通用观点证据区</span>
                </div>
                <span className="text-xs text-fg-subtle">每条观点都能点开看原始全文</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {topic.answers
                  .filter((a) => !(stripSarcasm && (a.isSarcasm || a.stance === 'sarcasm')))
                  .map((ans) => {
                    const fb = claimFeedback[ans.answerId];
                    return (
                      <Card
                        key={ans.answerId}
                        variant="elevated"
                        padding="md"
                        className="flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
                            <span className="truncate">
                              <strong className="text-fg font-medium">{ans.author}</strong> ·{' '}
                              {ans.authorTag}
                            </span>
                            <span className="font-mono-tabular shrink-0">
                              {ans.votes.toLocaleString()} 赞
                            </span>
                          </div>
                          <p className="text-sm font-medium text-fg leading-snug">
                            {ans.coreClaim}
                          </p>
                          <p className="text-xs text-fg-muted italic leading-relaxed">
                            {ans.quote}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectCitation(ans)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-select-text hover:underline"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            看原回答全文
                          </button>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onRecordClaimFeedback(ans.answerId, 'on_point')}
                              aria-label={`认可 ${ans.author} 的观点`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ring-1 ring-inset transition-colors ${
                                fb === 'on_point'
                                  ? 'ring-[var(--select)] bg-select-soft text-select-text font-medium'
                                  : 'ring-border text-fg-muted hover:bg-subtle'
                              }`}
                            >
                              <ThumbsUp className="w-3 h-3" />
                              说到点子上
                            </button>
                            <button
                              type="button"
                              onClick={() => onRecordClaimFeedback(ans.answerId, 'logic_doubt')}
                              aria-label={`质疑 ${ans.author} 的逻辑`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ring-1 ring-inset transition-colors ${
                                fb === 'logic_doubt'
                                  ? 'ring-[var(--warning)] bg-warning-soft text-warning-text font-medium'
                                  : 'ring-border text-fg-muted hover:bg-subtle'
                              }`}
                            >
                              <Eye className="w-3 h-3" />
                              存疑
                            </button>
                            <button
                              type="button"
                              onClick={() => onRecordClaimFeedback(ans.answerId, 'dislike_tone')}
                              aria-label={`不喜欢 ${ans.author} 的语气`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs ring-1 ring-inset transition-colors ${
                                fb === 'dislike_tone'
                                  ? 'ring-[var(--danger)] bg-danger-soft text-danger-text font-medium'
                                  : 'ring-border text-fg-muted hover:bg-subtle'
                              }`}
                            >
                              <ThumbsDown className="w-3 h-3" />
                              反感
                            </button>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
              </div>
            </section>
          </div>
        </div>

        {/* LAYER 3: Full-Width Sticky Bottom AI Copilot Tool Dock (Fixed Shell Utility — NOT Article Body) */}
        <footer
          aria-label="固定底部 AI 追问工具条"
          className="sticky bottom-0 z-20 mt-auto w-full bg-surface/95 backdrop-blur-md border-t border-border shadow-[0_-6px_24px_rgba(0,0,0,0.04)]"
        >
          {/* Expandable AI Result Drawer above the dock bar */}
          {hasDockResult && dockResultOpen && (
            <div className="border-b border-border bg-subtle/60 px-5 sm:px-8 py-4 max-h-[42vh] overflow-y-auto">
              <div className="max-w-5xl mx-auto space-y-2.5">
                <div className="flex items-center justify-between text-xs text-fg-subtle">
                  <span className="font-medium text-fg">AI 工具回复</span>
                  <button
                    type="button"
                    onClick={() => setDockResultOpen(false)}
                    className="inline-flex items-center gap-1 text-fg-muted hover:text-fg"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                    收起回复
                  </button>
                </div>
                {(() => {
                  const stageLabels =
                    agUiSteps.length > 0
                      ? agUiSteps.map((s) => FRIENDLY_STEP_NAMES[s.stepName] ?? s.stepName)
                      : ['理解你的问题', '翻阅相关高赞回答', '提炼观点并润色'];
                  const doneCount = agUiSteps.filter((s) => s.status === 'done').length;
                  const currentStage = agUiLoading
                    ? Math.min(doneCount, stageLabels.length - 1)
                    : stageLabels.length - 1;
                  const progressRatio = agUiLoading
                    ? Math.min(
                        0.92,
                        Math.max(0.18, (doneCount + 0.4) / Math.max(1, stageLabels.length))
                      )
                    : 1;

                  return (
                    <GenerationProgress
                      title={agUiModeLabel ? `正在生成 · ${agUiModeLabel}` : 'AI 正在整理回复'}
                      doneTitle={agUiModeLabel || 'AI 回复已完成'}
                      status={agUiError ? 'failed' : agUiLoading ? 'generating' : 'done'}
                      stages={stageLabels}
                      stage={currentStage}
                      progress={progressRatio}
                      output={agUiOutput}
                      error={formatFriendlyCopilotError(agUiError)}
                      defaultOutputOpen={true}
                      onRetry={
                        agUiError
                          ? () =>
                              void handleRunAgUiCopilot(
                                agUiModeLabel.includes('发言') ? 'social_take' : 'followup_qa'
                              )
                          : undefined
                      }
                      className="!max-w-none !bg-surface !shadow-none ring-1 ring-inset ring-border"
                    />
                  );
                })()}
              </div>
            </div>
          )}

          {/* Compact Fixed Full-Width Input & Action Bar */}
          <div className="px-5 sm:px-8 py-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRunAgUiCopilot('followup_qa');
              }}
              className="max-w-5xl mx-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
            >
              <div className="flex items-center gap-2 shrink-0 text-xs font-medium text-fg-subtle">
                <MessageSquare className="w-4 h-4 text-select-text shrink-0" />
                <span className="whitespace-nowrap">AI 追问工具条</span>
                {hasDockResult && !dockResultOpen && (
                  <button
                    type="button"
                    onClick={() => setDockResultOpen(true)}
                    className="inline-flex items-center gap-0.5 text-select-text hover:underline"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    查看回复
                  </button>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <Input
                  aria-label="针对这个话题继续提问"
                  placeholder="针对当前话题继续追问，例如：类似情况法院一般怎么判？"
                  size="sm"
                  clearable
                  value={qaInput}
                  onValueChange={setQaInput}
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={agUiLoading || !qaInput.trim()}
                >
                  提问
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={agUiLoading}
                  onClick={() => handleRunAgUiCopilot('social_take')}
                >
                  {agUiLoading ? '生成中...' : '写 3 句发言'}
                </Button>
              </div>
            </form>
          </div>
        </footer>
      </section>
    </div>
  );
}
