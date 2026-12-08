import type { TopicArchetype, TopicDomain, TopicItem } from './types';

export interface LiveHotlistItem {
  id: string;
  sourceId: 'zhihu' | 'bilibili' | 'v2ex' | 'hackernews';
  sourceLabel: string;
  rank: number;
  title: string;
  excerpt: string;
  heatLabel: string;
  metricCount: number;
  url: string;
  author?: string;
  categoryHint?: string;
  publishedAt?: string;
}

export interface ImportedJsonParseResult {
  ok: true;
  topics: TopicItem[];
}

export interface ImportedJsonParseError {
  ok: false;
  error: string;
}

export function cleanText(input: unknown, maxLen = 220): string {
  if (typeof input !== 'string') return '';
  const normalized = input.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen - 1)}…`;
}

export function parseZhihuHotList(payload: unknown, limit: number): LiveHotlistItem[] {
  const data = (payload as { data?: unknown[] } | null)?.data;
  if (!Array.isArray(data)) return [];
  const items: LiveHotlistItem[] = [];
  for (let i = 0; i < data.length && items.length < limit; i++) {
    const entry = data[i] as {
      id?: string;
      detail_text?: string;
      target?: {
        id?: number | string;
        title?: string;
        excerpt?: string;
        url?: string;
        answer_count?: number;
        follower_count?: number;
        created?: number;
      };
    };
    const target = entry?.target;
    const title = cleanText(target?.title, 120);
    if (!title) continue;
    const qId = target?.id ? String(target.id) : String(i + 1);
    const webUrl =
      target?.url && target.url.includes('api.zhihu.com/questions/')
        ? target.url.replace('api.zhihu.com/questions/', 'www.zhihu.com/question/')
        : `https://www.zhihu.com/question/${qId}`;
    const answers = typeof target?.answer_count === 'number' ? target.answer_count : 0;
    const heat = cleanText(entry?.detail_text, 40) || `${answers} 回答`;
    items.push({
      id: `live_zhihu_${qId}`,
      sourceId: 'zhihu',
      sourceLabel: `知乎热榜 · Top ${items.length + 1}`,
      rank: items.length + 1,
      title,
      excerpt:
        cleanText(target?.excerpt, 180) ||
        `当前已有 ${answers} 条回答、${target?.follower_count ?? 0} 人关注，点击原文链接查看完整讨论。`,
      heatLabel: heat,
      metricCount: answers,
      url: webUrl,
    });
  }
  return items;
}

export function parseBilibiliPopular(payload: unknown, limit: number): LiveHotlistItem[] {
  const list = (payload as { data?: { list?: unknown[] } } | null)?.data?.list;
  if (!Array.isArray(list)) return [];
  const items: LiveHotlistItem[] = [];
  for (let i = 0; i < list.length && items.length < limit; i++) {
    const entry = list[i] as {
      bvid?: string;
      aid?: number;
      title?: string;
      desc?: string;
      tname?: string;
      owner?: { name?: string };
      stat?: { view?: number; like?: number; reply?: number };
    };
    const title = cleanText(entry?.title, 120);
    if (!title) continue;
    const bvid = entry?.bvid || String(entry?.aid ?? i + 1);
    const views = entry?.stat?.view ?? 0;
    const replies = entry?.stat?.reply ?? 0;
    const heatLabel =
      views >= 10000
        ? `${(views / 10000).toFixed(1)} 万播放 · ${replies} 评论`
        : `${views} 播放 · ${replies} 评论`;
    items.push({
      id: `live_bili_${bvid}`,
      sourceId: 'bilibili',
      sourceLabel: `B站热门 · Top ${items.length + 1}`,
      rank: items.length + 1,
      title,
      excerpt: cleanText(entry?.desc, 180) || `分区「${entry?.tname || '热门'}」，UP 主：${entry?.owner?.name || '未知'}。`,
      heatLabel,
      metricCount: replies,
      url: entry?.bvid ? `https://www.bilibili.com/video/${entry.bvid}` : 'https://www.bilibili.com/v/popular/all',
      author: entry?.owner?.name,
      categoryHint: entry?.tname,
    });
  }
  return items;
}

