import { ArrowLeft, Columns2, EyeOff, LayoutList, RotateCcw, Rows3 } from 'lucide-react';
import { Button, Card, Switch, Tabs } from './uistacks';
import { INITIAL_BRIEFING_LAYOUT } from '../domain/analytics';
import type { BriefingColumns, BriefingDensity, BriefingLayoutSettings } from '../domain/types';

interface LayoutSettingsViewProps {
  settings: BriefingLayoutSettings;
  onChange: (next: BriefingLayoutSettings) => void;
  onBackToBriefing: () => void;
}

export function LayoutSettingsView({
  settings,
  onChange,
  onBackToBriefing,
}: LayoutSettingsViewProps) {
  const update = (patch: Partial<BriefingLayoutSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const isDefault =
    settings.columns === INITIAL_BRIEFING_LAYOUT.columns &&
    settings.density === INITIAL_BRIEFING_LAYOUT.density &&
    settings.showExtensionStrip === INITIAL_BRIEFING_LAYOUT.showExtensionStrip &&
    settings.autoCollapseRead === INITIAL_BRIEFING_LAYOUT.autoCollapseRead &&
    settings.blindControversyRatio === INITIAL_BRIEFING_LAYOUT.blindControversyRatio;

  const setColumns = (columns: BriefingColumns) => update({ columns });

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-1.5">
          <div className="text-xs text-fg-subtle">系统设置</div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">日报布局</h1>
          <p className="text-sm text-fg-muted">
            调整「今日日报」的列表列数、卡片密度和显示内容，修改后立即生效。
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isDefault && (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<RotateCcw />}
              onClick={() => onChange(INITIAL_BRIEFING_LAYOUT)}
            >
              恢复默认
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<ArrowLeft />}
            onClick={onBackToBriefing}
          >
            回日报看效果
          </Button>
        </div>
      </div>

      {/* Section 1: Columns (Single vs Two-Column) */}
      <Card variant="elevated" padding="lg">
        <div className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-fg">列表列数</h2>
            <p className="text-xs text-fg-muted">
              选择桌面端今日日报采用单列或双列展示。
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="列表列数"
            className="grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            {/* Option 1: Single Column */}
            <button
              type="button"
              role="radio"
              aria-checked={settings.columns === 1}
              onClick={() => setColumns(1)}
              className={`text-left p-4 rounded-[18px] ring-1 ring-inset transition-all space-y-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                settings.columns === 1
                  ? 'bg-select-soft/50 ring-[var(--select)] shadow-[var(--shadow-hairline)]'
                  : 'bg-subtle ring-border hover:bg-surface'
              }`}
            >
              {/* Miniature 1-column wireframe */}
              <div
                aria-hidden="true"
                className="h-24 rounded-[12px] bg-canvas/80 p-2.5 flex flex-col justify-center gap-2 ring-1 ring-inset ring-border/70"
              >
                <div className="h-8 w-full rounded-[8px] bg-surface ring-1 ring-inset ring-border px-2.5 flex items-center gap-2">
                  <span className="h-2 w-10 rounded-full bg-[var(--select)]/70" />
                  <span className="h-2 flex-1 rounded-full bg-fg-subtle/25" />
                </div>
                <div className="h-8 w-full rounded-[8px] bg-surface ring-1 ring-inset ring-border px-2.5 flex items-center gap-2">
                  <span className="h-2 w-10 rounded-full bg-fg-subtle/40" />
                  <span className="h-2 flex-1 rounded-full bg-fg-subtle/20" />
                </div>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <LayoutList className="w-4 h-4 text-select-text" />
                    <span>单列</span>
                  </div>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    居中宽卡排布，适合逐条细读或小屏笔记本。
                  </p>
                </div>
                <span
                  className={`mt-0.5 size-4 rounded-full border-2 shrink-0 ${
                    settings.columns === 1
                      ? 'border-[var(--select)] bg-[var(--select)]'
                      : 'border-fg-subtle/40'
                  }`}
                />
              </div>
            </button>

            {/* Option 2: Two Columns */}
            <button
              type="button"
              role="radio"
              aria-checked={settings.columns === 2}
              onClick={() => setColumns(2)}
              className={`text-left p-4 rounded-[18px] ring-1 ring-inset transition-all space-y-3 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)] ${
                settings.columns === 2
                  ? 'bg-select-soft/50 ring-[var(--select)] shadow-[var(--shadow-hairline)]'
                  : 'bg-subtle ring-border hover:bg-surface'
              }`}
            >
              {/* Miniature 2-column wireframe */}
              <div
                aria-hidden="true"
                className="h-24 rounded-[12px] bg-canvas/80 p-2.5 grid grid-cols-2 gap-2 ring-1 ring-inset ring-border/70"
              >
                <div className="rounded-[8px] bg-surface ring-1 ring-inset ring-border p-2 space-y-1.5">
                  <span className="block h-2 w-10 rounded-full bg-[var(--select)]/70" />
                  <span className="block h-1.5 w-full rounded-full bg-fg-subtle/25" />
                  <span className="block h-1.5 w-3/4 rounded-full bg-fg-subtle/20" />
                </div>
                <div className="rounded-[8px] bg-surface ring-1 ring-inset ring-border p-2 space-y-1.5">
                  <span className="block h-2 w-10 rounded-full bg-fg-subtle/45" />
                  <span className="block h-1.5 w-full rounded-full bg-fg-subtle/25" />
                  <span className="block h-1.5 w-2/3 rounded-full bg-fg-subtle/20" />
                </div>
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <Columns2 className="w-4 h-4 text-select-text" />
                    <span>双列（默认）</span>
                  </div>
                  <p className="text-xs text-fg-muted leading-relaxed">
                    左右并排展示，一屏同时浏览多条热点。
                  </p>
                </div>
                <span
                  className={`mt-0.5 size-4 rounded-full border-2 shrink-0 ${
                    settings.columns === 2
                      ? 'border-[var(--select)] bg-[var(--select)]'
                      : 'border-fg-subtle/40'
                  }`}
                />
              </div>
            </button>
          </div>
        </div>
      </Card>

      {/* Section 2: Density */}
      <Card variant="elevated" padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-fg">
              <Rows3 className="w-4 h-4 text-fg-subtle" />
              <span>卡片密度</span>
            </div>
            <p className="text-xs text-fg-muted">
              紧凑模式会收窄卡片留白并精简摘要行数。
            </p>
          </div>

          <Tabs
            variant="pill"
            size="sm"
            label="卡片密度"
            value={settings.density}
            onValueChange={(v) => update({ density: v as BriefingDensity })}
            items={[
              { value: 'comfortable', label: '舒适' },
              { value: 'compact', label: '紧凑' },
            ]}
          />
        </div>
      </Card>

      {/* Section 3: Card Display Options */}
      <Card variant="elevated" padding="lg">
        <div className="space-y-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-fg">卡片显示</h2>
            <p className="text-xs text-fg-muted">
              控制比例隐藏、底部分类提示和已读收纳行为。
            </p>
          </div>

          <div className="divide-y divide-border">
            <div className="py-3.5 first:pt-0 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-sm font-medium text-fg">
                  <EyeOff className="w-3.5 h-3.5 text-select-text shrink-0" />
                  <span>隐藏正反比例</span>
                </div>
                <p className="text-xs text-fg-muted">
                  正反热议默认先隐藏双方比例，支持任一方后再展开；鼠标悬浮可预览详情。
                </p>
              </div>
              <Switch
                aria-label="隐藏正反比例"
                checked={settings.blindControversyRatio}
                onCheckedChange={(checked) => update({ blindControversyRatio: checked })}
              />
            </div>

            <div className="py-3.5 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-sm font-medium text-fg">底部分类提示条</div>
                <p className="text-xs text-fg-muted">
                  在要点下方展示单行分类提示（风向、预期、避坑或悬念）。
                </p>
              </div>
              <Switch
                aria-label="底部分类提示条"
                checked={settings.showExtensionStrip}
                onCheckedChange={(checked) => update({ showExtensionStrip: checked })}
              />
            </div>

            <div className="py-3.5 last:pb-0 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-sm font-medium text-fg">已读自动折叠</div>
                <p className="text-xs text-fg-muted">
                  标为已读后自动收起到页面底部折叠区；关闭后留在原位并淡化显示。
                </p>
              </div>
              <Switch
                aria-label="已读自动折叠"
                checked={settings.autoCollapseRead}
                onCheckedChange={(checked) => update({ autoCollapseRead: checked })}
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
