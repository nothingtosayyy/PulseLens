export type TopicArchetype = 'controversy' | 'analysis' | 'playbook' | 'breaking';

export type TopicDomain = 'workplace_law' | 'tech_business' | 'society_livelihood' | 'culture_family';

export type StanceKey = 'pro' | 'con' | 'neutral' | 'sarcasm';

export type UserStanceChoice =
  | 'pro'
  | 'con'
  | 'neutral'
  | 'watch'
  | 'insightful'
  | 'known'
  | 'skeptical';

export type ClaimMicroFeedback = 'on_point' | 'logic_doubt' | 'dislike_tone';

export type DivisionMode = 'opencli_agent_full' | 'tauri_opencli_prefetch' | 'native_public_fallback';

export type HostAgentId =
  | 'claude_code'
  | 'orca'
  | 'antigravity'
  | 'codex'
  | 'gemini_cli'
  | 'web_chat';

export type AppView =
  | 'briefing'
  | 'workbench'
  | 'archive'
  | 'layout_settings'
  | 'compass'
  | 'agent';

export type BriefingColumns = 1 | 2;
export type BriefingDensity = 'comfortable' | 'compact';

export interface BriefingLayoutSettings {
  columns: BriefingColumns;
  density: BriefingDensity;
  showExtensionStrip: boolean;
  autoCollapseRead: boolean;
  blindControversyRatio: boolean;
}

export interface SampledAnswer {
  answerId: string;
  author: string;
  authorTag: string;
  votes: number;
  stance: StanceKey;
  isSarcasm: boolean;
  topics: string[];
  coreClaim: string;
  quote: string;
  fullText: string;
  sourceUrl: string;
  publishedAt: string;
}

export interface TimelineEvent {
  time: string;
  title: string;
  detail: string;
  verified: boolean;
}

export interface AttributionFactor {
  id: string;
  label: string;
  weight: number;
  summary: string;
  citedAnswerId: string;
}

export interface PlaybookStep {
  id: string;
  phase: string;
  action: string;
  rationale: string;
  citedAnswerId: string;
}

export interface PitfallWarning {
  id: string;
  title: string;
  risk: string;
  citedAnswerId: string;
}

export interface CrossSourceRow {
  source: string;
  claim: string;
  verification: 'confirmed' | 'partial' | 'disputed';
  timestamp: string;
}

export interface SteelmanCard {
  opposingLabel: string;
  headline: string;
  reasoning: string;
  whyFitsYourMindset: string;
  citedAnswerId: string;
}

export interface ReversalNote {
  previousTime: string;
  previousMajority: string;
  currentMajority: string;
  shiftReason: string;
}

export interface TopicItem {
  id: string;
  hotRank: number;
  source: string;
  title: string;
  oneLineFact: string;
  archetype: TopicArchetype;
  domain: TopicDomain;
  tier: 'tier1_deep' | 'tier2_quick';
  heatLabel: string;
  readMinutes: number;
  updatedAt: string;
  ragebaitRisk: number; // 0..1
  baseAffinity: number; // 0..1
  consensusRate: number; // 0..1 (>0.90 triggers consensus discounting)
  proLabel?: string;
  conLabel?: string;
  reversal?: ReversalNote;
  factsTimeline: TimelineEvent[];
  answers: SampledAnswer[];
  steelman?: SteelmanCard;
  // Analysis archetype
  attributions?: AttributionFactor[];
  optimismIndex?: number; // 0..100 (0=cautious, 100=optimistic)
  insiderInsights?: Array<{
    author: string;
    role: string;
    takeaway: string;
    citedAnswerId: string;
  }>;
  // Playbook archetype
  playbookSteps?: PlaybookStep[];
  pitfalls?: PitfallWarning[];
  // Breaking archetype
  crossSources?: CrossSourceRow[];
  openQuestions?: string[];
  // AI prediction metadata
  aiPredictionAxis: {
    axis: keyof ValueAxes;
    proDirection: 1 | -1;
    domainWeight: number;
  };
  tracked?: boolean;
  muted?: boolean;
  read?: boolean;
}

export interface ValueAxes {
  contractVsEmpathy: number; // 0 = 情感/弱者保护优先, 1 = 契约/规则边界优先
  efficiencyVsFairness: number; // 0 = 公平分配优先, 1 = 市场效率优先
  techOptimismVsCaution: number; // 0 = 审慎监管优先, 1 = 技术激进演进优先
  empiricismVsNarrative: number; // 0 = 价值叙事优先, 1 = 数据实证优先
}

export interface DomainModifiers {
  workplace_law: number; // -0.3 .. +0.3
  tech_business: number;
  society_livelihood: number;
  culture_family: number;
}

export interface AnchorCase {
  id: string;
  topicTitle: string;
  domain: TopicDomain;
  userNote: string;
  recordedAt: string;
}

export interface ProfileEvolutionPoint {
  month: string;
  contractVsEmpathy: number;
  efficiencyVsFairness: number;
  techOptimismVsCaution: number;
  predictionAccuracy: number;
}

export interface ProfileSnapshot {
  id: string;
  label: string;
  createdAt: string;
  axes: ValueAxes;
  domainModifiers: DomainModifiers;
}

export interface UserProfile {
  schemaVersion: string;
  updatedAt: string;
  axes: ValueAxes;
  domainModifiers: DomainModifiers;
  ragebaitSensitivity: number; // 0..1
  preferredTone: 'rational_concise' | 'sharp_structured' | 'diplomatic_meeting';
  trackedThemes: string[];
  anchorCases: AnchorCase[];
  predictionStats: {
    correct: number;
    total: number;
  };
  evolution: ProfileEvolutionPoint[];
  snapshots: ProfileSnapshot[];
}

export interface ProfilePatch {
  axisDeltas: Partial<ValueAxes>;
  domainDeltas?: Partial<DomainModifiers>;
  reason: string;
}

export interface AgentConfig {
  initialized?: boolean;
  lastVerifiedAt?: string;
  divisionMode: DivisionMode;
  hostAgent: HostAgentId;
  workspaceDir: string;
  sources: string[];
  tier1ScanCount: number;
  tier2DeepCount: number;
  sampleLimitPerTopic: number;
  autoWakeCatchup: boolean;
  scheduleTime: string;
  stripSarcasmByDefault: boolean;
  steelmanEnabled: boolean;
}

export interface FeedbackEvent {
  id: string;
  topicId: string;
  type: 'stance' | 'claim_feedback' | 'prediction_check' | 'track' | 'mute';
  value: string;
  timestamp: string;
}

export interface QuarantineFile {
  id: string;
  filename: string;
  detectedAt: string;
  errorReason: string;
  rawSnippet: string;
  repairPrompt: string;
}

export interface OnboardingDilemma {
  id: string;
  domain: TopicDomain;
  title: string;
  context: string;
  optionA: {
    label: string;
    axisDeltas: Partial<ValueAxes>;
    domainDelta: number;
  };
  optionB: {
    label: string;
    axisDeltas: Partial<ValueAxes>;
    domainDelta: number;
  };
}
