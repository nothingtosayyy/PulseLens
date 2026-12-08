import { useState } from 'react';
import { History, RotateCcw, ShieldCheck, Sparkles } from 'lucide-react';
import { Accordion, AlertBanner, Button, Card, RingStats, StatCard, Tabs } from './uistacks';
import { getDomainLabel } from '../domain/analytics';
import type { ProfileSnapshot, TopicDomain, UserProfile, ValueAxes } from '../domain/types';

interface CognitiveCompassViewProps {
  profile: UserProfile;
  onUpdateAxis: (axis: keyof ValueAxes, value: number) => void;
  onUpdateDomainModifier: (domain: TopicDomain, value: number) => void;
  onUpdateRagebaitSensitivity: (value: number) => void;
  onRestoreSnapshot: (snapshot: ProfileSnapshot) => void;
  onSaveSnapshot: (label: string) => void;
  onOpenOnboarding: () => void;
}

type LevelKey = 'low' | 'mid' | 'high';

function axisToLevel(val: number): LevelKey {
  if (val < 0.42) return 'low';
  if (val > 0.58) return 'high';
  return 'mid';
}

function levelToAxis(level: LevelKey): number {
  if (level === 'low') return 0.25;
  if (level === 'high') return 0.78;
  return 0.5;
}

function modifierToLevel(val: number): LevelKey {
  if (val < -0.04) return 'low';
  if (val > 0.04) return 'high';
  return 'mid';
}

function levelToModifier(level: LevelKey): number {
  if (level === 'low') return -0.12;
  if (level === 'high') return 0.14;
  return 0;
}

function sensitivityToLevel(val: number): LevelKey {
  if (val < 0.38) return 'low';
  if (val > 0.65) return 'high';
  return 'mid';
}

function levelToSensitivity(level: LevelKey): number {
  if (level === 'low') return 0.2;
  if (level === 'high') return 0.8;
  return 0.5;
}

const PREFERENCE_GROUPS: Array<{
  key: keyof ValueAxes;
  title: string;
  desc: string;
  lowLabel: string;
  midLabel: string;
  highLabel: string;
}> = [
  {
    key: 'contractVsEmpathy',
    title: '职场与法律',
    desc: '劳动纠纷、违约争议时的判断侧重',
    lowLabel: '情理优先',
    midLabel: '均衡',
    highLabel: '契约优先',
  },
  {
    key: 'efficiencyVsFairness',
    title: '商业与分配',
    desc: '面对涨价、竞争或行业变革时的侧重',
    lowLabel: '公平优先',
    midLabel: '均衡',
    highLabel: '效率优先',
  },
  {
    key: 'techOptimismVsCaution',
    title: '科技与创新',
    desc: '面对 AI、自动驾驶等新技术落地的态度',
    lowLabel: '稳妥监管',
    midLabel: '观望',
    highLabel: '鼓励创新',
  },
  {
    key: 'empiricismVsNarrative',
    title: '论证偏好',
    desc: '判断热点事件时更看重的论据类型',
    lowLabel: '个体经历',
    midLabel: '两者兼看',
    highLabel: '数据实证',
  },
];

const DOMAINS: TopicDomain[] = [
  'workplace_law',
  'tech_business',
  'society_livelihood',
  'culture_family',
];