export function parseV2exHot(payload: unknown, limit: number): LiveHotlistItem[] {
  if (!Array.isArray(payload)) return [];
  const items: LiveHotlistItem[] = [];
  for (let i = 0; i < payload.length && items.length < limit; i++) {
    const entry = payload[i] as {
      id?: number;
      title?: string;
      content?: string;
      replies?: number;
      url?: string;
      node?: { title?: string };
      member?: { username?: string };
    };
    const title = cleanText(entry?.title, 120);
    if (!title) continue;
    const replies = typeof entry?.replies === 'number' ? entry.replies : 0;
    items.push({
      id: `live_v2ex_${entry?.id ?? i + 1}`,
      sourceId: 'v2ex',
      sourceLabel: `V2EX 热议 · Top ${items.length + 1}`,
      rank: items.length + 1,
      title,
      excerpt:
        cleanText(entry?.content, 180) ||
        `来自「${entry?.node?.title || '热议'}」节点，当前共 ${replies} 条回复。`,
      heatLabel: `${replies} 条回复`,
      metricCount: replies,
      url: entry?.url || `https://www.v2ex.com/t/${entry?.id ?? ''}`,
      author: entry?.member?.username,
      categoryHint: entry?.node?.title,
    });
  }
  return items;
}

export function parseHackerNewsItems(rawItems: unknown[], limit: number): LiveHotlistItem[] {
  const items: LiveHotlistItem[] = [];
  for (let i = 0; i < rawItems.length && items.length < limit; i++) {
    const entry = rawItems[i] as {
      id?: number;
      title?: string;
      by?: string;
      score?: number;
      descendants?: number;
      url?: string;
      text?: string;
    } | null;
    const title = cleanText(entry?.title, 140);
    if (!title || !entry?.id) continue;
    const score = entry.score ?? 0;
    const comments = entry.descendants ?? 0;
    items.push({
      id: `live_hn_${entry.id}`,
      sourceId: 'hackernews',
      sourceLabel: `Hacker News · Top ${items.length + 1}`,
      rank: items.length + 1,
      title,
      excerpt:
        cleanText(entry.text, 180) ||
        `由 ${entry.by || 'HN 用户'} 发布，当前 ${score} points、${comments} 条社区讨论。`,
      heatLabel: `${score} pts · ${comments} 评论`,
      metricCount: comments,
      url: entry.url || `https://news.ycombinator.com/item?id=${entry.id}`,
      author: entry.by,
      categoryHint: '科技与工程',
    });
  }
  return items;
}

function inferDomain(item: LiveHotlistItem): TopicDomain {
  const text = `${item.title} ${item.excerpt} ${item.categoryHint ?? ''}`.toLowerCase();
  if (/ai|llm|gpu|芯片|开源|编程|代码|软件|科技|模型|自动驾驶|github|rust|python|linux|算法|大模型/.test(text) || item.sourceId === 'hackernews') {
    return 'tech_business';
  }
  if (/职场|裁员|工资|辞职|加班|劳动|仲裁|律师|判决|法院|赔偿|面试|公司/.test(text)) {
    return 'workplace_law';
  }
  if (/家庭|教育|婚姻|亲子|父母|电影|游戏|文学|艺术|情感/.test(text)) {
    return 'culture_family';
  }
  return 'society_livelihood';
}

function inferArchetype(item: LiveHotlistItem): TopicArchetype {
  const text = item.title;
  if (/如何|怎么|指南|攻略|教程|建议|自救|避坑|方法/.test(text)) {
    return 'playbook';
  }
  if (/通报|回应|发布|突发|最新|宣布|官宣|停止|调查|事故|曝光/.test(text)) {
    return 'breaking';
  }
  if (/为何|为什么|背后|拆解|复盘|趋势|深度|如何看待|解读/.test(text)) {
    return 'analysis';
  }
  if (/吗[？?]?$|是否|合理|该不该|支持|反对|争议/.test(text)) {
    return 'controversy';
  }
  return item.sourceId === 'hackernews' ? 'analysis' : 'breaking';
}

