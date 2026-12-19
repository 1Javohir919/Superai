import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { AIProvider, AppSettings } from '../types';
import { verifyGitHubToken } from '../lib/github';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClearCredentials: () => void;
}

const GEMINI_PRESETS = ['gemini-helium', 'gemini-2.5-pro'];

const OPENAI_PRESETS = [
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
  },
  {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
  },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  onClose,
  settings,
  onSave,
  onClearCredentials,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showPat, setShowPat] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showOpenAiKey, setShowOpenAiKey] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
      setVerifyStatus(null);
      setSavedNotice(false);
      setConfirmClear(false);
    }
  }, [isOpen, settings]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleVerifyGitHub = async (tokenOverride?: string): Promise<AppSettings> => {
    const token = (tokenOverride ?? draft.githubPat).trim();
    if (!token) {
      const cleared = {
        ...draft,
        githubUsername: '',
        githubName: '',
        githubAvatarUrl: '',
      };
      setDraft(cleared);
      setVerifyStatus(null);
      return cleared;
    }

    setVerifying(true);
    setVerifyStatus(null);
    try {
      const user = await verifyGitHubToken(token);
      const updated: AppSettings = {
        ...draft,
        githubPat: token,
        githubUsername: user.login,
        githubName: user.name || '',
        githubAvatarUrl: user.avatar_url || '',
      };
      setDraft(updated);
      const rateInfo =
        typeof user.rateLimitRemaining === 'number' && typeof user.rateLimitLimit === 'number'
          ? ` · Limit: ${user.rateLimitRemaining}/${user.rateLimitLimit}`
          : '';
      setVerifyStatus({
        tone: 'success',
        text: `Ulandi: @${user.login}${user.name ? ` (${user.name})` : ''}${rateInfo}`,
      });
      return updated;
    } catch (err) {
      setVerifyStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : "Tokenni tekshirib bo'lmadi.",
      });
      return draft;
    } finally {
      setVerifying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    let finalDraft = {
      ...draft,
      githubPat: draft.githubPat.trim(),
      geminiApiKey: draft.geminiApiKey.trim(),
      geminiModel: draft.geminiModel.trim() || 'gemini-helium',
      openaiBaseUrl: draft.openaiBaseUrl.trim(),
      openaiApiKey: draft.openaiApiKey.trim(),
      openaiModel: draft.openaiModel.trim(),
    };

    if (finalDraft.githubPat && finalDraft.githubPat !== settings.githubPat) {
      finalDraft = await handleVerifyGitHub(finalDraft.githubPat);
    } else if (!finalDraft.githubPat) {
      finalDraft.githubUsername = '';
      finalDraft.githubName = '';
      finalDraft.githubAvatarUrl = '';
    }

    onSave(finalDraft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const setProvider = (provider: AIProvider) => {
    setDraft((prev) => ({ ...prev, aiProvider: provider }));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sozlamalar"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-line bg-surface"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <h2 className="font-serif text-lg font-medium text-ink">Sozlamalar</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-7 overflow-y-auto px-5 py-5">
            {/* Section 1: GitHub */}
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">GitHub ulanishi</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                  Personal Access Token (classic) uchun{' '}
                  <span className="font-mono text-ink-secondary">repo</span>,{' '}
                  <span className="font-mono text-ink-secondary">workflow</span> va{' '}
                  <span className="font-mono text-ink-secondary">delete_repo</span> huquqlari kerak.
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="github-pat" className="block text-xs font-medium text-ink-secondary">
                  GitHub Personal Access Token (PAT)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="github-pat"
                      type={showPat ? 'text' : 'password'}
                      autoComplete="off"
                      value={draft.githubPat}
                      onChange={(e) => setDraft({ ...draft, githubPat: e.target.value })}
                      placeholder="ghp_..."
                      className="h-10 w-full rounded-lg border border-line bg-surface-muted pr-9 pl-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPat((v) => !v)}
                      aria-label={showPat ? "Tokenni yashirish" : "Tokenni ko'rsatish"}
                      className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {showPat ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={verifying || !draft.githubPat.trim()}
                    onClick={() => handleVerifyGitHub()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {verifying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Tekshirish</span>
                  </button>
                </div>

                {verifyStatus ? (
                  <p
                    className={`text-xs tabular-nums ${
                      verifyStatus.tone === 'success'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {verifyStatus.text}
                  </p>
                ) : draft.githubUsername ? (
                  <p className="text-xs text-ink-muted">
                    Aniqlangan hisob: <span className="font-medium text-ink">@{draft.githubUsername}</span>
                  </p>
                ) : null}
              </div>
            </section>

            <div className="border-t border-line" />

            {/* Section 2: AI Provider */}
            <section className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-ink">AI provayderi</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Vazifalarni rejalashtirish va xatoliklarni tuzatish uchun modelni tanlang.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setProvider('gemini')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    draft.aiProvider === 'gemini'
                      ? 'bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Google Gemini
                </button>
                <button
                  type="button"
                  onClick={() => setProvider('openai')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    draft.aiProvider === 'openai'
                      ? 'bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  OpenAI-mos
                </button>
              </div>

              {draft.aiProvider === 'gemini' ? (
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="gemini-model"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Model nomi
                    </label>
                    <input
                      id="gemini-model"
                      type="text"
                      value={draft.geminiModel}
                      onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                      placeholder="gemini-helium"
                      className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-ink-muted">
                      <span>Tez tanlash:</span>
                      {GEMINI_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setDraft({ ...draft, geminiModel: preset })}
                          className={`font-mono underline underline-offset-4 transition-colors cursor-pointer ${
                            draft.geminiModel === preset
                              ? 'text-ink decoration-ink'
                              : 'decoration-line-strong hover:text-ink'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="gemini-key"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Gemini API kaliti
                    </label>
                    <div className="relative">
                      <input
                        id="gemini-key"
                        type={showGeminiKey ? 'text' : 'password'}
                        autoComplete="off"
                        value={draft.geminiApiKey}
                        onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                        placeholder="AIza..."
                        className="h-10 w-full rounded-lg border border-line bg-surface-muted pr-9 pl-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowGeminiKey((v) => !v)}
                        aria-label={showGeminiKey ? "Kalitni yashirish" : "Kalitni ko'rsatish"}
                        className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {showGeminiKey ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                    <span>Andozalar:</span>
                    {OPENAI_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            openaiBaseUrl: preset.baseUrl,
                            openaiModel: preset.model,
                          })
                        }
                        className="underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="openai-url"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Endpoint (Base URL)
                    </label>
                    <input
                      id="openai-url"
                      type="url"
                      value={draft.openaiBaseUrl}
                      onChange={(e) => setDraft({ ...draft, openaiBaseUrl: e.target.value })}
                      placeholder="https://openrouter.ai/api/v1"
                      className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="openai-model"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      Model nomi
                    </label>
                    <input
                      id="openai-model"
                      type="text"
                      value={draft.openaiModel}
                      onChange={(e) => setDraft({ ...draft, openaiModel: e.target.value })}
                      placeholder="openai/gpt-4o-mini"
                      className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="openai-key"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      API kaliti
                    </label>
                    <div className="relative">
                      <input
                        id="openai-key"
                        type={showOpenAiKey ? 'text' : 'password'}
                        autoComplete="off"
                        value={draft.openaiApiKey}
                        onChange={(e) => setDraft({ ...draft, openaiApiKey: e.target.value })}
                        placeholder="sk-..."
                        className="h-10 w-full rounded-lg border border-line bg-surface-muted pr-9 pl-3 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowOpenAiKey((v) => !v)}
                        aria-label={showOpenAiKey ? "Kalitni yashirish" : "Kalitni ko'rsatish"}
                        className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {showOpenAiKey ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <div className="border-t border-line" />

            {/* Privacy note */}
            <section className="space-y-2 text-xs leading-relaxed text-ink-muted">
              <p>
                Barcha token va API kalitlari faqat ushbu brauzerning{' '}
                <span className="font-mono">localStorage</span> xotirasida saqlanadi hamda
                to'g'ridan-to'g'ri GitHub va tanlangan AI provayderiga yuboriladi. Uchinchi tomon
                serveri ishlatilmaydi.
              </p>
              <p>
                Xavfsizlik: bir vaqtda ko'pi bilan 1 ta GitHub Actions vazifasi bajariladi, har
                bir workflow 30 daqiqalik cheklov (<span className="font-mono">timeout-minutes: 30</span>)
                bilan ishga tushadi.
              </p>
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-5 py-3.5">
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearCredentials();
                    setConfirmClear(false);
                    setVerifyStatus(null);
                  }}
                  className="text-xs font-medium text-red-700 hover:underline dark:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ha, tozalash
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-xs text-ink-muted hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Bekor
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs text-ink-muted transition-colors hover:text-red-700 dark:hover:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kalitlarni tozalash
              </button>
            )}

            <button
              type="submit"
              disabled={verifying}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {savedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Saqlandi</span>
                </>
              ) : (
                <span>Saqlash</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
