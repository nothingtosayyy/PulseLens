import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  LayoutDashboard,
  LayoutGrid,
  Menu,
  Newspaper,
  Settings,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Kbd, Switch, ThemeToggle } from './components/uistacks';
import { runPulseAgUiAction } from './agent/pulseAgUiClient';
import { AgentHubView } from './components/AgentHubView';
import { ArchiveView } from './components/ArchiveView';
import { BriefingView } from './components/BriefingView';
import { CitationDialog } from './components/CitationDialog';
import { CognitiveCompassView } from './components/CognitiveCompassView';
import { LayoutSettingsView } from './components/LayoutSettingsView';
import { OnboardingDialog } from './components/OnboardingDialog';
import { RefreshHotlistDialog } from './components/RefreshHotlistDialog';
import { TopicWorkbenchView } from './components/TopicWorkbenchView';
import {
  INITIAL_BRIEFING_LAYOUT,
  applyDampedProfilePatch,
  moveTopicInOrder,
  reorderTopicByDrag,
  sortTopicsForDaily,
  type CategoryFilter,
  type DailySortMode,
} from './domain/analytics';
import {
  applyRefreshOutcomeToTopics,
  countCompletedSteps,
  createInitialRefreshState,
  reduceRefreshState,
} from './domain/refreshWorkflow';
import { sanitizeAgentConfig } from './domain/compiler';
import {
  INITIAL_AGENT_CONFIG,
  INITIAL_QUARANTINE,
  INITIAL_TOPICS,
  INITIAL_USER_PROFILE,
} from './domain/seedData';
import type {
  AgentConfig,
  AppView,
  BriefingLayoutSettings,
  ClaimMicroFeedback,
  ProfilePatch,
  ProfileSnapshot,
  SampledAnswer,
  TopicDomain,
  TopicItem,
  UserProfile,
  UserStanceChoice,
  ValueAxes,
} from './domain/types';

const STORAGE_KEYS = {
  profile: 'pulselens_profile_v36',
  config: 'pulselens_config_v36',
  topics: 'pulselens_topics_v36',
  stances: 'pulselens_stances_v36',
  theme: 'pulselens_theme_v36',
  sortMode: 'pulselens_sort_mode_v36',
  customOrder: 'pulselens_custom_order_v36',
  layoutSettings: 'pulselens_layout_settings_v36',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const PRIMARY_NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: typeof Newspaper;
}> = [
  { id: 'briefing', label: '今日日报', icon: Newspaper },
  { id: 'workbench', label: '话题深读', icon: LayoutDashboard },
  { id: 'archive', label: '历史收藏', icon: Archive },
];

const SETTINGS_NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: typeof Compass;
}> = [
  { id: 'layout_settings', label: '日报布局', icon: LayoutGrid },
  { id: 'compass', label: '阅读偏好', icon: Compass },
  { id: 'agent', label: 'AI 助手', icon: SlidersHorizontal },
];

