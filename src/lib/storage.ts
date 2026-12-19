import { AppSettings, Conversation } from '../types';

const SETTINGS_KEY = 'ufq_bridge_settings_v1';
const CONVERSATIONS_KEY = 'ufq_bridge_conversations_v1';
const MAX_SAVED_CONVERSATIONS = 40;

export const DEFAULT_SETTINGS: AppSettings = {
  githubPat: '',
  githubUsername: '',
  githubName: '',
  githubAvatarUrl: '',
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiModel: 'gemini-helium',
  openaiBaseUrl: 'https://openrouter.ai/api/v1',
  openaiApiKey: '',
  openaiModel: 'openai/gpt-4o-mini',
  theme: 'light',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCredentials(current: AppSettings): AppSettings {
  const cleared: AppSettings = {
    ...DEFAULT_SETTINGS,
    theme: current.theme,
  };
  saveSettings(cleared);
  return cleared;
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Conversation[];
    if (!Array.isArray(parsed)) return [];
    const activePhases = new Set(['planning', 'provisioning', 'running', 'healing']);
    return parsed.slice(0, MAX_SAVED_CONVERSATIONS).map((conv) => ({
      ...conv,
      messages: (conv.messages || []).map((msg) => {
        if (msg.task && activePhases.has(msg.task.phase)) {
          return {
            ...msg,
            task: {
              ...msg.task,
              phase: 'cancelled' as const,
              statusLabel: 'Sessiya uzilgan',
              uploadProgress: null,
              finishedAt: msg.task.finishedAt || Date.now(),
              logs: [
                ...(msg.task.logs || []),
                {
                  id: `log_reload_${Date.now()}`,
                  timestamp: Date.now(),
                  message:
                    "Sahifa qayta yuklangani sababli kuzatuv to'xtatildi. Natijani GitHub Actions havolasidan tekshirishingiz mumkin.",
                  tone: 'warning' as const,
                },
              ],
            },
          };
        }
        return msg;
      }),
    }));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    const trimmed = conversations.slice(0, MAX_SAVED_CONVERSATIONS).map((conv) => ({
      ...conv,
      messages: conv.messages.map((msg) => {
        if (!msg.task) return msg;
        return {
          ...msg,
          task: {
            ...msg.task,
            uploadProgress: null,
          },
        };
      }),
    }));
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function isAiConfigured(settings: AppSettings): boolean {
  if (settings.aiProvider === 'gemini') {
    return settings.geminiApiKey.trim().length > 0 && settings.geminiModel.trim().length > 0;
  }
  return (
    settings.openaiApiKey.trim().length > 0 &&
    settings.openaiBaseUrl.trim().length > 0 &&
    settings.openaiModel.trim().length > 0
  );
}

export function isGitHubConfigured(settings: AppSettings): boolean {
  return settings.githubPat.trim().length > 0;
}

export function getActiveModelLabel(settings: AppSettings): string {
  if (settings.aiProvider === 'gemini') {
    return settings.geminiModel.trim() || 'gemini-helium';
  }
  return settings.openaiModel.trim() || 'OpenAI-mos';
}
