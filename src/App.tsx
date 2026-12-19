import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeft, PanelRight, Settings } from 'lucide-react';
import {
  AppSettings,
  AttachedFileMeta,
  ChatMessage,
  Conversation,
  TaskExecution,
} from './types';
import {
  clearCredentials,
  getActiveModelLabel,
  isAiConfigured,
  isGitHubConfigured,
  loadConversations,
  loadSettings,
  saveConversations,
  saveSettings,
} from './lib/storage';
import {
  buildSystemPrompt,
  DIRECT_UPLOAD_LIMIT_BYTES,
  MAX_FILE_SIZE_BYTES,
  MAX_HEAL_ATTEMPTS,
} from './lib/systemPrompt';
import { createId, formatBytes } from './lib/format';
import { callAIProvider, extractTaskPayload, SimpleTurn } from './lib/ai';
import { cancelWorkflowRun } from './lib/github';
import { executeAutonomousTask, runManualHealRetry } from './lib/taskRunner';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { ExecutionPanel } from './components/ExecutionPanel';
import { RepoManager } from './components/RepoManager';
import { SettingsDrawer } from './components/SettingsDrawer';
import { PendingFile } from './components/Composer';

function buildConversationTitle(text: string, files: AttachedFileMeta[]): string {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (cleaned) {
    return cleaned.length > 44 ? `${cleaned.slice(0, 44)}...` : cleaned;
  }
  if (files.length > 0) {
    return files.length === 1 ? files[0].name : `${files.length} ta fayl`;
  }
  return 'Yangi suhbat';
}

