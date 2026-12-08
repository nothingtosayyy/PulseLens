import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDampedProfilePatch,
  computeStanceDistribution,
  evaluateBlindBoxPrediction,
  moveTopicInOrder,
  rankTopicsForView,
  reorderTopicByDrag,
  searchArchive,
  sortTopicsForDaily,
} from './analytics';
import {
  MAX_HOTLIST_COUNT,
  clampDeepAnalysisCount,
  clampHotlistScanCount,
  compileAgentContract,
  getCompatibleAgentCategories,
  normalizeHostAgentForMode,
  sanitizeAgentConfig,
} from './compiler';
import {
  convertLiveItemsToTopics,
  parseBilibiliPopular,
  parseHackerNewsItems,
  parseImportedBriefingJson,
  parseV2exHot,
  parseZhihuHotList,
} from './liveHotlist';
import { INITIAL_AGENT_CONFIG, INITIAL_TOPICS, INITIAL_USER_PROFILE } from './seedData';

test('computeStanceDistribution computes exact count vs vote weights and strips sarcasm', () => {
  const topic = INITIAL_TOPICS[0]; // Controversy topic with 6 answers (1 sarcasm)
  const withSarcasm = computeStanceDistribution(topic.answers, {
    mode: 'count',
    stripSarcasm: false,
  });
  assert.equal(withSarcasm.totalSamples, 6);
  assert.equal(withSarcasm.effectiveSamples, 6);
  assert.equal(withSarcasm.strippedSarcasmCount, 0);
  assert.equal(withSarcasm.proPct + withSarcasm.conPct + withSarcasm.neutralPct + withSarcasm.sarcasmPct, 100);

  const strippedVotes = computeStanceDistribution(topic.answers, {
    mode: 'votes',
    stripSarcasm: true,
  });
  assert.equal(strippedVotes.effectiveSamples, 5);
  assert.equal(strippedVotes.strippedSarcasmCount, 1);
  assert.equal(strippedVotes.sarcasmPct, 0);
  // Con votes (8420 + 3180 = 11600) dominate Pro votes (4950 + 2290 = 7240)
  assert.ok(strippedVotes.conPct > strippedVotes.proPct);
  assert.ok(strippedVotes.shannonEntropy > 0.7 && strippedVotes.shannonEntropy <= 1);
});

test('applyDampedProfilePatch discounts consensus > 90% and clamps single step to ±0.05', () => {
  // 1. High consensus (> 0.90) should discount update to zero
  const consensusResult = applyDampedProfilePatch(
    INITIAL_USER_PROFILE,
    { axisDeltas: { contractVsEmpathy: 0.25 }, reason: 'consensus topic' },
    0.94
  );
  assert.equal(consensusResult.wasDiscountedByConsensus, true);
  assert.equal(
    consensusResult.nextProfile.axes.contractVsEmpathy,
    INITIAL_USER_PROFILE.axes.contractVsEmpathy
  );

  // 2. High controversy (0.50) with large delta should clamp strictly to +0.05
  const clampedResult = applyDampedProfilePatch(
    INITIAL_USER_PROFILE,
    { axisDeltas: { contractVsEmpathy: 0.40 }, domainDeltas: { workplace_law: 0.2 }, reason: 'strong signal' },
    0.50
  );
  assert.equal(clampedResult.wasDiscountedByConsensus, false);
  assert.equal(clampedResult.wasClamped, true);
  assert.equal(clampedResult.appliedDeltas.contractVsEmpathy, 0.05);
  assert.equal(
    clampedResult.nextProfile.axes.contractVsEmpathy,
    Math.round((INITIAL_USER_PROFILE.axes.contractVsEmpathy + 0.05) * 1000) / 1000
  );
});

test('evaluateBlindBoxPrediction predicts con (support rejection) for high contractVsEmpathy profile', () => {
  const topic = INITIAL_TOPICS[0];
  const prediction = evaluateBlindBoxPrediction(topic, INITIAL_USER_PROFILE);
  assert.equal(prediction.predictedStance, 'con');
  assert.ok(prediction.confidencePct >= 70 && prediction.confidencePct <= 94);
  assert.ok(prediction.rationale.includes('职场与法律'));
});

test('rankTopicsForView switches between neutral hotRank and personalized affinity ordering', () => {
  const neutral = rankTopicsForView(INITIAL_TOPICS, INITIAL_USER_PROFILE, true);
  assert.deepEqual(
    neutral.map((t) => t.hotRank),
    [1, 2, 3, 4, 5, 6]
  );

  const personalized = rankTopicsForView(INITIAL_TOPICS, INITIAL_USER_PROFILE, false);
  assert.equal(personalized.length, INITIAL_TOPICS.length);
  // Personalized order puts high-affinity low-ragebait items differently from pure hotRank
  assert.notDeepEqual(
    personalized.map((t) => t.id),
    neutral.map((t) => t.id)
  );
});

