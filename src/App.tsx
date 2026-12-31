import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowUp,
  Check,
  Columns2,
  Columns3,
  Columns4,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Unsubscribe,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  normalizeLocalhostIfNeeded,
} from './firebase';
import {
  fetchProviderModels,
  fetchServerProviders,
  isNativePlatform,
  sendAICommand,
} from './aiClient';
import {
  beginChatGPTOAuth,
  deleteServerSession,
  disconnectChatGPT,
  fetchChatGPTModels,
  fetchChatGPTStatus,
  fetchCurrentAccount,
  fetchServerSessions,
  logoutAccount,
  saveServerSession,
  streamChatGPTChat,
} from './authClient';
import { AuthModal } from './components/AuthModal';
import { ChatGPTConnectModal } from './components/ChatGPTConnectPanel';
import {
  AIPane,
  ChatGPTConnectionInfo,
  ChatGPTModelOption,
  ChatMessage,
  ChatSession,
  LocalAuthUser,
  ProviderPreset,
  ProviderType,
} from './types';

const PROVIDER_PRESETS: Record<ProviderType, ProviderPreset> = {
  openai: {
    provider: 'openai',
    label: 'ChatGPT (OpenAI)',
    shortName: 'ChatGPT',
    description: 'OpenAI flagship reasoning & chat models',
    accentColor: '#10A37F',
    defaultModel: 'gpt-6.2-sol',
    models: ['gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-6-luna', 'gpt-5.4-mini'],
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.openai.com/api-keys',
    webUrl: 'https://chatgpt.com',
  },
  gemini: {
    provider: 'gemini',
    label: 'Gemini (Google)',
    shortName: 'Gemini',
    description: 'Google multimodal & fast reasoning models',
    accentColor: '#1A73E8',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-helium', 'gemini-4-neon'],
    keyPlaceholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/apikey',
    webUrl: 'https://gemini.google.com/app',
  },
  anthropic: {
    provider: 'anthropic',
    label: 'Claude (Anthropic)',
    shortName: 'Claude',
    description: 'Anthropic coding, writing & analysis models',
    accentColor: '#D97706',
    defaultModel: 'claude-sonnet-5-5',
    models: ['claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-sonnet-4-6'],
    keyPlaceholder: 'sk-ant-...',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    webUrl: 'https://claude.ai',
  },
  perplexity: {
    provider: 'perplexity',
    label: 'Perplexity',
    shortName: 'Perplexity',
    description: 'Live web-grounded AI search & research',
    accentColor: '#007B83',
    defaultModel: 'perplexity/sonar',
    models: ['perplexity/sonar', 'sonar-pro', 'sonar', 'sonar-reasoning-pro'],
    keyPlaceholder: 'pplx-...',
    keyUrl: 'https://www.perplexity.ai/settings/api',
    webUrl: 'https://www.perplexity.ai',
  },
  groq: {
    provider: 'groq',
    label: 'Groq',
    shortName: 'Groq',
    description: 'Ultra-fast LPU inference for open models',
    accentColor: '#F55036',
    defaultModel: 'openai/gpt-oss-120b',
    models: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    baseUrl: 'https://api.groq.com/openai/v1',
    keyPlaceholder: 'gsk_...',
    keyUrl: 'https://console.groq.com/keys',
    webUrl: 'https://console.groq.com/playground',
  },
  deepseek: {
    provider: 'deepseek',
    label: 'DeepSeek',
    shortName: 'DeepSeek',
    description: 'DeepSeek V4 Pro & Flash reasoning models',
    accentColor: '#4D6BFE',
    defaultModel: 'deepseek-flash',
    models: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-v4-flash'],
    baseUrl: 'https://api.deepseek.com',
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    webUrl: 'https://chat.deepseek.com',
  },
  xai: {
    provider: 'xai',
    label: 'Grok (xAI)',
    shortName: 'Grok',
    description: 'xAI Grok conversational & reasoning models',
    accentColor: '#444746',
    defaultModel: 'grok-4.7',
    models: ['grok-4.7', 'grok-4.6', 'grok-4-0709'],
    baseUrl: 'https://api.x.ai/v1',
    keyPlaceholder: 'xai-...',
    keyUrl: 'https://console.x.ai',
    webUrl: 'https://grok.com',
  },
  mistral: {
    provider: 'mistral',
    label: 'Mistral (Le Chat)',
    shortName: 'Mistral',
    description: 'Mistral AI European frontier & open models',
    accentColor: '#FA520F',
    defaultModel: 'mistral-large-latest',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest'],
    baseUrl: 'https://api.mistral.ai/v1',
    keyPlaceholder: 'Mistral API key...',
    keyUrl: 'https://console.mistral.ai/api-keys',
    webUrl: 'https://chat.mistral.ai',
  },
  openrouter: {
    provider: 'openrouter',
    label: 'OpenRouter',
    shortName: 'OpenRouter',
    description: 'Single API key for 100+ free & paid models',
    accentColor: '#6366F1',
    defaultModel: 'meta-llama/llama-4-scout:free',
    models: [
      'meta-llama/llama-4-scout:free',
      'deepseek/deepseek-r1:free',
      'google/gemma-3-27b-it:free',
      'openai/gpt-6.2-sol',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPlaceholder: 'sk-or-...',
    keyUrl: 'https://openrouter.ai/keys',
    webUrl: 'https://openrouter.ai/chat',
  },
  custom: {
    provider: 'custom',
    label: 'Custom OpenAI-Compatible',
    shortName: 'Custom AI',
    description: 'Any HTTPS OpenAI-compatible API endpoint',
    accentColor: '#9334E6',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile'],
    keyPlaceholder: 'API key...',
  },
};

const PROVIDER_ORDER: ProviderType[] = [
  'openai',
  'gemini',
  'anthropic',
  'perplexity',
  'groq',
  'deepseek',
  'xai',
  'mistral',
  'openrouter',
  'custom',
];

const API_KEYS_STORAGE_KEY = 'multi_ai_studio_api_keys_v1';
const THEME_STORAGE_KEY = 'multi_ai_studio_theme_v1';
const LOCAL_SESSIONS_STORAGE_KEY = 'multi_ai_studio_local_sessions_v1';

function createInitialPanes(): AIPane[] {
  return [
    {
      id: 'pane-openai',
      name: 'ChatGPT',
      provider: 'openai',
      model: PROVIDER_PRESETS.openai.defaultModel,
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-gemini',
      name: 'Gemini',
      provider: 'gemini',
      model: PROVIDER_PRESETS.gemini.defaultModel,
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-anthropic',
      name: 'Claude',
      provider: 'anthropic',
      model: PROVIDER_PRESETS.anthropic.defaultModel,
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-perplexity',
      name: 'Perplexity',
      provider: 'perplexity',
      model: PROVIDER_PRESETS.perplexity.defaultModel,
      enabled: true,
      loading: false,
      messages: [],
    },
  ];
}

function generateDemoReply(pane: AIPane, prompt: string, turnCount: number): string {
  const lower = prompt.toLowerCase();
  const topic = prompt.trim().slice(0, 90);
  if (pane.provider === 'openai') {
    return `**[Demo · ${pane.model}]** Direct structured breakdown for *"${topic}"*:\n\n1. **Core Answer:** Approach this step-by-step with clear constraints and measurable outputs.\n2. **Key Tradeoff:** Balance speed against depth depending on your target audience.\n3. **Next Step:** Add your OpenAI API key in **API Keys** to switch this pane to live \`${pane.model}\` responses. *(Turn ${turnCount}, isolated context)*`;
  }
  if (pane.provider === 'gemini') {
    return `**[Demo · ${pane.model}]** Multi-angle synthesis on *"${topic}"*:\n\n- **Context:** Evaluated independently without seeing other models' replies.\n- **Recommendation:** ${lower.includes('code') ? 'Start with a minimal typed interface and verify edge cases early.' : 'Break the problem into 3 concrete milestones and validate assumptions first.'}\n\nConfigure your Gemini API key in **API Keys** for live responses.`;
  }
  if (pane.provider === 'anthropic') {
    return `**[Demo · ${pane.model}]** Thoughtful analysis of *"${topic}"*:\n\nLet's examine the underlying assumptions first:\n- **Clarity:** Define exact success criteria before committing to an implementation.\n- **Risk Mitigation:** Keep each component decoupled so changes stay localized.\n\nEnter your Anthropic API key in **API Keys** to run live \`${pane.model}\` completions.`;
  }
  if (pane.provider === 'perplexity') {
    return `**[Demo · ${pane.model}]** Research-oriented summary for *"${topic}"*:\n\n- **Key Finding:** Current best practices emphasize fast iteration and verifiable sources.\n- **Comparison:** Different approaches vary primarily on latency, cost, and citation accuracy.\n\n**Sources:**\n[1] Add your Perplexity API key in **API Keys** to enable live web-grounded citations.`;
  }
  return `**[Demo · ${pane.model}]** Independent response to *"${topic}"* from **${pane.name}**. Add your API key for **${PROVIDER_PRESETS[pane.provider].label}** in **API Keys** to switch this chat to Live mode.`;
}

function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function NeuralLogo({ size = 28, active = false }: { size?: number; active?: boolean }) {
  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      {active && (
        <span
          className="animate-neural-spin pointer-events-none absolute -inset-[3px] rounded-full border-2 border-transparent border-t-[#38BDF8] border-r-[#0B57D0]"
          aria-hidden="true"
        />
      )}
      <img
        src="/app-logo.png"
        alt="Multi-AI"
        width={size}
        height={size}
        className={`h-full w-full rounded-full object-cover shadow-xs transition-transform duration-300 ${
          active ? 'scale-95' : 'scale-100'
        }`}
      />
    </div>
  );
}

