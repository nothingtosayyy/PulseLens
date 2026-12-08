import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Bot,
  XCircle,
} from 'lucide-react';
import {
  Accordion,
  AlertBanner,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyPromptBox,
  FilterChips,
  IconButton,
  Input,
  StepSlider,
  Switch,
  type CodeLanguage,
} from './uistacks';
import {
  AVAILABLE_SOURCES,
  DIVISION_MODE_META,
  HOST_AGENT_META,
  MAX_HOTLIST_COUNT,
  MIN_DEEP_ANALYSIS_COUNT,
  clampDeepAnalysisCount,
  compileAgentContract,
  getCompatibleAgentCategories,
  sanitizeAgentConfig,
} from '../domain/compiler';
import { parseImportedBriefingJson } from '../domain/liveHotlist';
import type { AgentConfig, DivisionMode, HostAgentId, TopicItem } from '../domain/types';

interface AgentHubViewProps {
  config: AgentConfig;
  onChangeConfig: (next: AgentConfig) => void;
  onApplyLiveTopics: (topics: TopicItem[], summary: string) => void;
  onImportTopics: (topics: TopicItem[]) => void;
  onGoToBriefing: () => void;
}

interface ConnectionCheckItem {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error';
  detail: string;
  latencyMs?: number;
}

interface ConnectionTestResult {
  ready: boolean;
  summary: string;
  checkedAt: string;
  checks: ConnectionCheckItem[];
}

interface LiveFetchResult {
  fetchedAt: string;
  totalFetched: number;
  deepCount: number;
  sourceStats: Array<{
    sourceId: string;
    label: string;
    ok: boolean;
    count: number;
    latencyMs: number;
    error?: string;
  }>;
  topics: TopicItem[];
}

const DIVISION_MODES_ORDER: DivisionMode[] = [
  'native_public_fallback',
  'tauri_opencli_prefetch',
  'opencli_agent_full',
];

const SCAN_LEVELS = [
  { value: '10', label: '10 条' },
  { value: '15', label: '15 条' },
  { value: '20', label: '20 条' },
  { value: '25', label: '25 条' },
  { value: '30', label: '30 条' },
];

const SAMPLE_LEVELS = [
  { value: '20', label: '20 条' },
  { value: '40', label: '40 条' },
  { value: '50', label: '50 条' },
  { value: '80', label: '80 条' },
  { value: '100', label: '100 条' },
];

function nearestLevel(val: number, options: Array<{ value: string }>): string {
  let best = options[0].value;
  let minDiff = Infinity;
  for (const o of options) {
    const diff = Math.abs(Number(o.value) - val);
    if (diff < minDiff) {
      minDiff = diff;
      best = o.value;
    }
  }
  return best;
}

interface CompactDeepCountRowProps {
  value: number;
  maxLimit: number;
  onCommit: (nextValue: number) => void;
}