function isTaskPhaseActive(task: TaskExecution): boolean {
  return (
    task.phase === 'planning' ||
    task.phase === 'provisioning' ||
    task.phase === 'running' ||
    task.phase === 'healing'
  );
}

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'chat' | 'repos'>('chat');

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [executionPanelOpen, setExecutionPanelOpen] = useState(false);

  const [inputValue, setInputValue] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isAiThinking, setIsAiThinking] = useState(false);

  const aiAbortRef = useRef<AbortController | null>(null);
  const taskAbortRef = useRef<AbortController | null>(null);
  const activeTaskMetaRef = useRef<{ owner: string; repo: string; runId?: number } | null>(null);

  // Sync theme class with document root
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Persist conversations
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  // Locate any currently running task across all conversations (enforces max 1 active run)
  const runningTask = useMemo(() => {
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (msg.task && isTaskPhaseActive(msg.task)) {
          return msg.task;
        }
      }
    }
    return null;
  }, [conversations]);

  // Latest task in the active conversation (for header panel toggle)
  const latestConversationTask = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      const t = activeConversation.messages[i].task;
      if (t) return t;
    }
    return null;
  }, [activeConversation]);

  // Currently inspected task in ExecutionPanel
  const selectedTask = useMemo(() => {
    if (!selectedTaskId) return latestConversationTask;
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (msg.task?.id === selectedTaskId) return msg.task;
      }
    }
    return latestConversationTask;
  }, [conversations, selectedTaskId, latestConversationTask]);

  const updateTaskInConversation = useCallback(
    (conversationId: string, messageId: string, nextTask: TaskExecution) => {
      if (nextTask.owner && nextTask.taskName) {
        activeTaskMetaRef.current = {
          owner: nextTask.owner,
          repo: nextTask.taskName,
          runId: nextTask.runId,
        };
      }
      setConversations((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            updatedAt: Date.now(),
            messages: conv.messages.map((msg) =>
              msg.id === messageId ? { ...msg, task: nextTask } : msg
            ),
          };
        })
      );
    },
    []
  );

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleClearCredentials = () => {
    const cleared = clearCredentials(settings);
    setSettings(cleared);
  };

  const handleToggleTheme = () => {
    const next: AppSettings = {
      ...settings,
      theme: settings.theme === 'dark' ? 'light' : 'dark',
    };
    setSettings(next);
    saveSettings(next);
  };

  const handleAddFiles = (files: FileList | File[]) => {
    setFileError(null);
    const list = Array.from(files);
    const accepted: PendingFile[] = [];

    for (const file of list) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setFileError(
          `"${file.name}" fayli 2 GB limitidan katta (${formatBytes(file.size)}). Kichikroq fayl tanlang.`
        );
        continue;
      }
      const meta: AttachedFileMeta = {
        id: createId('file'),
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploadMode: file.size < DIRECT_UPLOAD_LIMIT_BYTES ? 'repo' : 'release',
      };
      accepted.push({ meta, file });
    }

    if (accepted.length > 0) {
      setPendingFiles((prev) => [...prev, ...accepted]);
    }
  };

  const handleRemoveFile = (id: string) => {
    setPendingFiles((prev) => prev.filter((item) => item.meta.id !== id));
    setFileError(null);
  };

  const handleStopAi = () => {
    aiAbortRef.current?.abort();
  };

  const handleCancelActiveTask = async () => {
    taskAbortRef.current?.abort();
    const meta = activeTaskMetaRef.current;
    if (meta && meta.runId && settings.githubPat.trim()) {
      try {
        await cancelWorkflowRun(settings.githubPat, meta.owner, meta.repo, meta.runId);
      } catch {
        // Ignore if run already finished
      }
    }
  };

  const handleNewChat = () => {
    setActiveView('chat');
    setActiveConversationId(null);
    setSelectedTaskId(null);
    setExecutionPanelOpen(false);
    setInputValue('');
    setPendingFiles([]);
    setFileError(null);
  };

  const handleSelectConversation = (id: string) => {
    setActiveView('chat');
    setActiveConversationId(id);
    const target = conversations.find((c) => c.id === id);
    const lastTask = target?.messages
      .slice()
      .reverse()
      .find((m) => m.task)?.task;
    if (lastTask) {
      setSelectedTaskId(lastTask.id);
    } else {
      setSelectedTaskId(null);
      setExecutionPanelOpen(false);
    }
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setSelectedTaskId(null);
      setExecutionPanelOpen(false);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const rawText = (overrideText ?? inputValue).trim();
    const filesSnapshot = [...pendingFiles];

    if (!rawText && filesSnapshot.length === 0) return;
    if (isAiThinking) return;

    if (!isAiConfigured(settings)) {
      setSettingsOpen(true);
      return;
    }

    const attachmentsMeta = filesSnapshot.map((f) => f.meta);
    const userMessage: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: rawText || "Biriktirilgan fayllarni qayta ishlab ber.",
      timestamp: Date.now(),
      attachments: attachmentsMeta.length > 0 ? attachmentsMeta : undefined,
    };

    let convId = activeConversationId;
    let priorMessages: ChatMessage[] = [];

    if (!convId || !conversations.some((c) => c.id === convId)) {
      convId = createId('conv');
      const newConv: Conversation = {
        id: convId,
        title: buildConversationTitle(userMessage.content, attachmentsMeta),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        messages: [userMessage],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(convId);
      priorMessages = [];
    } else {
      const existing = conversations.find((c) => c.id === convId);
      priorMessages = existing ? existing.messages : [];
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                updatedAt: Date.now(),
                messages: [...c.messages, userMessage],
              }
            : c
        )
      );
    }

    setInputValue('');
    setPendingFiles([]);
    setFileError(null);
    setActiveView('chat');
    setIsAiThinking(true);

    const controller = new AbortController();
    aiAbortRef.current = controller;

    // Build prompt history (including attachment metadata for the current turn)
    const turns: SimpleTurn[] = priorMessages
      .filter((m) => !m.isError)
      .slice(-14)
      .map((m) => {
        if (m.role === 'assistant' && m.task) {
          const taskNote = `[Avvalgi vazifa: ${m.task.taskName}, holat: ${m.task.statusLabel}${
            m.task.outputAssets.length > 0
              ? `, natijalar: ${m.task.outputAssets.map((a) => a.name).join(', ')}`
              : ''
          }]`;
          return { role: 'assistant', content: `${m.content}\n${taskNote}` };
        }
        return { role: m.role, content: m.content };
      });

    let currentPromptForAi = userMessage.content;
    if (attachmentsMeta.length > 0) {
      const fileLines = attachmentsMeta.map(
        (f) => `- ${f.name} (${formatBytes(f.size)}, type=${f.type}, mode=${f.uploadMode})`
      );
      currentPromptForAi += `\n\n[BIRIKTIRILGAN FAYLLAR]\n${fileLines.join('\n')}`;
    }
    turns.push({ role: 'user', content: currentPromptForAi });

    const targetConvId = convId;

    try {
      const aiRawText = await callAIProvider(
        settings,
        turns,
        buildSystemPrompt(),
        controller.signal
      );

      const { displayText, payload } = extractTaskPayload(aiRawText);

      // Normal direct response
      if (!payload) {
        const assistantMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: displayText,
          timestamp: Date.now(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? { ...c, updatedAt: Date.now(), messages: [...c.messages, assistantMsg] }
              : c
          )
        );
        return;
      }

      // Heavy task triggered — verify GitHub PAT & concurrency limit (max 1 active run)
      if (!isGitHubConfigured(settings)) {
        const warnMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: `${displayText}\n\nUshbu vazifani Ubuntu superkompyuterida bajarish uchun Sozlamalarda GitHub Personal Access Token (PAT) kiriting.`,
          timestamp: Date.now(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? { ...c, updatedAt: Date.now(), messages: [...c.messages, warnMsg] }
              : c
          )
        );
        setSettingsOpen(true);
        return;
      }

      if (runningTask) {
        const busyMsg: ChatMessage = {
          id: createId('msg'),
          role: 'assistant',
          content: `Hozirda "${runningTask.taskName}" vazifasi bajarilmoqda (${runningTask.statusLabel}). GitHub API limitlariga rioya qilish uchun bir vaqtda faqat 1 ta vazifa ishga tushiriladi. Avvalgi vazifa tugashini kuting yoki uni to'xtating.`,
          timestamp: Date.now(),
        };
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConvId
              ? { ...c, updatedAt: Date.now(), messages: [...c.messages, busyMsg] }
              : c
          )
        );
        setSelectedTaskId(runningTask.id);
        setExecutionPanelOpen(true);
        return;
      }

      const taskId = createId('task');
      const assistantMsgId = createId('msg');

      const initialTask: TaskExecution = {
        id: taskId,
        taskName: payload.task_name,
        owner: settings.githubUsername || '',
        repoUrl: '',
        phase: 'planning',
        statusLabel: 'Rejalashtirilmoqda...',
        summaryUz: payload.summary_uz,
        scriptFilename: payload.script_filename,
        scriptCode: payload.script_code,
        workflowYaml: payload.workflow_yaml,
        attachedFiles: attachmentsMeta,
        uploadProgress: null,
        healAttempt: 0,
        maxHealAttempts: MAX_HEAL_ATTEMPTS,
        startedAt: Date.now(),
        logs: [
          {
            id: createId('log'),
            timestamp: Date.now(),
            message: `Reja tayyor: ${payload.summary_uz}`,
            tone: 'info',
          },
        ],
        jobs: [],
        outputAssets: [],
        originalUserPrompt: currentPromptForAi,
      };

      const assistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: displayText,
        timestamp: Date.now(),
        task: initialTask,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? { ...c, updatedAt: Date.now(), messages: [...c.messages, assistantMsg] }
            : c
        )
      );
      setSelectedTaskId(taskId);
      setExecutionPanelOpen(true);
      setIsAiThinking(false);

      // Launch autonomous execution in background
      const taskController = new AbortController();
      taskAbortRef.current = taskController;
      activeTaskMetaRef.current = null;

      void executeAutonomousTask({
        settings,
        payload,
        rawFiles: filesSnapshot,
        originalUserPrompt: currentPromptForAi,
        signal: taskController.signal,
        initialTask,
        onUpdate: (nextTask) => updateTaskInConversation(targetConvId, assistantMsgId, nextTask),
        onRepoCreated: (owner, repo) => {
          activeTaskMetaRef.current = { owner, repo };
          if (!settings.githubUsername) {
            const updated = { ...settings, githubUsername: owner };
            setSettings(updated);
            saveSettings(updated);
          }
        },
      }).finally(() => {
        if (taskAbortRef.current === taskController) {
          taskAbortRef.current = null;
          activeTaskMetaRef.current = null;
        }
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      const errMsg: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: message,
        timestamp: Date.now(),
        isError: true,
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? { ...c, updatedAt: Date.now(), messages: [...c.messages, errMsg] }
            : c
        )
      );
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }
      setIsAiThinking(false);
    }
  };

  const handleManualHeal = (task: TaskExecution, pastedLog: string) => {
    if (runningTask) return;
    // Locate owning conversation & message
    let ownerConvId = '';
    let ownerMsgId = '';
    for (const conv of conversations) {
      for (const msg of conv.messages) {
        if (msg.task?.id === task.id) {
          ownerConvId = conv.id;
          ownerMsgId = msg.id;
          break;
        }
      }
      if (ownerConvId) break;
    }
    if (!ownerConvId || !ownerMsgId) return;

    const taskController = new AbortController();
    taskAbortRef.current = taskController;
    activeTaskMetaRef.current = { owner: task.owner, repo: task.taskName, runId: task.runId };

    void runManualHealRetry({
      settings,
      task,
      pastedErrorLog: pastedLog,
      signal: taskController.signal,
      onUpdate: (nextTask) => updateTaskInConversation(ownerConvId, ownerMsgId, nextTask),
    }).finally(() => {
      if (taskAbortRef.current === taskController) {
        taskAbortRef.current = null;
        activeTaskMetaRef.current = null;
      }
    });
  };

  const greetingName = useMemo(() => {
    const raw = (settings.githubName || '').trim();
    if (!raw) return '';
    return raw.split(/\s+/)[0];
  }, [settings.githubName]);

  const modelLabel = getActiveModelLabel(settings);
  const aiReady = isAiConfigured(settings);
  const ghReady = isGitHubConfigured(settings);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink">
      <Sidebar
        isOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        onCollapseDesktop={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        activeView={activeView}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onDeleteConversation={handleDeleteConversation}
        onOpenRepos={() => {
          setActiveView('repos');
          setExecutionPanelOpen(false);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={handleToggleTheme}
        settings={settings}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row 3-zone header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Yon panelni ochish"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            )}
            <span className="truncate text-sm font-medium text-ink">
              {activeView === 'repos'
                ? 'Repozitoriylar'
                : activeConversation
                ? activeConversation.title
                : 'Yangi suhbat'}
            </span>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-medium md:flex">
            <button
              type="button"
              onClick={() => setActiveView('chat')}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'chat' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Suhbat
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('repos');
                setExecutionPanelOpen(false);
              }}
              className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'repos' ? 'text-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Repozitoriylar
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {activeView === 'chat' && selectedTask ? (
              <button
                type="button"
                onClick={() => setExecutionPanelOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PanelRight className="h-3.5 w-3.5 text-ink-secondary" />
                <span>{executionPanelOpen ? 'Panelni yopish' : 'Bajarish paneli'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-ink-secondary" />
                <span>Sozlamalar</span>
              </button>
            )}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {activeView === 'chat' ? (
            <ChatView
              messages={activeConversation?.messages || []}
              inputValue={inputValue}
              onInputChange={setInputValue}
              onSend={handleSend}
              onStopAi={handleStopAi}
              pendingFiles={pendingFiles}
              onAddFiles={handleAddFiles}
              onRemoveFile={handleRemoveFile}
              isAiThinking={isAiThinking}
              isTaskRunning={Boolean(runningTask)}
              modelLabel={modelLabel}
              isAiReady={aiReady}
              isGitHubReady={ghReady}
              greetingName={greetingName}
              fileError={fileError}
              selectedTaskId={selectedTask?.id || null}
              onSelectTask={(id) => {
                setSelectedTaskId(id);
                setExecutionPanelOpen(true);
              }}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenRepos={() => {
                setActiveView('repos');
                setExecutionPanelOpen(false);
              }}
            />
          ) : (
            <RepoManager
              githubPat={settings.githubPat}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          )}

          {activeView === 'chat' && (
            <ExecutionPanel
              task={selectedTask}
              isOpen={executionPanelOpen}
              onClose={() => setExecutionPanelOpen(false)}
              onCancelTask={handleCancelActiveTask}
              onManualHeal={handleManualHeal}
              isAnyTaskRunning={Boolean(runningTask)}
            />
          )}
        </div>
      </div>

      <SettingsDrawer
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
        onClearCredentials={handleClearCredentials}
      />
    </div>
  );
}

export default App;