test('sortTopicsForDaily supports preference, hot_rank, read_time, and custom manual reordering', () => {
  const byHot = sortTopicsForDaily(INITIAL_TOPICS, INITIAL_USER_PROFILE, 'hot_rank', []);
  assert.deepEqual(byHot.map((t) => t.hotRank), [1, 2, 3, 4, 5, 6]);

  const byReadTime = sortTopicsForDaily(INITIAL_TOPICS, INITIAL_USER_PROFILE, 'read_time', []);
  assert.ok(byReadTime[0].readMinutes <= byReadTime[byReadTime.length - 1].readMinutes);

  const ids = byHot.map((t) => t.id);
  const movedUp = moveTopicInOrder(ids, ids[2], 'up');
  assert.equal(movedUp[1], ids[2]);
  const movedTop = moveTopicInOrder(ids, ids[4], 'top');
  assert.equal(movedTop[0], ids[4]);
  const dragged = reorderTopicByDrag(ids, ids[5], ids[0]);
  assert.equal(dragged[0], ids[5]);

  const byCustom = sortTopicsForDaily(INITIAL_TOPICS, INITIAL_USER_PROFILE, 'custom', dragged);
  assert.equal(byCustom[0].id, ids[5]);
});

test('compileAgentContract outputs exact OpenCLI commands and respects all 3 division modes', () => {
  const mode1 = compileAgentContract({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'opencli_agent_full',
    sources: ['zhihu', 'hackernews'],
    tier1ScanCount: 20,
    tier2DeepCount: 4,
  });
  assert.equal(mode1.estimatedRequestsPerDay, 5);
  assert.ok(mode1.content.includes('opencli zhihu hot --limit 20 --json'));
  assert.ok(mode1.content.includes('opencli hn top --limit 20 --json'));
  assert.ok(mode1.content.includes('briefing.json.tmp'));

  const mode2 = compileAgentContract({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'tauri_opencli_prefetch',
  });
  assert.ok(mode2.content.includes('raw_digest.json'));
  assert.ok(mode2.content.includes('Zero Tool Calls Required'));

  const mode3 = compileAgentContract({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'native_public_fallback',
  });
  assert.equal(mode3.filename, 'pulselens.direct.toml');
  assert.ok(mode3.content.includes('rust_public_http'));
});

test('searchArchive matches titles and full answer texts with archetype filter', () => {
  const matches = searchArchive(INITIAL_TOPICS, '人行横洞', { archetype: 'playbook' });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].id, 'topic_tunnel_fire');
});

test('filterTopicsByArchetype composes cleanly with sortTopicsForDaily', async () => {
  const { filterTopicsByArchetype } = await import('./analytics');
  const all = filterTopicsByArchetype(INITIAL_TOPICS, 'all');
  assert.equal(all.length, INITIAL_TOPICS.length);

  const controversies = filterTopicsByArchetype(INITIAL_TOPICS, 'controversy');
  assert.ok(controversies.length >= 2);
  assert.ok(controversies.every((t) => t.archetype === 'controversy'));

  const sortedControversies = sortTopicsForDaily(
    controversies,
    INITIAL_USER_PROFILE,
    'hot_rank',
    []
  );
  assert.ok(sortedControversies[0].hotRank <= sortedControversies[1].hotRank);
});

test('buildUnifiedCardBrief produces consistent 2-slot core summary and extension for every archetype', async () => {
  const { buildUnifiedCardBrief } = await import('./analytics');
  for (const topic of INITIAL_TOPICS) {
    const brief = buildUnifiedCardBrief(topic);
    assert.ok(brief.coreHeading.length > 0);
    assert.ok(brief.coreMetric.length > 0);
    assert.equal(brief.slots.length, 2, `Expected 2 core summary slots for ${topic.id}`);
    assert.ok(brief.extension.kicker.length > 0);
    assert.ok(brief.extension.text.length > 0);
    if (topic.archetype === 'controversy') {
      assert.ok(brief.hiddenCoreMetric && brief.hiddenCoreMetric.length > 0);
      assert.ok(brief.extension.hiddenText && brief.extension.hiddenText.length > 0);
      assert.equal(brief.slots[0].stanceKey, 'con');
      assert.equal(brief.slots[1].stanceKey, 'pro');
      assert.equal(typeof brief.slots[0].votes, 'number');
      assert.equal(typeof brief.slots[1].sampleCount, 'number');
    }
  }
});

