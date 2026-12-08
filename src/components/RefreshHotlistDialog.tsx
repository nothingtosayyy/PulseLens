import {
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AlertBanner, Button, Dialog, IconButton, Progress, StatusIcon } from './uistacks';
import {
  computeRefreshProgressPct,
  computeRemainingSeconds,
  countCompletedSteps,
  type RefreshSessionState,
} from '../domain/refreshWorkflow';

interface RefreshHotlistDialogProps {
  state: RefreshSessionState;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onRequestCancel: () => void;
  onConfirmCancelKeepPartial: () => void;
  onConfirmCancelDiscardAll: () => void;
  onMinimize: () => void;
  onCloseAndReset: () => void;
  onOpenSettings: () => void;
}

export function RefreshHotlistDialog({
  state,
  onStart,
  onPause,
  onResume,
  onRequestCancel,
  onConfirmCancelKeepPartial,
  onConfirmCancelDiscardAll,
  onMinimize,
  onCloseAndReset,
  onOpenSettings,
}: RefreshHotlistDialogProps) {
  const { modalOpen, plan, phase, currentStepIndex } = state;

  if (!modalOpen || !plan) return null;

  const completedCount = countCompletedSteps(plan);
  const totalSteps = plan.steps.length;
  const progressPct = computeRefreshProgressPct(state);
  const remainingSec = computeRemainingSeconds(state);
  const lastCompletedStep = [...plan.steps].reverse().find((s) => s.status === 'done');

  const canCloseDirectly =
    phase === 'confirm' || phase === 'completed' || phase === 'cancelled';

  const handleHeaderClose = () => {
    if (canCloseDirectly) {
      onCloseAndReset();
    } else {
      onMinimize();
    }
  };

  return (
    <Dialog
      open={modalOpen}
      onClose={handleHeaderClose}
      closeOnBackdrop={canCloseDirectly}
      size="lg"
      className="!p-0 overflow-hidden"
      ariaLabel="刷新今日热榜"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <RefreshCw
            className={`w-4 h-4 shrink-0 text-select-text ${
              phase === 'running' ? 'animate-spin' : ''
            }`}
          />
          <h2
            id="refresh-dialog-title"
            className="text-base font-semibold text-fg truncate"
          >
            {phase === 'confirm' && '准备刷新今日热榜'}
            {phase === 'running' && '正在刷新今日热榜'}
            {phase === 'paused' && '热榜刷新已暂停'}
            {phase === 'confirm_cancel' && '确认取消本次刷新？'}
            {phase === 'completed' && '今日日报已刷新完成'}
            {phase === 'cancelled' && '已停止本次刷新'}
          </h2>
        </div>

        <IconButton
          variant="ghost"
          size="sm"
          onClick={handleHeaderClose}
          aria-label={canCloseDirectly ? '关闭弹窗' : '收起弹窗'}
          title={canCloseDirectly ? '关闭' : '收起弹窗（不中断当前状态）'}
        >
          <X />
        </IconButton>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5 max-h-[68vh] overflow-y-auto">
        {/* PHASE 1: CONFIRM BEFORE START */}
        {phase === 'confirm' && (
          <>
            <p className="text-sm text-fg-muted leading-relaxed">
              {plan.whatWillHappen}
            </p>

            {/* Key facts grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-[16px] bg-subtle ring-1 ring-inset ring-border text-xs">
              <div className="space-y-0.5">
                <div className="text-fg-subtle">当前模式</div>
                <div className="font-semibold text-fg">{plan.modeLabel}</div>
              </div>
              <div className="space-y-0.5">
                <div className="text-fg-subtle">预计需要时间</div>
                <div className="font-semibold text-fg font-mono-tabular flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-fg-subtle" />
                  {plan.estimatedRangeText}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-fg-subtle">检查的热榜来源</div>
                <div className="font-medium text-fg">{plan.sourcesLabel}</div>
              </div>
              <div className="space-y-0.5">
                <div className="text-fg-subtle">AI 额度说明</div>
                <div className="font-medium text-fg">{plan.quotaNote}</div>
              </div>
            </div>

            {/* Preview of exact steps */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-fg">
                接下来将按顺序执行以下 4 步
              </div>
              <ol className="space-y-2">
                {plan.steps.map((step, i) => (
                  <li key={step.id} className="flex items-start gap-2.5 text-xs text-fg-muted">
                    <span className="font-mono-tabular font-semibold text-fg-subtle w-4 shrink-0 pt-0.5">
                      {i + 1}.
                    </span>
                    <div className="min-w-0">
                      <span className="font-medium text-fg">{step.title}</span>
                      <span className="text-fg-subtle"> — {step.detail}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="text-xs text-fg-subtle pt-1">
              刷新过程中你可以随时<strong className="text-fg">暂停</strong>
              （保留已完成进度稍后继续）或
              <strong className="text-fg">取消</strong>
              ，你已标记的“已读”和“追踪”记录不会被覆盖。
            </div>
          </>
        )}

        {/* PHASE 2 & 3: RUNNING OR PAUSED */}
        {(phase === 'running' || phase === 'paused') && (
          <>
            <Progress
              value={progressPct}
              max={100}
              tone={phase === 'paused' ? 'default' : 'accent'}
              size="lg"
              label={
                phase === 'paused'
                  ? `已暂停 · 已完成 ${completedCount} / ${totalSteps} 步`
                  : `正在执行第 ${Math.min(currentStepIndex + 1, totalSteps)} / ${totalSteps} 步`
              }
              valueText={
                phase === 'paused'
                  ? `进度已冻结 (${progressPct}%)`
                  : `预计剩余约 ${remainingSec} 秒 · ${progressPct}%`
              }
            />

            {phase === 'paused' && (
              <AlertBanner variant="warning" title="进度已暂存，当前日报不受影响">
                已完成的前 {completedCount} 步结果已妥善保存。点击“继续刷新”会直接从第{' '}
                {Math.min(currentStepIndex + 1, totalSteps)} 步接着跑，不会重复拉取或重复消耗额度；你也可以先收起弹窗继续看日报。
              </AlertBanner>
            )}

            <div className="space-y-2.5">
              {plan.steps.map((step, i) => (
                <div
                  key={step.id}
                  className={`flex items-start gap-3 p-3.5 rounded-[14px] ring-1 ring-inset text-xs transition-colors ${
                    step.status === 'running'
                      ? 'ring-[var(--select)]/40 bg-select-soft/50'
                      : step.status === 'paused'
                        ? 'ring-[var(--warning)]/40 bg-warning-soft'
                        : 'ring-border bg-surface'
                  }`}
                >
                  <div className="pt-0.5 shrink-0">
                    <StatusIcon
                      size={16}
                      status={
                        step.status === 'done'
                          ? 'done'
                          : step.status === 'running'
                            ? 'in-progress'
                            : step.status === 'paused'
                              ? 'in-review'
                              : 'todo'
                      }
                      label={
                        step.status === 'done'
                          ? '已完成'
                          : step.status === 'running'
                            ? '进行中'
                            : step.status === 'paused'
                              ? '已暂停'
                              : '等待中'
                      }
                    />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          step.status === 'pending' ? 'text-fg-subtle' : 'text-fg'
                        }`}
                      >
                        {i + 1}. {step.title}
                      </span>
                      <span className="text-[11px] text-fg-subtle shrink-0">
                        {step.status === 'done' && '已完成'}
                        {step.status === 'running' && '进行中'}
                        {step.status === 'paused' && '已暂停'}
                        {step.status === 'pending' && '等待中'}
                      </span>
                    </div>
                    <p className="text-fg-muted leading-relaxed">
                      {step.status === 'done' ? step.completionNote : step.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* PHASE 4: CONFIRM CANCEL WITH PARTIAL PROGRESS */}
        {phase === 'confirm_cancel' && (
          <>
            <AlertBanner
              variant="warning"
              title={`已完成前 ${completedCount} / ${totalSteps} 步，后续步骤已冻结`}
            >
              {lastCompletedStep
                ? `最新进度：${lastCompletedStep.completionNote}。取消后将立即停止剩余任务，不再消耗后续额度。`
                : '取消后将立即停止剩余任务，不再消耗后续额度。'}
            </AlertBanner>

            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-fg">
                请选择如何处理已经拉取到的内容：
              </div>

              <button
                type="button"
                onClick={onConfirmCancelKeepPartial}
                className="w-full text-left p-4 rounded-[16px] ring-1 ring-inset ring-[var(--select)]/40 bg-select-soft/50 hover:bg-select-soft transition-colors space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)]"
              >
                <div className="text-sm font-semibold text-fg">
                  保留已获取进度并结束（推荐）
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  应用已完成的热榜刷新结果，未整理完的深度观点继续沿用上一版完整内容，不浪费已拉取的数据。
                </p>
              </button>

              <button
                type="button"
                onClick={onConfirmCancelDiscardAll}
                className="w-full text-left p-4 rounded-[16px] ring-1 ring-inset ring-border bg-surface hover:bg-danger-soft/50 hover:ring-[var(--danger)]/40 transition-colors space-y-1 outline-none focus-visible:ring-2 focus-visible:ring-[var(--danger)]"
              >
                <div className="text-sm font-semibold text-danger-text">
                  彻底放弃并还原原样
                </div>
                <p className="text-xs text-fg-muted leading-relaxed">
                  丢弃本次刷新的全部暂存内容，今日日报 100% 保持点击刷新之前的原状。
                </p>
              </button>
            </div>
          </>
        )}

        {/* PHASE 5: COMPLETED */}
        {phase === 'completed' && (
          <>
            <AlertBanner variant="success" title={`全部 ${totalSteps} 步已完成`}>
              {state.summaryMessage}
            </AlertBanner>

            <div className="space-y-2">
              {plan.steps.map((step) => (
                <div key={step.id} className="flex items-start gap-2.5 text-xs text-fg-muted">
                  <CheckCircle2 className="w-4 h-4 text-success-text shrink-0 mt-0.5" />
                  <div>
                    <span className="font-medium text-fg">{step.title}：</span>
                    <span>{step.completionNote}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* PHASE 6: CANCELLED */}
        {phase === 'cancelled' && (
          <div className="p-4 rounded-[16px] bg-subtle ring-1 ring-inset ring-border space-y-2">
            <div className="text-sm font-semibold text-fg flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-fg-subtle" />
              {state.cancelResolution === 'keep_partial'
                ? '已停止后续步骤并保留部分更新'
                : '已取消刷新，日报保持原样'}
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">
              {state.summaryMessage}
            </p>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="px-6 py-4 border-t border-border bg-subtle flex flex-wrap items-center justify-between gap-3">
        {phase === 'confirm' && (
          <>
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<SlidersHorizontal />}
              onClick={onOpenSettings}
            >
              去调整刷新模式
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={onCloseAndReset}>
                暂不刷新
              </Button>
              <Button variant="primary" size="sm" onClick={onStart}>
                开始刷新
              </Button>
            </div>
          </>
        )}

        {phase === 'running' && (
          <>
            <Button variant="ghost" size="sm" onClick={onMinimize}>
              收起到顶部继续看日报
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onRequestCancel} className="!text-danger-text">
                取消刷新
              </Button>
              <Button variant="secondary" size="sm" leadingIcon={<Pause />} onClick={onPause}>
                暂停
              </Button>
            </div>
          </>
        )}

        {phase === 'paused' && (
          <>
            <Button variant="ghost" size="sm" onClick={onMinimize}>
              收起弹窗（保持暂停）
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onRequestCancel} className="!text-danger-text">
                取消刷新
              </Button>
              <Button variant="primary" size="sm" leadingIcon={<Play />} onClick={onResume}>
                继续刷新
              </Button>
            </div>
          </>
        )}

        {phase === 'confirm_cancel' && (
          <>
            <span className="text-xs text-fg-subtle">
              当前任务已暂停，等待你的选择
            </span>
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Play />}
              onClick={onResume}
            >
              误点了，继续完成刷新
            </Button>
          </>
        )}

        {phase === 'completed' && (
          <>
            <span className="text-xs text-fg-subtle">所有更改已自动保存</span>
            <Button variant="primary" size="sm" onClick={onCloseAndReset}>
              查看最新日报
            </Button>
          </>
        )}

        {phase === 'cancelled' && (
          <>
            <span className="text-xs text-fg-subtle">随时可再次点击“刷新热榜”</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={onStart}>
                重新刷新
              </Button>
              <Button variant="primary" size="sm" onClick={onCloseAndReset}>
                返回今日日报
              </Button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
