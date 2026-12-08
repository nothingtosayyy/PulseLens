import type { AgentConfig, DivisionMode, HostAgentId } from './types';

export interface CompiledContract {
  filename: string;
  language: string;
  content: string;
  estimatedRequestsPerDay: number;
  opencliCommands: string[];
}

export interface SourceOptionMeta {
  id: string;
  label: string;
  listCmd: string;
  detailCmd: string;
  liveDirect: boolean;
}

const SOURCE_TO_OPENCLI_CMD: Record<
  string,
  { listCmd: string; detailCmd: string; label: string; liveDirect: boolean }
> = {
  zhihu: {
    listCmd: 'opencli zhihu hot --limit {{tier1}} --json',
    detailCmd: 'opencli zhihu question <id> --limit {{samples}} --json',
    label: '知乎热榜',
    liveDirect: true,
  },
  bilibili: {
    listCmd: 'opencli bilibili popular --limit {{tier1}} --json',
    detailCmd: 'opencli bilibili comments <bvid> --limit {{samples}} --json',
    label: 'B站热门',
    liveDirect: true,
  },
  v2ex: {
    listCmd: 'opencli v2ex hot --limit {{tier1}} --json',
    detailCmd: 'opencli v2ex topic <id> --limit {{samples}} --json',
    label: 'V2EX 热议',
    liveDirect: true,
  },
  hackernews: {
    listCmd: 'opencli hn top --limit {{tier1}} --json',
    detailCmd: 'opencli hn item <item_id> --depth 2 --json',
    label: 'Hacker News',
    liveDirect: true,
  },
  xiaohongshu: {
    listCmd: 'opencli xhs search "今日热点" --limit {{tier1}} --json',
    detailCmd: 'opencli xhs note <note_id> --comments {{samples}} --json',
    label: '小红书热议',
    liveDirect: false,
  },
  weibo: {
    listCmd: 'opencli weibo hot --limit {{tier1}} --json',
    detailCmd: 'opencli weibo topic "<title>" --limit {{samples}} --json',
    label: '微博热搜',
    liveDirect: false,
  },
  twitter: {
    listCmd: 'opencli x trending --limit {{tier1}} --json',
    detailCmd: 'opencli x thread <tweet_id> --limit {{samples}} --json',
    label: 'X / Twitter',
    liveDirect: false,
  },
};

export const AVAILABLE_SOURCES: SourceOptionMeta[] = Object.entries(SOURCE_TO_OPENCLI_CMD).map(
  ([id, meta]) => ({
    id,
    label: meta.label,
    listCmd: meta.listCmd,
    detailCmd: meta.detailCmd,
    liveDirect: meta.liveDirect,
  })
);

export const LIVE_DIRECT_SOURCE_IDS = AVAILABLE_SOURCES.filter((s) => s.liveDirect).map(
  (s) => s.id
);

export type AgentToolCategoryId = 'web' | 'cli' | 'desktop';

export interface AgentToolOption {
  id: HostAgentId;
  category: AgentToolCategoryId;
  name: string;
  desc: string;
  targetFile: string;
  transport: string;
}

export interface AgentToolCategoryGroup {
  id: AgentToolCategoryId;
  label: string;
  desc: string;
  compatibleModes: DivisionMode[];
  tools: AgentToolOption[];
}

export const HOST_AGENT_META: Record<
  HostAgentId,
  { name: string; category: AgentToolCategoryId; targetFile: string; transport: string }
> = {
  web_chat: {
    name: '网页版 AI（ChatGPT / Claude / Gemini）',
    category: 'web',
    targetFile: 'PROMPT_CLIPBOARD.md',
    transport: '复制指令 + 导入 JSON',
  },
  claude_code: {
    name: 'Claude Code',
    category: 'cli',
    targetFile: 'CLAUDE.md',
    transport: '本地 CLI',
  },
  gemini_cli: {
    name: 'Gemini CLI',
    category: 'cli',
    targetFile: 'GEMINI.md',
    transport: '本地 CLI',
  },
  codex: {
    name: 'Codex / Cursor',
    category: 'cli',
    targetFile: 'AGENTS.md',
    transport: '本地 CLI',
  },
  orca: {
    name: 'Orca 助手',
    category: 'desktop',
    targetFile: 'SKILL.md',
    transport: '桌面智能体',
  },
  antigravity: {
    name: 'Antigravity',
    category: 'desktop',
    targetFile: 'SKILL.md',
    transport: '桌面智能体',
  },
};

