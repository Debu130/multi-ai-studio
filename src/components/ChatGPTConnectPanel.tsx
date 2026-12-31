import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import {
  ChatGPTConnectionInfo,
  ChatGPTConnectionStatus,
  ChatGPTModelOption,
  LocalAuthUser,
} from '../types';

const STATUS_META: Record<
  ChatGPTConnectionStatus,
  { label: string; className: string; description: string }
> = {
  not_connected: {
    label: 'Not connected',
    className: 'bg-[#E9EEF6] text-[#444746] dark:bg-[#3C4043] dark:text-[#C4C7C5]',
    description:
      'Connect your existing ChatGPT account using OpenAI’s official OAuth 2.0 + PKCE flow. No OpenAI API key or password is collected by Multi-AI.',
  },
  connecting: {
    label: 'Connecting',
    className: 'bg-[#D3E3FD] text-[#041E49] dark:bg-[#004A77] dark:text-[#C2E7FF]',
    description: 'Waiting for OpenAI authorization to complete and return securely to this app.',
  },
  authorization_required: {
    label: 'Authorization required',
    className: 'bg-[#FEF7E0] text-[#B06000] dark:bg-[#412D00] dark:text-[#FDE293]',
    description:
      'OpenAI did not grant the ChatGPT plan usage scope (chatgpt.tokens.use.direct). Reconnect and approve plan usage to send messages.',
  },
  connected: {
    label: 'Connected',
    className: 'bg-[#E6F4EA] text-[#137333] dark:bg-[#0D3B1E] dark:text-[#81C995]',
    description:
      'Your ChatGPT account is securely linked on the server (AES-256-GCM encrypted). Tokens never touch browser storage.',
  },
  expired: {
    label: 'Expired',
    className: 'bg-[#FEF7E0] text-[#B06000] dark:bg-[#412D00] dark:text-[#FDE293]',
    description: 'Your ChatGPT OAuth session expired and could not be refreshed. Please reconnect.',
  },
  connection_failed: {
    label: 'Connection failed',
    className: 'bg-[#FCE8E6] text-[#8C1D18] dark:bg-[#601410] dark:text-[#F9DEDC]',
    description: 'The authorization handshake failed or was rejected for security.',
  },
  disconnected: {
    label: 'Disconnected',
    className: 'bg-[#E9EEF6] text-[#444746] dark:bg-[#3C4043] dark:text-[#C4C7C5]',
    description: 'Your stored ChatGPT tokens were removed from the backend. You can reconnect anytime.',
  },
};

interface ChatGPTConnectModalProps {
  open: boolean;
  connection: ChatGPTConnectionInfo;
  localUser: LocalAuthUser | null;
  models: ChatGPTModelOption[];
  selectedModel: string;
  busy: boolean;
  loadingModels: boolean;
  onClose: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onRefreshStatus: () => void;
  onRefreshModels: () => void;
  onSelectModel: (slug: string) => void;
  onOpenAuth: () => void;
  onUseAsActiveBrain: () => void;
}