export function CognitiveCompassView({
  profile,
  onUpdateAxis,
  onUpdateDomainModifier,
  onUpdateRagebaitSensitivity,
  onRestoreSnapshot,
  onSaveSnapshot,
  onOpenOnboarding,
}: CognitiveCompassViewProps) {
  const [snapshotSavedMsg, setSnapshotSavedMsg] = useState<string | null>(null);

  const accuracyPct =
    profile.predictionStats.total > 0
      ? Math.round((profile.predictionStats.correct / profile.predictionStats.total) * 100)
      : 0;

  const accuracySeries = profile.evolution.map((pt) => pt.predictionAccuracy);
  const accuracyLabels = profile.evolution.map((pt) => pt.month);
  const latestAccuracy = accuracySeries[accuracySeries.length - 1] ?? accuracyPct;
  const firstAccuracy = accuracySeries[0] ?? latestAccuracy;
  const accuracyDelta = latestAccuracy - firstAccuracy;

  const handleCreateSnapshot = () => {
    const label = `备份 · ${new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    onSaveSnapshot(label);
    setSnapshotSavedMsg('已保存当前偏好备份，以后随时可以一键恢复。');
    setTimeout(() => setSnapshotSavedMsg(null), 2600);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1.5">
          <div className="text-xs text-fg-subtle">系统设置 · 仅保存于本机</div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            阅读偏好
          </h1>
          <p className="text-sm text-fg-muted">
            设置观点倾向、领域权重和引战过滤强度，用于日报排序与立场预判。
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Button variant="primary" size="sm" onClick={onOpenOnboarding}>
            偏好快测（3 题）
          </Button>
        </div>
      </div>

      {snapshotSavedMsg && (
        <AlertBanner
          variant="success"
          title={snapshotSavedMsg}
          dismissible
          onOpenChange={(open) => {
            if (!open) setSnapshotSavedMsg(null);
          }}
        />
      )}

      {/* Summary Row with UI Stacks RingStats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <RingStats
          title="立场匹配度"
          description="近期立场预判与引战过滤概览"
          size={112}
          thickness={10}
          center={
            <div className="text-center">
              <div className="text-lg font-semibold font-mono-tabular text-fg">{accuracyPct}%</div>
              <div className="text-[11px] text-fg-subtle">命中率</div>
            </div>
          }
          rings={[
            {
              label: '预判命中',
              value: profile.predictionStats.correct,
              goal: Math.max(1, profile.predictionStats.total),
              format: (v) => `${Math.round(v)} 次`,
              color: 'var(--select)',
            },
            {
              label: '引战过滤',
              value: Math.round(profile.ragebaitSensitivity * 100),
              goal: 100,
              format: (v) => `${Math.round(v)}%`,
              color: 'var(--success)',
            },
          ]}
        />

        <Card variant="elevated" padding="md" className="flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <div className="text-xs text-fg-subtle">偏好防跑偏</div>
            <div className="text-lg font-semibold text-success-text pt-0.5">
              温和学习已开启
            </div>
          </div>
          <p className="text-xs text-fg-muted leading-relaxed">
            单次互动微调幅度受限，高共识常识话题不会影响个人偏好画像。
          </p>
        </Card>

        <Card variant="elevated" padding="md" className="flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <div className="text-xs text-fg-subtle">常看领域</div>
            <div className="text-sm font-medium text-fg leading-relaxed pt-1">
              {profile.trackedThemes.join(' · ')}
            </div>
          </div>
          <p className="text-xs text-fg-subtle">
            可在下方「领域权重」中调整各分类优先级。
          </p>
        </Card>
      </div>

      {/* Main Easy-to-Use Controls (UI Stacks Pill Tabs) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left: Core Stance Tendencies */}
        <Card variant="elevated" padding="lg">
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-semibold text-fg">观点倾向</h2>
              <p className="text-xs text-fg-subtle mt-0.5">
                选择最贴近你的判断倾向，修改后立即生效。
              </p>
            </div>

            <div className="space-y-5">
              {PREFERENCE_GROUPS.map((group) => {
                const currentLevel = axisToLevel(profile.axes[group.key]);
                return (
                  <div key={group.key} className="space-y-2">
                    <div>
                      <div className="text-sm font-medium text-fg">{group.title}</div>
                      <div className="text-xs text-fg-subtle">{group.desc}</div>
                    </div>
                    <Tabs
                      variant="pill"
                      size="sm"
                      layout="stretch"
                      label={group.title}
                      value={currentLevel}
                      onValueChange={(val) => onUpdateAxis(group.key, levelToAxis(val as LevelKey))}
                      items={[
                        { value: 'low', label: group.lowLabel },
                        { value: 'mid', label: group.midLabel },
                        { value: 'high', label: group.highLabel },
                      ]}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        {/* Right: Topic Interest Level (Low / Medium / High) + Ragebait Shield */}
        <div className="space-y-6">
          <Card variant="elevated" padding="lg">
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-fg">领域权重</h2>
                <p className="text-xs text-fg-subtle mt-0.5">
                  高权重话题优先排在今日日报前面，低权重自动靠后。
                </p>
              </div>

              <div className="space-y-3.5">
                {DOMAINS.map((domain) => {
                  const level = modifierToLevel(profile.domainModifiers[domain]);
                  return (
                    <div
                      key={domain}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border last:border-0 last:pb-0"
                    >
                      <span className="text-sm font-medium text-fg">
                        {getDomainLabel(domain)}
                      </span>
                      <Tabs
                        variant="pill"
                        size="sm"
                        label={`${getDomainLabel(domain)}权重`}
                        value={level}
                        onValueChange={(val) =>
                          onUpdateDomainModifier(domain, levelToModifier(val as LevelKey))
                        }
                        items={[
                          { value: 'low', label: '低' },
                          { value: 'mid', label: '中' },
                          { value: 'high', label: '高' },
                        ]}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-border">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-fg">引战过滤</div>
                    <div className="text-xs text-fg-subtle">
                      降低纯情绪吵架与煽动性内容权重
                    </div>
                  </div>
                  <Tabs
                    variant="pill"
                    size="sm"
                    label="引战过滤"
                    value={sensitivityToLevel(profile.ragebaitSensitivity)}
                    onValueChange={(val) =>
                      onUpdateRagebaitSensitivity(levelToSensitivity(val as LevelKey))
                    }
                    items={[
                      { value: 'low', label: '低' },
                      { value: 'mid', label: '中' },
                      { value: 'high', label: '高' },
                    ]}
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Key Memorized Cases */}
          <Card variant="elevated" padding="lg">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                <Sparkles className="w-4 h-4 text-select-text" />
                <span>代表立场记录</span>
              </div>
              <div className="divide-y divide-border">
                {profile.anchorCases.map((ac) => (
                  <div key={ac.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
                      <span>{getDomainLabel(ac.domain)}</span>
                      <span className="font-mono-tabular">{ac.recordedAt}</span>
                    </div>
                    <div className="text-sm font-medium text-fg">{ac.topicTitle}</div>
                    <p className="text-xs text-fg-muted">{ac.userNote}</p>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Collapsible Advanced Records (UI Stacks Accordion) */}
      <Accordion
        variant="contained"
        items={[
          {
            value: 'history',
            title: '趋势与备份',
            icon: <History className="w-4 h-4 text-fg-subtle" />,
            content: (
              <div className="pt-2 grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Monthly Trend (UI Stacks scrubbable StatCard) */}
                <StatCard
                  label="近 6 月匹配度趋势"
                  value={latestAccuracy}
                  format={(v) => `${Math.round(v)}%`}
                  delta={accuracyDelta}
                  deltaLabel={`+${Math.abs(accuracyDelta).toFixed(0)} 个百分点`}
                  comparison="较 6 个月前"
                  goodDirection="up"
                  data={accuracySeries}
                  labels={accuracyLabels}
                />

                {/* Backup & Rollback */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-fg">
                      <History className="w-4 h-4 text-fg-subtle" />
                      <span>偏好备份</span>
                    </div>
                    <Button variant="secondary" size="xs" onClick={handleCreateSnapshot}>
                      新建备份
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {profile.snapshots.map((snap) => (
                      <div
                        key={snap.id}
                        className="flex items-center justify-between gap-3 p-3 rounded-[14px] bg-subtle ring-1 ring-inset ring-border"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-fg truncate">
                            {snap.label}
                          </div>
                          <div className="text-xs font-mono-tabular text-fg-subtle">
                            保存于 {snap.createdAt}
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={<RotateCcw />}
                          onClick={() => onRestoreSnapshot(snap)}
                        >
                          恢复此版本
                        </Button>
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-fg-subtle flex items-center gap-1.5 pt-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-success-text shrink-0" />
                    <span>系统限制单次学习微调不超过 5%，高共识常识题自动忽略，防止偏好跑偏。</span>
                  </div>
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