export function convertLiveItemsToTopics(
  items: LiveHotlistItem[],
  deepCount: number
): TopicItem[] {
  const nowLabel = new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return items.map((item, idx) => {
    const archetype = inferArchetype(item);
    const domain = inferDomain(item);
    const isDeep = idx < deepCount;
    const answerId = `ans_${item.id}_01`;

    return {
      id: item.id,
      hotRank: idx + 1,
      source: item.sourceLabel,
      title: item.title,
      oneLineFact: item.excerpt,
      archetype,
      domain,
      tier: isDeep ? 'tier1_deep' : 'tier2_quick',
      heatLabel: item.heatLabel,
      readMinutes: isDeep ? 2 : 1,
      updatedAt: `${nowLabel} 实时抓取`,
      ragebaitRisk: 0.25,
      baseAffinity: Math.max(0.55, 0.9 - idx * 0.02),
      consensusRate: 0.65,
      proLabel: archetype === 'controversy' ? '支持 / 认可方' : undefined,
      conLabel: archetype === 'controversy' ? '质疑 / 谨慎方' : undefined,
      factsTimeline: [
        {
          time: `${nowLabel} 实时`,
          title: `来自 ${item.sourceLabel}`,
          detail: item.excerpt,
          verified: true,
        },
      ],
      answers: [
        {
          answerId,
          author: item.author || item.sourceLabel.split(' · ')[0],
          authorTag: item.categoryHint || '原始公开信源',
          votes: Math.max(1, item.metricCount),
          stance: 'neutral',
          isSarcasm: false,
          topics: [item.categoryHint || item.sourceId],
          coreClaim: item.excerpt,
          quote: `“${item.title}”`,
          fullText: `${item.excerpt}\n\n原始链接：${item.url}`,
          sourceUrl: item.url,
          publishedAt: `${nowLabel} 实时拉取`,
        },
      ],
      attributions:
        archetype === 'analysis'
          ? [
              {
                id: `${item.id}_attr_1`,
                label: '原始热点摘要',
                weight: 100,
                summary: item.excerpt,
                citedAnswerId: answerId,
              },
            ]
          : undefined,
      playbookSteps:
        archetype === 'playbook'
          ? [
              {
                id: `${item.id}_step_1`,
                phase: '01 · 查阅原帖要点',
                action: item.excerpt,
                rationale: `来自 ${item.sourceLabel} 的实时公开内容`,
                citedAnswerId: answerId,
              },
            ]
          : undefined,
      crossSources:
        archetype === 'breaking'
          ? [
              {
                source: item.sourceLabel,
                claim: item.excerpt,
                verification: 'confirmed',
                timestamp: `${nowLabel} 实时`,
              },
            ]
          : undefined,
      openQuestions:
        archetype === 'breaking'
          ? ['更多各方回应可点击原文链接或使用下方实时追问继续查证。']
          : undefined,
      aiPredictionAxis: {
        axis: domain === 'tech_business' ? 'techOptimismVsCaution' : 'empiricismVsNarrative',
        proDirection: 1,
        domainWeight: 0.5,
      },
    };
  });
}

/**
 * Parses and validates real external AI JSON output (never injects mock data).
 */