const SETTINGS_VIEW_IDS = new Set<AppView>(SETTINGS_NAV_ITEMS.map((item) => item.id));

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('briefing');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);

  const [colorMode, setColorMode] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [neutralMode, setNeutralMode] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [layoutSettings, setLayoutSettings] = useState<BriefingLayoutSettings>(() => ({
    ...INITIAL_BRIEFING_LAYOUT,
    ...loadJson<Partial<BriefingLayoutSettings>>(STORAGE_KEYS.layoutSettings, {}),
  }));
  const [dailySortMode, setDailySortMode] = useState<DailySortMode>(() =>
    loadJson<DailySortMode>(STORAGE_KEYS.sortMode, 'preference')
  );
  const [customTopicOrder, setCustomTopicOrder] = useState<string[]>(() =>
    loadJson<string[]>(STORAGE_KEYS.customOrder, [])
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    loadJson(STORAGE_KEYS.profile, INITIAL_USER_PROFILE)
  );
  const [profileSortSeed, setProfileSortSeed] = useState<UserProfile>(() =>
    loadJson(STORAGE_KEYS.profile, INITIAL_USER_PROFILE)
  );
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(() =>
    sanitizeAgentConfig({
      ...INITIAL_AGENT_CONFIG,
      ...loadJson<Partial<AgentConfig>>(STORAGE_KEYS.config, {}),
    })
  );
  const [topics, setTopics] = useState<TopicItem[]>(() =>
    loadJson(STORAGE_KEYS.topics, INITIAL_TOPICS)
  );
  const [userStances, setUserStances] = useState<Record<string, UserStanceChoice>>(() =>
    loadJson(STORAGE_KEYS.stances, {})
  );
  const [claimFeedback, setClaimFeedback] = useState<Record<string, ClaimMicroFeedback>>({});
  const [predictionChecks, setPredictionChecks] = useState<Record<string, 'hit' | 'miss'>>({});
  const [lastDampingNotice, setLastDampingNotice] = useState<string | null>(null);

  const [selectedTopicId, setSelectedTopicId] = useState<string>(INITIAL_TOPICS[0].id);
  const [inspectedCitation, setInspectedCitation] = useState<SampledAnswer | null>(null);
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('08:30 已更新');
  const [lastRefreshNotice, setLastRefreshNotice] = useState<string | null>(null);
  const [refreshState, dispatchRefresh] = useReducer(
    reduceRefreshState,
    undefined,
    createInitialRefreshState
  );
  const refreshAbortRef = useRef<AbortController | null>(null);
  const liveFetchedResultRef = useRef<{ topics: TopicItem[]; summary: string } | null>(null);
  const prevRefreshPhaseRef = useRef(refreshState.phase);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', colorMode === 'dark');
    localStorage.setItem(STORAGE_KEYS.theme, colorMode);
  }, [colorMode]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeView, selectedTopicId]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  }, [profile]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(agentConfig));
  }, [agentConfig]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.topics, JSON.stringify(topics));
  }, [topics]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.stances, JSON.stringify(userStances));
  }, [userStances]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.sortMode, JSON.stringify(dailySortMode));
  }, [dailySortMode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.customOrder, JSON.stringify(customTopicOrder));
  }, [customTopicOrder]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.layoutSettings, JSON.stringify(layoutSettings));
  }, [layoutSettings]);

  useEffect(() => {
    if (SETTINGS_VIEW_IDS.has(activeView)) {
      setSettingsMenuOpen(true);
    }
    if (activeView === 'briefing') {
      setProfileSortSeed(profile);
    }
  }, [activeView]);

  // Step runner & countdown timer while Refresh Hotlist is running
  useEffect(() => {
    if (refreshState.phase !== 'running' || !refreshState.plan) return;
    const step = refreshState.plan.steps[refreshState.currentStepIndex];
    if (!step) return;

    const tickId = window.setInterval(() => {
      dispatchRefresh({ type: 'TICK', deltaMs: 200 });
    }, 200);

    const stepTimerId = window.setTimeout(() => {
      dispatchRefresh({ type: 'COMPLETE_CURRENT_STEP' });
    }, step.durationMs);

    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(stepTimerId);
    };
  }, [refreshState.phase, refreshState.currentStepIndex, refreshState.plan]);

  // Commit outcome cleanly once when refresh transitions to completed or cancelled
  useEffect(() => {
    const prevPhase = prevRefreshPhaseRef.current;
    prevRefreshPhaseRef.current = refreshState.phase;
    if (prevPhase === refreshState.phase) return;

    const nowTime = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });

    if (refreshState.phase === 'completed') {
      const liveBatch = liveFetchedResultRef.current;
      liveFetchedResultRef.current = null;
      if (liveBatch && liveBatch.topics.length > 0) {
        setTopics((prev) => {
          const prevStateMap = new Map(
            prev.map((t) => [t.id, { read: t.read, tracked: t.tracked, muted: t.muted }])
          );
          return liveBatch.topics.map((item) => {
            const old = prevStateMap.get(item.id);
            return old ? { ...item, ...old } : item;
          });
        });
        setSelectedTopicId(liveBatch.topics[0].id);
        setLastUpdatedLabel(`${nowTime} 实时抓取`);
        setLastRefreshNotice(liveBatch.summary);
      } else {
        setTopics((prev) => applyRefreshOutcomeToTopics(prev, 'full'));
        setLastUpdatedLabel(`${nowTime} 刚刚更新`);
        setLastRefreshNotice('今日日报已刷新，你的已读与追踪记录已完整保留。');
      }
    } else if (refreshState.phase === 'cancelled') {
      refreshAbortRef.current?.abort();
      refreshAbortRef.current = null;
      const liveBatch = liveFetchedResultRef.current;
      liveFetchedResultRef.current = null;
      if (refreshState.cancelResolution === 'keep_partial') {
        const doneCount = countCompletedSteps(refreshState.plan);
        if (liveBatch && liveBatch.topics.length > 0) {
          setTopics((prev) => {
            const prevStateMap = new Map(
              prev.map((t) => [t.id, { read: t.read, tracked: t.tracked, muted: t.muted }])
            );
            return liveBatch.topics.map((item) => {
              const old = prevStateMap.get(item.id);
              return old ? { ...item, ...old } : item;
            });
          });
          setSelectedTopicId(liveBatch.topics[0].id);
        } else {
          setTopics((prev) => applyRefreshOutcomeToTopics(prev, 'partial'));
        }
        setLastUpdatedLabel(`${nowTime} 已部分更新`);
        setLastRefreshNotice(
          `已停止后续步骤并保留前 ${doneCount} 步实时抓取进度，原有已读与追踪记录已保留。`
        );
      } else {
        setLastRefreshNotice('已取消刷新，今日日报保持刷新前原样。');
      }
    }
  }, [refreshState.phase, refreshState.cancelResolution, refreshState.plan]);

  const effectiveSortMode: DailySortMode = neutralMode ? 'hot_rank' : dailySortMode;

  const rankedTopics = useMemo(
    () => sortTopicsForDaily(topics, profileSortSeed, effectiveSortMode, customTopicOrder),
    [topics, profileSortSeed, effectiveSortMode, customTopicOrder]
  );

  const handleChangeSortMode = (mode: DailySortMode) => {
    if (neutralMode && mode !== 'hot_rank') {
      setNeutralMode(false);
    }
    if (mode === 'custom') {
      setCustomTopicOrder((prev) => (prev.length > 0 ? prev : rankedTopics.map((t) => t.id)));
    }
    setDailySortMode(mode);
  };

  const handleMoveTopic = (topicId: string, direction: 'up' | 'down' | 'top') => {
    const visibleUnreadIds = rankedTopics
      .filter((t) => !t.muted && !t.read)
      .map((t) => t.id);
    const otherIds = rankedTopics
      .filter((t) => t.muted || t.read)
      .map((t) => t.id);
    const reorderedUnread = moveTopicInOrder(visibleUnreadIds, topicId, direction);
    setCustomTopicOrder([...reorderedUnread, ...otherIds]);
    if (neutralMode) setNeutralMode(false);
    setDailySortMode('custom');
  };

  const handleDragReorderTopic = (draggedId: string, targetId: string) => {
    const currentIds = rankedTopics.map((t) => t.id);
    const reordered = reorderTopicByDrag(currentIds, draggedId, targetId);
    setCustomTopicOrder(reordered);
    if (neutralMode) setNeutralMode(false);
    setDailySortMode('custom');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (inspectedCitation || onboardingOpen || refreshState.modalOpen) return;

      const idx = rankedTopics.findIndex((t) => t.id === selectedTopicId);
      if (e.key === 'j' || e.key === 'J') {
        const next = rankedTopics[(idx + 1) % rankedTopics.length];
        if (next) setSelectedTopicId(next.id);
      } else if (e.key === 'k' || e.key === 'K') {
        const prev = rankedTopics[(idx - 1 + rankedTopics.length) % rankedTopics.length];
        if (prev) setSelectedTopicId(prev.id);
      } else if (e.key === ' ' && activeView === 'briefing') {
        e.preventDefault();
        const firstUnread = rankedTopics.find((t) => !t.read && !t.muted);
        if (firstUnread) {
          setTopics((prev) =>
            prev.map((t) => (t.id === firstUnread.id ? { ...t, read: true } : t))
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    rankedTopics,
    selectedTopicId,
    activeView,
    inspectedCitation,
    onboardingOpen,
    refreshState.modalOpen,
  ]);

  const handleSelectTopic = (topicId: string) => {
    setSelectedTopicId(topicId);
    setActiveView('workbench');
    setMobileNavOpen(false);
  };

  const handleToggleRead = (topicId: string) => {
    setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, read: !t.read } : t)));
  };

  const handleToggleTrack = (topicId: string) => {
    setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, tracked: !t.tracked } : t)));
  };

  const handleToggleMute = (topicId: string) => {
    setTopics((prev) => prev.map((t) => (t.id === topicId ? { ...t, muted: true } : t)));
  };

  const handleRestoreMuted = () => {
    setTopics((prev) => prev.map((t) => (t.muted ? { ...t, muted: false } : t)));
  };

  const handleUpgradeTopicTier = (topicId: string) => {
    setTopics((prev) =>
      prev.map((t) =>
        t.id === topicId
          ? {
              ...t,
              tier: 'tier1_deep',
              updatedAt: '刚刚完成深度整理',
            }
          : t
      )
    );
  };

  const handleRecordStance = (
    topic: TopicItem,
    choice: UserStanceChoice,
    options?: { markAsRead?: boolean }
  ) => {
    setUserStances((prev) => ({ ...prev, [topic.id]: choice }));
    if (options?.markAsRead !== false) {
      setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, read: true } : t)));
    }

    if (choice === 'pro' || choice === 'con') {
      const sign =
        choice === 'pro' ? topic.aiPredictionAxis.proDirection : -topic.aiPredictionAxis.proDirection;
      const patch: ProfilePatch = {
        axisDeltas: { [topic.aiPredictionAxis.axis]: sign * 0.06 },
        domainDeltas: { [topic.domain]: sign * 0.03 },
        reason: `用户表态：${topic.title} -> ${choice}`,
      };
      const result = applyDampedProfilePatch(profile, patch, topic.consensusRate);
      setProfile(result.nextProfile);
      if (result.wasDiscountedByConsensus) {
        setLastDampingNotice('这个话题属于大家的普遍共识，不会改变你的个人偏好设置。');
      } else {
        setLastDampingNotice('已悄悄记住你的看法，系统会小幅度微调，不会因为一件事就贴标签。');
      }
    }
  };

  const handleCheckPrediction = (topic: TopicItem, result: 'hit' | 'miss', missReason?: string) => {
    const alreadyChecked = predictionChecks[topic.id];
    setPredictionChecks((prev) => ({ ...prev, [topic.id]: result }));
    if (alreadyChecked) return;

    setProfile((prev) => {
      const nextStats = {
        correct: prev.predictionStats.correct + (result === 'hit' ? 1 : 0),
        total: prev.predictionStats.total + 1,
      };
      const nextAnchors =
        result === 'miss' && missReason
          ? [
              {
                id: `anchor_${Date.now()}`,
                topicTitle: topic.title.slice(0, 26),
                domain: topic.domain,
                userNote: `纠偏备忘：${missReason}`,
                recordedAt: '2026-12-07',
              },
              ...prev.anchorCases.slice(0, 4),
            ]
          : prev.anchorCases;
      return {
        ...prev,
        predictionStats: nextStats,
        anchorCases: nextAnchors,
      };
    });
  };

  const handleOpenRefreshDialog = () => {
    dispatchRefresh({ type: 'OPEN_CONFIRM', config: agentConfig });
  };

  const handleStartRefresh = () => {
    refreshAbortRef.current?.abort();
    const controller = new AbortController();
    refreshAbortRef.current = controller;
    liveFetchedResultRef.current = null;
    setLastRefreshNotice(null);
    dispatchRefresh({ type: 'START' });

    void fetch('/api/hotlist/fetch-live', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sources: agentConfig.sources,
        limit: agentConfig.tier1ScanCount,
        deepCount: agentConfig.tier2DeepCount,
      }),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.topics) && data.topics.length > 0) {
          const breakdown = Array.isArray(data.sourceStats)
            ? data.sourceStats
                .filter((s: { count: number }) => s.count > 0)
                .map((s: { label: string; count: number }) => `${s.label} ${s.count} 条`)
                .join('、')
            : '';
          const summary = `已实时抓取 ${data.topics.length} 条最新热榜${breakdown ? `（${breakdown}）` : ''}，已同步至今日日报。`;
          const fetchedTopics = data.topics as TopicItem[];
          if (prevRefreshPhaseRef.current === 'completed') {
            handleApplyLiveTopics(fetchedTopics, summary);
          } else {
            liveFetchedResultRef.current = {
              topics: fetchedTopics,
              summary,
            };
          }
        }
      })
      .catch(() => {
        // Ignored on abort or transient network drop
      });

    void runPulseAgUiAction({
      action: 'wake_catchup',
      forwardedProps: {
        divisionMode: agentConfig.divisionMode,
        hostAgent: agentConfig.hostAgent,
        sources: agentConfig.sources,
      },
      signal: controller.signal,
    });
  };

  const handlePauseRefresh = () => {
    dispatchRefresh({ type: 'PAUSE' });
  };

  const handleResumeRefresh = () => {
    dispatchRefresh({ type: 'RESUME' });
  };

  const handleRequestCancelRefresh = () => {
    refreshAbortRef.current?.abort();
    refreshAbortRef.current = null;
    dispatchRefresh({ type: 'REQUEST_CANCEL' });
  };

  const handleOpenSettingsFromRefresh = () => {
    dispatchRefresh({ type: 'CLOSE_AND_RESET' });
    setActiveView('agent');
  };

  const handleOnboardingComplete = (patches: ProfilePatch[]) => {
    let working = profile;
    for (const p of patches) {
      working = applyDampedProfilePatch(working, p, 0.5).nextProfile;
    }
    setProfile(working);
    setProfileSortSeed(working);
  };

  const handleUpdateAxis = (axis: keyof ValueAxes, value: number) => {
    setProfile((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      axes: { ...prev.axes, [axis]: Math.max(0, Math.min(1, value)) },
    }));
  };

  const handleUpdateDomainModifier = (domain: TopicDomain, value: number) => {
    setProfile((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      domainModifiers: {
        ...prev.domainModifiers,
        [domain]: Math.max(-0.3, Math.min(0.3, value)),
      },
    }));
  };

  const handleUpdateRagebaitSensitivity = (value: number) => {
    setProfile((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      ragebaitSensitivity: Math.max(0, Math.min(1, value)),
    }));
  };

  const handleSaveSnapshot = (label: string) => {
    const snap: ProfileSnapshot = {
      id: `snap_${Date.now()}`,
      label,
      createdAt: new Date().toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      axes: { ...profile.axes },
      domainModifiers: { ...profile.domainModifiers },
    };
    setProfile((prev) => ({
      ...prev,
      snapshots: [snap, ...prev.snapshots.slice(0, 5)],
    }));
  };

  const handleRestoreSnapshot = (snapshot: ProfileSnapshot) => {
    setProfile((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      axes: { ...snapshot.axes },
      domainModifiers: { ...snapshot.domainModifiers },
    }));
  };

  const handleImportTopics = (imported: TopicItem[]) => {
    if (imported.length === 0) return;
    setTopics((prev) => {
      const existingIds = new Set(imported.map((t) => t.id));
      return [...imported, ...prev.filter((t) => !existingIds.has(t.id))];
    });
    setSelectedTopicId(imported[0].id);
    const nowTime = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    setLastUpdatedLabel(`${nowTime} 已导入`);
    setLastRefreshNotice(`已导入 ${imported.length} 条话题至今日日报。`);
  };

  const handleApplyLiveTopics = (liveTopics: TopicItem[], summary: string) => {
    if (liveTopics.length === 0) return;
    setTopics((prev) => {
      const prevStateMap = new Map(
        prev.map((t) => [t.id, { read: t.read, tracked: t.tracked, muted: t.muted }])
      );
      return liveTopics.map((item) => {
        const old = prevStateMap.get(item.id);
        return old ? { ...item, ...old } : item;
      });
    });
    setSelectedTopicId(liveTopics[0].id);
    const nowTime = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    setLastUpdatedLabel(`${nowTime} 实时抓取`);
    setLastRefreshNotice(summary);
  };

  const isSettingsActive = SETTINGS_VIEW_IDS.has(activeView);
  const activeNavMeta =
    [...PRIMARY_NAV_ITEMS, ...SETTINGS_NAV_ITEMS].find((n) => n.id === activeView) ??
    PRIMARY_NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-canvas text-fg flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-border bg-surface sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-border">
          <span className="text-[15px] font-semibold tracking-[-0.015em] text-fg whitespace-nowrap">
            PulseLens 舆观
          </span>
        </div>

        <nav aria-label="主导航" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[12px] text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                  active
                    ? 'bg-raised text-fg shadow-[var(--shadow-hairline)]'
                    : 'text-fg-muted hover:bg-subtle hover:text-fg'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-select-text' : 'text-fg-subtle'
                  }`}
                  strokeWidth={1.6}
                />
                <span className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                  {item.label}
                </span>
              </button>
            );
          })}

          {/* Collapsible System Settings Group */}
          <div className="pt-2.5 mt-2.5 border-t border-border/75 space-y-1">
            <button
              type="button"
              onClick={() => setSettingsMenuOpen((prev) => !prev)}
              aria-expanded={settingsMenuOpen}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                isSettingsActive && !settingsMenuOpen
                  ? 'bg-raised text-fg shadow-[var(--shadow-hairline)]'
                  : 'text-fg-muted hover:bg-subtle hover:text-fg'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Settings
                  className={`w-4 h-4 shrink-0 ${
                    isSettingsActive ? 'text-select-text' : 'text-fg-subtle'
                  }`}
                  strokeWidth={1.6}
                />
                <span className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                  系统设置
                </span>
              </span>
              {settingsMenuOpen ? (
                <ChevronDown className="w-4 h-4 text-fg-subtle shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-fg-subtle shrink-0" />
              )}
            </button>

            {settingsMenuOpen && (
              <div
                role="group"
                aria-label="系统设置子菜单"
                className="pl-3.5 ml-3 border-l border-border space-y-1 pt-0.5"
              >
                {SETTINGS_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveView(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                        active
                          ? 'bg-raised text-fg shadow-[var(--shadow-hairline)]'
                          : 'text-fg-muted hover:bg-subtle hover:text-fg'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-select-text' : 'text-fg-subtle'
                        }`}
                        strokeWidth={1.6}
                      />
                      <span className="text-[13px] font-medium leading-tight whitespace-nowrap truncate">
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Compact Keyboard Legend (UI Stacks Kbd) */}
        <div className="p-4 border-t border-border text-xs text-fg-subtle space-y-2.5">
          <div className="font-medium text-fg-muted">键盘快捷操作</div>
          <div className="flex items-center justify-between">
            <span>切换话题</span>
            <span className="flex items-center gap-1">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>标记已读</span>
            <Kbd>Space</Kbd>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[var(--scrim)]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-surface border-r border-border h-full flex flex-col z-10 shadow-[var(--shadow-overlay)]">
            <div className="h-14 px-4 flex items-center justify-between border-b border-border">
              <span className="text-[15px] font-semibold text-fg">
                PulseLens 舆观
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭导航菜单"
                className="grid size-8 place-items-center rounded-full text-fg-muted hover:bg-subtle hover:text-fg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav aria-label="移动端主导航" className="p-3 space-y-1 flex-1 overflow-y-auto">
              {PRIMARY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-[12px] text-sm font-medium transition-colors ${
                      active
                        ? 'bg-raised text-fg shadow-[var(--shadow-hairline)]'
                        : 'text-fg-muted hover:bg-subtle'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-select-text' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-2.5 mt-2.5 border-t border-border space-y-1">
                <button
                  type="button"
                  onClick={() => setSettingsMenuOpen((prev) => !prev)}
                  aria-expanded={settingsMenuOpen}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[12px] text-sm font-medium text-fg-muted hover:bg-subtle"
                >
                  <span className="flex items-center gap-3">
                    <Settings
                      className={`w-4 h-4 shrink-0 ${isSettingsActive ? 'text-select-text' : ''}`}
                    />
                    <span>系统设置</span>
                  </span>
                  {settingsMenuOpen ? (
                    <ChevronDown className="w-4 h-4 text-fg-subtle" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-fg-subtle" />
                  )}
                </button>

                {settingsMenuOpen && (
                  <div className="pl-4 ml-3 border-l border-border space-y-1">
                    {SETTINGS_NAV_ITEMS.map((item) => {
                      const Icon = item.icon;
                      const active = activeView === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveView(item.id);
                            setMobileNavOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[10px] text-sm font-medium transition-colors ${
                            active
                              ? 'bg-raised text-fg shadow-[var(--shadow-hairline)]'
                              : 'text-fg-muted hover:bg-subtle'
                          }`}
                        >
                          <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-select-text' : ''}`} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Right Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Bar */}
        <header className="h-14 sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-border px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="打开导航菜单"
              className="lg:hidden grid size-9 -ml-2 place-items-center rounded-full text-fg-muted hover:bg-subtle hover:text-fg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden font-semibold text-fg whitespace-nowrap">
                PulseLens
              </span>
              <span className="lg:hidden text-border">/</span>
              {isSettingsActive && (
                <>
                  <span className="text-fg-subtle whitespace-nowrap">系统设置</span>
                  <span className="text-border">/</span>
                </>
              )}
              <span className="font-medium text-fg truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-fg-subtle hidden sm:block" strokeWidth={1.6} />
              <Switch
                label="只看全网原榜"
                size="sm"
                checked={neutralMode}
                onCheckedChange={setNeutralMode}
              />
            </div>

            <ThemeToggle
              value={colorMode}
              onValueChange={setColorMode}
              lightLabel="切换浅色模式"
              darkLabel="切换深色模式"
            />
          </div>
        </header>

        {/* Main View Canvas */}
        <main
          className={
            activeView === 'workbench'
              ? 'flex-1 flex flex-col min-w-0'
              : 'flex-1 p-4 sm:p-6 lg:p-8'
          }
        >
          {activeView === 'briefing' && (
            <BriefingView
              topics={rankedTopics}
              profile={profile}
              neutralMode={neutralMode}
              sortMode={effectiveSortMode}
              categoryFilter={categoryFilter}
              layoutSettings={layoutSettings}
              userStances={userStances}
              lastUpdatedLabel={lastUpdatedLabel}
              refreshState={refreshState}
              lastRefreshNotice={lastRefreshNotice}
              onDismissRefreshNotice={() => setLastRefreshNotice(null)}
              onChangeSortMode={handleChangeSortMode}
              onChangeCategoryFilter={setCategoryFilter}
              onRecordStance={(topic, choice) =>
                handleRecordStance(topic, choice, { markAsRead: false })
              }
              onMoveTopic={handleMoveTopic}
              onDragReorderTopic={handleDragReorderTopic}
              onSelectTopic={handleSelectTopic}
              onToggleRead={handleToggleRead}
              onToggleTrack={handleToggleTrack}
              onToggleMute={handleToggleMute}
              onRestoreMuted={handleRestoreMuted}
              onOpenRefreshDialog={handleOpenRefreshDialog}
              onResumeRefresh={handleResumeRefresh}
              onPauseRefresh={handlePauseRefresh}
              onRequestCancelRefresh={handleRequestCancelRefresh}
              onOpenOnboarding={() => setOnboardingOpen(true)}
            />
          )}

          {activeView === 'workbench' && (
            <TopicWorkbenchView
              topics={rankedTopics}
              selectedTopicId={selectedTopicId}
              categoryFilter={categoryFilter}
              onChangeCategoryFilter={setCategoryFilter}
              profile={profile}
              neutralMode={neutralMode}
              stripSarcasmDefault={agentConfig.stripSarcasmByDefault}
              steelmanEnabled={agentConfig.steelmanEnabled}
              userStances={userStances}
              claimFeedback={claimFeedback}
              predictionChecks={predictionChecks}
              lastDampingNotice={lastDampingNotice}
              onSelectTopic={setSelectedTopicId}
              onRecordStance={handleRecordStance}
              onRecordClaimFeedback={(answerId, fb) =>
                setClaimFeedback((prev) => ({ ...prev, [answerId]: fb }))
              }
              onCheckPrediction={handleCheckPrediction}
              onUpgradeTopicTier={handleUpgradeTopicTier}
              onToggleTrack={handleToggleTrack}
              onInspectCitation={setInspectedCitation}
            />
          )}

          {activeView === 'layout_settings' && (
            <LayoutSettingsView
              settings={layoutSettings}
              onChange={setLayoutSettings}
              onBackToBriefing={() => setActiveView('briefing')}
            />
          )}

          {activeView === 'compass' && (
            <CognitiveCompassView
              profile={profile}
              onUpdateAxis={handleUpdateAxis}
              onUpdateDomainModifier={handleUpdateDomainModifier}
              onUpdateRagebaitSensitivity={handleUpdateRagebaitSensitivity}
              onRestoreSnapshot={handleRestoreSnapshot}
              onSaveSnapshot={handleSaveSnapshot}
              onOpenOnboarding={() => setOnboardingOpen(true)}
            />
          )}

          {activeView === 'agent' && (
            <AgentHubView
              config={agentConfig}
              onChangeConfig={setAgentConfig}
              onApplyLiveTopics={handleApplyLiveTopics}
              onImportTopics={handleImportTopics}
              onGoToBriefing={() => setActiveView('briefing')}
            />
          )}

          {activeView === 'archive' && (
            <ArchiveView
              topics={rankedTopics}
              quarantineFiles={INITIAL_QUARANTINE}
              onOpenTopic={handleSelectTopic}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <CitationDialog
        answer={inspectedCitation}
        onClose={() => setInspectedCitation(null)}
      />
      <OnboardingDialog
        isOpen={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onComplete={handleOnboardingComplete}
      />
      <RefreshHotlistDialog
        state={refreshState}
        onStart={handleStartRefresh}
        onPause={handlePauseRefresh}
        onResume={handleResumeRefresh}
        onRequestCancel={handleRequestCancelRefresh}
        onConfirmCancelKeepPartial={() =>
          dispatchRefresh({ type: 'CONFIRM_CANCEL_KEEP_PARTIAL' })
        }
        onConfirmCancelDiscardAll={() =>
          dispatchRefresh({ type: 'CONFIRM_CANCEL_DISCARD_ALL' })
        }
        onMinimize={() => dispatchRefresh({ type: 'MINIMIZE_MODAL' })}
        onCloseAndReset={() => dispatchRefresh({ type: 'CLOSE_AND_RESET' })}
        onOpenSettings={handleOpenSettingsFromRefresh}
      />
    </div>
  );
}
