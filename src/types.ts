export type SdkLanguage = 'python' | 'typescript';

export type TransportMode = 'stdio' | 'http';

export type AiProviderMode = 'gemini' | 'local';

export interface ProjectConfig {
  language: SdkLanguage;
  transport: TransportMode;
  autoVideoMetrics: boolean;
  strictReadOnly: boolean;
  defaultAdvertiserId: string;
  currency: 'IDR' | 'USD';
  apiVersion: 'v1.3';
  customServerName: string;
}

export interface AiEndpointConfig {
  provider: AiProviderMode;
  localBaseUrl: string;
  localModel: string;
}

export interface ProjectFile {
  path: string;
  language: 'python' | 'typescript' | 'json' | 'markdown' | 'env' | 'text';
  content: string;
  description: string;
}

export interface ToolCallRecord {
  id: string;
  toolName: string;
  status: 'success' | 'paused_draft' | 'blocked_readonly';
  summary?: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface CodeUpdateSummary {
  note: string;
  updatedPaths: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  providerLabel?: string;
  toolCalls?: ToolCallRecord[];
  codeUpdate?: CodeUpdateSummary;
  error?: string;
}

export interface GenerateProjectResponse {
  files: ProjectFile[];
  summary: string;
  modelUsed: string;
}

export interface ChatApiResponse {
  reply: string;
  toolCalls: ToolCallRecord[];
  updatedFiles?: ProjectFile[];
  codeUpdateNote?: string;
  modelUsed: string;
}