export function parseImportedBriefingJson(
  rawText: string
): ImportedJsonParseResult | ImportedJsonParseError {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '请先粘贴外部 AI 生成的 JSON 内容。' };
  }

  // Strip optional ```json ... ``` markdown fence
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    return {
      ok: false,
      error: 'JSON 格式解析失败，请确认粘贴的是完整的 JSON 对象或话题数组。',
    };
  }

  const rawList: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { topics?: unknown[] })?.topics)
      ? (parsed as { topics: unknown[] }).topics
      : parsed && typeof parsed === 'object'
        ? [parsed]
        : [];

  if (rawList.length === 0) {
    return { ok: false, error: '未在 JSON 中找到有效的话题记录（缺少 topics 数组或话题对象）。' };
  }

  const nowLabel = new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const validTopics: TopicItem[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const rec = rawList[i] as Record<string, unknown>;
    const title = cleanText(rec?.title, 140);
    if (!title) continue;
    const summary = cleanText(rec?.oneLineFact ?? rec?.summary ?? rec?.excerpt, 240);
    if (!summary) continue;

    const archetypeCandidate = String(rec?.archetype ?? '');
    const archetype: TopicArchetype =
      archetypeCandidate === 'controversy' ||
      archetypeCandidate === 'analysis' ||
      archetypeCandidate === 'playbook' ||
      archetypeCandidate === 'breaking'
        ? archetypeCandidate
        : 'analysis';

    const domainCandidate = String(rec?.domain ?? '');
    const domain: TopicDomain =
      domainCandidate === 'workplace_law' ||
      domainCandidate === 'tech_business' ||
      domainCandidate === 'society_livelihood' ||
      domainCandidate === 'culture_family'
        ? domainCandidate
        : 'tech_business';

    const topicId =
      typeof rec?.id === 'string' && rec.id.trim()
        ? rec.id.trim()
        : `imported_${Date.now()}_${i}`;

    const rawAnswers = Array.isArray(rec?.answers) ? rec.answers : [];
    const answers =
      rawAnswers.length > 0
        ? rawAnswers
            .map((a, aIdx) => {
              const item = a as Record<string, unknown>;
              const claim = cleanText(item?.coreClaim ?? item?.quote ?? item?.fullText, 240);
              if (!claim) return null;
              const stanceVal = String(item?.stance ?? 'neutral');
              const stance: TopicItem['answers'][number]['stance'] =
                stanceVal === 'pro' ||
                stanceVal === 'con' ||
                stanceVal === 'neutral' ||
                stanceVal === 'sarcasm'
                  ? stanceVal
                  : 'neutral';
              return {
                answerId:
                  typeof item?.answerId === 'string' && item.answerId
                    ? item.answerId
                    : `${topicId}_ans_${aIdx + 1}`,
                author: cleanText(item?.author, 40) || '外部导入信源',
                authorTag: cleanText(item?.authorTag, 40) || '外部 AI 整理',
                votes: typeof item?.votes === 'number' && Number.isFinite(item.votes) ? Math.max(0, Math.round(item.votes)) : 0,
                stance,
                isSarcasm: Boolean(item?.isSarcasm),
                topics: Array.isArray(item?.topics) ? item.topics.map((t) => cleanText(t, 20)).filter(Boolean) : [],
                coreClaim: claim,
                quote: cleanText(item?.quote, 200) || claim,
                fullText: cleanText(item?.fullText, 1200) || claim,
                sourceUrl: cleanText(item?.sourceUrl, 300) || '',
                publishedAt: cleanText(item?.publishedAt, 40) || `${nowLabel} 导入`,
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [
            {
              answerId: `${topicId}_ans_1`,
              author: cleanText(rec?.source, 40) || '外部导入',
              authorTag: '外部 AI 整理',
              votes: 0,
              stance: 'neutral' as const,
              isSarcasm: false,
              topics: [],
              coreClaim: summary,
              quote: summary,
              fullText: summary,
              sourceUrl: cleanText(rec?.sourceUrl ?? rec?.url, 300) || '',
              publishedAt: `${nowLabel} 导入`,
            },
          ];

    validTopics.push({
      id: topicId,
      hotRank: typeof rec?.hotRank === 'number' ? Math.max(1, Math.round(rec.hotRank)) : i + 1,
      source: cleanText(rec?.source, 50) || '外部 AI 导入',
      title,
      oneLineFact: summary,
      archetype,
      domain,
      tier: 'tier1_deep',
      heatLabel: cleanText(rec?.heatLabel, 40) || '外部导入',
      readMinutes: typeof rec?.readMinutes === 'number' ? Math.max(1, Math.round(rec.readMinutes)) : 2,
      updatedAt: `${nowLabel} 手动导入`,
      ragebaitRisk: typeof rec?.ragebaitRisk === 'number' ? Math.max(0, Math.min(1, rec.ragebaitRisk)) : 0.2,
      baseAffinity: typeof rec?.baseAffinity === 'number' ? Math.max(0.1, Math.min(0.99, rec.baseAffinity)) : 0.8,
      consensusRate: typeof rec?.consensusRate === 'number' ? Math.max(0, Math.min(1, rec.consensusRate)) : 0.6,
      proLabel: cleanText(rec?.proLabel, 60) || (archetype === 'controversy' ? '正方观点' : undefined),
      conLabel: cleanText(rec?.conLabel, 60) || (archetype === 'controversy' ? '反方观点' : undefined),
      factsTimeline: [
        {
          time: `${nowLabel} 导入`,
          title: cleanText(rec?.source, 50) || '外部 AI 分析',
          detail: summary,
          verified: true,
        },
      ],
      answers,
      aiPredictionAxis: {
        axis: 'empiricismVsNarrative',
        proDirection: 1,
        domainWeight: 0.5,
      },
    });
  }

  if (validTopics.length === 0) {
    return {
      ok: false,
      error: '话题对象缺少必填字段 title（标题）或 oneLineFact / summary（摘要）。',
    };
  }

  return { ok: true, topics: validTopics };
}
