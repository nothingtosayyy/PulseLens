import { useState } from 'react';
import { Button, Dialog, DialogHeader, Progress } from './uistacks';
import { getDomainLabel } from '../domain/analytics';
import { ONBOARDING_DILEMMAS } from '../domain/seedData';
import type { ProfilePatch } from '../domain/types';

interface OnboardingDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete: (patches: ProfilePatch[]) => void;
}

export function OnboardingDialog({ isOpen, onClose, onComplete }: OnboardingDialogProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [collected, setCollected] = useState<ProfilePatch[]>([]);

  const current = ONBOARDING_DILEMMAS[stepIndex];
  const progress = Math.round(((stepIndex + 1) / ONBOARDING_DILEMMAS.length) * 100);

  const handleResetClose = () => {
    setStepIndex(0);
    setCollected([]);
    onClose();
  };

  const handleChoose = (option: 'A' | 'B') => {
    const selected = option === 'A' ? current.optionA : current.optionB;
    const patch: ProfilePatch = {
      axisDeltas: selected.axisDeltas,
      domainDeltas: { [current.domain]: selected.domainDelta },
      reason: `快速校准：${current.title} -> ${selected.label}`,
    };
    const nextList = [...collected, patch];

    if (stepIndex + 1 < ONBOARDING_DILEMMAS.length) {
      setCollected(nextList);
      setStepIndex(stepIndex + 1);
    } else {
      onComplete(nextList);
      setStepIndex(0);
      setCollected([]);
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onClose={handleResetClose} size="md" ariaLabel="快速校准偏好">
      <div className="space-y-5">
        <DialogHeader
          title="3 个小问题，让 AI 快速懂你"
          description="凭第一直觉选 3 下，以后日报推荐和观点预判会更贴合你的想法。"
          onClose={handleResetClose}
        />

        <Progress
          type="segments"
          segments={ONBOARDING_DILEMMAS.length}
          value={progress}
          max={100}
          tone="accent"
          size="md"
          label={`第 ${stepIndex + 1} / ${ONBOARDING_DILEMMAS.length} 题 · ${getDomainLabel(current.domain)}`}
          valueText={`${stepIndex + 1} / ${ONBOARDING_DILEMMAS.length}`}
        />

        <div className="p-4 rounded-[16px] bg-subtle ring-1 ring-inset ring-border space-y-2">
          <h3 className="text-[15px] font-semibold text-fg leading-snug">
            {current.title}
          </h3>
          <p className="text-sm text-fg-muted leading-relaxed">
            {current.context}
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => handleChoose('A')}
            className="w-full text-left p-4 rounded-[14px] bg-surface ring-1 ring-inset ring-border hover:ring-[var(--select)] hover:bg-select-soft/50 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)]"
          >
            <div className="text-xs font-medium text-fg-subtle mb-0.5">选项 A</div>
            <div className="text-sm font-medium text-fg">
              {current.optionA.label}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleChoose('B')}
            className="w-full text-left p-4 rounded-[14px] bg-surface ring-1 ring-inset ring-border hover:ring-[var(--select)] hover:bg-select-soft/50 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[var(--select)]"
          >
            <div className="text-xs font-medium text-fg-subtle mb-0.5">选项 B</div>
            <div className="text-sm font-medium text-fg">
              {current.optionB.label}
            </div>
          </button>
        </div>

        <div className="flex justify-end pt-1">
          <Button variant="ghost" size="sm" onClick={handleResetClose}>
            下次再说
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
