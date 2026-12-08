import 'dotenv/config';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { EventType, type BaseEvent, type RunAgentInput } from '@ag-ui/core';
import { EventEncoder } from '@ag-ui/encoder';
import {
  clampDeepAnalysisCount,
  clampHotlistScanCount,
  LIVE_DIRECT_SOURCE_IDS,
  MAX_HOTLIST_COUNT,
} from './src/domain/compiler';
import {
  convertLiveItemsToTopics,
  parseBilibiliPopular,
  parseHackerNewsItems,
  parseV2exHot,
  parseZhihuHotList,
  type LiveHotlistItem,
} from './src/domain/liveHotlist';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; PulseLens/1.0)',
  Accept: 'application/json',
};

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function checkOpenCliInstalled(): Promise<{ installed: boolean; path?: string }> {
  try {
    const { stdout } = await execFileAsync('which', ['opencli'], { timeout: 1500 });
    const binPath = stdout.trim();
    return { installed: Boolean(binPath), path: binPath || undefined };
  } catch {
    return { installed: false };
  }
}

interface SourceFetchOutcome {
  sourceId: string;
  label: string;
  ok: boolean;
  latencyMs: number;
  count: number;
  items: LiveHotlistItem[];
  error?: string;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 5500): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: FETCH_HEADERS,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

async function fetchLiveSource(sourceId: string, limit: number): Promise<SourceFetchOutcome> {
  const safeLimit = clampHotlistScanCount(limit);
  const t0 = Date.now();

  try {
    if (sourceId === 'zhihu') {
      const data = await fetchJsonWithTimeout(
        `https://api.zhihu.com/topstory/hot-list?limit=${safeLimit}`
      );
      const items = parseZhihuHotList(data, safeLimit);
      return {
        sourceId,
        label: '知乎热榜',
        ok: items.length > 0,
        latencyMs: Date.now() - t0,
        count: items.length,
        items,
        error: items.length === 0 ? '接口返回为空' : undefined,
      };
    }

    if (sourceId === 'bilibili') {
      const data = await fetchJsonWithTimeout(
        `https://api.bilibili.com/x/web-interface/popular?ps=${safeLimit}&pn=1`
      );
      const items = parseBilibiliPopular(data, safeLimit);
      return {
        sourceId,
        label: 'B站热门',
        ok: items.length > 0,
        latencyMs: Date.now() - t0,
        count: items.length,
        items,
        error: items.length === 0 ? '接口返回为空' : undefined,
      };
    }

    if (sourceId === 'v2ex') {
      const data = await fetchJsonWithTimeout('https://www.v2ex.com/api/topics/hot.json');
      const items = parseV2exHot(data, safeLimit);
      return {
        sourceId,
        label: 'V2EX 热议',
        ok: items.length > 0,
        latencyMs: Date.now() - t0,
        count: items.length,
        items,
        error: items.length === 0 ? '接口返回为空' : undefined,
      };
    }

    if (sourceId === 'hackernews') {
      const ids = (await fetchJsonWithTimeout(
        'https://hacker-news.firebaseio.com/v0/topstories.json'
      )) as unknown;
      if (!Array.isArray(ids)) {
        throw new Error('HN 列表格式异常');
      }
      const targetIds = ids.slice(0, Math.min(safeLimit, 15));
      const detailResults = await Promise.all(
        targetIds.map((id) =>
          fetchJsonWithTimeout(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, 4000).catch(
            () => null
          )
        )
      );
      const items = parseHackerNewsItems(detailResults, safeLimit);
      return {
        sourceId,
        label: 'Hacker News',
        ok: items.length > 0,
        latencyMs: Date.now() - t0,
        count: items.length,
        items,
        error: items.length === 0 ? '未拉取到条目详情' : undefined,
      };
    }

    return {
      sourceId,
      label: sourceId,
      ok: false,
      latencyMs: Date.now() - t0,
      count: 0,
      items: [],
      error: '该来源需登录态或外部 OpenCLI 采集，无法由公开接口直连',
    };
  } catch (err) {
    return {
      sourceId,
      label:
        sourceId === 'zhihu'
          ? '知乎热榜'
          : sourceId === 'bilibili'
            ? 'B站热门'
            : sourceId === 'v2ex'
              ? 'V2EX 热议'
              : sourceId === 'hackernews'
                ? 'Hacker News'
                : sourceId,
      ok: false,
      latencyMs: Date.now() - t0,
      count: 0,
      items: [],
      error: err instanceof Error ? err.message : '请求失败',
    };
  }
}