export const AGENT_TOOL_CATEGORIES: AgentToolCategoryGroup[] = [
  {
    id: 'web',
    label: '网页对话',
    desc: '无需命令行，复制提示词到网页端运行后粘贴结果即可',
    compatibleModes: ['tauri_opencli_prefetch'],
    tools: [
      {
        id: 'web_chat',
        category: 'web',
        name: 'ChatGPT / Claude / Gemini 网页版',
        desc: '复制指令粘贴分析，再将返回的 JSON 导入软件',
        targetFile: 'PROMPT_CLIPBOARD.md',
        transport: '复制指令 + 导入 JSON',
      },
    ],
  },
  {
    id: 'cli',
    label: '命令行工具（CLI）',
    desc: '在本机终端自动读写目录并执行热榜抓取与整理',
    compatibleModes: ['tauri_opencli_prefetch', 'opencli_agent_full'],
    tools: [
      {
        id: 'claude_code',
        category: 'cli',
        name: 'Claude Code',
        desc: '通过 CLAUDE.md 自动定时拉取并生成日报',
        targetFile: 'CLAUDE.md',
        transport: '本地 CLI',
      },
      {
        id: 'gemini_cli',
        category: 'cli',
        name: 'Gemini CLI',
        desc: '通过 GEMINI.md 复用 Gemini 订阅自动运行',
        targetFile: 'GEMINI.md',
        transport: '本地 CLI',
      },
      {
        id: 'codex',
        category: 'cli',
        name: 'Codex / Cursor',
        desc: '通过 AGENTS.md 复用编程助手额度',
        targetFile: 'AGENTS.md',
        transport: '本地 CLI',
      },
    ],
  },
  {
    id: 'desktop',
    label: '桌面智能体',
    desc: '由本地桌面端智能体加载技能文件定时执行任务',
    compatibleModes: ['tauri_opencli_prefetch', 'opencli_agent_full'],
    tools: [
      {
        id: 'orca',
        category: 'desktop',
        name: 'Orca 助手',
        desc: '桌面自动化智能体执行热榜任务',
        targetFile: 'SKILL.md',
        transport: '桌面智能体',
      },
      {
        id: 'antigravity',
        category: 'desktop',
        name: 'Antigravity',
        desc: '加载 SKILL.md 自动完成抓取与汇总',
        targetFile: 'SKILL.md',
        transport: '桌面智能体',
      },
    ],
  },
];

export function getCompatibleAgentCategories(mode: DivisionMode): AgentToolCategoryGroup[] {
  if (mode === 'native_public_fallback') return [];
  return AGENT_TOOL_CATEGORIES.filter((cat) => cat.compatibleModes.includes(mode));
}

export function normalizeHostAgentForMode(
  mode: DivisionMode,
  hostAgent: HostAgentId
): HostAgentId {
  const groups = getCompatibleAgentCategories(mode);
  if (groups.length === 0) return hostAgent;
  const allAllowed = groups.flatMap((g) => g.tools.map((t) => t.id));
  if (allAllowed.includes(hostAgent)) return hostAgent;
  return allAllowed[0];
}

export const DIVISION_MODE_META: Record<
  DivisionMode,
  {
    title: string;
    badge: string;
    requiresExternalAgent: boolean;
    summary: string;
    envRequirement: string;
  }
> = {
  native_public_fallback: {
    title: '公开热榜直连',
    badge: '当前环境可用',
    requiresExternalAgent: false,
    summary: '无需外部插件或命令行工具，直接实时抓取知乎、B站、V2EX、Hacker News 等公开热榜。',
    envRequirement: '开箱即用，无需额外安装',
  },
  tauri_opencli_prefetch: {
    title: '本地预抓取 + 外部 AI',
    badge: '省对话额度',
    requiresExternalAgent: true,
    summary: '先抓取清洗好的热点数据包，再交给你选定的网页版或本地 AI 一次性分析。',
    envRequirement: '配合网页版 AI 或本机 CLI 使用',
  },
  opencli_agent_full: {
    title: '外部 AI 全自动托管',
    badge: '需本机 CLI',
    requiresExternalAgent: true,
    summary: '由本机命令行工具或桌面智能体全权调用 OpenCLI 抓热榜并写入本地目录。',
    envRequirement: '需本机安装 OpenCLI 与 CLI/桌面智能体',
  },
};