export function ChatGPTConnectModal({
  open,
  connection,
  localUser,
  models,
  selectedModel,
  busy,
  loadingModels,
  onClose,
  onConnect,
  onDisconnect,
  onRefreshStatus,
  onRefreshModels,
  onSelectModel,
  onOpenAuth,
  onUseAsActiveBrain,
}: ChatGPTConnectModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const meta = STATUS_META[connection.status] || STATUS_META.not_connected;
  const isConnectedAndAuthorized = connection.status === 'connected' && connection.hasPlanUsage;

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chatgpt-connect-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-neural-fade-up flex max-h-[90vh] w-full max-w-lg flex-col rounded-[28px] bg-[#F8FAFD] p-6 shadow-2xl dark:bg-[#282A2C]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#10A37F]/15 text-[#10A37F]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="chatgpt-connect-title"
                className="font-display text-lg font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]"
              >
                Connect ChatGPT Account
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${meta.className}`}>
                  {isConnectedAndAuthorized ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : connection.status === 'connecting' ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : connection.status === 'connection_failed' ? (
                    <AlertCircle className="h-3 w-3" />
                  ) : null}
                  {meta.label}
                </span>
                <span className="text-[11px] text-[#747775] dark:text-[#8E918F]">
                  {connection.mode === 'commercial_oauth'
                    ? 'Partner OAuth mode'
                    : 'Official OSS dynamic PKCE'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close ChatGPT connection dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-3.5 overflow-y-auto pr-1 text-xs">
          <p className="leading-relaxed text-[#444746] dark:text-[#C4C7C5]">{meta.description}</p>

          {connection.lastError && (
            <div
              role="alert"
              className="rounded-2xl bg-[#FCE8E6] p-3 text-[#8C1D18] dark:bg-[#601410] dark:text-[#F9DEDC]"
            >
              {connection.lastError}
            </div>
          )}

          {!localUser && (
            <div className="rounded-2xl border border-[#C4C7C5]/70 bg-white p-3.5 dark:border-[#3C4043] dark:bg-[#1E1F20]">
              <p className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                Step 1: Sign in to your Multi-AI account
              </p>
              <p className="mt-1 text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                Your ChatGPT OAuth tokens are encrypted per-user on the backend so nobody else can
                access your connection or chats.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-[#0B57D0] px-4 text-xs font-medium text-white hover:bg-[#0842A0] dark:bg-[#A8C7FA] dark:text-[#062E6F]"
              >
                Sign in / Create account
              </button>
            </div>
          )}

          {connection.configurationIssue && (
            <div className="rounded-2xl bg-[#FEF7E0] p-3.5 text-[#7C4700] dark:bg-[#412D00] dark:text-[#FDE293]">
              <div className="font-medium">Official OpenAI setup requirement</div>
              <p className="mt-1 leading-relaxed">{connection.configurationIssue}</p>
            </div>
          )}

          {isConnectedAndAuthorized && (
            <div className="space-y-3 rounded-2xl border border-[#81C995]/50 bg-[#E6F4EA]/60 p-3.5 dark:border-[#81C995]/30 dark:bg-[#0D3B1E]/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-[#137333] dark:text-[#81C995]">
                    Linked account: {connection.email || connection.name || 'ChatGPT User'}
                  </div>
                  {connection.expiresAt && (
                    <div className="mt-0.5 text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                      Token expires: {new Date(connection.expiresAt).toLocaleString()} (auto-refreshes)
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onRefreshStatus}
                  className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-medium text-[#137333] hover:bg-white dark:bg-black/25 dark:text-[#81C995]"
                >
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="chatgpt-account-model" className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                    Account model
                  </label>
                  <button
                    type="button"
                    onClick={onRefreshModels}
                    disabled={loadingModels}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B57D0] hover:underline disabled:opacity-50 dark:text-[#A8C7FA]"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingModels ? 'animate-spin' : ''}`} />
                    Load live models
                  </button>
                </div>
                {models.length > 0 ? (
                  <select
                    id="chatgpt-account-model"
                    value={selectedModel}
                    onChange={(e) => onSelectModel(e.target.value)}
                    className="w-full rounded-xl border border-[#C4C7C5] bg-white px-3 py-2 text-xs text-[#1F1F1F] dark:border-[#444746] dark:bg-[#1E1F20] dark:text-[#E3E3E3]"
                  >
                    {models.map((m) => (
                      <option key={m.slug} value={m.slug}>
                        {m.displayName} ({m.slug})
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-[11px] text-[#444746] dark:text-[#C4C7C5]">
                    Using <code>{selectedModel}</code>. Tap &ldquo;Load live models&rdquo; to query{' '}
                    <code>GET /v1/models</code> for your account.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Security & official docs note */}
          <div className="rounded-2xl bg-white p-3.5 text-[11px] text-[#444746] dark:bg-[#1E1F20] dark:text-[#C4C7C5]">
            <div className="font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
              Official OpenAI integration details
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Uses OAuth 2.0 + PKCE (S256), OpenID Connect JWKS verification, and state/nonce checks.</li>
              <li>Requests scopes: <code>openid profile email offline_access resource.invoke chatgpt.tokens.use.direct</code>.</li>
              <li>Routes chats to <code>POST https://api.openai.com/v1/responses</code> with <code>store: false</code> and <code>stream: true</code>.</li>
              <li>Never asks for your ChatGPT password or OpenAI API key, and never silently switches to paid API billing.</li>
              <li>Commercial hosted apps require OpenAI Sign in with ChatGPT partner approval; local/OSS runs use dynamic registration on loopback (<code>{connection.redirectUri || 'http://localhost:8080/api/oauth/chatgpt/callback'}</code>).</li>
            </ul>
            <a
              href="https://developers.openai.com/siwc/token-sharing-open-source"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 font-medium text-[#0B57D0] hover:underline dark:text-[#A8C7FA]"
            >
              Read OpenAI Sign in with ChatGPT docs <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isConnectedAndAuthorized && (
              <button
                type="button"
                onClick={onDisconnect}
                disabled={busy}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#FCE8E6] px-4 text-xs font-medium text-[#8C1D18] hover:bg-[#F9DEDC] disabled:opacity-50 dark:bg-[#601410] dark:text-[#F9DEDC]"
              >
                <Unlink className="h-3.5 w-3.5" />
                Disconnect ChatGPT
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isConnectedAndAuthorized ? (
              <button
                type="button"
                onClick={() => {
                  onUseAsActiveBrain();
                  onClose();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#10A37F] px-5 text-xs font-medium text-white hover:bg-[#0D8A6B]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Use ChatGPT brain
              </button>
            ) : (
              <button
                type="button"
                data-oai-siwc-button
                disabled={busy || !localUser || !connection.canStartOfficialOAuth}
                onClick={onConnect}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#10A37F] px-5 text-xs font-medium text-white transition hover:bg-[#0D8A6B] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>Continue with ChatGPT</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-[#444746] hover:bg-black/[0.06] dark:text-[#C4C7C5] dark:hover:bg-white/[0.08]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