function CompactDeepCountRow({ value, maxLimit, onCommit }: CompactDeepCountRowProps) {
  const [draft, setDraft] = useState(String(value));
  const [capHint, setCapHint] = useState<string | null>(null);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const applyValue = (raw: number, showHint = false) => {
    const clamped = clampDeepAnalysisCount(raw, maxLimit);
    if (showHint && raw > maxLimit) {
      setCapHint(`最大为热榜数 ${maxLimit} 条`);
    } else if (showHint && raw < MIN_DEEP_ANALYSIS_COUNT) {
      setCapHint(`最少为 ${MIN_DEEP_ANALYSIS_COUNT} 条`);
    } else {
      setCapHint(null);
    }
    setDraft(String(clamped));
    onCommit(clamped);
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-0.5">
        <div className="text-sm font-medium text-fg">自动深度分析条数</div>
        <div className="text-xs text-fg-subtle">
          可自定义 {MIN_DEEP_ANALYSIS_COUNT}–{maxLimit} 条（最大为热榜数 {maxLimit}）
          {capHint && <span className="ml-2 font-medium text-warning-text">· {capHint}</span>}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-subtle ring-1 ring-inset ring-border">
          <IconButton
            variant="ghost"
            size="xs"
            aria-label="减少自动深度分析条数"
            disabled={value <= MIN_DEEP_ANALYSIS_COUNT}
            onClick={() => applyValue(value - 1)}
          >
            <Minus />
          </IconButton>

          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            aria-label="自动深度分析条数"
            value={draft}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^\d]/g, '');
              setDraft(digits);
              if (digits === '') {
                setCapHint(null);
                return;
              }
              const parsed = Number.parseInt(digits, 10);
              if (Number.isNaN(parsed)) return;
              if (parsed > maxLimit) {
                applyValue(parsed, true);
              } else if (parsed >= MIN_DEEP_ANALYSIS_COUNT) {
                setCapHint(null);
                onCommit(parsed);
              }
            }}
            onBlur={() => {
              const parsed = Number.parseInt(draft, 10);
              if (Number.isNaN(parsed) || parsed < MIN_DEEP_ANALYSIS_COUNT) {
                applyValue(MIN_DEEP_ANALYSIS_COUNT, draft !== '');
              } else {
                applyValue(parsed, parsed > maxLimit);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const parsed = Number.parseInt(draft, 10);
                if (!Number.isNaN(parsed)) applyValue(parsed, parsed > maxLimit);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                applyValue(value + 1);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                applyValue(value - 1);
              }
            }}
            className="w-12 h-7 rounded-[8px] bg-surface text-center text-sm font-mono-tabular font-semibold text-fg ring-1 ring-inset ring-border focus:outline-none focus:ring-2 focus:ring-[var(--select)]"
          />

          <IconButton
            variant="ghost"
            size="xs"
            aria-label="增加自动深度分析条数"
            disabled={value >= maxLimit}
            onClick={() => applyValue(value + 1)}
          >
            <Plus />
          </IconButton>
        </div>

        <span className="text-xs font-mono-tabular text-fg-subtle whitespace-nowrap">
          / {maxLimit} 条
        </span>
      </div>
    </div>
  );
}