export const MAX_HOTLIST_COUNT = 30;
export const MIN_DEEP_ANALYSIS_COUNT = 1;

export function clampHotlistScanCount(count: number): number {
  if (!Number.isFinite(count)) return MAX_HOTLIST_COUNT;
  return Math.max(MIN_DEEP_ANALYSIS_COUNT, Math.min(MAX_HOTLIST_COUNT, Math.round(count)));
}

export function clampDeepAnalysisCount(
  count: number,
  maxHotlist: number = MAX_HOTLIST_COUNT
): number {
  const upperBound = clampHotlistScanCount(maxHotlist);
  if (!Number.isFinite(count)) return MIN_DEEP_ANALYSIS_COUNT;
  return Math.max(MIN_DEEP_ANALYSIS_COUNT, Math.min(upperBound, Math.round(count)));
}

export function sanitizeAgentConfig(config: AgentConfig): AgentConfig {
  const tier2DeepCount = clampDeepAnalysisCount(config.tier2DeepCount, MAX_HOTLIST_COUNT);
  const rawScanCount = clampHotlistScanCount(config.tier1ScanCount);
  const tier1ScanCount = Math.max(rawScanCount, tier2DeepCount);
  const hostAgent = normalizeHostAgentForMode(config.divisionMode, config.hostAgent);

  let sources = Array.isArray(config.sources) ? config.sources.filter((s) => Boolean(SOURCE_TO_OPENCLI_CMD[s])) : [];
  if (config.divisionMode === 'native_public_fallback') {
    const directOnly = sources.filter((s) => SOURCE_TO_OPENCLI_CMD[s]?.liveDirect);
    sources = directOnly.length > 0 ? directOnly : ['zhihu', 'bilibili', 'hackernews'];
  } else if (sources.length === 0) {
    sources = ['zhihu'];
  }

  return {
    ...config,
    hostAgent,
    sources,
    tier1ScanCount,
    tier2DeepCount,
  };
}