function LaunchSplash({ visible }: { visible: boolean }) {
  const [rendered, setRendered] = useState(true);
  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => setRendered(false), 450);
      return () => clearTimeout(t);
    }
  }, [visible]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#060A10] transition-opacity duration-400 ${
        visible ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      aria-label="Loading Multi-AI"
    >
      <div className="relative flex h-44 w-44 items-center justify-center">
        {/* Expanding glowing energy ripples */}
        <span className="animate-neural-ripple absolute h-32 w-32 rounded-full border border-[#38BDF8]/40" />
        <span className="animate-neural-ripple-delay absolute h-32 w-32 rounded-full border border-[#1A73E8]/35" />

        {/* Dual orbital rings (GPU-only border, no mask-image) */}
        <span className="animate-neural-spin-slow absolute h-36 w-36 rounded-full border border-dashed border-[#7DD3FC]/30" />
        <span className="animate-neural-spin absolute h-32 w-32 rounded-full border-2 border-transparent border-r-[#1A73E8]/90 border-t-[#38BDF8]" />

        {/* Core neural-network emblem */}
        <img
          src="/app-logo.png"
          alt="Multi-AI Logo"
          className="animate-neural-breathe relative z-10 h-24 w-24 rounded-full object-cover shadow-[0_0_40px_rgba(56,189,248,0.35)]"
        />
      </div>

      <h1 className="font-display mt-6 text-2xl font-semibold tracking-tight text-[#E3F2FD]">
        Multi-AI
      </h1>
      <p className="mt-1.5 text-xs font-medium tracking-wide text-[#7DD3FC]/90">
        Connecting parallel AI workspaces
      </p>

      {/* Indeterminate shimmer bar */}
      <div className="mt-5 h-1 w-40 overflow-hidden rounded-full bg-white/10">
        <div className="animate-neural-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent" />
      </div>
    </div>
  );
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [panes, setPanes] = useState<AIPane[]>(createInitialPanes);
  const [promptInput, setPromptInput] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [showSystemPrompt, setShowSystemPrompt] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [columnsMode, setColumnsMode] = useState<'auto' | 2 | 3 | 4>('auto');

  const [apiKeys, setApiKeys] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(API_KEYS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [serverProviders, setServerProviders] = useState<Record<string, boolean>>({});
  const [liveModels, setLiveModels] = useState<Record<string, string[]>>({});
  const [fetchingModelsFor, setFetchingModelsFor] = useState<string | null>(null);

  const isNative = useMemo(() => isNativePlatform(), []);
  const [showKeysModal, setShowKeysModal] = useState(false);
  const [showAddPaneModal, setShowAddPaneModal] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [newPaneName, setNewPaneName] = useState('');
  const [newPaneProvider, setNewPaneProvider] = useState<ProviderType>('custom');
  const [newPaneModel, setNewPaneModel] = useState(PROVIDER_PRESETS.custom.defaultModel);
  const [newPaneBaseUrl, setNewPaneBaseUrl] = useState('');

  const [user, setUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<LocalAuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [showChatGPTModal, setShowChatGPTModal] = useState(false);
  const [chatgptBusy, setChatgptBusy] = useState(false);
  const [loadingChatgptModels, setLoadingChatgptModels] = useState(false);
  const [chatgptModels, setChatgptModels] = useState<ChatGPTModelOption[]>([]);
  const [chatgptConn, setChatgptConn] = useState<ChatGPTConnectionInfo>({
    status: 'not_connected',
    hasPlanUsage: false,
    mode: 'oss_dynamic',
    canStartOfficialOAuth: false,
    configurationIssue: null,
    redirectUri: '',
    approvalRequired: false,
    email: null,
    name: null,
    expiresAt: null,
    scopes: [],
    lastError: null,
  });
  const [authLoading, setAuthLoading] = useState(true);
  const [authFallbackUrl, setAuthFallbackUrl] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [homeSearch, setHomeSearch] = useState('');

  const paneEndRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const abortControllersRef = useRef<Record<string, AbortController>>({});

  useEffect(() => {
    const t = setTimeout(() => setShowSplash(false), 750);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    fetchServerProviders().then(setServerProviders);
  }, []);

  // Load local backend account + official ChatGPT OAuth status & handle callback params
  useEffect(() => {
    if (isNative) return;
    let mounted = true;
    const init = async () => {
      const [acct, status] = await Promise.all([
        fetchCurrentAccount(),
        fetchChatGPTStatus(),
      ]);
      if (!mounted) return;
      setLocalUser(acct);
      setChatgptConn(status);
      if (acct) {
        fetchServerSessions().then((list) => {
          if (mounted) setSessions(list);
        }).catch(() => {});
      }

      const params = new URLSearchParams(window.location.search);
      const oauthResult = params.get('chatgpt_oauth');
      const oauthMsg = params.get('chatgpt_msg');
      if (oauthResult) {
        if (oauthResult === 'connected') {
          setToast(oauthMsg || 'ChatGPT account connected!');
        } else if (oauthResult === 'authorization_required') {
          setToast(oauthMsg || 'ChatGPT plan usage approval required.');
        } else {
          setToast(oauthMsg || 'ChatGPT connection failed.');
        }
        setShowChatGPTModal(true);
        params.delete('chatgpt_oauth');
        params.delete('chatgpt_msg');
        const nextQuery = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`
        );
      }
    };
    void init();
    return () => {
      mounted = false;
    };
  }, [isNative]);

  // Escape key closes inline API Keys and AI Directory modals
  useEffect(() => {
    if (!showKeysModal && !showAddPaneModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowKeysModal(false);
        setShowAddPaneModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showKeysModal, showAddPaneModal]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  useEffect(() => {
    if (!isNative) {
      normalizeLocalhostIfNeeded();
    }
  }, [isNative]);

  useEffect(() => {
    try {
      localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(apiKeys));
    } catch {
      // Ignore
    }
  }, [apiKeys]);

  useEffect(() => {
    if (isNative) {
      setAuthLoading(false);
      try {
        const raw = localStorage.getItem(LOCAL_SESSIONS_STORAGE_KEY);
        if (raw) {
          setSessions(JSON.parse(raw));
        }
      } catch {
        setSessions([]);
      }
      return;
    }

    let unsubSessions: Unsubscribe | null = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
      unsubSessions?.();
      unsubSessions = null;
      if (!u) {
        setSessions([]);
        return;
      }
      const q = query(
        collection(db, 'sessions'),
        where('ownerId', '==', u.uid),
        orderBy('updatedAt', 'desc')
      );
      unsubSessions = onSnapshot(
        q,
        (snap) => {
          const list: ChatSession[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatSession, 'id'>),
          }));
          setSessions(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, 'sessions');
        }
      );
    });
    return () => {
      unsubAuth();
      unsubSessions?.();
    };
  }, [isNative]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const activePanes = useMemo(() => panes.filter((p) => p.enabled), [panes]);
  const anyLoading = useMemo(() => panes.some((p) => p.loading), [panes]);

  const gridClass = useMemo(() => {
    if (columnsMode === 2) return 'grid-cols-1 md:grid-cols-2';
    if (columnsMode === 3) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
    if (columnsMode === 4) return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';
    const count = panes.length;
    if (count <= 1) return 'grid-cols-1';
    if (count === 2) return 'grid-cols-1 md:grid-cols-2';
    if (count === 3) return 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3';
    return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';
  }, [columnsMode, panes.length]);

  const isChatGPTConnected =
    !isNative && chatgptConn.status === 'connected' && chatgptConn.hasPlanUsage;

  const getKeyForPane = (pane: AIPane): string => {
    return (apiKeys[pane.id] || apiKeys[pane.provider] || '').trim();
  };

  const hasLiveAccess = (pane: AIPane): boolean => {
    if (pane.provider === 'openai' && isChatGPTConnected) return true;
    return Boolean(getKeyForPane(pane) || serverProviders[pane.provider]);
  };

  const getModelsForPane = (pane: AIPane): string[] => {
    const preset = PROVIDER_PRESETS[pane.provider];
    const discovered = liveModels[pane.provider] || [];
    const oauthModels =
      pane.provider === 'openai' && isChatGPTConnected
        ? chatgptModels.map((m) => m.slug)
        : [];
    const merged = Array.from(
      new Set([...oauthModels, ...discovered, ...preset.models, pane.model])
    );
    return merged.filter(Boolean);
  };

  const refreshChatGPTState = async () => {
    if (isNative) return;
    const status = await fetchChatGPTStatus();
    setChatgptConn(status);
  };

  const handleLoadChatGPTModels = async () => {
    setLoadingChatgptModels(true);
    try {
      const list = await fetchChatGPTModels();
      setChatgptModels(list);
      if (list.length > 0) {
        setToast(`Loaded ${list.length} ChatGPT account model(s)`);
      } else {
        setToast('No displayable models returned for this account.');
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to load ChatGPT models.');
    } finally {
      setLoadingChatgptModels(false);
    }
  };

  const handleConnectChatGPT = async () => {
    if (!localUser) {
      setShowChatGPTModal(false);
      setAuthModalMode('login');
      setAuthModalOpen(true);
      setToast('Sign in to your Multi-AI account first to link ChatGPT.');
      return;
    }
    setChatgptBusy(true);
    try {
      const res = await beginChatGPTOAuth();
      setChatgptConn((prev) => ({ ...prev, status: 'connecting', lastError: null }));
      window.location.href = res.authorizationUrl;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start ChatGPT OAuth.';
      setChatgptConn((prev) => ({
        ...prev,
        status: 'connection_failed',
        lastError: msg,
      }));
      setToast(msg);
      setChatgptBusy(false);
    }
  };

  const handleDisconnectChatGPT = async () => {
    setChatgptBusy(true);
    try {
      await disconnectChatGPT();
      setChatgptModels([]);
      const status = await fetchChatGPTStatus();
      setChatgptConn(status);
      setToast('ChatGPT account disconnected.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to disconnect ChatGPT.');
    } finally {
      setChatgptBusy(false);
    }
  };

  const handleSelectChatGPTModel = (slug: string) => {
    setPanes((prev) =>
      prev.map((p) => (p.provider === 'openai' ? { ...p, model: slug } : p))
    );
  };

  const handleUseChatGPTAsActiveBrain = () => {
    setPanes((prev) => {
      const hasOpenAI = prev.some((p) => p.provider === 'openai');
      if (hasOpenAI) {
        return prev.map((p) => (p.provider === 'openai' ? { ...p, enabled: true } : p));
      }
      return [
        {
          id: uid('pane-openai'),
          name: 'ChatGPT',
          provider: 'openai',
          model: chatgptModels[0]?.slug || PROVIDER_PRESETS.openai.defaultModel,
          enabled: true,
          loading: false,
          messages: [],
        },
        ...prev,
      ];
    });
    setDemoMode(false);
    setToast('ChatGPT is now active with your connected account.');
  };

  const handleRefreshModels = async (provider: ProviderType, baseUrl?: string) => {
    const key = (apiKeys[provider] || '').trim();
    if (!key && !serverProviders[provider]) {
      setToast(`Add your ${PROVIDER_PRESETS[provider].shortName} API key first.`);
      return;
    }
    setFetchingModelsFor(provider);
    try {
      const models = await fetchProviderModels(provider, key, baseUrl);
      if (models.length > 0) {
        setLiveModels((prev) => ({ ...prev, [provider]: models }));
        setToast(`Loaded ${models.length} live ${PROVIDER_PRESETS[provider].shortName} models`);
      } else {
        setToast(`No models returned for ${PROVIDER_PRESETS[provider].shortName}`);
      }
    } finally {
      setFetchingModelsFor(null);
    }
  };

  const scrollPaneToBottom = (paneId: string) => {
    setTimeout(() => {
      paneEndRefs.current[paneId]?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 50);
  };

  const handleSignIn = async (): Promise<User | null> => {
    const standalone = normalizeLocalhostIfNeeded();
    if (window.self !== window.top) {
      setAuthFallbackUrl(standalone);
      setToast('Embedded preview detected — use "Open in Browser to Sign In".');
      return null;
    }
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      setAuthFallbackUrl(null);
      return result.user;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setAuthFallbackUrl(standalone);
        setToast('Popup sign-in unavailable — open in a browser tab to sign in.');
      } else {
        setToast(err instanceof Error ? err.message : 'Sign-in failed');
      }
      return null;
    }
  };

  const handleLocalAuthSuccess = async (acct: LocalAuthUser) => {
    setLocalUser(acct);
    setToast(`Welcome, ${acct.name}!`);
    const [status, savedList] = await Promise.all([
      fetchChatGPTStatus(),
      fetchServerSessions().catch(() => [] as ChatSession[]),
    ]);
    setChatgptConn(status);
    setSessions(savedList);
  };

  const handleSignOut = async () => {
    if (localUser) {
      await logoutAccount();
      setLocalUser(null);
      setChatgptModels([]);
      setChatgptConn((prev) => ({
        ...prev,
        status: 'not_connected',
        hasPlanUsage: false,
        email: null,
        name: null,
        requiresAppAccount: true,
      }));
      setSessions([]);
    }
    if (user) {
      await signOut(auth).catch(() => {});
    }
    setActiveSessionId(null);
    setToast('Signed out');
  };

  const runSinglePane = async (pane: AIPane, historyForApi: ChatMessage[]) => {
    const apiKey = getKeyForPane(pane);
    const useChatGPTOAuth = pane.provider === 'openai' && isChatGPTConnected && !demoMode;
    const shouldDemo = demoMode || (!useChatGPTOAuth && !hasLiveAccess(pane));
    const controller = new AbortController();
    abortControllersRef.current[pane.id] = controller;

    if (shouldDemo) {
      try {
        const delay = 450 + Math.floor(Math.random() * 650);
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, delay);
          controller.signal.addEventListener(
            'abort',
            () => {
              clearTimeout(timer);
              const err = new Error('Request cancelled.');
              err.name = 'AbortError';
              reject(err);
            },
            { once: true }
          );
        });
        const safeHistory = Array.isArray(historyForApi) ? historyForApi : [];
        const lastUserMsg = safeHistory[safeHistory.length - 1]?.content || '';
        const turnCount = safeHistory.filter((m) => m.role === 'user').length || 1;
        const replyText = generateDemoReply(pane, lastUserMsg, turnCount);
        const replyMsg: ChatMessage = {
          id: uid('msg'),
          role: 'assistant',
          content: replyText,
          timestamp: Date.now(),
          latencyMs: delay,
          isDemo: true,
        };
        setPanes((prev) =>
          prev.map((p) =>
            p.id === pane.id
              ? { ...p, loading: false, messages: [...p.messages, replyMsg] }
              : p
          )
        );
      } catch (err) {
        const isAborted = err instanceof Error && err.name === 'AbortError';
        if (!isAborted) {
          setPanes((prev) =>
            prev.map((p) =>
              p.id === pane.id
                ? {
                    ...p,
                    loading: false,
                    messages: [
                      ...p.messages,
                      {
                        id: uid('msg'),
                        role: 'assistant',
                        content: '',
                        timestamp: Date.now(),
                        error: err instanceof Error ? err.message : 'Demo generation failed',
                      },
                    ],
                  }
                : p
            )
          );
        }
      } finally {
        delete abortControllersRef.current[pane.id];
      }
      scrollPaneToBottom(pane.id);
      return;
    }

    // Official ChatGPT Plan OAuth streaming route (POST /api/chatgpt/chat -> Responses API)
    if (useChatGPTOAuth) {
      const streamMsgId = uid('msg');
      let inserted = false;
      try {
        const data = await streamChatGPTChat({
          model: pane.model,
          systemPrompt: systemPrompt.trim() || undefined,
          signal: controller.signal,
          messages: historyForApi.map((m) => ({
            role: m.role,
            content: m.content,
          })),
          onDelta: (accumulated) => {
            setPanes((prev) =>
              prev.map((p) => {
                if (p.id !== pane.id) return p;
                if (!inserted) {
                  inserted = true;
                  return {
                    ...p,
                    messages: [
                      ...p.messages,
                      {
                        id: streamMsgId,
                        role: 'assistant',
                        content: accumulated,
                        timestamp: Date.now(),
                        isDemo: false,
                      },
                    ],
                  };
                }
                return {
                  ...p,
                  messages: p.messages.map((m) =>
                    m.id === streamMsgId ? { ...m, content: accumulated } : m
                  ),
                };
              })
            );
          },
        });

        setPanes((prev) =>
          prev.map((p) => {
            if (p.id !== pane.id) return p;
            if (!inserted) {
              return {
                ...p,
                loading: false,
                messages: [
                  ...p.messages,
                  {
                    id: streamMsgId,
                    role: 'assistant',
                    content: data.reply,
                    timestamp: Date.now(),
                    latencyMs: data.latencyMs,
                    isDemo: false,
                  },
                ],
              };
            }
            return {
              ...p,
              loading: false,
              messages: p.messages.map((m) =>
                m.id === streamMsgId
                  ? { ...m, content: data.reply, latencyMs: data.latencyMs }
                  : m
              ),
            };
          })
        );
      } catch (err) {
        const isAborted = err instanceof Error && err.name === 'AbortError';
        const message = isAborted
          ? 'Request cancelled.'
          : err instanceof Error
          ? err.message
          : 'ChatGPT request failed';
        setPanes((prev) =>
          prev.map((p) =>
            p.id === pane.id
              ? {
                  ...p,
                  loading: false,
                  messages: [
                    ...p.messages,
                    {
                      id: uid('msg'),
                      role: 'assistant',
                      content: '',
                      timestamp: Date.now(),
                      error: message,
                    },
                  ],
                }
              : p
          )
        );
        void refreshChatGPTState();
      } finally {
        delete abortControllersRef.current[pane.id];
      }
      scrollPaneToBottom(pane.id);
      return;
    }

    try {
      const data = await sendAICommand({
        provider: pane.provider,
        model: pane.model,
        apiKey,
        baseUrl: pane.baseUrl || PROVIDER_PRESETS[pane.provider].baseUrl,
        systemPrompt: systemPrompt.trim() || undefined,
        signal: controller.signal,
        messages: historyForApi.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      });

      const replyMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: data.reply,
        timestamp: Date.now(),
        latencyMs: data.latencyMs,
        isDemo: false,
      };
      setPanes((prev) =>
        prev.map((p) =>
          p.id === pane.id
            ? { ...p, loading: false, messages: [...p.messages, replyMsg] }
            : p
        )
      );
    } catch (err) {
      const isAborted = err instanceof Error && err.name === 'AbortError';
      const errMsg: ChatMessage = {
        id: uid('msg'),
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        error: isAborted
          ? 'Request cancelled.'
          : err instanceof Error
          ? err.message
          : 'Failed to get response',
      };
      setPanes((prev) =>
        prev.map((p) =>
          p.id === pane.id
            ? { ...p, loading: false, messages: [...p.messages, errMsg] }
            : p
        )
      );
    } finally {
      delete abortControllersRef.current[pane.id];
    }
    scrollPaneToBottom(pane.id);
  };

  const handleStopAll = () => {
    Object.values(abortControllersRef.current).forEach((c) => c.abort());
    abortControllersRef.current = {};
    setPanes((prev) => prev.map((p) => (p.loading ? { ...p, loading: false } : p)));
    setToast('Stopped active requests');
  };

  const handleRetryPane = async (pane: AIPane) => {
    if (pane.loading) return;
    const cleanHistory = pane.messages.filter((m) => !m.error && m.content.trim().length > 0);
    if (cleanHistory.length === 0) return;

    setPanes((prev) =>
      prev.map((p) =>
        p.id === pane.id ? { ...p, loading: true, messages: cleanHistory } : p
      )
    );
    await runSinglePane(pane, cleanHistory);
  };

  const handleExportMarkdown = () => {
    const hasMessages = panes.some((p) => p.messages.length > 0);
    if (!hasMessages) {
      setToast('Nothing to export yet.');
      return;
    }
    const lines: string[] = [
      `# Multi-AI Parallel Comparison`,
      `Exported: ${new Date().toISOString()}`,
      '',
    ];
    for (const p of panes) {
      lines.push(`## ${p.name} (${p.model})`);
      lines.push('');
      for (const m of p.messages) {
        if (m.error) continue;
        lines.push(m.role === 'user' ? `**You:** ${m.content}` : `**${p.name}:**\n\n${m.content}`);
        lines.push('');
      }
      lines.push('---');
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `multi-ai-comparison-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Exported Markdown report');
  };

  const handleSendCommand = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed || anyLoading) return;
    if (activePanes.length === 0) {
      setToast('Enable at least one AI chat to send a command.');
      return;
    }

    setPromptInput('');

    const targetPanes = panes.filter((p) => p.enabled);
    const userMsgMap: Record<string, ChatMessage> = {};
    const nextHistories: Record<string, ChatMessage[]> = {};

    for (const p of targetPanes) {
      const userMsg: ChatMessage = {
        id: uid('usr'),
        role: 'user',
        content: trimmed,
        timestamp: Date.now(),
      };
      const cleanPrior = p.messages.filter((m) => !m.error && m.content.trim().length > 0);
      userMsgMap[p.id] = userMsg;
      nextHistories[p.id] = [...cleanPrior, userMsg];
    }

    setPanes((prev) =>
      prev.map((p) => {
        const userMsg = userMsgMap[p.id];
        if (!userMsg) return p;
        return {
          ...p,
          loading: true,
          messages: [...p.messages, userMsg],
        };
      })
    );

    targetPanes.forEach((p) => scrollPaneToBottom(p.id));

    await Promise.allSettled(
      targetPanes.map((pane) => runSinglePane(pane, nextHistories[pane.id]))
    );
  };

  const handleSaveSession = async () => {
    const hasMessages = panes.some((p) => p.messages.length > 0);
    if (!hasMessages) {
      setToast('Send at least one prompt before saving.');
      return;
    }

    const firstUserPrompt =
      panes.flatMap((p) => p.messages).find((m) => m.role === 'user')?.content ||
      'Parallel AI Session';
    const title = firstUserPrompt.slice(0, 100);
    const now = Date.now();
    const paneSnapshots = panes.map((p) => ({
      id: p.id,
      name: p.name,
      provider: p.provider,
      model: p.model,
      ...(p.baseUrl ? { baseUrl: p.baseUrl } : {}),
      messages: p.messages
        .filter((m) => !m.error && m.content)
        .map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content.slice(0, 49000),
          timestamp: m.timestamp,
          ...(typeof m.latencyMs === 'number' ? { latencyMs: m.latencyMs } : {}),
          ...(typeof m.isDemo === 'boolean' ? { isDemo: m.isDemo } : {}),
        })),
    }));

    if (isNative) {
      setSavingSession(true);
      try {
        let updatedList: ChatSession[];
        if (activeSessionId) {
          updatedList = sessions.map((s) =>
            s.id === activeSessionId
              ? { ...s, title, updatedAt: now, panes: paneSnapshots }
              : s
          );
          setToast('Session updated on device');
        } else {
          const newSession: ChatSession = {
            id: uid('local'),
            ownerId: 'device',
            title,
            createdAt: now,
            updatedAt: now,
            panes: paneSnapshots,
          };
          updatedList = [newSession, ...sessions];
          setActiveSessionId(newSession.id);
          setToast('Session saved on device');
        }
        setSessions(updatedList);
        localStorage.setItem(LOCAL_SESSIONS_STORAGE_KEY, JSON.stringify(updatedList));
      } finally {
        setSavingSession(false);
      }
      return;
    }

    // Local backend account: isolated encrypted server storage
    if (localUser) {
      setSavingSession(true);
      try {
        const saved = await saveServerSession({
          id: activeSessionId,
          title,
          panes: paneSnapshots,
        });
        setActiveSessionId(saved.id);
        setSessions((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
        setToast(activeSessionId ? 'Session updated' : 'Session saved');
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to save session.');
      } finally {
        setSavingSession(false);
      }
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      setToast('Sign in or create an account to save your chats.');
      return;
    }

    setSavingSession(true);
    try {
      if (activeSessionId) {
        const ref = doc(db, 'sessions', activeSessionId);
        await updateDoc(ref, {
          title,
          updatedAt: now,
          panes: paneSnapshots,
        });
        setToast('Session updated');
      } else {
        const ref = await addDoc(collection(db, 'sessions'), {
          ownerId: currentUser.uid,
          title,
          createdAt: now,
          updatedAt: now,
          panes: paneSnapshots,
        });
        if (ref) setActiveSessionId(ref.id);
        setToast('Session saved');
      }
    } catch (err) {
      try {
        handleFirestoreError(err, activeSessionId ? OperationType.UPDATE : OperationType.CREATE, 'sessions');
      } catch {
        setToast('Could not save session to cloud storage.');
      }
    } finally {
      setSavingSession(false);
    }
  };

  const handleLoadSession = (session: ChatSession) => {
    setActiveSessionId(session.id);
    setPanes(
      session.panes.map((sp) => ({
        id: sp.id,
        name: sp.name,
        provider: sp.provider,
        model: sp.model,
        baseUrl: sp.baseUrl,
        enabled: true,
        loading: false,
        messages: sp.messages.map((m) => ({ ...m })),
      }))
    );
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isNative) {
      const updated = sessions.filter((s) => s.id !== sessionId);
      setSessions(updated);
      localStorage.setItem(LOCAL_SESSIONS_STORAGE_KEY, JSON.stringify(updated));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
      }
      setToast('Session deleted');
      return;
    }

    try {
      await deleteDoc(doc(db, 'sessions', sessionId));
      if (activeSessionId === sessionId) {
        setActiveSessionId(null);
      }
      setToast('Session deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sessions/${sessionId}`);
    }
  };

  const handleNewSession = () => {
    setActiveSessionId(null);
    setPanes((prev) => prev.map((p) => ({ ...p, loading: false, messages: [] })));
  };

  const handleAddPresetPane = (provider: ProviderType) => {
    const preset = PROVIDER_PRESETS[provider];
    const pane: AIPane = {
      id: uid(`pane-${provider}`),
      name: preset.shortName,
      provider,
      model: preset.defaultModel,
      baseUrl: preset.baseUrl,
      enabled: true,
      loading: false,
      messages: [],
    };
    setPanes((prev) => [...prev, pane]);
    setToast(`Added ${pane.name} (${panes.length + 1} parallel chats)`);
  };

  const handleAddCustomPane = (e: React.FormEvent) => {
    e.preventDefault();
    const preset = PROVIDER_PRESETS[newPaneProvider];
    const pane: AIPane = {
      id: uid('pane'),
      name: newPaneName.trim() || preset.shortName,
      provider: newPaneProvider,
      model: newPaneModel.trim() || preset.defaultModel,
      baseUrl:
        newPaneProvider === 'custom'
          ? newPaneBaseUrl.trim()
          : preset.baseUrl,
      enabled: true,
      loading: false,
      messages: [],
    };
    setPanes((prev) => [...prev, pane]);
    setShowAddPaneModal(false);
    setNewPaneName('');
    setNewPaneBaseUrl('');
    setToast(`Added ${pane.name} (${panes.length + 1} parallel chats)`);
  };

  const handleRemovePane = (id: string) => {
    if (panes.length <= 1) {
      setToast('Keep at least 1 AI chat.');
      return;
    }
    setPanes((prev) => prev.filter((p) => p.id !== id));
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const filteredDirectoryProviders = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return PROVIDER_ORDER.filter((p) => p !== 'custom').filter((prov) => {
      if (!q) return true;
      const preset = PROVIDER_PRESETS[prov];
      return (
        preset.label.toLowerCase().includes(q) ||
        preset.shortName.toLowerCase().includes(q) ||
        preset.description.toLowerCase().includes(q) ||
        preset.models.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [directorySearch]);

  const customPanes = useMemo(() => panes.filter((p) => p.provider === 'custom'), [panes]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F0F4F9] text-[#1F1F1F] transition-colors dark:bg-[#131314] dark:text-[#E3E3E3]">
      <LaunchSplash visible={showSplash} />

      {/* Mobile Overlay Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Material 3 Navigation Drawer (Overlay on mobile, static rail on lg+) */}
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 flex w-[276px] max-w-[85vw] shrink-0 flex-col bg-[#F0F4F9] px-3 py-3 shadow-2xl dark:bg-[#1E1F20] lg:static lg:z-auto lg:w-[268px] lg:shadow-none">
          {/* Drawer Header */}
          <div className="mb-4 flex items-center justify-between px-2 pt-0.5">
            <div className="flex items-center gap-2.5">
              <NeuralLogo size={28} active={anyLoading} />
              <span className="font-display text-[19px] font-medium tracking-tight text-[#1F1F1F] dark:text-[#E3E3E3]">
                Multi-AI
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08] lg:hidden"
              title="Close navigation"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Material 3 Extended FAB: New Chat */}
          <button
            type="button"
            onClick={handleNewSession}
            className="mb-4 inline-flex h-11 w-fit items-center gap-2.5 rounded-2xl bg-[#D3E3FD] px-5 text-sm font-medium text-[#041E49] shadow-sm transition hover:bg-[#C2D7FA] hover:shadow dark:bg-[#004A77] dark:text-[#C2E7FF] dark:hover:bg-[#005B91]"
          >
            <Plus className="h-4 w-4" />
            New parallel chat
          </button>

          {/* ChatGPT Brain Connection Quick Card */}
          {!isNative && (
            <button
              type="button"
              data-oai-siwc-button
              onClick={() => {
                setShowChatGPTModal(true);
                if (window.innerWidth < 1024) setSidebarOpen(false);
              }}
              className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-[#10A37F]/30 bg-white px-3.5 py-2.5 text-left text-xs transition hover:border-[#10A37F] dark:bg-[#282A2C]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#10A37F]/15 text-[#10A37F]">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {isChatGPTConnected ? 'ChatGPT Connected' : 'Connect ChatGPT'}
                  </div>
                  <div className="truncate text-[10px] text-[#444746] dark:text-[#C4C7C5]">
                    {isChatGPTConnected
                      ? chatgptConn.email || 'Plan usage active'
                      : 'Official OAuth · No API key'}
                  </div>
                </div>
              </div>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  isChatGPTConnected
                    ? 'bg-[#10A37F]'
                    : chatgptConn.status === 'connection_failed'
                    ? 'bg-[#B3261E]'
                    : chatgptConn.status === 'authorization_required' || chatgptConn.status === 'expired'
                    ? 'bg-[#B06000]'
                    : 'bg-[#C4C7C5]'
                }`}
              />
            </button>
          )}

          {/* Saved Sessions Section */}
          <div className="flex-1 overflow-y-auto pr-1">
            <div className="mb-2 flex items-center gap-2 px-3 text-xs font-medium text-[#444746] dark:text-[#C4C7C5]">
              <History className="h-3.5 w-3.5" />
              Recent
            </div>

            {!isNative && !user && !localUser ? (
              <div className="rounded-3xl bg-white p-4 text-xs text-[#444746] shadow-xs dark:bg-[#282A2C] dark:text-[#C4C7C5]">
                <p className="mb-3 leading-relaxed">
                  Create an account or sign in to isolate saved chats and securely link your ChatGPT account.
                </p>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('login');
                      setAuthModalOpen(true);
                      if (window.innerWidth < 1024) setSidebarOpen(false);
                    }}
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-4 text-xs font-medium text-white transition hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in / Create account
                  </button>
                  {authFallbackUrl ? (
                    <a
                      href={authFallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-full border border-[#C4C7C5] px-4 text-[11px] font-medium text-[#1F1F1F] transition hover:bg-[#F0F4F9] dark:border-[#444746] dark:text-[#E3E3E3]"
                    >
                      Open in Browser for Google
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSignIn}
                      disabled={authLoading}
                      className="inline-flex h-8 w-full items-center justify-center gap-2 rounded-full border border-[#C4C7C5] px-4 text-[11px] font-medium text-[#1F1F1F] transition hover:bg-[#F0F4F9] disabled:opacity-50 dark:border-[#444746] dark:text-[#E3E3E3] dark:hover:bg-[#3C4043]"
                    >
                      Sign in with Google
                    </button>
                  )}
                </div>
              </div>
            ) : sessions.length === 0 ? (
              <p className="px-3 py-2 text-xs text-[#747775] dark:text-[#8E918F]">
                No saved sessions yet. Run a prompt and click Save.
              </p>
            ) : (
              <div className="space-y-0.5">
                {sessions.map((s) => {
                  const isActive = activeSessionId === s.id;
                  return (
                    <div
                      key={s.id}
                      onClick={() => handleLoadSession(s)}
                      className={`group flex cursor-pointer items-center justify-between rounded-full px-3.5 py-2.5 text-[13px] transition ${
                        isActive
                          ? 'bg-[#D3E3FD] font-medium text-[#041E49] dark:bg-[#004A77] dark:text-[#C2E7FF]'
                          : 'text-[#1F1F1F] hover:bg-black/[0.05] dark:text-[#E3E3E3] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        <div className="truncate">{s.title}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSession(s.id, e)}
                        className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.08] hover:text-[#B3261E] group-hover:flex dark:text-[#C4C7C5] dark:hover:bg-white/[0.1] dark:hover:text-[#F2B8B5]"
                        title="Delete session"
                        aria-label={`Delete session ${s.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Account Footer (supports Local Account or Google Account) */}
          {(localUser || user) && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-white/80 px-3 py-2.5 dark:bg-[#282A2C]">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B57D0] text-xs font-medium text-white dark:bg-[#A8C7FA] dark:text-[#062E6F]">
                  {(localUser?.name || user?.displayName || localUser?.email || user?.email || 'U')[0].toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {localUser?.name || user?.displayName || 'Multi-AI User'}
                  </div>
                  <div className="truncate text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                    {localUser?.email || user?.email}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                title="Sign out"
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </aside>
      )}

      {/* Main Content Surface */}
      <div className="flex min-w-0 flex-1 flex-col bg-[#F0F4F9] dark:bg-[#131314]">
        {/* Material 3 Top App Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                title="Open navigation"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            {!sidebarOpen && (
              <div className="mr-1 flex items-center gap-2">
                <NeuralLogo size={26} active={anyLoading} />
                <span className="font-display text-lg font-medium">Multi-AI</span>
              </div>
            )}
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#444746] shadow-2xs dark:bg-[#1E1F20] dark:text-[#C4C7C5]">
              <span
                className={`h-2 w-2 rounded-full ${
                  anyLoading
                    ? 'animate-pulse bg-[#1A73E8] dark:bg-[#7DD3FC]'
                    : 'bg-[#1E8E3E] dark:bg-[#81C995]'
                }`}
              />
              <span>
                {activePanes.length} {activePanes.length === 1 ? 'API' : 'APIs'} ·{' '}
                {activePanes.length} parallel {activePanes.length === 1 ? 'chat' : 'chats'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Material 3 Segmented Button for Columns */}
            <div className="hidden items-center overflow-hidden rounded-full border border-[#C4C7C5]/70 bg-white dark:border-[#444746] dark:bg-[#1E1F20] sm:flex">
              {(
                [
                  { id: 'auto', icon: LayoutGrid, label: 'Auto grid' },
                  { id: 2, icon: Columns2, label: '2 columns' },
                  { id: 3, icon: Columns3, label: '3 columns' },
                  { id: 4, icon: Columns4, label: '4 columns' },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = columnsMode === item.id;
                return (
                  <button
                    key={String(item.id)}
                    onClick={() => setColumnsMode(item.id)}
                    title={item.label}
                    className={`flex h-9 items-center px-3 text-xs transition ${
                      active
                        ? 'bg-[#C2E7FF] text-[#001D35] dark:bg-[#004A77] dark:text-[#C2E7FF]'
                        : 'text-[#444746] hover:bg-black/[0.04] dark:text-[#C4C7C5] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>

            {/* Filter Chip: Demo Mode */}
            <button
              onClick={() => setDemoMode((v) => !v)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                demoMode
                  ? 'border-transparent bg-[#FEF7E0] text-[#B06000] dark:bg-[#412D00] dark:text-[#FDE293]'
                  : 'border-[#C4C7C5]/70 bg-white text-[#444746] hover:bg-[#E8EAED]/60 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#C4C7C5] dark:hover:bg-[#282A2C]'
              }`}
              title="Toggle simulated demo replies when testing without API keys"
            >
              <Zap className="h-3.5 w-3.5" />
              {demoMode ? 'Demo On' : 'Demo'}
            </button>

            {/* Official Sign in with ChatGPT button */}
            {!isNative && (
              <button
                type="button"
                data-oai-siwc-button
                onClick={() => setShowChatGPTModal(true)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition ${
                  isChatGPTConnected
                    ? 'border-[#10A37F]/40 bg-[#E6F4EA] text-[#137333] hover:bg-[#CEEAD6] dark:border-[#81C995]/30 dark:bg-[#0D3B1E] dark:text-[#81C995]'
                    : 'border-[#10A37F]/40 bg-white text-[#10A37F] hover:bg-[#10A37F]/10 dark:bg-[#1E1F20]'
                }`}
                title="Connect your existing ChatGPT account via official OAuth"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{isChatGPTConnected ? 'ChatGPT Live' : 'Connect ChatGPT'}</span>
              </button>
            )}

            {/* Tonal Button: Export */}
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C4C7C5]/70 bg-white px-3.5 text-xs font-medium text-[#1F1F1F] transition hover:bg-[#E8EAED]/60 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:hover:bg-[#282A2C]"
              title="Export comparison as Markdown"
              aria-label="Export comparison as Markdown"
            >
              <Download className="h-3.5 w-3.5 text-[#444746] dark:text-[#C4C7C5]" />
              <span className="hidden sm:inline">Export</span>
            </button>

            {/* Tonal Button: API Keys */}
            <button
              type="button"
              onClick={() => setShowKeysModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C4C7C5]/70 bg-white px-3.5 text-xs font-medium text-[#1F1F1F] transition hover:bg-[#E8EAED]/60 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:hover:bg-[#282A2C]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#0B57D0] dark:text-[#A8C7FA]" />
              API Keys
            </button>

            {/* Filled Tonal Button: Add AI Chat */}
            <button
              type="button"
              onClick={() => setShowAddPaneModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D3E3FD] px-4 text-xs font-medium text-[#041E49] transition hover:bg-[#C2D7FA] dark:bg-[#004A77] dark:text-[#C2E7FF] dark:hover:bg-[#005B91]"
            >
              <Plus className="h-4 w-4" />
              Add AI
            </button>

            {/* Filled Button: Save */}
            <button
              type="button"
              onClick={handleSaveSession}
              disabled={savingSession}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0B57D0] px-4 text-xs font-medium text-white shadow-2xs transition hover:bg-[#0842A0] disabled:opacity-50 dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
            >
              {savingSession ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save
            </button>

            {/* Theme Toggle Icon Button */}
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              title={darkMode ? 'Switch to Light theme' : 'Switch to Dark theme'}
              aria-label={darkMode ? 'Switch to Light theme' : 'Switch to Dark theme'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Homepage AI Provider Quick Search Bar */}
        <div className="px-4 pb-2.5">
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#E1E3E1] bg-white/85 px-3 py-2 shadow-2xs dark:border-[#282A2C] dark:bg-[#1E1F20]/85">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#747775]" />
              <input
                type="search"
                value={homeSearch}
                onChange={(e) => setHomeSearch(e.target.value)}
                placeholder="Search AI brains (ChatGPT, Gemini, Claude, DeepSeek, Groq...)"
                aria-label="Search available AI providers"
                className="w-full rounded-full bg-[#F0F4F9] py-1.5 pl-8 pr-3 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:ring-2 focus:ring-[#0B57D0]/30 dark:bg-[#131314] dark:text-[#E3E3E3] dark:placeholder-[#8E918F]"
              />
            </div>

            {homeSearch.trim() ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {PROVIDER_ORDER.filter((p) => p !== 'custom')
                  .filter((p) => {
                    const q = homeSearch.trim().toLowerCase();
                    const preset = PROVIDER_PRESETS[p];
                    return (
                      preset.label.toLowerCase().includes(q) ||
                      preset.shortName.toLowerCase().includes(q) ||
                      preset.description.toLowerCase().includes(q)
                    );
                  })
                  .slice(0, 5)
                  .map((p) => {
                    const preset = PROVIDER_PRESETS[p];
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          if (p === 'openai' && !isNative && !isChatGPTConnected) {
                            setShowChatGPTModal(true);
                          } else {
                            handleAddPresetPane(p);
                          }
                          setHomeSearch('');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#D3E3FD] px-3 py-1 text-[11px] font-medium text-[#041E49] transition hover:bg-[#C2D7FA] dark:bg-[#004A77] dark:text-[#C2E7FF]"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                        {p === 'openai' && !isNative && !isChatGPTConnected
                          ? 'Connect ChatGPT'
                          : `+ ${preset.shortName}`}
                      </button>
                    );
                  })}
              </div>
            ) : (
              <div className="hidden items-center gap-1.5 text-[11px] text-[#747775] dark:text-[#8E918F] md:flex">
                <span>Featured brain:</span>
                <button
                  type="button"
                  onClick={() => setShowChatGPTModal(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#10A37F]/12 px-2.5 py-0.5 font-medium text-[#10A37F] transition hover:bg-[#10A37F]/20"
                >
                  <ShieldCheck className="h-3 w-3" />
                  {isChatGPTConnected ? 'ChatGPT Connected' : 'Connect ChatGPT'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Parallel Chat Cards Workspace */}
        <main className="flex-1 overflow-y-auto px-4 pb-3">
          <div className={`grid h-full min-h-[420px] gap-3.5 ${gridClass}`}>
            {panes.map((pane) => {
              const preset = PROVIDER_PRESETS[pane.provider];
              const isOAuthBrain = pane.provider === 'openai' && isChatGPTConnected && !demoMode;
              const isDemo = demoMode || (!isOAuthBrain && !hasLiveAccess(pane));
              const badgeLabel = isOAuthBrain
                ? 'ChatGPT Plan'
                : isDemo
                ? 'Demo'
                : 'API Key';
              const modelOptions = getModelsForPane(pane);

              return (
                <section
                  key={pane.id}
                  className={`animate-neural-fade-up flex min-h-[340px] flex-col overflow-hidden rounded-3xl border transition ${
                    pane.enabled
                      ? 'border-[#E1E3E1] bg-white shadow-2xs dark:border-[#282A2C] dark:bg-[#1E1F20]'
                      : 'border-[#E1E3E1]/60 bg-white/50 opacity-55 dark:border-[#282A2C]/60 dark:bg-[#1E1F20]/50'
                  }`}
                >
                  {/* Animated shimmer bar while generating */}
                  <div className="relative h-[2px] w-full overflow-hidden bg-transparent">
                    {pane.loading && (
                      <div className="animate-neural-shimmer absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#38BDF8] to-[#0B57D0]" />
                    )}
                  </div>

                  {/* Card Header (two-row layout: full AI name on row 1, model + status badge on row 2) */}
                  <div className="flex flex-col gap-2 border-b border-[#F0F4F9] px-3 py-2.5 dark:border-[#282A2C]">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={pane.enabled}
                          onChange={(e) =>
                            setPanes((prev) =>
                              prev.map((p) =>
                                p.id === pane.id ? { ...p, enabled: e.target.checked } : p
                              )
                            )
                          }
                          className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[#0B57D0] dark:accent-[#A8C7FA]"
                          title="Include this AI in parallel commands"
                          aria-label={`Include ${pane.name} in parallel commands`}
                        />
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                        <span className="font-display truncate text-[13px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {pane.name}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPanes((prev) =>
                              prev.map((p) =>
                                p.id === pane.id ? { ...p, messages: [] } : p
                              )
                            )
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                          title="Clear this chat"
                          aria-label={`Clear ${pane.name} chat`}
                        >
                          <Eraser className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemovePane(pane.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[#444746] transition hover:bg-[#FCE8E6] hover:text-[#B3261E] dark:text-[#C4C7C5] dark:hover:bg-[#601410] dark:hover:text-[#F2B8B5]"
                          title="Remove AI chat"
                          aria-label={`Remove ${pane.name} chat`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={pane.model}
                        onChange={(e) =>
                          setPanes((prev) =>
                            prev.map((p) =>
                              p.id === pane.id ? { ...p, model: e.target.value } : p
                            )
                          )
                        }
                        aria-label={`${pane.name} model`}
                        className="min-w-0 flex-1 cursor-pointer rounded-full border border-[#E1E3E1] bg-[#F8FAFD] px-2.5 py-1 text-[11px] font-medium text-[#444746] outline-none focus:border-[#0B57D0] dark:border-[#3C4043] dark:bg-[#131314] dark:text-[#C4C7C5] dark:focus:border-[#A8C7FA]"
                      >
                        {modelOptions.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isOAuthBrain
                            ? 'bg-[#E6F4EA] text-[#137333] dark:bg-[#0D3B1E] dark:text-[#81C995]'
                            : isDemo
                            ? 'bg-[#FEF7E0] text-[#B06000] dark:bg-[#412D00] dark:text-[#FDE293]'
                            : 'bg-[#D3E3FD] text-[#041E49] dark:bg-[#004A77] dark:text-[#C2E7FF]'
                        }`}
                      >
                        {badgeLabel}
                      </span>
                    </div>
                  </div>

                  {/* Isolated Chat Feed */}
                  <div className={`flex-1 space-y-4 p-4 text-sm ${pane.messages.length === 0 ? 'overflow-y-hidden' : 'overflow-y-auto'}`}>
                    {pane.messages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center text-center">
                        <div className="relative mb-3">
                          <NeuralLogo size={48} active={pane.loading} />
                          <span
                            className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-[#1E1F20]"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </div>
                        <p className="font-display text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {pane.name}
                        </p>
                        <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                          Isolated thread · {pane.model}. Receives your prompt directly and returns
                          one reply.
                        </p>
                        {preset.webUrl && (
                          <a
                            href={preset.webUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#F0F4F9] px-3 py-1 text-[11px] font-medium text-[#0B57D0] transition hover:bg-[#D3E3FD] dark:bg-[#282A2C] dark:text-[#A8C7FA] dark:hover:bg-[#3C4043]"
                          >
                            Open {pane.name} <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ) : (
                      pane.messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`animate-neural-fade-up flex flex-col ${
                            msg.role === 'user' ? 'items-end' : 'items-start'
                          }`}
                        >
                          {msg.role === 'user' ? (
                            <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-[#E9EEF6] px-4 py-2.5 text-[13px] leading-relaxed text-[#1F1F1F] dark:bg-[#282A2C] dark:text-[#E3E3E3]">
                              {msg.content}
                            </div>
                          ) : msg.error ? (
                            <div className="w-full rounded-2xl bg-[#FCE8E6] p-3.5 text-xs text-[#8C1D18] dark:bg-[#601410] dark:text-[#F9DEDC]">
                              <div className="font-medium">Unable to complete request</div>
                              <div className="mt-1 opacity-90">{msg.error}</div>
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                <button
                                  onClick={() => handleRetryPane(pane)}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[11px] font-medium text-[#8C1D18] hover:bg-white dark:bg-black/30 dark:text-[#F9DEDC]"
                                >
                                  <RefreshCw className="h-3 w-3" /> Retry
                                </button>
                                <button
                                  onClick={() => setShowKeysModal(true)}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 text-[11px] font-medium text-[#8C1D18] hover:bg-white dark:bg-black/20 dark:text-[#F9DEDC]"
                                >
                                  <KeyRound className="h-3 w-3" /> API Keys
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="w-full text-[13px] leading-relaxed text-[#1F1F1F] dark:text-[#E3E3E3]">
                              <div className="markdown-body">
                                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                                  {msg.content}
                                </ReactMarkdown>
                              </div>
                              <div className="mt-2 flex items-center justify-between pt-1 text-[11px] text-[#747775] dark:text-[#8E918F]">
                                <span>
                                  {msg.isDemo ? 'Demo' : pane.model}
                                  {msg.latencyMs ? ` · ${(msg.latencyMs / 1000).toFixed(2)}s` : ''}
                                </span>
                                <button
                                  onClick={() => handleCopy(msg.id, msg.content)}
                                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[#444746] transition hover:bg-[#F0F4F9] dark:text-[#C4C7C5] dark:hover:bg-[#282A2C]"
                                >
                                  {copiedId === msg.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-[#1E8E3E] dark:text-[#81C995]" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" /> Copy
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    {pane.loading && (
                      <div className="flex items-center gap-3 rounded-2xl bg-[#F0F4F9] px-3.5 py-2.5 text-xs text-[#444746] dark:bg-[#282A2C] dark:text-[#C4C7C5]">
                        <NeuralLogo size={22} active />
                        <span>{pane.name} is generating...</span>
                      </div>
                    )}
                    <div ref={(el) => { paneEndRefs.current[pane.id] = el; }} />
                  </div>
                </section>
              );
            })}
          </div>
        </main>

        {/* Floating Command Input Bar */}
        <footer className="px-4 pb-4 pt-1">
          <form onSubmit={handleSendCommand} className="mx-auto max-w-4xl space-y-2">
            {showSystemPrompt && (
              <input
                type="text"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Optional shared system instruction (e.g., 'Be concise and use bullet points')"
                className="w-full rounded-2xl border border-[#C4C7C5]/80 bg-white px-4 py-2 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-[#0B57D0] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:placeholder-[#8E918F] dark:focus:border-[#A8C7FA]"
              />
            )}

            <div className="flex items-end gap-2 rounded-[28px] border border-[#C4C7C5]/70 bg-white px-3 py-2 shadow-sm transition focus-within:border-[#0B57D0] focus-within:shadow-md dark:border-[#3C4043] dark:bg-[#1E1F20] dark:focus-within:border-[#A8C7FA]">
              <button
                type="button"
                onClick={() => setShowSystemPrompt((v) => !v)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                  showSystemPrompt || systemPrompt
                    ? 'bg-[#D3E3FD] text-[#041E49] dark:bg-[#004A77] dark:text-[#C2E7FF]'
                    : 'text-[#444746] hover:bg-black/[0.05] dark:text-[#C4C7C5] dark:hover:bg-white/[0.06]'
                }`}
                title="System instruction"
              >
                <SlidersHorizontal className="h-5 w-5" />
              </button>

              <textarea
                rows={1}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCommand();
                  }
                }}
                placeholder={`Ask ${activePanes.length} AIs in parallel...`}
                className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-[#1F1F1F] placeholder-[#747775] outline-none dark:text-[#E3E3E3] dark:placeholder-[#8E918F]"
              />

              {anyLoading ? (
                <button
                  type="button"
                  onClick={handleStopAll}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#B3261E] text-white transition hover:bg-[#8C1D18] dark:bg-[#F2B8B5] dark:text-[#601410]"
                  title="Stop all active requests"
                  aria-label="Stop all active requests"
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!promptInput.trim() || activePanes.length === 0}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B57D0] text-white transition hover:bg-[#0842A0] disabled:cursor-not-allowed disabled:bg-[#E3E3E3] disabled:text-[#8E918F] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8] dark:disabled:bg-[#282A2C] dark:disabled:text-[#5E5E5E]"
                  title={`Send to ${activePanes.length} AIs`}
                  aria-label={`Send prompt to ${activePanes.length} AIs`}
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              )}
            </div>
          </form>
        </footer>
      </div>

      {/* Material 3 Dialog: API Keys */}
      {showKeysModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="api-keys-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowKeysModal(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]">
            <div className="flex items-start justify-between">
              <div>
                <h2
                  id="api-keys-modal-title"
                  className="font-display text-xl font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
                >
                  API Keys & Live Models
                </h2>
                <p className="mt-1 text-xs text-[#444746] dark:text-[#C4C7C5]">
                  Keys stay in your browser&apos;s local storage. Tap refresh to load your
                  account&apos;s exact live model IDs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowKeysModal(false)}
                aria-label="Close API Keys dialog"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-3.5 overflow-y-auto pr-1">
              {PROVIDER_ORDER.filter((p) => p !== 'custom').map((prov) => {
                const preset = PROVIDER_PRESETS[prov];
                const configured = Boolean(apiKeys[prov]?.trim() || serverProviders[prov]);
                return (
                  <div key={prov}>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: preset.accentColor }}
                        />
                        <span>{preset.label}</span>
                        {preset.keyUrl && (
                          <a
                            href={preset.keyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10px] font-normal text-[#0B57D0] hover:underline dark:text-[#A8C7FA]"
                          >
                            Get key <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <span
                        className={`text-[11px] ${
                          configured
                            ? 'text-[#137333] dark:text-[#81C995]'
                            : 'text-[#747775] dark:text-[#8E918F]'
                        }`}
                      >
                        {apiKeys[prov]?.trim()
                          ? 'Configured'
                          : serverProviders[prov]
                          ? 'Server key active'
                          : 'Demo'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        value={apiKeys[prov] || ''}
                        onChange={(e) =>
                          setApiKeys((prev) => ({ ...prev, [prov]: e.target.value }))
                        }
                        placeholder={preset.keyPlaceholder}
                        className="flex-1 rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRefreshModels(prov, preset.baseUrl)}
                        disabled={!configured || fetchingModelsFor === prov}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#C4C7C5] bg-white px-2.5 py-2 text-[11px] font-medium text-[#444746] hover:bg-[#F0F4F9] disabled:opacity-40 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#C4C7C5]"
                        title={`Load live models for ${preset.shortName}`}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            fetchingModelsFor === prov ? 'animate-spin' : ''
                          }`}
                        />
                        Models
                      </button>
                    </div>
                  </div>
                );
              })}

              {customPanes.length > 0 && (
                <div className="border-t border-[#E1E3E1] pt-3 dark:border-[#3C4043]">
                  <p className="mb-2 text-xs font-medium text-[#444746] dark:text-[#C4C7C5]">
                    Custom AI Endpoint Keys
                  </p>
                  <div className="space-y-2.5">
                    {customPanes.map((cp) => (
                      <div key={cp.id}>
                        <label className="mb-1 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {cp.name} ({cp.baseUrl})
                        </label>
                        <input
                          type="password"
                          value={apiKeys[cp.id] || ''}
                          onChange={(e) =>
                            setApiKeys((prev) => ({ ...prev, [cp.id]: e.target.value }))
                          }
                          placeholder="API key for this endpoint..."
                          className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowKeysModal(false)}
                className="rounded-full bg-[#0B57D0] px-6 py-2 text-xs font-medium text-white hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Material 3 Dialog: Searchable AI Directory & Custom AI */}
      {showAddPaneModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-directory-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddPaneModal(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]">
            <div className="flex items-center justify-between">
              <h2
                id="ai-directory-modal-title"
                className="font-display text-xl font-medium text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                AI Directory
              </h2>
              <button
                type="button"
                onClick={() => setShowAddPaneModal(false)}
                aria-label="Close AI Directory dialog"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search bar */}
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747775]" />
              <input
                type="text"
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                placeholder="Search AIs (Groq, DeepSeek, Grok, Mistral, OpenRouter...)"
                className="w-full rounded-full border border-[#C4C7C5] bg-white py-2.5 pl-10 pr-4 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
              />
            </div>

            <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
              {filteredDirectoryProviders.map((prov) => {
                const preset = PROVIDER_PRESETS[prov];
                const existing = panes.find((p) => p.provider === prov);
                return (
                  <div
                    key={prov}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#E1E3E1] bg-white px-3.5 py-2.5 dark:border-[#3C4043] dark:bg-[#1E1F20]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: preset.accentColor }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {preset.label}
                        </div>
                        <div className="truncate text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                          {preset.description}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {existing && (
                        <button
                          type="button"
                          onClick={() => handleRemovePane(existing.id)}
                          className="rounded-full bg-[#FCE8E6] px-3 py-1 text-[11px] font-medium text-[#8C1D18] hover:bg-[#F9DEDC] dark:bg-[#601410] dark:text-[#F9DEDC]"
                        >
                          Remove
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAddPresetPane(prov)}
                        className="rounded-full bg-[#D3E3FD] px-3 py-1 text-[11px] font-medium text-[#041E49] hover:bg-[#C2D7FA] dark:bg-[#004A77] dark:text-[#C2E7FF]"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Custom OpenAI-compatible form */}
              <form
                onSubmit={handleAddCustomPane}
                className="mt-3 space-y-2.5 rounded-2xl border border-dashed border-[#C4C7C5] bg-white/70 p-3.5 dark:border-[#444746] dark:bg-[#1E1F20]/70"
              >
                <div className="text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                  Custom OpenAI-Compatible Endpoint
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newPaneName}
                    onChange={(e) => setNewPaneName(e.target.value)}
                    placeholder="Display name"
                    className="rounded-xl border border-[#747775]/40 bg-white px-3 py-2 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:bg-[#131314] dark:text-[#E3E3E3]"
                  />
                  <input
                    type="text"
                    value={newPaneModel}
                    onChange={(e) => {
                      setNewPaneProvider('custom');
                      setNewPaneModel(e.target.value);
                    }}
                    placeholder="Model ID"
                    className="rounded-xl border border-[#747775]/40 bg-white px-3 py-2 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:bg-[#131314] dark:text-[#E3E3E3]"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    required
                    value={newPaneBaseUrl}
                    onChange={(e) => setNewPaneBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1"
                    className="flex-1 rounded-xl border border-[#747775]/40 bg-white px-3 py-2 text-xs text-[#1F1F1F] outline-none focus:border-[#0B57D0] dark:bg-[#131314] dark:text-[#E3E3E3]"
                  />
                  <button
                    type="submit"
                    className="rounded-full bg-[#0B57D0] px-4 py-2 text-xs font-medium text-white hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F]"
                  >
                    Add
                  </button>
                </div>
              </form>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowAddPaneModal(false)}
                className="rounded-full px-5 py-2 text-xs font-medium text-[#0B57D0] hover:bg-[#0B57D0]/[0.08] dark:text-[#A8C7FA]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Account Sign In / Create Account Modal */}
      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onLocalAuthSuccess={handleLocalAuthSuccess}
        onGoogleSignIn={() => void handleSignIn()}
        showGoogleOption={!isNative}
      />

      {/* Official Sign in with ChatGPT Connection Modal */}
      <ChatGPTConnectModal
        open={showChatGPTModal}
        connection={chatgptConn}
        localUser={localUser}
        models={chatgptModels}
        selectedModel={
          panes.find((p) => p.provider === 'openai')?.model ||
          PROVIDER_PRESETS.openai.defaultModel
        }
        busy={chatgptBusy}
        loadingModels={loadingChatgptModels}
        onClose={() => setShowChatGPTModal(false)}
        onConnect={() => void handleConnectChatGPT()}
        onDisconnect={() => void handleDisconnectChatGPT()}
        onRefreshStatus={() => void refreshChatGPTState()}
        onRefreshModels={() => void handleLoadChatGPTModels()}
        onSelectModel={handleSelectChatGPTModel}
        onOpenAuth={() => {
          setAuthModalMode('login');
          setAuthModalOpen(true);
        }}
        onUseAsActiveBrain={handleUseChatGPTAsActiveBrain}
      />

      {/* Material 3 Snackbar */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="animate-neural-fade-up fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#303030] px-4 py-2.5 text-xs font-medium text-[#F2F2F2] shadow-lg dark:bg-[#E3E3E3] dark:text-[#1F1F1F]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
