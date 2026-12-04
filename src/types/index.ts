export interface HabitLog {
  id: string;
  habitId: string;
  date: string;
  completed: boolean;
  createdAt: string;
}

export interface Habit {
  id: string;
  title: string;
  description: string | null;
  category: string;
  icon: string;
  xpReward: number;
  color: string;
  createdAt: string;
  updatedAt: string;
  logs: HabitLog[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  description: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  category: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface StructuredMindResult {
  refinedTitle: string;
  enhancedSummary: string;
  actionSteps: string[];
  suggestedType: "HABIT" | "PROJECT" | "TASK" | "NOTE";
  category: string;
  reflectionPrompt: string;
}

export interface MindDrop {
  id: string;
  rawInput: string;
  structured: string; // JSON string of StructuredMindResult
  category: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export type ActiveTab =
  | "overview"
  | "operations-2"
  | "habits"
  | "calendar"
  | "drop-mind"
  | "networking";

export type LeadTier = "TIER_1" | "TIER_2" | "TIER_3";

export type LeadStatus =
  | "PENDING"
  | "DRAFT_READY"
  | "SENT"
  | "FOLLOW_UP"
  | "INTERVIEW"
  | "ARCHIVED";

export type ChatRole = "USER" | "MODEL" | "TOOL";

export type MemoryCategory =
  | "PROFILE"
  | "PROJECT"
  | "CONTACT"
  | "EVENT"
  | "PREFERENCE"
  | "GOAL"
  | "STRATEGY";

export interface CompanyLead {
  id: string;
  companyName: string;
  contactName: string | null;
  contactRole: string | null;
  email: string | null;
  phone: string | null;
  websiteUrl: string | null;
  portalUrl: string | null;
  sourceEvent: string;
  tier: LeadTier;
  status: LeadStatus;
  techStack: string | null;
  conversationNotes: string | null;
  emailSubject: string | null;
  emailDraft: string | null;
  sentAt: string | null;
  nextFollowUpAt: string | null;
  externalThreadId: string | null;
  lastGmailMessageId: string | null;
  lastReplyAt: string | null;
  lastReplySnippet: string | null;
  gmailThreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GmailConnectionStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  lastSyncedAt: string | null;
  redirectUri: string;
  supervisorEnabled?: boolean;
  supervisorIntervalSec?: number;
  unreadRepliesCount?: number;
}

export interface GmailReplyAlert {
  emailId: string;
  companyId: string;
  companyName: string;
  fromEmail: string | null;
  fromDisplay: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  gmailThreadId: string | null;
  isRead: boolean;
}

export interface GmailSupervisorState {
  configured: boolean;
  connected: boolean;
  email: string | null;
  lastSyncedAt: string | null;
  supervisorEnabled: boolean;
  supervisorIntervalSec: number;
  trackedCompaniesCount: number;
  activeSentThreadsCount: number;
  unreadRepliesCount: number;
  unreadReplies: GmailReplyAlert[];
}

export interface GmailSyncResult {
  syncedLeads: number;
  repliesDetected: number;
  updatedLeadIds: string[];
  details: Array<{
    leadId: string;
    companyName: string;
    action: string;
  }>;
}

export type AgentId =
  | "CHRON-PRIME"
  | "CHRON-CAREER"
  | "CHRON-BIZ"
  | "CHRON-OPS"
  | "CHRON-INTEL";

export type AgentRunStatus = "RUNNING" | "COMPLETED" | "ERROR";

export interface AgentProfileInfo {
  id: AgentId;
  codename: string;
  title: string;
  department: string;
  operatedViews: string[];
  accentColor: string;
  mission: string;
  thinkingProcess: string[];
  masterPrompt: string;
  toolNames: string[];
  guardrails: string[];
  canBeDelegated: boolean;
  delegationKey?: "CAREER" | "CLIENTS";
}

export interface AgentNodeLiveState {
  agentId: AgentId;
  status: "IDLE" | "RUNNING" | "ERROR";
  activeRunId: string | null;
  currentTaskSummary: string | null;
  lastToolUsed: string | null;
  runsLast24h: number;
  avgDurationMs: number | null;
  lastRunAt: string | null;
}

export interface AgentTopologyEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: "USER_INPUT" | "DELEGATION" | "DIRECT_ACTION" | "RESEARCH" | "DATABASE" | "READ_ONLY";
  isActive: boolean;
  activeLabel?: string | null;
}

export interface AgentExecutionRun {
  id: string;
  sessionId: string | null;
  parentRunId: string | null;
  agentId: AgentId | string;
  delegatedFrom: string | null;
  targetDepartment: string | null;
  status: AgentRunStatus;
  triggerSummary: string;
  toolsUsed: string[];
  errorMessage: string | null;
  durationMs: number | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface AgentTopologySnapshot {
  generatedAt: string;
  agents: AgentProfileInfo[];
  nodesState: Record<AgentId, AgentNodeLiveState>;
  activeEdges: AgentTopologyEdge[];
  recentRuns: AgentExecutionRun[];
}

export interface ToolActionLog {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  mutatedLeads: boolean;
  mutatedMemory: boolean;
  mutatedCompanies?: boolean;
  mutatedClients?: boolean;
  mutatedSources?: boolean;
  mutatedTasks?: boolean;
  mutatedHabits?: boolean;
  mutatedEvents?: boolean;
  mutatedDrops?: boolean;
  mutatedPlanner?: boolean;
  delegatedTo?: AgentId;
}

export interface WebCitation {
  url: string;
  title: string;
  domain: string;
  snippet?: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: ChatRole;
  content: string;
  toolCallsJson: string | null;
  citationsJson?: string | null;
  createdAt: string;
}

export interface ChatSession {
  id: string;
  companyId: string | null;
  clientId?: string | null;
  title: string;
  contextTag: string;
  isPinned: boolean;
  webSearchEnabled?: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    messages: number;
  };
}

export interface MemoryFact {
  id: string;
  key: string;
  category: MemoryCategory;
  title: string;
  content: string;
  importance: number;
  isActive: boolean;
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadsSummaryMetrics {
  total: number;
  byTier: Record<LeadTier, number>;
  byStatus: Record<LeadStatus, number>;
  pendingActionCount: number;
  priorityQueue: Array<{
    id: string;
    companyName: string;
    contactName: string | null;
    tier: LeadTier;
    status: LeadStatus;
    hasDraft: boolean;
  }>;
}

export interface CopilotMutationFlags {
  leadsMutated?: boolean;
  companiesMutated?: boolean;
  clientsMutated?: boolean;
  sourcesMutated?: boolean;
  tasksMutated?: boolean;
  habitsMutated?: boolean;
  eventsMutated?: boolean;
  dropsMutated?: boolean;
  plannerMutated?: boolean;
}

export type TaskPriority = "HIGH" | "MEDIUM" | "LOW";

export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";

export type TaskCategory =
  | "CONFIG"
  | "NETWORKING"
  | "IA"
  | "CALIDAD"
  | "UX"
  | "GENERAL";

export interface ProjectTask {
  id: string;
  seedKey: string | null;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  category: TaskCategory;
  dueDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EmailDirection = "DRAFT" | "OUTBOUND" | "INBOUND";

export type ContextNodeType =
  | "OVERVIEW"
  | "NOTE"
  | "EMAIL_SENT"
  | "EMAIL_REPLY"
  | "CALL"
  | "MEETING"
  | "MILESTONE"
  | "AI_SUMMARY";

export type ContextNodeSource = "USER" | "AI" | "SYSTEM";

export interface CompanyContact {
  id: string;
  companyId: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  linkedinUrl: string | null;
  isPrimary: boolean;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyEmail {
  id: string;
  companyId: string;
  contactId: string | null;
  contact?: {
    id: string;
    name: string;
    role: string | null;
    email: string | null;
  } | null;
  direction: EmailDirection;
  toEmail: string | null;
  fromEmail: string | null;
  subject: string;
  body: string;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  inReplyTo: string | null;
  isRead?: boolean;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyContextNode {
  id: string;
  companyId: string;
  parentId: string | null;
  relatedEmailId: string | null;
  occurredAt: string;
  nodeType: ContextNodeType;
  title: string;
  description: string;
  source: ContextNodeSource;
  createdAt: string;
  updatedAt: string;
  children?: CompanyContextNode[];
}

export interface Company {
  id: string;
  name: string;
  sector: string | null;
  websiteUrl: string | null;
  portalUrl: string | null;
  sourceEvent: string;
  tier: LeadTier;
  status: LeadStatus;
  techStack: string | null;
  generalSummary: string | null;
  nextFollowUpAt: string | null;
  legacyLeadId: string | null;
  createdAt: string;
  updatedAt: string;
  contacts?: CompanyContact[];
  unreadRepliesCount?: number;
  _count?: {
    contacts: number;
    emails: number;
    contextNodes: number;
    chatSessions: number;
  };
}

export interface CompanyDetail extends Company {
  contacts: CompanyContact[];
  emails: CompanyEmail[];
  contextNodes: CompanyContextNode[];
  chatSessions: ChatSession[];
}

export type SchemaClusterGroup = "companies" | "clients" | "copilot" | "daily";

export type ClientStatus =
  | "PROSPECT"
  | "PROPOSAL_SENT"
  | "FREE_TRIAL"
  | "ACTIVE"
  | "PAUSED"
  | "CLOSED";

export type ProposalStatus = "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED";

export type DeliverableStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DELIVERED";

export type DeliverableCategory =
  | "REEL"
  | "VIDEO"
  | "PHOTO"
  | "WEB"
  | "AUTOMATION"
  | "OTHER";

export type PaymentStatus = "PENDING" | "PAID" | "OVERDUE" | "CANCELLED";

export interface ClientPlanOption {
  name: string;
  priceEur: number;
  billingCycle: "MONTHLY" | "ONE_TIME";
  recommended?: boolean;
  features: string[];
}

export type PdfTemplateId = "editorial" | "agency" | "executive";
export type PdfFontPreset = "modern-sans" | "editorial-serif" | "tech-clean";
export type PdfSectionType =
  | "intro"
  | "trial"
  | "webSetup"
  | "plans"
  | "deliverables"
  | "terms"
  | "cta"
  | "custom";

export interface PdfSectionConfig {
  id: string;
  type: PdfSectionType;
  label: string;
  visible: boolean;
  width: "full" | "half";
  titleOverride?: string;
  customBody?: string;
}

export interface PdfFloatingElement {
  id: string;
  kind: "stamp" | "note" | "image" | "signature";
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  rotationDeg: number;
  text?: string;
  subtext?: string;
  imageDataUrl?: string;
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
}

export interface ProposalPdfConfig {
  template: PdfTemplateId;
  primaryColor: string;
  secondaryColor: string;
  fontPreset: PdfFontPreset;
  logoMode: "monogram" | "image" | "none";
  logoDataUrl?: string | null;
  monogramText: string;
  brandName: string;
  senderName: string;
  senderRole: string;
  senderWebsite: string;
  senderEmail: string;
  senderWhatsapp: string;
  validityText: string;
  footerLeft: string;
  footerRight: string;
  subtitle: string;
  introHeading: string;
  introBody: string;
  termsHeading: string;
  termsBody: string;
  ctaHeading: string;
  ctaBody: string;
  sections: PdfSectionConfig[];
  floatingElements: PdfFloatingElement[];
}

export interface ClientProposal {
  id: string;
  clientId: string;
  version: number;
  title: string;
  status: ProposalStatus;
  trialSummary: string | null;
  webSetupSummary: string | null;
  plansJson: string;
  plans?: ClientPlanOption[];
  whatsappMessage: string | null;
  notes: string | null;
  pdfConfigJson?: string | null;
  pdfConfig?: ProposalPdfConfig | null;
  validUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDeliverable {
  id: string;
  clientId: string;
  contentBlockId?: string | null;
  title: string;
  category: DeliverableCategory;
  status: DeliverableStatus;
  dueDate: string | null;
  notes: string | null;
  assetUrl: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ContentBlockStatus =
  | "PLANNED"
  | "SHOOTING"
  | "EDITING"
  | "READY"
  | "PUBLISHED";

export type MediaKind = "PHOTO" | "VIDEO" | "DOCUMENT";

export type CollaboratorRole = "EDITOR" | "VIEWER";

export interface ContentFolder {
  id: string;
  contentBlockId: string;
  clientId: string;
  parentId: string | null;
  name: string;
  color: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentAsset {
  id: string;
  contentBlockId: string;
  clientId: string;
  folderId?: string | null;
  fileName: string;
  mimeType: string;
  mediaKind: MediaKind;
  sizeBytes: number;
  storagePath: string;
  uploadedBy: string;
  caption: string | null;
  aiSummary?: string | null;
  trashedAt?: string | null;
  createdAt: string;
}

export interface ContentBlock {
  id: string;
  clientId: string;
  title: string;
  startDate: string;
  endDate: string;
  color: string;
  status: ContentBlockStatus;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  folders?: ContentFolder[];
  assets: ContentAsset[];
  _count?: {
    assets: number;
    deliverables: number;
  };
}

export interface ClientShareAccess {
  id: string;
  clientId: string;
  shareToken: string;
  collaboratorName: string;
  role: CollaboratorRole;
  hasPin: boolean;
  showPricing: boolean;
  isActive: boolean;
  lastAccessedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedClientBundle {
  share: {
    id: string;
    collaboratorName: string;
    role: CollaboratorRole;
    showPricing: boolean;
  };
  client: {
    id: string;
    name: string;
    businessType: string | null;
    status: ClientStatus;
    contactName: string | null;
    contactRole: string | null;
    whatsapp: string | null;
    instagramUrl: string | null;
    googleMapsUrl: string | null;
    websiteDemoUrl: string | null;
    websiteProdUrl: string | null;
    generalSummary: string | null;
    monthlyFeeEur?: number;
  };
  contentBlocks: ContentBlock[];
  deliverables: ClientDeliverable[];
}

export interface NetworkingChatPanelVoiceProps {
  voiceEngine: "off" | "gemini_live" | "browser_voice";
  voiceStatus:
    | "idle"
    | "connecting"
    | "listening"
    | "thinking"
    | "speaking"
    | "error";
  voiceLanguage: "es-ES" | "en-US";
  isMicMuted: boolean;
  autoSpeakReplies: boolean;
  liveUserTranscript: string;
  liveAssistantTranscript: string;
  voiceNotice: string | null;
  onToggleVoiceCall: () => void;
  onToggleMicMute: () => void;
  onInterruptSpeech: () => void;
  onChangeVoiceLanguage: (lang: "es-ES" | "en-US") => void;
  onToggleAutoSpeak: () => void;
}

export interface ClientPayment {
  id: string;
  clientId: string;
  concept: string;
  amountEur: number;
  status: PaymentStatus;
  dueDate: string | null;
  paidAt: string | null;
  method: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientTimelineNode {
  id: string;
  clientId: string;
  parentId: string | null;
  occurredAt: string;
  nodeType: ContextNodeType;
  title: string;
  description: string;
  source: ContextNodeSource;
  createdAt: string;
  updatedAt: string;
  children?: ClientTimelineNode[];
}

export type ClientAccessRole = "OWNER" | "EDITOR" | "VIEWER";

export type AuthUserRole = "ADMIN" | "USER" | "VIEWER";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: AuthUserRole;
  isActive: boolean;
  createdAt: string;
}

export interface ClientUserAccess {
  id: string;
  clientId: string;
  userId: string;
  role: ClientAccessRole;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    isActive: boolean;
  };
}

export interface Client {
  id: string;
  seedKey: string | null;
  ownerId?: string | null;
  myRole?: ClientAccessRole;
  ownerName?: string | null;
  sharedUsersCount?: number;
  name: string;
  businessType: string | null;
  status: ClientStatus;
  contactName: string | null;
  contactRole: string | null;
  whatsapp: string | null;
  email: string | null;
  instagramUrl: string | null;
  websiteDemoUrl: string | null;
  websiteProdUrl: string | null;
  googleMapsUrl: string | null;
  monthlyFeeEur: number;
  currency: string;
  nextBillingDate: string | null;
  trialEndsAt: string | null;
  generalSummary: string | null;
  accessNotes: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    proposals: number;
    deliverables: number;
    payments: number;
    timelineNodes: number;
    chatSessions: number;
  };
  pendingDeliverablesCount?: number;
  pendingPaymentsEur?: number;
}

export interface ClientDetail extends Client {
  proposals: ClientProposal[];
  deliverables: ClientDeliverable[];
  payments: ClientPayment[];
  timelineNodes: ClientTimelineNode[];
  chatSessions: ChatSession[];
}

export interface ClientsSummaryMetrics {
  totalClients: number;
  activeCount: number;
  freeTrialCount: number;
  proposalSentCount: number;
  mrrEur: number;
  pendingPaymentsEur: number;
  overduePaymentsCount: number;
  pendingDeliverablesCount: number;
  upcomingDeliverables: Array<{
    id: string;
    clientId: string;
    clientName: string;
    title: string;
    category: DeliverableCategory;
    status: DeliverableStatus;
    dueDate: string | null;
  }>;
  pendingPayments: Array<{
    id: string;
    clientId: string;
    clientName: string;
    concept: string;
    amountEur: number;
    status: PaymentStatus;
    dueDate: string | null;
  }>;
}

export interface SchemaColumnMetadata {
  name: string;
  type: string;
  isPrimaryKey?: boolean;
  isForeignKey?: boolean;
  isUnique?: boolean;
  nullable?: boolean;
  references?: string;
}

export interface SchemaTableMetadata {
  name: string;
  label: string;
  cluster: SchemaClusterGroup;
  color: string;
  description: string;
  rowCount: number;
  columns: SchemaColumnMetadata[];
  previewRows: Array<Record<string, unknown>>;
}

export interface SchemaRelationMetadata {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  cardinality: "1:N" | "N:1" | "N:0..1" | "1:N (self)";
  label: string;
  onDelete: string;
  color: string;
}

export interface SchemaOverviewResponse {
  success: boolean;
  generatedAt: string;
  tables: SchemaTableMetadata[];
  relations: SchemaRelationMetadata[];
}

export type SourceRelationType =
  | "RELATED"
  | "SUPPORTS"
  | "EXTENDS"
  | "CONTRADICTS"
  | "COMPETITOR"
  | "REFERENCE";

export interface WebSourceRelation {
  id: string;
  fromSourceId: string;
  toSourceId: string;
  relationType: SourceRelationType;
  note: string | null;
  createdAt: string;
  fromSource?: {
    id: string;
    title: string;
    url: string;
    domain: string;
  };
  toSource?: {
    id: string;
    title: string;
    url: string;
    domain: string;
  };
}

export interface WebSource {
  id: string;
  url: string;
  domain: string;
  title: string;
  summary: string | null;
  excerpt: string | null;
  tags: string | null;
  sourceQuery: string | null;
  createdBy: ContextNodeSource;
  companyId: string | null;
  clientId?: string | null;
  sessionId: string | null;
  contextNodeId: string | null;
  createdAt: string;
  updatedAt: string;
  company?: { id: string; name: string } | null;
  client?: { id: string; name: string } | null;
  session?: { id: string; title: string } | null;
  outgoingLinks?: WebSourceRelation[];
  incomingLinks?: WebSourceRelation[];
}

export type TimeBlockCategory =
  | "WORK"
  | "PROJECT"
  | "CLIENT"
  | "CAREER"
  | "HABIT"
  | "REST"
  | "PERSONAL";

export type TimeBlockStatus =
  | "DRAFT"
  | "PLANNED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "SKIPPED";

export interface TimeBlock {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  spansMidnight: boolean;
  title: string;
  notes: string | null;
  category: TimeBlockCategory;
  status: TimeBlockStatus;
  color: string;
  projectLabel: string | null;
  source: ContextNodeSource;
  taskId: string | null;
  habitId: string | null;
  clientId: string | null;
  companyId: string | null;
  createdAt: string;
  updatedAt: string;
  task?: { id: string; title: string; status: string } | null;
  habit?: { id: string; title: string; icon: string } | null;
  client?: { id: string; name: string } | null;
  company?: { id: string; name: string } | null;
}

export interface TimeBlockDisplayItem extends TimeBlock {
  displayDate: string;
  displayStartTime: string;
  displayEndTime: string;
  durationMinutes: number;
  isContinuation: boolean;
}

export interface DailyReview {
  id: string;
  date: string;
  summary: string;
  winsJson: string | null;
  pendingJson: string | null;
  wins?: string[];
  pending?: string[];
  nextFocus: string | null;
  habitsCompleted: number;
  habitsTotal: number;
  tasksCompleted: number;
  blocksCompleted: number;
  blocksPlanned: number;
  energyScore: number | null;
  conversationDigest: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyScheduleMetrics {
  totalPlannedMinutes: number;
  completedMinutes: number;
  blocksCount: number;
  draftCount: number;
  completedCount: number;
  eventsCount: number;
  reviewsCount: number;
}

export interface WeeklyScheduleBundle {
  weekStart: string;
  weekEnd: string;
  weekDates: string[];
  blocks: TimeBlock[];
  displayItems: TimeBlockDisplayItem[];
  events: CalendarEvent[];
  reviews: DailyReview[];
  metrics: WeeklyScheduleMetrics;
}

export interface DailyCloseoutDigest {
  date: string;
  habits: {
    completedCount: number;
    totalCount: number;
    xpEarnedToday: number;
    completed: Array<{ id: string; title: string; icon: string; xpReward: number }>;
    pending: Array<{ id: string; title: string; icon: string; xpReward: number }>;
  };
  tasks: {
    completedTodayCount: number;
    pendingCount: number;
    completedToday: Array<{ id: string; title: string; priority: string; category: string }>;
    inProgress: Array<{ id: string; title: string; priority: string; dueDate: string | null }>;
    highPriorityTodo: Array<{ id: string; title: string; priority: string; dueDate: string | null }>;
  };
  blocks: {
    completedCount: number;
    plannedCount: number;
    draftCount: number;
    items: TimeBlock[];
  };
  eventsToday: Array<{
    id: string;
    title: string;
    startTime: string | null;
    endTime: string | null;
    category: string;
  }>;
  upcomingDeliverables: Array<{
    id: string;
    clientId: string;
    clientName: string;
    title: string;
    status: DeliverableStatus;
    dueDate: string | null;
  }>;
  conversationHighlights: Array<{
    sessionTitle: string;
    role: ChatRole;
    snippet: string;
    createdAt: string;
  }>;
  existingReview: DailyReview | null;
}