export function compileAgentContract(rawConfig: AgentConfig): CompiledContract {
  const config = sanitizeAgentConfig(rawConfig);
  const activeSources = config.sources.length > 0 ? config.sources : ['zhihu'];
  const opencliCommands: string[] = [];

  for (const s of activeSources) {
    const tpl = SOURCE_TO_OPENCLI_CMD[s];
    if (!tpl) continue;
    opencliCommands.push(
      tpl.listCmd.replace('{{tier1}}', String(config.tier1ScanCount)),
      tpl.detailCmd.replace('{{samples}}', String(config.sampleLimitPerTopic))
    );
  }

  const host = HOST_AGENT_META[config.hostAgent];
  const estimatedRequestsPerDay = 1 + config.tier2DeepCount;
  const datePlaceholder = '$(date +%F)';
  const dir = config.workspaceDir || '~/Documents/PulseLens';

  if (config.divisionMode === 'opencli_agent_full') {
    const content = [
      `# PulseLens Agent Contract (${host.name})`,
      `# Mode: OpenCLI + External Agent Full Managed | AG-UI Event Stream Ready`,
      `# Schedule: Daily ${config.scheduleTime} | Quota Budget: ${estimatedRequestsPerDay} turns/day`,
      ``,
      `## 1. Read Local Cognitive Profile & Feedback Outbox`,
      `- Read \`${dir}/profile/user_profile.json\` (domain-scoped axes & anchor cases).`,
      `- Read \`${dir}/outbox/feedback_batch.json\` for recent 1-click user stances.`,
      ``,
      `## 2. Funnel Ingestion Stage 1 (1 Turn — Full Board Lightweight Scan)`,
      `Execute deterministic OpenCLI commands:`,
      ...activeSources.map((s) => {
        const tpl = SOURCE_TO_OPENCLI_CMD[s];
        return tpl ? `\`\`\`bash\n${tpl.listCmd.replace('{{tier1}}', String(config.tier1ScanCount))}\n\`\`\`` : '';
      }),
      `- Classify every item into archetype: \`controversy | analysis | playbook | breaking\`.`,
      `- Score personal affinity & ragebait risk against \`user_profile.json\`.`,
      `- Select Top ${config.tier2DeepCount} topics for Stage 2 deep-dive.`,
      ``,
      `## 3. Funnel Ingestion Stage 2 (${config.tier2DeepCount} Turns — Deep Sampling)`,
      `For each selected Top ${config.tier2DeepCount} topic, fetch ${config.sampleLimitPerTopic} stratified samples:`,
      ...activeSources.map((s) => {
        const tpl = SOURCE_TO_OPENCLI_CMD[s];
        return tpl ? `- \`${tpl.detailCmd.replace('{{samples}}', String(config.sampleLimitPerTopic))}\`` : '';
      }),
      `- Extract per-answer JSON: \`{ answerId, author, votes, stance, isSarcasm, coreClaim, quote }\`.`,
      `- NEVER compute percentages inside LLM — PulseLens local engine computes exact ratios & Shannon entropy.`,
      config.steelmanEnabled
        ? `- Mandatory: Select 1-2 highest-rigor opposing answers for the Steelman break-bubble card with [#answerId].`
        : `- Steelman break-bubble card disabled by user preference.`,
      ``,
      `## 4. Atomic Write & AG-UI State Sync`,
      `1. Write output to \`${dir}/inbox/${datePlaceholder}/briefing.json.tmp\`.`,
      `2. Rename atomically: \`mv briefing.json.tmp briefing.json\` (Tauri notify debounces 500ms).`,
      `3. Emit \`profile_patch.json\` (Rust enforces EMA damping & max ±0.05 single-step clamp).`,
    ].join('\n');

    return {
      filename: host.targetFile,
      language: 'markdown',
      content,
      estimatedRequestsPerDay,
      opencliCommands,
    };
  }

  if (config.divisionMode === 'tauri_opencli_prefetch') {
    const content = [
      `# PulseLens Pure-Reasoning Prompt (${host.name})`,
      `# Mode: Tauri OpenCLI Prefetch + External Agent Pure Reasoning`,
      `# Input Package: ${dir}/staging/${datePlaceholder}/raw_digest.json`,
      ``,
      `## Pre-fetched Local Pipeline (Executed before prompt)`,
      ...opencliCommands.map((cmd) => `# $ ${cmd}`),
      `# -> SimHash dedup & <10-char noise removal completed locally (-30% tokens).`,
      ``,
      `## Agent Reasoning Task (Zero Tool Calls Required)`,
      `1. Read \`raw_digest.json\` (${config.tier1ScanCount} items) + \`user_profile.json\`.`,
      `2. Route each item to its polymorphic archetype (\`controversy | analysis | playbook | breaking\`).`,
      `3. For Top ${config.tier2DeepCount} high-affinity items, annotate each sampled answer with:`,
      `   - \`stance\`, \`isSarcasm\`, \`coreClaim\`, and mandatory \`[#answerId]\` citation anchors.`,
      `4. Output strict JSON block for PulseLens JSON import:`,
      `\`\`\`json`,
      `{`,
      `  "topics": [`,
      `    {`,
      `      "title": "...",`,
      `      "oneLineFact": "...",`,
      `      "archetype": "controversy | analysis | playbook | breaking",`,
      `      "domain": "workplace_law | tech_business | society_livelihood | culture_family",`,
      `      "source": "知乎热榜"`,
      `    }`,
      `  ]`,
      `}`,
      `\`\`\``,
    ].join('\n');

    return {
      filename: host.targetFile,
      language: 'markdown',
      content,
      estimatedRequestsPerDay,
      opencliCommands,
    };
  }

  // Mode 3: native_public_fallback
  const content = [
    `# PulseLens Public Direct Pipeline (Zero External CLI Dependencies)`,
    `# Collector: Server Public HTTP Fetcher | Reasoner: Built-in Server Engine`,
    ``,
    `[collector]`,
    `engine = "rust_public_http"`,
    `sources = [${activeSources.map((s) => `"${s}"`).join(', ')}]`,
    `tier1_scan_limit = ${config.tier1ScanCount}`,
    `tier2_deep_limit = ${config.tier2DeepCount}`,
    `simhash_dedup = true`,
    `min_answer_chars = 10`,
    ``,
    `[ag_ui_bridge]`,
    `endpoint = "/api/ag-ui"`,
    `protocol = "ag-ui-v1-sse"`,
    `strip_sarcasm_default = ${config.stripSarcasmByDefault}`,
    `steelman_enabled = ${config.steelmanEnabled}`,
    `max_profile_step_delta = 0.05`,
    `consensus_discount_threshold = 0.90`,
  ].join('\n');

  return {
    filename: 'pulselens.direct.toml',
    language: 'toml',
    content,
    estimatedRequestsPerDay,
    opencliCommands: ['# Server public HTTP collector (no opencli required)'],
  };
}
