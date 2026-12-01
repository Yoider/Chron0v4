import type {
  SchemaClusterGroup,
  SchemaRelationMetadata,
  SchemaTableMetadata,
} from "@/types";

export type SchemaClusterFilter = "companies" | "clients" | "all" | "daily";

export interface TablePosition3D {
  x: number;
  y: number;
  z: number;
}

const COMPANIES_CORE_NAMES = new Set([
  "Company",
  "CompanyContact",
  "CompanyEmail",
  "CompanyContextNode",
  "ChatSession",
  "ChatMessage",
  "GmailAccount",
  "WebSource",
  "WebSourceRelation",
]);

const CLIENTS_CORE_NAMES = new Set([
  "Client",
  "ClientProposal",
  "ClientDeliverable",
  "ClientPayment",
  "ClientTimelineNode",
  "ChatSession",
  "WebSource",
  "AgentExecutionLog",
]);

const COMPANIES_POSITIONS: Record<string, TablePosition3D> = {
  Company: { x: 0, y: 1.8, z: 0 },
  CompanyContact: { x: -6.2, y: 1.6, z: 2.2 },
  CompanyEmail: { x: 0, y: 1.5, z: 5.4 },
  CompanyContextNode: { x: 6.4, y: 1.9, z: 2.0 },
  ChatSession: { x: -5.4, y: 1.7, z: -4.4 },
  ChatMessage: { x: -10.2, y: 1.5, z: -5.8 },
  GmailAccount: { x: 6.2, y: 1.6, z: -4.2 },
  WebSource: { x: 0.2, y: 1.8, z: -5.8 },
  WebSourceRelation: { x: 0.2, y: 1.8, z: -10.6 },
};

const CLIENTS_POSITIONS: Record<string, TablePosition3D> = {
  Client: { x: 0, y: 1.8, z: 0 },
  ClientProposal: { x: -6.2, y: 1.7, z: 2.2 },
  ClientDeliverable: { x: 0, y: 1.6, z: 5.8 },
  ClientPayment: { x: 6.4, y: 1.7, z: 2.2 },
  ClientTimelineNode: { x: 6.2, y: 2.0, z: -4.2 },
  ChatSession: { x: -5.8, y: 1.7, z: -4.2 },
  WebSource: { x: 0, y: 1.8, z: -6.0 },
  AgentExecutionLog: { x: -5.8, y: -1.4, z: -8.6 },
};

const ALL_POSITIONS: Record<string, TablePosition3D> = {
  Company: { x: 0, y: 2.2, z: 0 },
  CompanyContact: { x: -6.2, y: 2.0, z: 2.4 },
  CompanyEmail: { x: 0, y: 1.8, z: 5.8 },
  CompanyContextNode: { x: 6.4, y: 2.2, z: 2.4 },
  ChatSession: { x: -5.5, y: 2.0, z: -4.4 },
  ChatMessage: { x: -10.4, y: 1.8, z: -6.0 },
  GmailAccount: { x: 6.0, y: 1.8, z: -4.2 },
  WebSource: { x: 0.2, y: 2.2, z: -5.8 },
  WebSourceRelation: { x: 0.2, y: 2.0, z: -10.6 },
  MemoryFact: { x: -4.8, y: 1.6, z: -9.6 },
  CompanyLead: { x: 10.8, y: 1.6, z: -1.4 },
  AgentExecutionLog: { x: -10.6, y: 1.6, z: -1.2 },
  Client: { x: 11.4, y: 2.2, z: 3.4 },
  ClientProposal: { x: 16.4, y: 2.0, z: 1.2 },
  ClientDeliverable: { x: 16.4, y: 1.8, z: 6.2 },
  ClientPayment: { x: 11.4, y: 1.8, z: 8.6 },
  ClientTimelineNode: { x: 16.4, y: 2.2, z: -4.0 },
  Habit: { x: -7.0, y: -1.8, z: 7.4 },
  HabitLog: { x: -11.4, y: -2.0, z: 8.2 },
  CalendarEvent: { x: -1.6, y: -1.8, z: 10.2 },
  ProjectTask: { x: 4.4, y: -1.8, z: 9.8 },
  MindDrop: { x: 9.4, y: -1.8, z: 7.6 },
  TimeBlock: { x: 1.6, y: -2.2, z: 14.2 },
  DailyReview: { x: -4.2, y: -2.2, z: 14.2 },
};

const DAILY_POSITIONS: Record<string, TablePosition3D> = {
  Habit: { x: -4.6, y: 1.6, z: 1.5 },
  HabitLog: { x: -9.2, y: 1.6, z: 1.5 },
  CalendarEvent: { x: 0.4, y: 1.6, z: 2.4 },
  ProjectTask: { x: 5.4, y: 1.6, z: 1.2 },
  MindDrop: { x: 2.8, y: 1.6, z: -3.8 },
  MemoryFact: { x: -2.6, y: 1.6, z: -3.8 },
  TimeBlock: { x: 0.4, y: 1.9, z: 7.2 },
  DailyReview: { x: -5.2, y: 1.9, z: 6.4 },
};

export function filterSchemaByCluster(
  tables: SchemaTableMetadata[],
  relations: SchemaRelationMetadata[],
  cluster: SchemaClusterFilter
): {
  tables: SchemaTableMetadata[];
  relations: SchemaRelationMetadata[];
  positions: Record<string, TablePosition3D>;
} {
  let visibleTables: SchemaTableMetadata[];
  let layout: Record<string, TablePosition3D>;

  if (cluster === "companies") {
    visibleTables = tables.filter((t) => COMPANIES_CORE_NAMES.has(t.name));
    layout = COMPANIES_POSITIONS;
  } else if (cluster === "clients") {
    visibleTables = tables.filter((t) => CLIENTS_CORE_NAMES.has(t.name));
    layout = CLIENTS_POSITIONS;
  } else if (cluster === "daily") {
    const dailySet = new Set<SchemaClusterGroup>(["daily"]);
    visibleTables = tables.filter(
      (t) => dailySet.has(t.cluster) || t.name === "MemoryFact"
    );
    layout = DAILY_POSITIONS;
  } else {
    visibleTables = tables;
    layout = ALL_POSITIONS;
  }

  const visibleNames = new Set(visibleTables.map((t) => t.name));
  const visibleRelations = relations.filter(
    (r) => visibleNames.has(r.fromTable) && visibleNames.has(r.toTable)
  );

  return {
    tables: visibleTables,
    relations: visibleRelations,
    positions: layout,
  };
}
