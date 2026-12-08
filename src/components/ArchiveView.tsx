import { useState } from 'react';
import { AlertCircle, ArrowUpRight } from 'lucide-react';
import {
  Accordion,
  Card,
  CodeBlock,
  CopyButton,
  EmptyState,
  SearchInput,
  Switch,
  Tabs,
} from './uistacks';
import { getDomainLabel, searchArchive } from '../domain/analytics';
import type { QuarantineFile, TopicArchetype, TopicItem } from '../domain/types';

interface ArchiveViewProps {
  topics: TopicItem[];
  quarantineFiles: QuarantineFile[];
  onOpenTopic: (topicId: string) => void;
}

const ARCHETYPE_NAMES: Record<TopicArchetype, string> = {
  controversy: '正反热议',
  analysis: '深度解读',
  playbook: '实用指南',
  breaking: '事件进展',
};

export function ArchiveView({ topics, quarantineFiles, onOpenTopic }: ArchiveViewProps) {
  const [query, setQuery] = useState('');
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | TopicArchetype>('all');
  const [onlyTracked, setOnlyTracked] = useState(false);

  const filtered = searchArchive(topics, query, {
    archetype: archetypeFilter,
    onlyTracked,
  });

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="space-y-1.5 pb-5 border-b border-border">
        <div className="text-xs text-fg-subtle">
          已保存在本机 · 共 {topics.length} 篇往期热点与{' '}
          {topics.reduce((s, t) => s + t.answers.length, 0)} 条原回答
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">
          历史收藏与搜索
        </h1>
      </div>

      {/* Filter Bar (UI Stacks SearchInput + Pill Tabs + Switch) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex-1 max-w-md">
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="搜索往期热点或观点，如：辞职、烟花、隧道自救..."
            recentLabel="最近搜索"
            defaultRecent={['隧道自救', '烟花', '辞职']}
            size="md"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Tabs
            variant="pill"
            size="sm"
            label="按类型筛选"
            value={archetypeFilter}
            onValueChange={(val) => setArchetypeFilter(val as 'all' | TopicArchetype)}
            items={[
              { value: 'all', label: '全部' },
              { value: 'controversy', label: '正反热议' },
              { value: 'analysis', label: '深度解读' },
              { value: 'playbook', label: '实用指南' },
              { value: 'breaking', label: '事件进展' },
            ]}
          />

          <Switch
            label="只看我追踪的"
            size="sm"
            checked={onlyTracked}
            onCheckedChange={setOnlyTracked}
          />
        </div>
      </div>

      {/* Archive Table */}
      <Card variant="elevated" padding="none" className="overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8">
            <EmptyState
              variant="no-results"
              size="sm"
              title="没有找到匹配的历史热点"
              description="换个关键词，或清空当前的筛选条件试试。"
              primaryAction={{
                label: '清空筛选条件',
                onClick: () => {
                  setQuery('');
                  setArchetypeFilter('all');
                  setOnlyTracked(false);
                },
              }}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border text-xs text-fg-subtle bg-subtle">
                  <th className="py-3 px-4 font-medium">热点标题与摘要</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">类型 / 分类</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap text-right">精选回答</th>
                  <th className="py-3 px-3 font-medium whitespace-nowrap">状态</th>
                  <th className="py-3 px-4 font-medium text-right">查看</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-sm">
                {filtered.map((topic) => (
                  <tr key={topic.id} className="hover:bg-subtle/70 transition-colors">
                    <td className="py-3.5 px-4 max-w-md">
                      <div className="font-medium text-fg leading-snug">{topic.title}</div>
                      <div className="text-xs text-fg-subtle mt-0.5 line-clamp-1">
                        {topic.oneLineFact}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-fg-muted whitespace-nowrap">
                      {ARCHETYPE_NAMES[topic.archetype]} · {getDomainLabel(topic.domain)}
                    </td>
                    <td className="py-3.5 px-3 text-xs font-mono-tabular text-right text-fg-muted whitespace-nowrap">
                      {topic.answers.length} 条
                    </td>
                    <td className="py-3.5 px-3 text-xs text-fg-subtle whitespace-nowrap">
                      {topic.tier === 'tier1_deep' ? '完整版' : '简版'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenTopic(topic.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-select-text hover:underline"
                      >
                        打开详情
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Collapsible Quarantine Drawer (UI Stacks Accordion) */}
      {quarantineFiles.length > 0 && (
        <Accordion
          variant="contained"
          items={[
            {
              value: 'quarantine',
              title: `导入异常文件记录（${quarantineFiles.length} 条）`,
              icon: <AlertCircle className="w-4 h-4 text-warning-text" />,
              content: (
                <div className="pt-2 space-y-3">
                  <p className="text-xs text-fg-subtle">
                    格式损坏的外部数据会自动隔离，不影响正常使用。
                  </p>
                  {quarantineFiles.map((q) => (
                    <Card key={q.id} variant="subtle" padding="sm">
                      <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-mono-tabular font-medium text-fg">
                              {q.filename}
                            </div>
                            <div className="text-xs text-warning-text mt-0.5">
                              原因：{q.errorReason}（{q.detectedAt}）
                            </div>
                          </div>
                          <CopyButton
                            value={`${q.repairPrompt}\n\n${q.rawSnippet}`}
                            label="复制修复指令"
                            copiedLabel="已复制修复指令"
                            variant="secondary"
                            size="sm"
                          />
                        </div>
                        <CodeBlock
                          code={q.rawSnippet}
                          language="json"
                          title="异常内容片段"
                          copyLabel="复制"
                          copiedLabel="已复制"
                        />
                      </div>
                    </Card>
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
