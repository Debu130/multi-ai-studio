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
  History,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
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
import { isNativePlatform, sendAICommand } from './aiClient';
import {
  AIPane,
  ChatMessage,
  ChatSession,
  ProviderPreset,
  ProviderType,
} from './types';

const PROVIDER_PRESETS: Record<ProviderType, ProviderPreset> = {
  openai: {
    provider: 'openai',
    label: 'ChatGPT (OpenAI)',
    accentColor: '#1E8E3E',
    badgeClass: '',
    defaultModel: 'gpt-4o',
    models: ['gpt-4o', 'gpt-4o-mini', 'o3-mini', 'gpt-4.1'],
    keyPlaceholder: 'sk-...',
  },
  gemini: {
    provider: 'gemini',
    label: 'Gemini (Google)',
    accentColor: '#1A73E8',
    badgeClass: '',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    keyPlaceholder: 'AIza...',
  },
  anthropic: {
    provider: 'anthropic',
    label: 'Claude (Anthropic)',
    accentColor: '#E37400',
    badgeClass: '',
    defaultModel: 'claude-sonnet-4-20250514',
    models: [
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-latest',
      'claude-3-5-haiku-latest',
    ],
    keyPlaceholder: 'sk-ant-...',
  },
  perplexity: {
    provider: 'perplexity',
    label: 'Perplexity',
    accentColor: '#007B83',
    badgeClass: '',
    defaultModel: 'sonar-pro',
    models: ['sonar-pro', 'sonar', 'sonar-reasoning-pro'],
    keyPlaceholder: 'pplx-...',
  },
  custom: {
    provider: 'custom',
    label: 'Custom OpenAI-Compatible',
    accentColor: '#9334E6',
    badgeClass: '',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'deepseek-chat', 'qwen-2.5-72b-instruct'],
    keyPlaceholder: 'API key...',
  },
};

const API_KEYS_STORAGE_KEY = 'multi_ai_studio_api_keys_v1';
const THEME_STORAGE_KEY = 'multi_ai_studio_theme_v1';
const LOCAL_SESSIONS_STORAGE_KEY = 'multi_ai_studio_local_sessions_v1';

function createInitialPanes(): AIPane[] {
  return [
    {
      id: 'pane-openai',
      name: 'ChatGPT',
      provider: 'openai',
      model: 'gpt-4o',
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-gemini',
      name: 'Gemini',
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-anthropic',
      name: 'Claude',
      provider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
      enabled: true,
      loading: false,
      messages: [],
    },
    {
      id: 'pane-perplexity',
      name: 'Perplexity',
      provider: 'perplexity',
      model: 'sonar-pro',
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
  return `**[Demo · ${pane.model}]** Independent response to *"${topic}"* from **${pane.name}**. Add an API key and Base URL in **API Keys** to connect this custom endpoint.`;
}

function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function GoogleSparkLogo() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="g-spark" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="35%" stopColor="#9B72CB" />
          <stop offset="70%" stopColor="#D96570" />
          <stop offset="100%" stopColor="#F4B400" />
        </linearGradient>
      </defs>
      <path
        d="M12 2C12.4 7.3 16.7 11.6 22 12C16.7 12.4 12.4 16.7 12 22C11.6 16.7 7.3 12.4 2 12C7.3 11.6 11.6 7.3 12 2Z"
        fill="url(#g-spark)"
      />
    </svg>
  );
}

