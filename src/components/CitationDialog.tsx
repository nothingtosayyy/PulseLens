import { ExternalLink, ThumbsUp } from 'lucide-react';
import { Button, Dialog, DialogHeader } from './uistacks';
import type { SampledAnswer } from '../domain/types';

interface CitationDialogProps {
  answer: SampledAnswer | null;
  onClose: () => void;
}

const STANCE_NAME: Record<SampledAnswer['stance'], string> = {
  pro: '支持正方',
  con: '支持反方',
  neutral: '中立分析',
  sarcasm: '玩梗 / 调侃',
};

export function CitationDialog({ answer, onClose }: CitationDialogProps) {
  return (
    <Dialog open={Boolean(answer)} onClose={onClose} size="lg" ariaLabel="原始回答全文">
      {answer && (
        <div className="space-y-4">
          <DialogHeader
            title="原始回答全文"
            description={`${answer.author} · ${answer.authorTag} · ${answer.publishedAt}`}
            onClose={onClose}
          />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle pb-3 border-b border-border">
            <span className="inline-flex items-center gap-1 font-mono-tabular text-fg font-medium">
              <ThumbsUp className="w-3.5 h-3.5" />
              {answer.votes.toLocaleString()} 赞同
            </span>
            <span aria-hidden="true">·</span>
            <span>观点倾向：{STANCE_NAME[answer.stance]}</span>
            <span aria-hidden="true">·</span>
            <span>关键词：{answer.topics.join(' / ')}</span>
          </div>

          <div className="space-y-3">
            <div className="p-4 rounded-[14px] bg-subtle ring-1 ring-inset ring-border">
              <div className="text-xs font-medium text-fg-subtle mb-1">
                一句话核心观点
              </div>
              <p className="text-sm font-medium text-fg leading-relaxed">
                {answer.coreClaim}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-medium text-fg-subtle">
                原回答正文
              </div>
              <p className="text-sm text-fg-muted leading-7 whitespace-pre-line">
                {answer.fullText}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-border">
            <a
              href={answer.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-select-text hover:underline"
            >
              打开原网页查看
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <Button variant="secondary" size="sm" onClick={onClose}>
              关闭
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
