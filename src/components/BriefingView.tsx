import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  ArrowUpToLine,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ThumbsUp,
} from 'lucide-react';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  FilterChips,
  IconButton,
  Progress,
  Tabs,
  Tooltip,
} from './uistacks';
import {
  ARCHETYPE_META,
  ARCHETYPE_ORDER,
  buildUnifiedCardBrief,
  computeTopicAffinityScore,
  filterTopicsByArchetype,
  getDomainLabel,
  type CategoryFilter,
  type DailySortMode,
} from '../domain/analytics';
import {
  computeRefreshProgressPct,
  countCompletedSteps,
  type RefreshSessionState,
} from '../domain/refreshWorkflow';
import type {
  BriefingLayoutSettings,
  TopicItem,
  UserProfile,
  UserStanceChoice,
} from '../domain/types';

type DailyFilter = 'all' | 'unread' | 'tracked' | 'read';

interface BriefingViewProps {
  topics: TopicItem[];
  profile: UserProfile;
  neutralMode: boolean;
  sortMode: DailySortMode;
  categoryFilter: CategoryFilter;
  layoutSettings: BriefingLayoutSettings;
  userStances: Record<string, UserStanceChoice>;
  lastUpdatedLabel: string;
  refreshState: RefreshSessionState;
  lastRefreshNotice: string | null;
  onDismissRefreshNotice: () => void;
  onChangeSortMode: (mode: DailySortMode) => void;
  onChangeCategoryFilter: (category: CategoryFilter) => void;
  onRecordStance: (topic: TopicItem, choice: UserStanceChoice) => void;
  onMoveTopic: (topicId: string, direction: 'up' | 'down' | 'top') => void;
  onDragReorderTopic: (draggedId: string, targetId: string) => void;
  onSelectTopic: (topicId: string) => void;
  onToggleRead: (topicId: string) => void;
  onToggleTrack: (topicId: string) => void;
  onToggleMute: (topicId: string) => void;
  onRestoreMuted: () => void;
  onOpenRefreshDialog: () => void;
  onResumeRefresh: () => void;
  onPauseRefresh: () => void;
  onRequestCancelRefresh: () => void;
  onOpenOnboarding: () => void;
}

const SORT_OPTIONS: Array<{ value: DailySortMode; label: string }> = [
  { value: 'preference', label: '按偏好' },
  { value: 'hot_rank', label: '按热度' },
  { value: 'read_time', label: '省时优先' },
  { value: 'custom', label: '自定义' },
];

const SORT_HEADER_TEXT: Record<DailySortMode, string> = {
  preference: '已按你的兴趣偏好排序',
  hot_rank: '按全网热度排序',
  read_time: '按阅读耗时从短到长排序',
  custom: '已按你的自定义顺序排列',
};

interface TopicUnifiedBriefProps {
  topic: TopicItem;
  layoutSettings: BriefingLayoutSettings;
  userStance?: UserStanceChoice;
  isManuallyRevealed: boolean;
  onRevealRatio: () => void;
  onVoteSide: (choice: 'pro' | 'con') => void;
}