export default function App() {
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

  const isNative = useMemo(() => isNativePlatform(), []);
  const [showKeysModal, setShowKeysModal] = useState(false);
  const [showAddPaneModal, setShowAddPaneModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [newPaneName, setNewPaneName] = useState('');
  const [newPaneProvider, setNewPaneProvider] = useState<ProviderType>('openai');
  const [newPaneModel, setNewPaneModel] = useState(PROVIDER_PRESETS.openai.defaultModel);
  const [newPaneBaseUrl, setNewPaneBaseUrl] = useState('');

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authFallbackUrl, setAuthFallbackUrl] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const paneEndRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const abortControllersRef = useRef<Record<string, AbortController>>({});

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

  const getKeyForPane = (pane: AIPane): string => {
    return (apiKeys[pane.id] || apiKeys[pane.provider] || '').trim();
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

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveSessionId(null);
    setToast('Signed out');
  };

  const runSinglePane = async (pane: AIPane, historyForApi: ChatMessage[]) => {
    const apiKey = getKeyForPane(pane);
    const shouldDemo = demoMode || !apiKey;

    if (shouldDemo) {
      const delay = 450 + Math.floor(Math.random() * 650);
      await new Promise((r) => setTimeout(r, delay));
      const lastUserMsg = historyForApi[historyForApi.length - 1]?.content || '';
      const turnCount = historyForApi.filter((m) => m.role === 'user').length;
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
      scrollPaneToBottom(pane.id);
      return;
    }

    const controller = new AbortController();
    abortControllersRef.current[pane.id] = controller;

    try {
      const data = await sendAICommand({
        provider: pane.provider,
        model: pane.model,
        apiKey,
        baseUrl: pane.baseUrl,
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

    const nextHistories: Record<string, ChatMessage[]> = {};
    setPanes((prev) =>
      prev.map((p) => {
        if (!p.enabled) return p;
        const userMsg: ChatMessage = {
          id: uid('usr'),
          role: 'user',
          content: trimmed,
          timestamp: Date.now(),
        };
        const cleanPrior = p.messages.filter((m) => !m.error && m.content.trim().length > 0);
        nextHistories[p.id] = [...cleanPrior, userMsg];
        return {
          ...p,
          loading: true,
          messages: [...p.messages, userMsg],
        };
      })
    );

    activePanes.forEach((p) => scrollPaneToBottom(p.id));

    await Promise.allSettled(
      activePanes.map((pane) => runSinglePane(pane, nextHistories[pane.id]))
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

    let currentUser = auth.currentUser;
    if (!currentUser) {
      currentUser = await handleSignIn();
      if (!currentUser) return;
    }

    setSavingSession(true);
    try {
      if (activeSessionId) {
        const ref = doc(db, 'sessions', activeSessionId);
        await updateDoc(ref, {
          title,
          updatedAt: now,
          panes: paneSnapshots,
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `sessions/${activeSessionId}`));
        setToast('Session updated');
      } else {
        const ref = await addDoc(collection(db, 'sessions'), {
          ownerId: currentUser.uid,
          title,
          createdAt: now,
          updatedAt: now,
          panes: paneSnapshots,
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'sessions'));
        if (ref) setActiveSessionId(ref.id);
        setToast('Session saved');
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

  const handleAddPane = (e: React.FormEvent) => {
    e.preventDefault();
    const preset = PROVIDER_PRESETS[newPaneProvider];
    const pane: AIPane = {
      id: uid('pane'),
      name: newPaneName.trim() || preset.label.split(' ')[0],
      provider: newPaneProvider,
      model: newPaneModel.trim() || preset.defaultModel,
      baseUrl: newPaneProvider === 'custom' ? newPaneBaseUrl.trim() : undefined,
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
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#F0F4F9] text-[#1F1F1F] transition-colors dark:bg-[#131314] dark:text-[#E3E3E3]">
      {/* Material 3 Navigation Drawer */}
      {sidebarOpen && (
        <aside className="flex w-[268px] shrink-0 flex-col bg-[#F0F4F9] px-3 py-3 dark:bg-[#1E1F20]">
          {/* Drawer Header */}
          <div className="mb-4 flex items-center justify-between px-2 pt-0.5">
            <div className="flex items-center gap-2.5">
              <GoogleSparkLogo />
              <span className="font-display text-[19px] font-medium tracking-tight text-[#1F1F1F] dark:text-[#E3E3E3]">
                Multi-AI
              </span>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08] lg:hidden"
              title="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Material 3 Extended FAB: New Chat */}
          <button
            onClick={handleNewSession}
            className="mb-5 inline-flex h-12 w-fit items-center gap-3 rounded-2xl bg-[#D3E3FD] px-5 text-sm font-medium text-[#041E49] shadow-sm transition hover:bg-[#C2D7FA] hover:shadow dark:bg-[#004A77] dark:text-[#C2E7FF] dark:hover:bg-[#005B91]"
          >
            <Plus className="h-5 w-5" />
            New parallel chat
          </button>

          {/* Saved Sessions Section */}
          <div className="flex-1 overflow-y-auto pr-1">
            <div className="mb-2 flex items-center gap-2 px-3 text-xs font-medium text-[#444746] dark:text-[#C4C7C5]">
              <History className="h-3.5 w-3.5" />
              Recent
            </div>

            {!isNative && !user ? (
              <div className="rounded-3xl bg-white p-4 text-xs text-[#444746] shadow-xs dark:bg-[#282A2C] dark:text-[#C4C7C5]">
                <p className="mb-3 leading-relaxed">
                  Sign in with your Google Account to save and revisit parallel chat sessions.
                </p>
                {authFallbackUrl ? (
                  <a
                    href={authFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-4 text-xs font-medium text-white transition hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Open in Browser to Sign In
                  </a>
                ) : (
                  <button
                    onClick={handleSignIn}
                    disabled={authLoading}
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0B57D0] px-4 text-xs font-medium text-white transition hover:bg-[#0842A0] disabled:opacity-50 dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in with Google
                  </button>
                )}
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
                        onClick={(e) => handleDeleteSession(s.id, e)}
                        className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.08] hover:text-[#B3261E] group-hover:flex dark:text-[#C4C7C5] dark:hover:bg-white/[0.1] dark:hover:text-[#F2B8B5]"
                        title="Delete session"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Account Footer */}
          {user && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-white/80 px-3 py-2.5 dark:bg-[#282A2C]">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B57D0] text-xs font-medium text-white dark:bg-[#A8C7FA] dark:text-[#062E6F]">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    {user.displayName || 'Google User'}
                  </div>
                  <div className="truncate text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                    {user.email}
                  </div>
                </div>
              </div>
              <button
                onClick={handleSignOut}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                title="Sign out"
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
        <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                title="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}
            {!sidebarOpen && (
              <div className="mr-1 flex items-center gap-2">
                <GoogleSparkLogo />
                <span className="font-display text-lg font-medium">Multi-AI</span>
              </div>
            )}
            <div className="inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-[#444746] shadow-2xs dark:bg-[#1E1F20] dark:text-[#C4C7C5]">
              <span className="h-2 w-2 rounded-full bg-[#1E8E3E] dark:bg-[#81C995]" />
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

            {/* Tonal Button: Export */}
            <button
              onClick={handleExportMarkdown}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C4C7C5]/70 bg-white px-3.5 text-xs font-medium text-[#1F1F1F] transition hover:bg-[#E8EAED]/60 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:hover:bg-[#282A2C]"
              title="Export comparison as Markdown"
            >
              <Download className="h-3.5 w-3.5 text-[#444746] dark:text-[#C4C7C5]" />
              <span className="hidden sm:inline">Export</span>
            </button>

            {/* Tonal Button: API Keys */}
            <button
              onClick={() => setShowKeysModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C4C7C5]/70 bg-white px-3.5 text-xs font-medium text-[#1F1F1F] transition hover:bg-[#E8EAED]/60 dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:hover:bg-[#282A2C]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#0B57D0] dark:text-[#A8C7FA]" />
              API Keys
            </button>

            {/* Filled Tonal Button: Add AI Chat */}
            <button
              onClick={() => setShowAddPaneModal(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#D3E3FD] px-4 text-xs font-medium text-[#041E49] transition hover:bg-[#C2D7FA] dark:bg-[#004A77] dark:text-[#C2E7FF] dark:hover:bg-[#005B91]"
            >
              <Plus className="h-4 w-4" />
              Add AI
            </button>

            {/* Filled Button: Save */}
            <button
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
              onClick={() => setDarkMode((d) => !d)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              title={darkMode ? 'Switch to Light theme' : 'Switch to Dark theme'}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Parallel Chat Cards Workspace */}
        <main className="flex-1 overflow-y-auto px-4 pb-3">
          <div className={`grid h-full min-h-[420px] gap-3.5 ${gridClass}`}>
            {panes.map((pane) => {
              const preset = PROVIDER_PRESETS[pane.provider];
              const hasKey = Boolean(getKeyForPane(pane));
              const isDemo = demoMode || !hasKey;

              return (
                <section
                  key={pane.id}
                  className={`flex min-h-[340px] flex-col overflow-hidden rounded-3xl border transition ${
                    pane.enabled
                      ? 'border-[#E1E3E1] bg-white shadow-2xs dark:border-[#282A2C] dark:bg-[#1E1F20]'
                      : 'border-[#E1E3E1]/60 bg-white/50 opacity-55 dark:border-[#282A2C]/60 dark:bg-[#1E1F20]/50'
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-[#F0F4F9] px-4 py-3 dark:border-[#282A2C]">
                    <div className="flex min-w-0 items-center gap-2.5">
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
                        className="h-4 w-4 cursor-pointer rounded accent-[#0B57D0] dark:accent-[#A8C7FA]"
                        title="Include this AI in parallel commands"
                      />
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: preset.accentColor }}
                      />
                      <span className="font-display truncate text-sm font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]">
                        {pane.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          isDemo
                            ? 'bg-[#FEF7E0] text-[#B06000] dark:bg-[#412D00] dark:text-[#FDE293]'
                            : 'bg-[#E6F4EA] text-[#137333] dark:bg-[#0D3B1E] dark:text-[#81C995]'
                        }`}
                      >
                        {isDemo ? 'Demo' : 'Live'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <select
                        value={pane.model}
                        onChange={(e) =>
                          setPanes((prev) =>
                            prev.map((p) =>
                              p.id === pane.id ? { ...p, model: e.target.value } : p
                            )
                          )
                        }
                        className="max-w-[132px] cursor-pointer rounded-full border border-[#E1E3E1] bg-[#F8FAFD] px-2.5 py-1 text-[11px] font-medium text-[#444746] outline-none focus:border-[#0B57D0] dark:border-[#3C4043] dark:bg-[#131314] dark:text-[#C4C7C5] dark:focus:border-[#A8C7FA]"
                      >
                        {preset.models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                        {!preset.models.includes(pane.model) && (
                          <option value={pane.model}>{pane.model}</option>
                        )}
                      </select>

                      <button
                        onClick={() =>
                          setPanes((prev) =>
                            prev.map((p) =>
                              p.id === pane.id ? { ...p, messages: [] } : p
                            )
                          )
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[#444746] transition hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
                        title="Clear this chat"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                      </button>

                      <button
                        onClick={() => handleRemovePane(pane.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[#444746] transition hover:bg-[#FCE8E6] hover:text-[#B3261E] dark:text-[#C4C7C5] dark:hover:bg-[#601410] dark:hover:text-[#F2B8B5]"
                        title="Remove AI chat"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Isolated Chat Feed */}
                  <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
                    {pane.messages.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center text-center">
                        <div
                          className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F0F4F9] dark:bg-[#282A2C]"
                          style={{ color: preset.accentColor }}
                        >
                          <Sparkles className="h-5 w-5" />
                        </div>
                        <p className="font-display text-sm font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                          {pane.name}
                        </p>
                        <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[#444746] dark:text-[#C4C7C5]">
                          Isolated thread · {pane.model}. Receives your prompt directly and returns
                          one reply.
                        </p>
                      </div>
                    ) : (
                      pane.messages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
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
                      <div className="flex items-center gap-2.5 rounded-2xl bg-[#F0F4F9] px-3.5 py-2.5 text-xs text-[#444746] dark:bg-[#282A2C] dark:text-[#C4C7C5]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#0B57D0] dark:text-[#A8C7FA]" />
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

        {/* Gemini-style Floating Command Input Bar */}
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
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!promptInput.trim() || activePanes.length === 0}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B57D0] text-white transition hover:bg-[#0842A0] disabled:cursor-not-allowed disabled:bg-[#E3E3E3] disabled:text-[#8E918F] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8] dark:disabled:bg-[#282A2C] dark:disabled:text-[#5E5E5E]"
                  title={`Send to ${activePanes.length} AIs`}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-xl font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                  API Keys
                </h2>
                <p className="mt-1 text-xs text-[#444746] dark:text-[#C4C7C5]">
                  Keys stay in your browser&apos;s local storage and are sent only when calling that
                  provider.
                </p>
              </div>
              <button
                onClick={() => setShowKeysModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              {(['openai', 'gemini', 'anthropic', 'perplexity', 'custom'] as ProviderType[]).map(
                (prov) => {
                  const preset = PROVIDER_PRESETS[prov];
                  return (
                    <div key={prov}>
                      <label className="mb-1.5 flex items-center justify-between text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        <span>{preset.label}</span>
                        {apiKeys[prov] ? (
                          <span className="text-[11px] text-[#137333] dark:text-[#81C995]">
                            Configured
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#747775] dark:text-[#8E918F]">
                            Not set (Demo)
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={apiKeys[prov] || ''}
                        onChange={(e) =>
                          setApiKeys((prev) => ({ ...prev, [prov]: e.target.value }))
                        }
                        placeholder={preset.keyPlaceholder}
                        className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                      />
                    </div>
                  );
                }
              )}
            </div>

            <div className="mt-6 flex justify-end">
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

      {/* Material 3 Dialog: Add AI Chat */}
      {showAddPaneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleAddPane}
            className="w-full max-w-md rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                Add Parallel AI Chat
              </h2>
              <button
                type="button"
                onClick={() => setShowAddPaneModal(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                  Provider
                </label>
                <select
                  value={newPaneProvider}
                  onChange={(e) => {
                    const p = e.target.value as ProviderType;
                    setNewPaneProvider(p);
                    setNewPaneModel(PROVIDER_PRESETS[p].defaultModel);
                  }}
                  className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                >
                  {Object.values(PROVIDER_PRESETS).map((p) => (
                    <option key={p.provider} value={p.provider}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                  Chat Name
                </label>
                <input
                  type="text"
                  value={newPaneName}
                  onChange={(e) => setNewPaneName(e.target.value)}
                  placeholder={PROVIDER_PRESETS[newPaneProvider].label.split(' ')[0]}
                  className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                  Model ID
                </label>
                <input
                  type="text"
                  value={newPaneModel}
                  onChange={(e) => setNewPaneModel(e.target.value)}
                  className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                />
              </div>

              {newPaneProvider === 'custom' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    OpenAI-Compatible Base URL
                  </label>
                  <input
                    type="url"
                    required
                    value={newPaneBaseUrl}
                    onChange={(e) => setNewPaneBaseUrl(e.target.value)}
                    placeholder="https://api.groq.com/openai/v1"
                    className="w-full rounded-xl border border-[#747775]/50 bg-white px-3.5 py-2.5 text-xs text-[#1F1F1F] placeholder-[#747775] outline-none focus:border-2 focus:border-[#0B57D0] dark:border-[#8E918F]/50 dark:bg-[#1E1F20] dark:text-[#E3E3E3] dark:focus:border-[#A8C7FA]"
                  />
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddPaneModal(false)}
                className="rounded-full px-4 py-2 text-xs font-medium text-[#0B57D0] hover:bg-[#0B57D0]/[0.08] dark:text-[#A8C7FA] dark:hover:bg-[#A8C7FA]/[0.08]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#0B57D0] px-5 py-2 text-xs font-medium text-white hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F] dark:hover:bg-[#8AB4F8]"
              >
                Add Chat
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Material 3 Snackbar */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#303030] px-4 py-2.5 text-xs font-medium text-[#F2F2F2] shadow-lg dark:bg-[#E3E3E3] dark:text-[#1F1F1F]">
          {toast}
        </div>
      )}
    </div>
  );
}