function emitEvent(res: express.Response, encoder: EventEncoder, event: BaseEvent): void {
  const encoded = encoder.encode(event);
  res.write(encoded);
}

async function handleAgUiRun(req: express.Request, res: express.Response): Promise<void> {
  const input = (req.body ?? {}) as Partial<RunAgentInput>;
  const threadId = input.threadId || `thread_${Date.now()}`;
  const runId = input.runId || `run_${Date.now()}`;
  const forwarded = (input.forwardedProps ?? {}) as Record<string, unknown>;
  const action = String(forwarded.action || 'followup_qa');

  const encoder = new EventEncoder({
    accept: req.headers.accept || 'text/event-stream',
  });

  res.setHeader('Content-Type', encoder.getContentType());
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const emit = (event: BaseEvent) => emitEvent(res, encoder, event);

  try {
    emit({
      type: EventType.RUN_STARTED,
      threadId,
      runId,
      timestamp: Date.now(),
    });

    if (action === 'handshake_test') {
      const divisionMode = String(forwarded.divisionMode || 'native_public_fallback');
      const opencli = await checkOpenCliInstalled();
      const geminiConfigured = Boolean(getGeminiClient());
      const probe = await fetchLiveSource('zhihu', 3);

      emit({
        type: EventType.STATE_SNAPSHOT,
        snapshot: {
          handshakePassed: probe.ok,
          verifiedAt: new Date().toISOString(),
          divisionMode,
          opencliInstalled: opencli.installed,
          geminiConfigured,
          probeLatencyMs: probe.latencyMs,
        },
      });

      const msgId = `msg_${Date.now()}`;
      emit({ type: EventType.TEXT_MESSAGE_START, messageId: msgId, role: 'assistant' });
      emit({
        type: EventType.TEXT_MESSAGE_CONTENT,
        messageId: msgId,
        delta: probe.ok
          ? `真实连通测试完成：公开热榜拉取正常（${probe.count} 条，${probe.latencyMs}ms）；内置 Gemini ${geminiConfigured ? '已配置' : '未配置'}；本机 OpenCLI ${opencli.installed ? '已安装' : '未安装'}。`
          : `实时热榜探测失败（${probe.error ?? '网络异常'}），请检查网络连通性。`,
      });
      emit({ type: EventType.TEXT_MESSAGE_END, messageId: msgId });
      emit({ type: EventType.RUN_FINISHED, threadId, runId, timestamp: Date.now() });
      res.end();
      return;
    }

    // Live Gemini streaming via AG-UI for followup_qa and social_take
    const ai = getGeminiClient();
    if (!ai) {
      emit({
        type: EventType.RUN_ERROR,
        message:
          '未检测到有效的 GEMINI_API_KEY，请在 AI Studio 的 Settings > Secrets 面板配置后再执行实时追问或社交嘴替生成。',
        code: 'MISSING_API_KEY',
      });
      res.end();
      return;
    }

    const topicContext = String(forwarded.topicContext || '');
    const profileContext = String(forwarded.profileContext || '');
    const lastUserMessage =
      [...(input.messages || [])].reverse().find((m) => m.role === 'user')?.content || '';
    const promptText =
      typeof lastUserMessage === 'string' ? lastUserMessage : JSON.stringify(lastUserMessage);

    const stepName = action === 'social_take' ? 'synthesize_social_take' : 'fts5_grounded_qa';
    emit({ type: EventType.STEP_STARTED, stepName, timestamp: Date.now() });

    const systemInstruction =
      action === 'social_take'
        ? [
            '你是 PulseLens（舆观）的个人表达助理。',
            '根据用户提供的“话题已核实事实与样本论据”以及“用户分域认知画像”，提炼 3 句适合在团队群聊或会议中发表的得体、克制、有信息增量的锐评。',
            '要求：',
            '1. 严格分 1 / 2 / 3 编号输出，每句不超过 45 字；',
            '2. 拒绝情绪化宣泄与网络烂梗，保持逻辑边界清晰；',
            '3. 在相关观点后标注对应的原文锚点（例如 [#ans_101]）。',
          ].join('\n')
        : [
            '你是 PulseLens（舆观）的本地话题追问分析师。',
            '严格基于上下文中的已核实事实与采样回答作答，严禁编造不存在的数据或百分比。',
            '回答简洁清晰（150-260字），在引用观点时标注对应 [#answer_id] 锚点。',
          ].join('\n');

    const contents = [
      `【话题上下文】\n${topicContext}`,
      `【用户认知画像】\n${profileContext}`,
      `【用户请求】\n${promptText}`,
    ].join('\n\n');

    const msgId = `msg_${Date.now()}`;
    emit({ type: EventType.TEXT_MESSAGE_START, messageId: msgId, role: 'assistant' });

    const stream = await ai.models.generateContentStream({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    for await (const chunk of stream) {
      if (chunk.text) {
        emit({
          type: EventType.TEXT_MESSAGE_CONTENT,
          messageId: msgId,
          delta: chunk.text,
        });
      }
    }

    emit({ type: EventType.TEXT_MESSAGE_END, messageId: msgId });
    emit({ type: EventType.STEP_FINISHED, stepName, timestamp: Date.now() });
    emit({ type: EventType.RUN_FINISHED, threadId, runId, timestamp: Date.now() });
    res.end();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'AG-UI Agent 执行失败';
    emit({
      type: EventType.RUN_ERROR,
      message,
      code: 'AGENT_EXECUTION_ERROR',
    });
    res.end();
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Real environment capability inspection (no hardcoded/mock values)
  app.get('/api/ag-ui/health', async (_req, res) => {
    const [opencli] = await Promise.all([checkOpenCliInstalled()]);
    const geminiConfigured = Boolean(getGeminiClient());
    res.json({
      protocol: 'ag-ui-v1',
      transport: 'sse',
      geminiConfigured,
      opencliInstalled: opencli.installed,
      opencliPath: opencli.path ?? null,
      liveDirectSources: LIVE_DIRECT_SOURCE_IDS,
      maxHotlistCount: MAX_HOTLIST_COUNT,
    });
  });

  // Real live connection test for the user's selected mode & sources
  app.post('/api/assistant/test-connection', async (req, res) => {
    const body = (req.body ?? {}) as {
      divisionMode?: string;
      sources?: string[];
    };
    const divisionMode = String(body.divisionMode || 'native_public_fallback');
    const requestedSources = Array.isArray(body.sources) && body.sources.length > 0
      ? body.sources.map(String)
      : ['zhihu'];

    const [opencli, ...sourceOutcomes] = await Promise.all([
      checkOpenCliInstalled(),
      ...requestedSources.map((src) => fetchLiveSource(src, 3)),
    ]);
    const geminiConfigured = Boolean(getGeminiClient());

    const checks: Array<{
      id: string;
      label: string;
      status: 'ok' | 'warn' | 'error';
      detail: string;
      latencyMs?: number;
    }> = [];

    for (const out of sourceOutcomes) {
      if (out.ok) {
        checks.push({
          id: `src_${out.sourceId}`,
          label: out.label,
          status: 'ok',
          detail: `实时拉取成功（试抓 ${out.count} 条）`,
          latencyMs: out.latencyMs,
        });
      } else if (divisionMode !== 'native_public_fallback' && !LIVE_DIRECT_SOURCE_IDS.includes(out.sourceId)) {
        checks.push({
          id: `src_${out.sourceId}`,
          label: out.label,
          status: 'warn',
          detail: '需在本机使用外部 OpenCLI + 浏览器登录态抓取',
        });
      } else {
        checks.push({
          id: `src_${out.sourceId}`,
          label: out.label,
          status: 'error',
          detail: `连接失败：${out.error ?? '请求超时'}`,
          latencyMs: out.latencyMs,
        });
      }
    }

    if (divisionMode === 'opencli_agent_full') {
      checks.push({
        id: 'env_opencli',
        label: '本机 OpenCLI 环境',
        status: opencli.installed ? 'ok' : 'warn',
        detail: opencli.installed
          ? `已检测到 opencli（${opencli.path}）`
          : '当前容器未安装 opencli；若在本机运行，请按下方生成的指令文件配置，或切换为「公开热榜直连」立即测试',
      });
    } else if (divisionMode === 'tauri_opencli_prefetch') {
      checks.push({
        id: 'env_prefetch',
        label: '数据包生成与 JSON 导入',
        status: 'ok',
        detail: '可直接生成提示词并在本页粘贴外部 AI 返回的 JSON 导入日报',
      });
    }

    checks.push({
      id: 'env_gemini',
      label: '服务端实时追问引擎（Gemini）',
      status: geminiConfigured ? 'ok' : 'warn',
      detail: geminiConfigured
        ? '已就绪，可用于话题深读实时追问与观点提炼'
        : '当前未配置 GEMINI_API_KEY（不影响公开热榜实时抓取与外部 AI 导入；如需页内实时追问请在 Secrets 配置）',
    });

    const liveSuccessCount = sourceOutcomes.filter((s) => s.ok).length;
    const ready =
      divisionMode === 'native_public_fallback'
        ? liveSuccessCount > 0
        : liveSuccessCount > 0 || opencli.installed || divisionMode === 'tauri_opencli_prefetch';

    const summary = ready
      ? `检测完成：${liveSuccessCount}/${requestedSources.length} 个公开热榜源实时可用${
          divisionMode === 'opencli_agent_full' && !opencli.installed
            ? '（本机 CLI 需在本地终端运行）'
            : '，当前环境可直接使用'
        }。`
      : '所选热榜源暂不可达，请检查网络或勾选其他可用热榜来源。';

    res.json({
      ready,
      summary,
      checkedAt: new Date().toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      checks,
    });
  });

  // Real live public hotlist fetch (1..30 items) — zero fake/demo data
  app.post('/api/hotlist/fetch-live', async (req, res) => {
    const body = (req.body ?? {}) as {
      sources?: string[];
      limit?: number;
      deepCount?: number;
    };
    const requestedSources =
      Array.isArray(body.sources) && body.sources.length > 0
        ? body.sources.map(String).filter((s) => LIVE_DIRECT_SOURCE_IDS.includes(s))
        : ['zhihu', 'bilibili', 'hackernews'];

    if (requestedSources.length === 0) {
      res.status(400).json({
        error: '请至少勾选一个支持实时拉取的公开热榜来源（知乎热榜、B站热门、V2EX 热议或 Hacker News）。',
      });
      return;
    }

    const totalLimit = clampHotlistScanCount(Number(body.limit ?? MAX_HOTLIST_COUNT));
    const deepCount = clampDeepAnalysisCount(Number(body.deepCount ?? 4), totalLimit);
    const perSourceLimit = Math.max(2, Math.ceil(totalLimit / requestedSources.length));

    const outcomes = await Promise.all(
      requestedSources.map((src) => fetchLiveSource(src, perSourceLimit))
    );

    // Interleave items across sources so Top N covers every selected platform fairly
    const interleaved: LiveHotlistItem[] = [];
    const maxLen = Math.max(0, ...outcomes.map((o) => o.items.length));
    for (let idx = 0; idx < maxLen && interleaved.length < totalLimit; idx++) {
      for (const out of outcomes) {
        if (out.items[idx] && interleaved.length < totalLimit) {
          interleaved.push(out.items[idx]);
        }
      }
    }

    if (interleaved.length === 0) {
      res.status(502).json({
        error: '实时热榜接口暂时无可用返回，请稍后重试。',
        sourceStats: outcomes.map(({ items: _items, ...meta }) => meta),
      });
      return;
    }

    const topics = convertLiveItemsToTopics(interleaved, deepCount);
    res.json({
      fetchedAt: new Date().toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      totalFetched: topics.length,
      deepCount,
      sourceStats: outcomes.map(({ items: _items, ...meta }) => meta),
      topics,
    });
  });

  app.post('/api/ag-ui', (req, res) => {
    void handleAgUiRun(req, res);
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PulseLens AG-UI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PulseLens server:', err);
  process.exit(1);
});