function ConnectionCheckList({ result }: { result: ConnectionTestResult }) {
  return (
    <div className="space-y-2.5 p-4 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-fg">
          {result.ready ? (
            <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-danger-text shrink-0" />
          )}
          <span>{result.summary}</span>
        </div>
        <span className="text-[11px] font-mono-tabular text-fg-subtle">
          检测时间 {result.checkedAt}
        </span>
      </div>

      <div className="divide-y divide-border/70">
        {result.checks.map((item) => (
          <div
            key={item.id}
            className="py-2 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.status === 'ok' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-success-text shrink-0" />
              ) : item.status === 'warn' ? (
                <AlertCircle className="w-3.5 h-3.5 text-warning-text shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-danger-text shrink-0" />
              )}
              <span className="font-medium text-fg shrink-0">{item.label}</span>
              <span className="text-fg-muted truncate">{item.detail}</span>
            </div>
            {typeof item.latencyMs === 'number' && (
              <span className="font-mono-tabular text-fg-subtle shrink-0">
                {item.latencyMs} ms
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AgentHubView({
  config,
  onChangeConfig,
  onApplyLiveTopics,
  onImportTopics,
  onGoToBriefing,
}: AgentHubViewProps) {
  const safeConfig = useMemo(() => sanitizeAgentConfig(config), [config]);
  const [isReconfiguring, setIsReconfiguring] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [fetchingLive, setFetchingLive] = useState(false);
  const [liveFetchNotice, setLiveFetchNotice] = useState<string | null>(null);
  const [liveFetchError, setLiveFetchError] = useState<string | null>(null);

  const [jsonImportText, setJsonImportText] = useState('');
  const [jsonImportError, setJsonImportError] = useState<string | null>(null);
  const [jsonImportSuccess, setJsonImportSuccess] = useState<string | null>(null);

  const inWizard = !safeConfig.initialized || isReconfiguring;
  const modeMeta = DIVISION_MODE_META[safeConfig.divisionMode];
  const compatibleCategories = useMemo(
    () => getCompatibleAgentCategories(safeConfig.divisionMode),
    [safeConfig.divisionMode]
  );

  const selectableSources = useMemo(() => {
    if (safeConfig.divisionMode === 'native_public_fallback') {
      return AVAILABLE_SOURCES.filter((s) => s.liveDirect);
    }
    return AVAILABLE_SOURCES;
  }, [safeConfig.divisionMode]);

  const compiled = useMemo(() => compileAgentContract(safeConfig), [safeConfig]);
  const codeLanguage: CodeLanguage =
    compiled.language === 'json'
      ? 'json'
      : compiled.language === 'bash'
        ? 'bash'
        : 'text';

  const updateConfig = (patch: Partial<AgentConfig>) => {
    onChangeConfig(sanitizeAgentConfig({ ...safeConfig, ...patch }));
  };

  const handleSelectMode = (mode: DivisionMode) => {
    setTestResult(null);
    setTestError(null);
    updateConfig({ divisionMode: mode });
  };

  const handleSelectHostAgent = (agentId: HostAgentId) => {
    updateConfig({ hostAgent: agentId });
  };

  const handleSourcesChange = (nextSources: string[]) => {
    if (nextSources.length === 0) return;
    setTestResult(null);
    updateConfig({ sources: nextSources });
  };

  const handleCommitDeepCount = (nextDeep: number) => {
    updateConfig({
      tier2DeepCount: nextDeep,
      tier1ScanCount: Math.max(safeConfig.tier1ScanCount, nextDeep),
    });
  };

  const handleRunRealConnectionTest = async () => {
    setTesting(true);
    setTestError(null);
    try {
      const res = await fetch('/api/assistant/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          divisionMode: safeConfig.divisionMode,
          hostAgent: safeConfig.hostAgent,
          sources: safeConfig.sources,
        }),
      });
      if (!res.ok) {
        throw new Error(`服务返回异常（HTTP ${res.status}）`);
      }
      const data = (await res.json()) as ConnectionTestResult;
      setTestResult(data);
      if (data.ready) {
        updateConfig({ lastVerifiedAt: data.checkedAt });
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : '连通测试请求失败');
    } finally {
      setTesting(false);
    }
  };

  const handleFetchRealLiveHotlist = async () => {
    setFetchingLive(true);
    setLiveFetchError(null);
    setLiveFetchNotice(null);
    try {
      const res = await fetch('/api/hotlist/fetch-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sources: safeConfig.sources,
          limit: safeConfig.tier1ScanCount,
          deepCount: safeConfig.tier2DeepCount,
        }),
      });
      const data = (await res.json()) as LiveFetchResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `拉取失败（HTTP ${res.status}）`);
      }
      const okSources = data.sourceStats
        .filter((s) => s.ok)
        .map((s) => `${s.label} ${s.count} 条`)
        .join('、');
      const summary = `已实时抓取 ${data.totalFetched} 条最新热榜（${okSources}），已同步至今日日报。`;
      onApplyLiveTopics(data.topics, summary);
      setLiveFetchNotice(summary);
    } catch (err) {
      setLiveFetchError(err instanceof Error ? err.message : '实时热榜拉取失败');
    } finally {
      setFetchingLive(false);
    }
  };

  const handleCompleteWizard = () => {
    updateConfig({
      initialized: true,
      lastVerifiedAt:
        testResult?.checkedAt ??
        safeConfig.lastVerifiedAt ??
        new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    });
    setIsReconfiguring(false);
    setWizardStep(1);
  };

  const handleStartReconfigure = () => {
    setWizardStep(1);
    setTestResult(null);
    setTestError(null);
    setIsReconfiguring(true);
  };

  const handleReadClipboardJson = async () => {
    setJsonImportError(null);
    try {
      if (!navigator.clipboard?.readText) {
        setJsonImportError('当前浏览器环境不支持一键读取剪贴板，请直接粘贴到下方输入框。');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setJsonImportError('剪贴板为空，请先复制外部 AI 生成的 JSON 内容。');
        return;
      }
      setJsonImportText(text);
    } catch {
      setJsonImportError('未获得剪贴板读取权限，请直接按 Ctrl/Cmd+V 粘贴到下方输入框。');
    }
  };

  const handleImportRealJson = () => {
    setJsonImportError(null);
    setJsonImportSuccess(null);
    const parsed = parseImportedBriefingJson(jsonImportText);
    if (!parsed.ok) {
      setJsonImportError(parsed.error);
      return;
    }
    onImportTopics(parsed.topics);
    setJsonImportText('');
    setJsonImportSuccess(`已校验并导入 ${parsed.topics.length} 条真实话题至今日日报。`);
  };

  const selectedSourceLabels = safeConfig.sources
    .map((id) => AVAILABLE_SOURCES.find((s) => s.id === id)?.label ?? id)
    .join('、');

  const activeEngineLabel = modeMeta.requiresExternalAgent
    ? `${
        HOST_AGENT_META[safeConfig.hostAgent].category === 'web'
          ? '网页对话'
          : HOST_AGENT_META[safeConfig.hostAgent].category === 'cli'
            ? '命令行工具'
            : '桌面智能体'
      } · ${HOST_AGENT_META[safeConfig.hostAgent].name}`
    : '内置公开接口直连（无需外部工具）';

  // =========================================================================
  // STATE A: STEP-BY-STEP INITIALIZATION WIZARD
  // =========================================================================
  if (inWizard) {
    const stepsMeta: Array<{ num: 1 | 2 | 3; label: string }> = [
      { num: 1, label: '抓取与分析方式' },
      { num: 2, label: '来源与条数' },
      { num: 3, label: '连通测试并启用' },
    ];

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
          <div className="space-y-1.5">
            <div className="text-xs text-fg-subtle">
              系统设置 · {isReconfiguring ? '重新初始化' : '首次初始化'}
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">AI 助手</h1>
            <p className="text-sm text-fg-muted">
              按以下 3 步完成初始化配置，测试通过后即可直接使用。
            </p>
          </div>

          {isReconfiguring && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setIsReconfiguring(false);
                setWizardStep(1);
              }}
            >
              取消重设
            </Button>
          )}
        </div>

        {/* Stepper Bar */}
        <nav
          aria-label="初始化步骤"
          className="grid grid-cols-3 gap-2 p-1.5 rounded-[16px] bg-surface shadow-[var(--shadow-hairline)]"
        >
          {stepsMeta.map((s) => {
            const active = wizardStep === s.num;
            const done = wizardStep > s.num;
            return (
              <button
                key={s.num}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => setWizardStep(s.num)}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-[12px] text-xs sm:text-sm font-medium transition-colors ${
                  active
                    ? 'bg-select-soft text-select-text ring-1 ring-inset ring-[var(--select)]/40'
                    : done
                      ? 'text-fg hover:bg-subtle'
                      : 'text-fg-subtle hover:bg-subtle'
                }`}
              >
                <span
                  className={`size-5 rounded-full grid place-items-center text-[11px] font-mono-tabular font-semibold shrink-0 ${
                    active
                      ? 'bg-[var(--select)] text-white'
                      : done
                        ? 'bg-success-soft text-success-text'
                        : 'bg-subtle text-fg-subtle'
                  }`}
                >
                  {done ? <Check className="w-3 h-3" /> : s.num}
                </span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </nav>

        {/* STEP 1: Priority Decision — Fetching & Analysis Mode + Categorized Tool */}
        {wizardStep === 1 && (
          <Card variant="elevated" padding="lg">
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-fg">第一步：选择抓取与分析方式</h2>
                <p className="text-xs text-fg-muted">
                  先决定热点怎么抓、由谁分析；不同方式对应不同的工具要求。
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="抓取与分析方式"
                className="grid grid-cols-1 md:grid-cols-3 gap-3.5"
              >
                {DIVISION_MODES_ORDER.map((modeId) => {
                  const meta = DIVISION_MODE_META[modeId];
                  const selected = safeConfig.divisionMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectMode(modeId)}
                      className={`text-left p-4 rounded-[16px] ring-1 ring-inset transition-all flex flex-col justify-between gap-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                        selected
                          ? 'bg-select-soft/50 ring-[var(--select)] shadow-[var(--shadow-hairline)]'
                          : 'bg-subtle ring-border hover:bg-surface'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-fg">{meta.title}</span>
                          <Badge
                            tone={modeId === 'native_public_fallback' ? 'success' : 'neutral'}
                            size="sm"
                          >
                            {meta.badge}
                          </Badge>
                        </div>
                        <p className="text-xs text-fg-muted leading-relaxed">{meta.summary}</p>
                      </div>
                      <div className="text-[11px] text-fg-subtle pt-2 border-t border-border/60">
                        {meta.envRequirement}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Conditional: Categorized AI Tool Selection (only when mode requires external AI) */}
              {!modeMeta.requiresExternalAgent ? (
                <div className="px-4 py-3 rounded-[14px] bg-success-soft/60 ring-1 ring-inset ring-[var(--success)]/25 text-xs text-success-text flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    已选「{modeMeta.title}」：直接使用实时公开接口，无需配置外部 AI 工具。
                  </span>
                </div>
              ) : (
                <div className="pt-5 border-t border-border space-y-4">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-fg">选择配合使用的外部 AI 类型</h3>
                    <p className="text-xs text-fg-muted">
                      仅展示与「{modeMeta.title}」兼容的工具分类。
                    </p>
                  </div>

                  <div className="space-y-4">
                    {compatibleCategories.map((cat) => (
                      <div key={cat.id} className="space-y-2">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-semibold text-fg">{cat.label}</span>
                          <span className="text-xs text-fg-subtle">{cat.desc}</span>
                        </div>
                        <div
                          role="radiogroup"
                          aria-label={cat.label}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
                        >
                          {cat.tools.map((tool) => {
                            const active = safeConfig.hostAgent === tool.id;
                            return (
                              <button
                                key={tool.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => handleSelectHostAgent(tool.id)}
                                className={`text-left p-3 rounded-[12px] ring-1 ring-inset transition-all outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                                  active
                                    ? 'bg-select-soft/50 ring-[var(--select)]'
                                    : 'bg-subtle ring-border hover:bg-surface'
                                }`}
                              >
                                <div className="text-xs font-semibold text-fg">{tool.name}</div>
                                <div className="text-[11px] text-fg-muted mt-0.5 leading-relaxed">
                                  {tool.desc}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-border flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  trailingIcon={<ArrowRight />}
                  onClick={() => setWizardStep(2)}
                >
                  下一步：来源与条数
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* STEP 2: Sources, Compact Deep Count, Filters */}
        {wizardStep === 2 && (
          <Card variant="elevated" padding="lg">
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-fg">第二步：选择热榜来源与分析条数</h2>
                <p className="text-xs text-fg-muted">
                  这些选项在初始化完成后也可以随时在日常设置中调整。
                </p>
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="text-sm font-medium text-fg">热榜来源</div>
                  <div className="text-xs text-fg-subtle">
                    {safeConfig.divisionMode === 'native_public_fallback'
                      ? '以下来源均支持当前环境直接实时拉取（至少保留 1 个）。'
                      : '勾选需要追踪的平台（至少保留 1 个）。'}
                  </div>
                </div>
                <FilterChips
                  aria-label="热榜来源"
                  multiple
                  all={false}
                  clearLabel={false}
                  size="md"
                  value={safeConfig.sources}
                  onValueChange={handleSourcesChange}
                  options={selectableSources.map((src) => ({
                    value: src.id,
                    label: src.label,
                  }))}
                />
              </div>

              <div className="pt-4 border-t border-border">
                <CompactDeepCountRow
                  value={safeConfig.tier2DeepCount}
                  maxLimit={MAX_HOTLIST_COUNT}
                  onCommit={handleCommitDeepCount}
                />
              </div>

              <div className="pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-subtle">
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium text-fg">过滤玩梗与灌水</div>
                    <div className="text-xs text-fg-subtle">剔除抖机灵与纯情绪水贴</div>
                  </div>
                  <Switch
                    aria-label="过滤玩梗与灌水"
                    size="sm"
                    checked={safeConfig.stripSarcasmByDefault}
                    onCheckedChange={(v) => updateConfig({ stripSarcasmByDefault: v })}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-subtle">
                  <div className="space-y-0.5">
                    <div className="text-sm font-medium text-fg">附带反方强观点</div>
                    <div className="text-xs text-fg-subtle">争议话题补充一条高逻辑反对意见</div>
                  </div>
                  <Switch
                    aria-label="附带反方强观点"
                    size="sm"
                    checked={safeConfig.steelmanEnabled}
                    onCheckedChange={(v) => updateConfig({ steelmanEnabled: v })}
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-border flex items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<ArrowLeft />}
                  onClick={() => setWizardStep(1)}
                >
                  上一步
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  trailingIcon={<ArrowRight />}
                  onClick={() => setWizardStep(3)}
                >
                  下一步：连通测试并启用
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* STEP 3: Real Live Connection Verification & Finish */}
        {wizardStep === 3 && (
          <Card variant="elevated" padding="lg">
            <div className="space-y-6">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-fg">第三步：连通测试并启用</h2>
                <p className="text-xs text-fg-muted">
                  立即向所选热榜接口发起真实探测，确认当前环境可用后点击完成启用。
                </p>
              </div>

              {/* Config Review Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-[14px] bg-subtle ring-1 ring-inset ring-border text-xs">
                <div className="space-y-1">
                  <div className="text-fg-subtle">工作方式</div>
                  <div className="font-semibold text-fg">{modeMeta.title}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-fg-subtle">执行引擎 / 工具</div>
                  <div className="font-semibold text-fg">{activeEngineLabel}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-fg-subtle">热榜来源</div>
                  <div className="font-semibold text-fg">{selectedSourceLabels}</div>
                </div>
                <div className="space-y-1">
                  <div className="text-fg-subtle">自动深度分析</div>
                  <div className="font-mono-tabular font-semibold text-fg">
                    {safeConfig.tier2DeepCount} / {MAX_HOTLIST_COUNT} 条
                  </div>
                </div>
              </div>

              {/* Live Test Trigger + Real Output */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={testing}
                    leadingIcon={<RefreshCw />}
                    onClick={handleRunRealConnectionTest}
                  >
                    {testing ? '正在真实探测...' : '运行连通测试'}
                  </Button>
                  <span className="text-xs text-fg-subtle">
                    会向真实公开热榜接口发起探测并返回耗时与条数。
                  </span>
                </div>

                {testError && <AlertBanner variant="danger" title={testError} />}
                {testResult && <ConnectionCheckList result={testResult} />}
              </div>

              <div className="pt-4 border-t border-border flex items-center justify-between gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  leadingIcon={<ArrowLeft />}
                  onClick={() => setWizardStep(2)}
                >
                  上一步
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  leadingIcon={<Check />}
                  onClick={handleCompleteWizard}
                >
                  完成初始化并启用
                </Button>
              </div>
            </div>
          </Card>
        )}
      </div>
    );
  }

  // =========================================================================
  // STATE B: POST-INITIALIZATION DAILY SETTINGS (NON-INIT CONTROLS)
  // =========================================================================
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1.5">
          <div className="text-xs text-fg-subtle">系统设置 · 已完成初始化</div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">AI 助手</h1>
          <p className="text-sm text-fg-muted">
            调整热榜来源、分析条数与过滤偏好；如需更换抓取方式或 AI 工具，可随时重新初始化。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            loading={testing}
            onClick={handleRunRealConnectionTest}
          >
            {testing ? '检测中...' : '测试连通'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<RotateCcw />}
            onClick={handleStartReconfigure}
          >
            重新初始化
          </Button>
        </div>
      </div>

      {/* Active Mode Summary Card */}
      <Card variant="elevated" padding="md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div className="space-y-0.5">
              <div className="text-fg-subtle">当前工作方式</div>
              <div className="text-sm font-semibold text-fg flex items-center gap-2">
                <span>{modeMeta.title}</span>
                <Badge tone="success" size="sm">
                  已启用
                </Badge>
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="text-fg-subtle">执行引擎 / 工具</div>
              <div className="text-sm font-medium text-fg">{activeEngineLabel}</div>
            </div>
            {safeConfig.lastVerifiedAt && (
              <div className="space-y-0.5">
                <div className="text-fg-subtle">最近验证</div>
                <div className="text-sm font-mono-tabular text-fg">{safeConfig.lastVerifiedAt}</div>
              </div>
            )}
          </div>

          <Button
            variant="primary"
            size="sm"
            loading={fetchingLive}
            leadingIcon={<Download />}
            onClick={handleFetchRealLiveHotlist}
          >
            {fetchingLive ? '正在抓取真实热榜...' : '拉取实时热榜'}
          </Button>
        </div>
      </Card>

      {/* Real Connection Test Result & Real Live Fetch Result */}
      {testError && <AlertBanner variant="danger" title={testError} />}
      {testResult && <ConnectionCheckList result={testResult} />}

      {liveFetchError && (
        <AlertBanner
          variant="danger"
          title={liveFetchError}
          dismissible
          onOpenChange={(open) => {
            if (!open) setLiveFetchError(null);
          }}
        />
      )}

      {liveFetchNotice && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-[16px] bg-success-soft text-success-text ring-1 ring-inset ring-[var(--success)]/30 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{liveFetchNotice}</span>
          </div>
          <Button variant="secondary" size="xs" onClick={onGoToBriefing}>
            查看今日日报
          </Button>
        </div>
      )}

      {/* Daily Routine Settings Card */}
      <Card variant="elevated" padding="lg">
        <div className="space-y-5">
          {/* Sources */}
          <div className="space-y-2.5">
            <div>
              <h2 className="text-sm font-semibold text-fg">热榜来源</h2>
              <p className="text-xs text-fg-subtle mt-0.5">
                勾选需要抓取的平台（至少保留 1 个）。
              </p>
            </div>
            <FilterChips
              aria-label="热榜来源"
              multiple
              all={false}
              clearLabel={false}
              size="md"
              value={safeConfig.sources}
              onValueChange={handleSourcesChange}
              options={selectableSources.map((src) => ({
                value: src.id,
                label: src.label,
              }))}
            />
          </div>

          {/* Compact Deep Analysis Count */}
          <div className="pt-4 border-t border-border">
            <CompactDeepCountRow
              value={safeConfig.tier2DeepCount}
              maxLimit={MAX_HOTLIST_COUNT}
              onCommit={handleCommitDeepCount}
            />
          </div>

          {/* Content Processing Switches */}
          <div className="pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-subtle">
              <div className="space-y-0.5">
                <div className="text-sm font-medium text-fg">过滤玩梗与灌水</div>
                <div className="text-xs text-fg-subtle">自动剔除抖机灵与纯情绪水贴</div>
              </div>
              <Switch
                aria-label="过滤玩梗与灌水"
                size="sm"
                checked={safeConfig.stripSarcasmByDefault}
                onCheckedChange={(v) => updateConfig({ stripSarcasmByDefault: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-subtle">
              <div className="space-y-0.5">
                <div className="text-sm font-medium text-fg">附带反方强观点</div>
                <div className="text-xs text-fg-subtle">争议话题补充一条高逻辑反对意见</div>
              </div>
              <Switch
                aria-label="附带反方强观点"
                size="sm"
                checked={safeConfig.steelmanEnabled}
                onCheckedChange={(v) => updateConfig({ steelmanEnabled: v })}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* External AI Prompt & Real JSON Importer (only for external AI modes) */}
      {modeMeta.requiresExternalAgent && (
        <>
          <CopyPromptBox
            className="!max-w-none shadow-[var(--shadow-card)] bg-surface"
            label={`执行指令（${HOST_AGENT_META[safeConfig.hostAgent].name}）`}
            prompt={`请按 PulseLens 舆观配置（来源：${selectedSourceLabels}；每日深度分析 ${safeConfig.tier2DeepCount} 条）抓取今日热点并输出结构化 JSON 日报。完整规则见 ${compiled.filename}。`}
            copyLabel="复制指令"
            copiedLabel="已复制"
            assistants={[
              { name: 'ChatGPT / Claude / Gemini', icon: <Sparkles className="w-4 h-4 text-select-text" /> },
              { name: 'Claude Code / Gemini CLI', icon: <Terminal className="w-4 h-4 text-fg-muted" /> },
              { name: '桌面智能体', icon: <Bot className="w-4 h-4 text-fg-muted" /> },
            ]}
          />

          <Card variant="elevated" padding="lg">
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-fg">导入外部 AI 输出的 JSON</h2>
                  <p className="text-xs text-fg-subtle">
                    粘贴外部 AI 按指令生成的真实 JSON（含 title 与 oneLineFact/summary），校验后导入今日日报。
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  leadingIcon={<ClipboardPaste />}
                  onClick={handleReadClipboardJson}
                >
                  读取剪贴板
                </Button>
              </div>

              <textarea
                aria-label="外部 AI JSON 输入框"
                rows={4}
                value={jsonImportText}
                onChange={(e) => {
                  setJsonImportText(e.target.value);
                  setJsonImportError(null);
                }}
                placeholder='{"topics":[{"title":"话题标题","oneLineFact":"核心事实摘要","archetype":"analysis","domain":"tech_business","source":"知乎热榜"}]}'
                className="w-full rounded-[12px] bg-subtle p-3 text-xs font-mono-tabular text-fg placeholder:text-fg-subtle/70 ring-1 ring-inset ring-border focus:outline-none focus:ring-2 focus:ring-[var(--select)]"
              />

              {jsonImportError && <AlertBanner variant="danger" title={jsonImportError} />}
              {jsonImportSuccess && (
                <div className="flex items-center justify-between gap-2 text-xs text-success-text font-medium">
                  <span>{jsonImportSuccess}</span>
                  <button
                    type="button"
                    onClick={onGoToBriefing}
                    className="underline hover:opacity-80"
                  >
                    去今日日报查看
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <Button variant="primary" size="xs" onClick={handleImportRealJson}>
                  校验并导入日报
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}

      {/* Advanced Parameters (Collapsed by Default) */}
      <Accordion
        variant="contained"
        items={[
          {
            value: 'advanced',
            title: '高级参数',
            icon: <Sliders className="w-4 h-4 text-fg-subtle" />,
            content: (
              <div className="pt-2 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <StepSlider
                    label="热榜扫描上限"
                    levels={SCAN_LEVELS}
                    value={nearestLevel(safeConfig.tier1ScanCount, SCAN_LEVELS)}
                    recommended="30"
                    recommendedLabel="推荐"
                    startLabel="10 条"
                    endLabel="30 条"
                    onValueChange={(v) => {
                      const nextScan = Number(v);
                      updateConfig({
                        tier1ScanCount: nextScan,
                        tier2DeepCount: Math.min(safeConfig.tier2DeepCount, nextScan),
                      });
                    }}
                  />

                  <StepSlider
                    label="单话题抽样数"
                    levels={SAMPLE_LEVELS}
                    value={nearestLevel(safeConfig.sampleLimitPerTopic, SAMPLE_LEVELS)}
                    recommended="50"
                    recommendedLabel="推荐"
                    startLabel="20 条"
                    endLabel="100 条"
                    onValueChange={(v) => updateConfig({ sampleLimitPerTopic: Number(v) })}
                  />
                </div>

                {modeMeta.requiresExternalAgent && (
                  <>
                    <div className="max-w-md">
                      <Input
                        label="本地数据目录"
                        size="sm"
                        value={safeConfig.workspaceDir}
                        onValueChange={(val) => updateConfig({ workspaceDir: val })}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-fg">
                        配置文件预览（{compiled.filename}）
                      </div>
                      <CodeBlock
                        code={compiled.content}
                        language={codeLanguage}
                        title={compiled.filename}
                        lineNumbers
                        maxHeight={300}
                        copyLabel="复制全文"
                        copiedLabel="已复制"
                      />
                    </div>
                  </>
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
