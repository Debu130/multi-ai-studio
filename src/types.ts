export type ProviderType =
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'perplexity'
  | 'groq'
  | 'deepseek'
  | 'xai'
  | 'mistral'
  | 'openrouter'
  | 'custom';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  latencyMs?: number;
  isDemo?: boolean;
  error?: string;
}

export interface AIPane {
  id: string;
  name: string;
  provider: ProviderType;
  model: string;
  baseUrl?: string;
  enabled: boolean;
  loading: boolean;
  messages: ChatMessage[];
}

export interface SavedPaneSnapshot {
  id: string;
  name: string;
  provider: ProviderType;
  model: string;
  baseUrl?: string;
  messages: Array<{
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: number;
    latencyMs?: number;
    isDemo?: boolean;
  }>;
}

export interface ChatSession {
  id: string;
  ownerId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  panes: SavedPaneSnapshot[];
}

export interface ProviderPreset {
  provider: ProviderType;
  label: string;
  shortName: string;
  description: string;
  accentColor: string;
  defaultModel: string;
  models: string[];
  baseUrl?: string;
  keyPlaceholder: string;
  keyUrl?: string;
  webUrl?: string;
}

export interface LocalAuthUser {
  id: string;
  email: string;
  name: string;
  provider: 'local' | 'google';
  createdAt?: number;
}

export type ChatGPTConnectionStatus =
  | 'not_connected'
  | 'connecting'
  | 'authorization_required'
  | 'connected'
  | 'expired'
  | 'connection_failed'
  | 'disconnected';

export interface ChatGPTConnectionInfo {
  status: ChatGPTConnectionStatus;
  hasPlanUsage: boolean;
  mode: 'oss_dynamic' | 'commercial_oauth';
  canStartOfficialOAuth: boolean;
  configurationIssue: string | null;
  redirectUri: string;
  approvalRequired: boolean;
  requiresAppAccount?: boolean;
  email: string | null;
  name: string | null;
  clientIdIssued?: boolean;
  expiresAt: number | null;
  scopes: string[];
  lastError: string | null;
  updatedAt?: number | null;
}

export interface ChatGPTModelOption {
  slug: string;
  displayName: string;
}