test('buildTopicHeaderLedger produces 4 genuinely universal metrics across all archetypes', async () => {
  const { buildTopicHeaderLedger } = await import('./analytics');
  for (const topic of INITIAL_TOPICS) {
    const metrics = buildTopicHeaderLedger(topic);
    assert.equal(metrics.length, 4, `Expected 4 header metrics for ${topic.id}`);
    for (const m of metrics) {
      assert.ok(m.label.length > 0);
      assert.ok(m.value.length > 0);
    }
  }
});

test('custom deep analysis count clamps between 1 and MAX_HOTLIST_COUNT (30) and syncs scan count', () => {
  assert.equal(MAX_HOTLIST_COUNT, 30);
  assert.equal(clampDeepAnalysisCount(0), 1);
  assert.equal(clampDeepAnalysisCount(-5), 1);
  assert.equal(clampDeepAnalysisCount(18), 18);
  assert.equal(clampDeepAnalysisCount(30), 30);
  assert.equal(clampDeepAnalysisCount(45), 30);
  assert.equal(clampHotlistScanCount(50), 30);

  const sanitizedOverflow = sanitizeAgentConfig({
    ...INITIAL_AGENT_CONFIG,
    tier1ScanCount: 50,
    tier2DeepCount: 42,
  });
  assert.equal(sanitizedOverflow.tier1ScanCount, 30);
  assert.equal(sanitizedOverflow.tier2DeepCount, 30);

  const sanitizedSync = sanitizeAgentConfig({
    ...INITIAL_AGENT_CONFIG,
    tier1ScanCount: 15,
    tier2DeepCount: 24,
  });
  assert.equal(sanitizedSync.tier2DeepCount, 24);
  assert.equal(sanitizedSync.tier1ScanCount, 24);

  const compiledMax = compileAgentContract({
    ...INITIAL_AGENT_CONFIG,
    divisionMode: 'opencli_agent_full',
    tier2DeepCount: 45,
  });
  assert.equal(compiledMax.estimatedRequestsPerDay, 31);
  assert.ok(compiledMax.content.includes('Top 30 topics'));
});

test('AI tool categories strictly match selected division mode and normalize incompatible selections', () => {
  assert.equal(getCompatibleAgentCategories('native_public_fallback').length, 0);
  const prefetchCats = getCompatibleAgentCategories('tauri_opencli_prefetch').map((c) => c.id);
  assert.deepEqual(prefetchCats, ['web', 'cli', 'desktop']);

  const fullCats = getCompatibleAgentCategories('opencli_agent_full').map((c) => c.id);
  assert.deepEqual(fullCats, ['cli', 'desktop']);
  // web_chat is not valid in full managed CLI mode -> auto-normalizes to claude_code
  assert.equal(normalizeHostAgentForMode('opencli_agent_full', 'web_chat'), 'claude_code');
});

test('live hotlist parsers and strict JSON importer convert real structures without mocking', () => {
  const zh = parseZhihuHotList(
    {
      data: [
        {
          detail_text: '480 万热度',
          target: {
            id: 123456,
            title: '某新政策实施后影响如何？',
            excerpt: '官方发布细则引发讨论。',
            answer_count: 128,
            url: 'https://api.zhihu.com/questions/123456',
          },
        },
      ],
    },
    5
  );
  assert.equal(zh.length, 1);
  assert.equal(zh[0].url, 'https://www.zhihu.com/question/123456');

  const bili = parseBilibiliPopular(
    { data: { list: [{ bvid: 'BV1xx', title: '硬核拆解', desc: '视频简介', stat: { view: 120000, reply: 320 } }] } },
    5
  );
  assert.equal(bili.length, 1);
  assert.equal(bili[0].url, 'https://www.bilibili.com/video/BV1xx');

  const v2 = parseV2exHot([{ id: 99, title: 'V2EX 讨论', content: '正文内容', replies: 42 }], 5);
  assert.equal(v2.length, 1);

  const hn = parseHackerNewsItems([{ id: 77, title: 'Show HN: Tool', by: 'alice', score: 210, descendants: 55 }], 5);
  assert.equal(hn.length, 1);

  const topics = convertLiveItemsToTopics([...zh, ...bili, ...v2, ...hn], 2);
  assert.equal(topics.length, 4);
  assert.equal(topics[0].tier, 'tier1_deep');
  assert.equal(topics[2].tier, 'tier2_quick');

  const invalid = parseImportedBriefingJson('not json');
  assert.equal(invalid.ok, false);

  const valid = parseImportedBriefingJson(
    '```json\n{"topics":[{"title":"测试真实导入","oneLineFact":"这是一条真实校验后的摘要","archetype":"analysis"}]}\n```'
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.topics.length, 1);
    assert.equal(valid.topics[0].title, '测试真实导入');
  }
});




