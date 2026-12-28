export type ProviderType = 'openai' | 'gemini' | 'anthropic' | 'perplexity' | 'custom';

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
  accentColor: string;
  badgeClass: string;
  defaultModel: string;
  models: string[];
  keyPlaceholder: string;
}