function TopicUnifiedBrief({
  topic,
  layoutSettings,
  userStance,
  isManuallyRevealed,
  onRevealRatio,
  onVoteSide,
}: TopicUnifiedBriefProps) {
  const brief = useMemo(() => buildUnifiedCardBrief(topic), [topic]);
  const meta = ARCHETYPE_META[topic.archetype];
  const isControversy = topic.archetype === 'controversy';
  const isCompact = layoutSettings.density === 'compact';

  const isRatioHidden =
    isControversy &&
    layoutSettings.blindControversyRatio &&
    !userStance &&
    !isManuallyRevealed;

  const extensionToneClass =
    brief.extension.tone === 'select'
      ? 'border-l-[var(--select)] bg-select-soft/50 text-fg-muted'
      : brief.extension.tone === 'warning'
        ? 'border-l-[var(--warning)] bg-warning-soft/75 text-fg-muted'
        : brief.extension.tone === 'success'
          ? 'border-l-[var(--success)] bg-success-soft/75 text-fg-muted'
          : 'border-l-fg-subtle bg-subtle text-fg-muted';

  const extensionKickerClass =
    brief.extension.tone === 'select'
      ? 'text-select-text'
      : brief.extension.tone === 'warning'
        ? 'text-warning-text'
        : brief.extension.tone === 'success'
          ? 'text-success-text'
          : 'text-fg';

  return (
    <div className={isCompact ? 'space-y-2.5' : 'space-y-3'}>
      {/* Shared Core Header Anchor */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-fg">{brief.coreHeading}</span>

        {isRatioHidden ? (
          <div className="flex items-center gap-2.5">
            <Tooltip
              size="md"
              delay={100}
              placement="top"
              title="双方比例已默认隐藏"
              content={
                <span className="block space-y-1.5">
                  <span className="block">
                    {brief.coreMetric}（{brief.slots.map((s) => `${s.label} ${s.percent ?? 0}%`).join(' / ')}）
                  </span>
                  <span className="block opacity-85">
                    点击下方任意一方支持后立即展开完整比例条；也可点右侧直接查看。
                  </span>
                </span>
              }
            >
              <span
                tabIndex={0}
                className="inline-flex items-center gap-1 font-mono-tabular text-fg-subtle hover:text-fg cursor-help underline decoration-dotted underline-offset-4 outline-none focus-visible:text-select-text"
              >
                <Lock className="w-3 h-3 shrink-0" />
                <span>{brief.hiddenCoreMetric ?? '比例已隐藏 · 悬浮预览'}</span>
              </span>
            </Tooltip>

            <button
              type="button"
              onClick={onRevealRatio}
              className="text-select-text font-medium hover:underline whitespace-nowrap"
            >
              直接看比例
            </button>
          </div>
        ) : (
          <span className="font-mono-tabular text-fg-subtle truncate">{brief.coreMetric}</span>
        )}
      </div>

      {/* Unified 2-Column Core Summary Anchor (Identical layout across all 4 categories) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {brief.slots.map((slot, i) => {
          const isVotedSide = Boolean(slot.stanceKey && userStance === slot.stanceKey);
          const sideTitleShort = slot.stanceKey === 'pro' ? '支持正方' : '支持反方';

          return (
            <div
              key={`${topic.id}_slot_${i}`}
              className={`${isCompact ? 'p-2.5 space-y-1.5' : 'p-3 space-y-2'} rounded-[14px] flex flex-col justify-between transition-colors ${
                isVotedSide
                  ? 'bg-select-soft/65 ring-1 ring-inset ring-[var(--select)]/45'
                  : slot.tone === 'accent'
                    ? 'bg-select-soft/40'
                    : 'bg-subtle'
              }`}
            >
              <div className={isCompact ? 'space-y-1.5' : 'space-y-2'}>
                {isRatioHidden && slot.stanceKey ? (
                  /* Blind-Ratio Header with Hover-for-Details Tooltip */
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-fg truncate">{slot.label}</span>
                      <Tooltip
                        size="md"
                        delay={90}
                        placement="top"
                        title={`${slot.label} · 隐藏详情`}
                        content={
                          <span className="block space-y-1.5">
                            <span className="block font-medium text-[var(--inverse-fg)]">
                              当前占比 {slot.percent ?? 0}% · {slot.sampleCount ?? 0} 条观点 ·{' '}
                              {(slot.votes ?? 0).toLocaleString()} 赞
                            </span>
                            <span className="block leading-relaxed">{slot.summary}</span>
                            {slot.topQuote && (
                              <span className="block italic opacity-85">
                                {slot.topAuthor ? `${slot.topAuthor}：` : ''}
                                {slot.topQuote}
                              </span>
                            )}
                          </span>
                        }
                      >
                        <span
                          tabIndex={0}
                          aria-label={`${slot.label}隐藏比例详情，鼠标悬浮可查看`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[7px] bg-surface/90 ring-1 ring-inset ring-border text-[11px] font-medium text-fg-muted hover:text-fg hover:ring-[var(--select)]/45 cursor-help shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)]"
                        >
                          <EyeOff className="w-3 h-3 shrink-0" />
                          <span>已隐藏</span>
                        </span>
                      </Tooltip>
                    </div>

                    {/* Masked Ratio Bar — also hoverable for details */}
                    <Tooltip
                      size="md"
                      delay={90}
                      placement="top"
                      title={`${slot.label} · 隐藏占比预览`}
                      content={
                        <span className="block space-y-1">
                          <span className="block font-medium text-[var(--inverse-fg)]">
                            隐藏比例：{slot.percent ?? 0}%（{(slot.votes ?? 0).toLocaleString()} 赞）
                          </span>
                          <span className="block">点击下方「{sideTitleShort}」即可正式表态并展开完整比例对比。</span>
                        </span>
                      }
                    >
                      <div
                        tabIndex={0}
                        aria-label={`${slot.label}比例条已隐藏，悬浮查看预览`}
                        className="h-[5px] w-full rounded-full bg-track/90 overflow-hidden cursor-help flex items-center gap-1 px-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)]"
                      >
                        <span className="h-[3px] flex-1 rounded-full bg-fg-subtle/20" />
                        <span className="h-[3px] w-8 rounded-full bg-fg-subtle/30" />
                        <span className="h-[3px] w-12 rounded-full bg-fg-subtle/15" />
                      </div>
                    </Tooltip>
                  </div>
                ) : typeof slot.percent === 'number' ? (
                  <Progress
                    value={slot.percent}
                    max={100}
                    tone={slot.tone === 'accent' || isVotedSide ? 'accent' : 'default'}
                    size="sm"
                    label={slot.label}
                    valueText={`${slot.percent}%`}
                  />
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          slot.tone === 'accent' ? meta.dotClass : 'bg-fg-subtle'
                        }`}
                      />
                      <span className="truncate">{slot.label}</span>
                    </div>
                    <div className="h-[3px] w-full rounded-full bg-track overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          slot.tone === 'accent' ? meta.dotClass : 'bg-fg-subtle/50'
                        }`}
                        style={{ width: slot.tone === 'accent' ? '64%' : '42%' }}
                      />
                    </div>
                  </div>
                )}

                <p
                  className={`text-xs text-fg-muted leading-relaxed ${
                    isCompact ? 'line-clamp-1' : 'line-clamp-2'
                  }`}
                >
                  {slot.summary}
                </p>
              </div>

              {/* Controversy Interactive Support Action */}
              {isControversy && slot.stanceKey && (
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  {isRatioHidden ? (
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={<ThumbsUp />}
                      onClick={() => onVoteSide(slot.stanceKey!)}
                      className="w-full justify-center"
                    >
                      {sideTitleShort}并看比例
                    </Button>
                  ) : isVotedSide ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-select-text">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      你已支持此方
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onVoteSide(slot.stanceKey!)}
                      className="text-[11px] font-medium text-fg-subtle hover:text-select-text transition-colors"
                    >
                      {userStance ? `改选${sideTitleShort}` : sideTitleShort}
                    </button>
                  )}

                  {!isRatioHidden && typeof slot.votes === 'number' && (
                    <span className="text-[11px] font-mono-tabular text-fg-subtle shrink-0">
                      {slot.votes.toLocaleString()} 赞
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tactile Category-Specific Extension Strip (Configurable in Layout Settings) */}
      {layoutSettings.showExtensionStrip && (
        isRatioHidden && brief.extension.hiddenText ? (
          <Tooltip
            size="md"
            delay={90}
            placement="top"
            title={`${brief.extension.kicker} · 隐藏详情`}
            content={
              <span className="block space-y-1">
                <span className="block font-medium text-[var(--inverse-fg)]">
                  {brief.extension.text}
                </span>
                <span className="block opacity-85">表态或点击“直接看比例”后将常驻展示此项。</span>
              </span>
            }
            className="w-full"
          >
            <div
              tabIndex={0}
              className={`w-full px-3 py-2 rounded-[12px] border-l-2 flex items-center justify-between gap-2 text-xs cursor-help outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${extensionToneClass}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className={`font-semibold shrink-0 whitespace-nowrap ${extensionKickerClass}`}>
                  {brief.extension.kicker}
                </span>
                <span aria-hidden="true" className="text-border">
                  |
                </span>
                <span className="truncate">{brief.extension.hiddenText}</span>
              </span>
              <Eye className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
            </div>
          </Tooltip>
        ) : (
          <div
            className={`px-3 py-2 rounded-[12px] border-l-2 flex items-center gap-2 text-xs ${extensionToneClass}`}
          >
            <span className={`font-semibold shrink-0 whitespace-nowrap ${extensionKickerClass}`}>
              {brief.extension.kicker}
            </span>
            <span aria-hidden="true" className="text-border">
              |
            </span>
            <span className="truncate">{brief.extension.text}</span>
          </div>
        )
      )}
    </div>
  );
}

export function BriefingView({
  topics,
  profile,
  neutralMode,
  sortMode,
  categoryFilter,
  layoutSettings,
  userStances,
  lastUpdatedLabel,
  refreshState,
  lastRefreshNotice,
  onDismissRefreshNotice,
  onChangeSortMode,
  onChangeCategoryFilter,
  onRecordStance,
  onMoveTopic,
  onDragReorderTopic,
  onSelectTopic,
  onToggleRead,
  onToggleTrack,
  onToggleMute,
  onRestoreMuted,
  onOpenRefreshDialog,
  onResumeRefresh,
  onPauseRefresh,
  onRequestCancelRefresh,
  onOpenOnboarding,
}: BriefingViewProps) {
  const [filter, setFilter] = useState<DailyFilter>('all');
  const [confirmMuteId, setConfirmMuteId] = useState<string | null>(null);
  const [expandedReadIds, setExpandedReadIds] = useState<Record<string, boolean>>({});
  const [revealedRatioIds, setRevealedRatioIds] = useState<Record<string, boolean>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmMuteId) return;
    const timer = window.setTimeout(() => setConfirmMuteId(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmMuteId]);

  const visibleTopics = useMemo(() => topics.filter((t) => !t.muted), [topics]);
  const mutedCount = topics.length - visibleTopics.length;

  const categoryScopedTopics = useMemo(
    () => filterTopicsByArchetype(visibleTopics, categoryFilter),
    [visibleTopics, categoryFilter]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<TopicItem['archetype'], number> = {
      controversy: 0,
      analysis: 0,
      playbook: 0,
      breaking: 0,
    };
    for (const t of visibleTopics) {
      counts[t.archetype] += 1;
    }
    return counts;
  }, [visibleTopics]);

  const readTopicsAll = useMemo(
    () => categoryScopedTopics.filter((t) => t.read),
    [categoryScopedTopics]
  );
  const unreadTopicsAll = useMemo(
    () => categoryScopedTopics.filter((t) => !t.read),
    [categoryScopedTopics]
  );
  const trackedTopicsAll = useMemo(
    () => categoryScopedTopics.filter((t) => t.tracked),
    [categoryScopedTopics]
  );

  const activeMainCards = useMemo(() => {
    if (!layoutSettings.autoCollapseRead) {
      if (filter === 'read') return readTopicsAll;
      if (filter === 'unread') return unreadTopicsAll;
      if (filter === 'tracked') return trackedTopicsAll;
      return categoryScopedTopics;
    }
    if (filter === 'read') return [];
    if (filter === 'tracked') return unreadTopicsAll.filter((t) => t.tracked);
    return unreadTopicsAll;
  }, [
    layoutSettings.autoCollapseRead,
    filter,
    readTopicsAll,
    unreadTopicsAll,
    trackedTopicsAll,
    categoryScopedTopics,
  ]);

  const collapsedReadCards = useMemo(() => {
    if (!layoutSettings.autoCollapseRead) return [];
    if (filter === 'unread') return [];
    if (filter === 'tracked') return readTopicsAll.filter((t) => t.tracked);
    return readTopicsAll;
  }, [layoutSettings.autoCollapseRead, filter, readTopicsAll]);

  const isBackgroundActive =
    !refreshState.modalOpen &&
    (refreshState.phase === 'running' || refreshState.phase === 'paused');
  const completedSteps = countCompletedSteps(refreshState.plan);
  const totalSteps = refreshState.plan?.steps.length ?? 4;
  const progressPct = computeRefreshProgressPct(refreshState);

  const refreshButtonLabel =
    refreshState.phase === 'running'
      ? `刷新中 (${progressPct}%)`
      : refreshState.phase === 'paused'
        ? `已暂停 (${completedSteps}/${totalSteps}) · 查看`
        : '刷新热榜';

  const isCustomSort = sortMode === 'custom';
  const isSingleColumn = layoutSettings.columns === 1;
  const isCompact = layoutSettings.density === 'compact';
  const hasActiveFilter = filter !== 'all' || categoryFilter !== 'all';
  const matchedTopicCount = activeMainCards.length + collapsedReadCards.length;

  const toggleReadExpand = (topicId: string) => {
    setExpandedReadIds((prev) => ({ ...prev, [topicId]: !prev[topicId] }));
  };

  return (
    <div className={`${isSingleColumn ? 'max-w-4xl' : 'max-w-6xl'} mx-auto space-y-6 transition-[max-width]`}>
      {/* Daily Report Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
            <span>2026年12月7日 · 星期一</span>
            <span aria-hidden="true">·</span>
            <span>{lastUpdatedLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{SORT_HEADER_TEXT[sortMode]}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            今日日报
          </h1>
          <p className="text-sm text-fg-muted max-w-2xl">
            今天发生了什么、大家都在争论什么，一屏看懂；正反热议默认先隐藏比例，表态后再展开对比。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button variant="secondary" size="sm" onClick={onOpenOnboarding}>
            3 题快速了解我
          </Button>
          <Button
            variant="primary"
            size="sm"
            leadingIcon={
              <RefreshCw className={refreshState.phase === 'running' ? 'animate-spin' : ''} />
            }
            onClick={onOpenRefreshDialog}
          >
            {refreshButtonLabel}
          </Button>
        </div>
      </div>

      {/* Minimized Background Refresh Banner (Running or Paused) */}
      {isBackgroundActive && (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-[16px] ring-1 ring-inset text-xs ${
            refreshState.phase === 'paused'
              ? 'ring-[var(--warning)]/35 bg-warning-soft text-warning-text'
              : 'ring-[var(--select)]/35 bg-select-soft text-select-text'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {refreshState.phase === 'paused' ? (
              <Pause className="w-4 h-4 shrink-0" />
            ) : (
              <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
            )}
            <span className="font-medium truncate">
              {refreshState.phase === 'paused'
                ? `热榜刷新已暂停（已完成 ${completedSteps}/${totalSteps} 步），进度已暂存，当前日报不受影响`
                : `正在后台刷新热榜（已完成 ${completedSteps}/${totalSteps} 步 · ${progressPct}%）`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {refreshState.phase === 'paused' ? (
              <Button variant="primary" size="xs" leadingIcon={<Play />} onClick={onResumeRefresh}>
                继续刷新
              </Button>
            ) : (
              <Button variant="secondary" size="xs" leadingIcon={<Pause />} onClick={onPauseRefresh}>
                暂停
              </Button>
            )}
            <Button variant="secondary" size="xs" onClick={onOpenRefreshDialog}>
              展开详情
            </Button>
            <Button
              variant="ghost"
              size="xs"
              onClick={onRequestCancelRefresh}
              className="!text-danger-text"
            >
              取消
            </Button>
          </div>
        </div>
      )}

      {/* Last Refresh Outcome Notice (UI Stacks AlertBanner) */}
      {lastRefreshNotice && !isBackgroundActive && (
        <AlertBanner
          variant="success"
          title={lastRefreshNotice}
          dismissible
          dismissLabel="知道了"
          onOpenChange={(open) => {
            if (!open) onDismissRefreshNotice();
          }}
        />
      )}

      {/* Unified Filter & Sort Control Bar */}
      <section
        aria-label="日报筛选与排序"
        className="rounded-[18px] bg-surface shadow-[var(--shadow-hairline)] overflow-hidden"
      >
        {/* Row 1: Reading Status + Sort Order */}
        <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="text-xs font-medium text-fg-subtle whitespace-nowrap w-8 shrink-0">
              状态
            </span>
            <Tabs
              variant="pill"
              size="sm"
              label="按阅读状态筛选"
              value={filter}
              onValueChange={(val) => setFilter(val as DailyFilter)}
              items={[
                { value: 'all', label: '全部', count: categoryScopedTopics.length },
                { value: 'unread', label: '未读', count: unreadTopicsAll.length },
                { value: 'tracked', label: '已追踪', count: trackedTopicsAll.length },
                { value: 'read', label: '已读', count: readTopicsAll.length },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
            <span className="text-xs font-medium text-fg-subtle whitespace-nowrap w-8 lg:w-auto shrink-0">
              排序
            </span>
            <Tabs
              variant="pill"
              size="sm"
              label="日报卡片排序方式"
              value={sortMode}
              onValueChange={(val) => onChangeSortMode(val as DailySortMode)}
              items={SORT_OPTIONS}
            />
          </div>
        </div>

        {/* Row 2: Topic Category + Result Summary & Contextual Reset */}
        <div className="px-4 py-2.5 border-t border-border/70 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="text-xs font-medium text-fg-subtle whitespace-nowrap w-8 shrink-0">
              分类
            </span>
            <FilterChips
              aria-label="按话题分类筛选"
              size="sm"
              multiple={false}
              all="全部分类"
              allCount={visibleTopics.length}
              clearLabel={false}
              value={categoryFilter === 'all' ? [] : [categoryFilter]}
              onValueChange={(vals) =>
                onChangeCategoryFilter((vals[0] as CategoryFilter | undefined) ?? 'all')
              }
              options={ARCHETYPE_ORDER.map((id) => {
                const m = ARCHETYPE_META[id];
                return {
                  value: id,
                  label: m.label,
                  count: categoryCounts[id],
                  icon: (
                    <span
                      aria-hidden="true"
                      className={`inline-block w-2 h-2 rounded-full ${m.dotClass}`}
                    />
                  ),
                };
              })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 md:justify-end">
            <span className="text-xs text-fg-subtle font-mono-tabular whitespace-nowrap">
              {hasActiveFilter
                ? `匹配 ${matchedTopicCount} 条 · 已读 ${readTopicsAll.length} / ${categoryScopedTopics.length}`
                : `共 ${categoryScopedTopics.length} 条 · 已读 ${readTopicsAll.length}`}
            </span>

            {hasActiveFilter && (
              <Button
                variant="ghost"
                size="xs"
                leadingIcon={<RotateCcw />}
                onClick={() => {
                  setFilter('all');
                  onChangeCategoryFilter('all');
                }}
              >
                清空筛选
              </Button>
            )}

            {mutedCount > 0 && (
              <Button
                variant="ghost"
                size="xs"
                leadingIcon={<RotateCcw />}
                onClick={onRestoreMuted}
              >
                恢复隐藏 ({mutedCount})
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Custom Reorder Helper Strip */}
      {isCustomSort && activeMainCards.length > 1 && (
        <Card variant="outline" padding="sm" className="!rounded-[16px]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
            <div className="flex items-center gap-2">
              <GripVertical className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
              <span>
                当前为自定义排序模式：可拖动卡片，或点卡片右上角的前移 / 后移 / 置顶按钮调整顺序。
              </span>
            </div>
            <button
              type="button"
              onClick={() => onChangeSortMode('preference')}
              className="text-select-text font-medium hover:underline whitespace-nowrap"
            >
              恢复按偏好排序
            </button>
          </div>
        </Card>
      )}

      {/* Empty State (UI Stacks EmptyState) */}
      {activeMainCards.length === 0 && collapsedReadCards.length === 0 && (
        <Card variant="elevated" padding="lg">
          <EmptyState
            variant="no-results"
            size="sm"
            title={
              categoryFilter !== 'all'
                ? `「${ARCHETYPE_META[categoryFilter].label}」分类下暂无符合条件的话题`
                : filter === 'unread'
                  ? '今日日报已全部读完'
                  : filter === 'tracked'
                    ? '你还没有追踪任何话题'
                    : filter === 'read'
                      ? '还没有标记已读的话题'
                      : '当前日报列表为空'
            }
            description={
              categoryFilter !== 'all'
                ? '可切换回“全部分类”或放宽上方阅读状态筛选。'
                : filter === 'unread'
                  ? '可以切到“全部”或“已读”展开回看，或点击右上角“刷新热榜”拉取最新动态。'
                  : '切换回“全部”即可浏览今日重点热点卡片。'
            }
            primaryAction={{
              label: categoryFilter !== 'all' ? '查看全部分类' : '查看全部日报',
              onClick: () => {
                setFilter('all');
                onChangeCategoryFilter('all');
              },
            }}
          />
        </Card>
      )}

      {/* Active Cards Grid (Configurable 1-Column or 2-Column) */}
      {activeMainCards.length > 0 && (
        <div
          data-layout-columns={layoutSettings.columns}
          className={
            isSingleColumn
              ? 'grid grid-cols-1 gap-5'
              : 'grid grid-cols-1 xl:grid-cols-2 gap-5 items-stretch'
          }
        >
          {activeMainCards.map((topic, idx) => {
            const affinityPct = Math.round(computeTopicAffinityScore(topic, profile) * 100);
            const isHighAffinity = !neutralMode && affinityPct >= 85;
            const isRagebaitWarning = !neutralMode && topic.ragebaitRisk >= 0.7;
            const isConfirmingMute = confirmMuteId === topic.id;
            const isDropTarget = dragOverId === topic.id && draggingId !== topic.id;

            return (
              <article
                key={topic.id}
                draggable={isCustomSort}
                onDragStart={() => {
                  if (!isCustomSort) return;
                  setDraggingId(topic.id);
                }}
                onDragOver={(e) => {
                  if (!isCustomSort || !draggingId) return;
                  e.preventDefault();
                  if (dragOverId !== topic.id) setDragOverId(topic.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === topic.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  if (!isCustomSort || !draggingId) return;
                  e.preventDefault();
                  onDragReorderTopic(draggingId, topic.id);
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                className={`rounded-[20px] bg-surface ${
                  isCompact ? 'p-4 gap-3.5' : 'p-6 gap-5'
                } flex flex-col justify-between transition-all ${
                  isDropTarget
                    ? 'ring-2 ring-[var(--select)] shadow-[var(--shadow-overlay)]'
                    : 'shadow-[var(--shadow-card)]'
                } ${draggingId === topic.id ? 'opacity-60' : ''} ${
                  topic.read && !layoutSettings.autoCollapseRead ? 'opacity-80' : ''
                }`}
              >
                <div className={isCompact ? 'space-y-3' : 'space-y-4'}>
                  {/* Top Meta Row + Explicit Category Anchor + Optional Reorder Controls */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-subtle">
                      {isCustomSort && (
                        <GripVertical
                          className="w-3.5 h-3.5 text-fg-subtle cursor-grab shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="font-mono-tabular font-semibold text-fg">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{topic.source}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getDomainLabel(topic.domain)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">约 {topic.readMinutes} 分钟</span>
                      {topic.read && !layoutSettings.autoCollapseRead && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-success-text font-medium">已读</span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${ARCHETYPE_META[topic.archetype].accentTextClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-2 h-2 rounded-full ${ARCHETYPE_META[topic.archetype].dotClass}`}
                        />
                        {ARCHETYPE_META[topic.archetype].label}
                      </span>

                      {isCustomSort && (
                        <div className="flex items-center gap-1">
                          <Tooltip content="置顶到第一位" size="sm">
                            <IconButton
                              variant="soft"
                              size="xs"
                              disabled={idx === 0}
                              onClick={() => onMoveTopic(topic.id, 'top')}
                              aria-label={`置顶：${topic.title}`}
                            >
                              <ArrowUpToLine />
                            </IconButton>
                          </Tooltip>
                          <Tooltip content="前移一位" size="sm">
                            <IconButton
                              variant="soft"
                              size="xs"
                              disabled={idx === 0}
                              onClick={() => onMoveTopic(topic.id, 'up')}
                              aria-label={`前移：${topic.title}`}
                            >
                              <ArrowUp />
                            </IconButton>
                          </Tooltip>
                          <Tooltip content="后移一位" size="sm">
                            <IconButton
                              variant="soft"
                              size="xs"
                              disabled={idx === activeMainCards.length - 1}
                              onClick={() => onMoveTopic(topic.id, 'down')}
                              aria-label={`后移：${topic.title}`}
                            >
                              <ArrowDown />
                            </IconButton>
                          </Tooltip>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Headline + Event Description */}
                  <div className="space-y-2">
                    <h2
                      className={`${
                        isCompact ? 'text-[16px]' : 'text-[18px]'
                      } font-semibold text-fg leading-snug tracking-[-0.015em]`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectTopic(topic.id)}
                        className="text-left hover:text-select-text transition-colors focus-visible:outline-none focus-visible:underline"
                      >
                        {topic.title}
                      </button>
                    </h2>

                    <p
                      className={`text-sm text-fg-muted leading-relaxed ${
                        isCompact ? 'line-clamp-2' : ''
                      }`}
                    >
                      {topic.oneLineFact}
                    </p>

                    {(isHighAffinity || isRagebaitWarning) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        {isHighAffinity && (
                          <span className="inline-flex items-center gap-1 font-medium text-select-text">
                            <Sparkles className="w-3.5 h-3.5" />
                            很符合你的关注
                          </span>
                        )}
                        {isRagebaitWarning && (
                          <span className="inline-flex items-center gap-1 font-medium text-warning-text">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            争议情绪较高（已过滤玩梗水贴）
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Unified Core Summary + Blind-Ratio Controversy Voting + Category Extension Strip */}
                  <div className={`${isCompact ? 'pt-3' : 'pt-4'} border-t border-border`}>
                    <TopicUnifiedBrief
                      topic={topic}
                      layoutSettings={layoutSettings}
                      userStance={userStances[topic.id]}
                      isManuallyRevealed={Boolean(revealedRatioIds[topic.id])}
                      onRevealRatio={() =>
                        setRevealedRatioIds((prev) => ({ ...prev, [topic.id]: true }))
                      }
                      onVoteSide={(choice) => {
                        onRecordStance(topic, choice);
                        setRevealedRatioIds((prev) => ({ ...prev, [topic.id]: true }));
                      }}
                    />
                  </div>
                </div>

                {/* Card Bottom Action Bar (UI Stacks Buttons) */}
                <div
                  className={`${
                    isCompact ? 'pt-3' : 'pt-4'
                  } border-t border-border flex flex-wrap items-center justify-between gap-2.5`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={<Check />}
                      aria-label={
                        topic.read ? `标为未读：${topic.title}` : `标记已读：${topic.title}`
                      }
                      onClick={() => {
                        setConfirmMuteId(null);
                        onToggleRead(topic.id);
                      }}
                    >
                      {topic.read ? '标为未读' : '标已读'}
                    </Button>

                    <Button
                      variant={topic.tracked ? 'outline' : 'secondary'}
                      size="xs"
                      leadingIcon={<Bookmark />}
                      aria-label={
                        topic.tracked ? `取消追踪：${topic.title}` : `追踪进展：${topic.title}`
                      }
                      onClick={() => onToggleTrack(topic.id)}
                      className={
                        topic.tracked
                          ? '!bg-select-soft !text-select-text !border-transparent'
                          : ''
                      }
                    >
                      {topic.tracked ? '已追踪' : '追踪'}
                    </Button>

                    {/* Inline button-level confirmation for 少看 */}
                    {isConfirmingMute ? (
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="destructive"
                          size="xs"
                          leadingIcon={<EyeOff />}
                          aria-label={`确认少看：${topic.title}`}
                          onClick={() => {
                            setConfirmMuteId(null);
                            onToggleMute(topic.id);
                          }}
                        >
                          确认少看
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setConfirmMuteId(null)}
                        >
                          取消
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost"
                        size="xs"
                        leadingIcon={<EyeOff />}
                        aria-label={`少看：${topic.title}`}
                        onClick={() => setConfirmMuteId(topic.id)}
                        className="!text-fg-muted hover:!text-fg"
                      >
                        少看
                      </Button>
                    )}
                  </div>

                  <Button
                    variant="primary"
                    size="xs"
                    trailingIcon={<ArrowUpRight />}
                    onClick={() => onSelectTopic(topic.id)}
                  >
                    {topic.tier === 'tier1_deep' ? '进入深读' : '展开深读'}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Collapsed Read Cards Section (Automatically folded when autoCollapseRead is enabled) */}
      {collapsedReadCards.length > 0 && (
        <section aria-label="已读折叠话题" className="space-y-3 pt-2">
          <div className="flex items-center justify-between text-xs text-fg-subtle">
            <span className="font-medium text-fg-muted">
              已读话题（已自动折叠 · {collapsedReadCards.length} 条）
            </span>
            <span>点击“展开”可回看卡片内容，或标为未读恢复到上方</span>
          </div>

          <div className="space-y-2.5">
            {collapsedReadCards.map((topic) => {
              const isExpanded = Boolean(expandedReadIds[topic.id]);
              return (
                <article
                  key={topic.id}
                  data-read-collapsed={!isExpanded ? 'true' : 'false'}
                  className="rounded-[16px] bg-surface shadow-[var(--shadow-hairline)] overflow-hidden"
                >
                  {/* Compact Collapsed Header Row */}
                  <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${ARCHETYPE_META[topic.archetype].accentTextClass}`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full ${ARCHETYPE_META[topic.archetype].dotClass}`}
                        />
                        {ARCHETYPE_META[topic.archetype].label}
                      </span>
                      <span aria-hidden="true" className="text-border">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleReadExpand(topic.id)}
                        className="text-sm font-medium text-fg-muted hover:text-fg truncate text-left transition-colors"
                      >
                        {topic.title}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-expanded={isExpanded}
                        leadingIcon={isExpanded ? <ChevronUp /> : <ChevronDown />}
                        onClick={() => toggleReadExpand(topic.id)}
                      >
                        {isExpanded ? '收起' : '展开'}
                      </Button>

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onToggleRead(topic.id)}
                      >
                        标为未读
                      </Button>

                      <Button
                        variant="ghost"
                        size="xs"
                        trailingIcon={<ArrowUpRight />}
                        onClick={() => onSelectTopic(topic.id)}
                        className="!text-select-text"
                      >
                        进入深读
                      </Button>
                    </div>
                  </div>

                  {/* Expanded Body */}
                  {isExpanded && (
                    <div className="px-5 py-4 border-t border-border space-y-4 bg-surface">
                      <p className="text-sm text-fg-muted leading-relaxed">
                        {topic.oneLineFact}
                      </p>
                      <TopicUnifiedBrief
                        topic={topic}
                        layoutSettings={layoutSettings}
                        userStance={userStances[topic.id]}
                        isManuallyRevealed={Boolean(revealedRatioIds[topic.id])}
                        onRevealRatio={() =>
                          setRevealedRatioIds((prev) => ({ ...prev, [topic.id]: true }))
                        }
                        onVoteSide={(choice) => {
                          onRecordStance(topic, choice);
                          setRevealedRatioIds((prev) => ({ ...prev, [topic.id]: true }));
                        }}
                      />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
