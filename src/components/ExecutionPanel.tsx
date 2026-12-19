import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { TaskExecution, TaskPhase } from '../types';
import { formatBytes, formatShortClock, formatTimeOfDay } from '../lib/format';

interface ExecutionPanelProps {
  task: TaskExecution | null;
  isOpen: boolean;
  onClose: () => void;
  onCancelTask: () => void;
  onManualHeal: (task: TaskExecution, pastedLog: string) => void;
  isAnyTaskRunning: boolean;
}

type ViewerTab = 'progress' | 'script' | 'workflow';

const STEP_ORDER: Array<{ key: 'planning' | 'provisioning' | 'running' | 'completed'; label: string }> = [
  { key: 'planning', label: 'Rejalashtirilmoqda...' },
  { key: 'provisioning', label: 'Virtual kompyuter ochilmoqda...' },
  { key: 'running', label: 'Bajarilmoqda...' },
  { key: 'completed', label: 'Tayyor' },
];

function getStepState(
  stepKey: 'planning' | 'provisioning' | 'running' | 'completed',
  phase: TaskPhase
): 'done' | 'active' | 'pending' | 'error' {
  const rank: Record<string, number> = {
    planning: 0,
    provisioning: 1,
    running: 2,
    healing: 2,
    completed: 3,
    failed: 2,
    cancelled: 2,
  };
  const stepRank = rank[stepKey];
  const currentRank = rank[phase];

  if (phase === 'completed') return 'done';
  if (phase === 'failed' && stepRank === 2) return 'error';
  if (phase === 'cancelled' && stepRank === 2) return 'error';
  if (stepRank < currentRank) return 'done';
  if (stepRank === currentRank) return 'active';
  return 'pending';
}

export const ExecutionPanel: React.FC<ExecutionPanelProps> = ({
  task,
  isOpen,
  onClose,
  onCancelTask,
  onManualHeal,
  isAnyTaskRunning,
}) => {
  const [activeTab, setActiveTab] = useState<ViewerTab>('progress');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [pastedLog, setPastedLog] = useState('');

  useEffect(() => {
    setActiveTab('progress');
    setPastedLog('');
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    if (task.finishedAt) {
      setElapsedMs(task.finishedAt - task.startedAt);
      return;
    }
    const tick = () => setElapsedMs(Date.now() - task.startedAt);
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [task?.id, task?.startedAt, task?.finishedAt]);

  if (!isOpen || !task) return null;

  const isRunning =
    task.phase === 'planning' ||
    task.phase === 'provisioning' ||
    task.phase === 'running' ||
    task.phase === 'healing';

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Ignore
    }
  };

  const panelContent = (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface xl:w-[460px] lg:w-[410px]">
      {/* Header */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4">
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-medium text-ink">{task.taskName}</p>
          <p className="truncate text-[11px] text-ink-muted tabular-nums">
            {task.statusLabel} · {formatShortClock(elapsedMs)}
            {task.healAttempt > 0 ? ` · Tuzatish ${task.healAttempt}/${task.maxHealAttempts}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isRunning && (
            <button
              type="button"
              onClick={onCancelTask}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>To'xtatish</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Panelni yopish"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1">
          {(
            [
              { id: 'progress', label: 'Jarayon' },
              { id: 'script', label: 'Skript' },
              { id: 'workflow', label: 'Workflow' },
            ] as Array<{ id: ViewerTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-surface text-ink'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-ink-muted shrink-0">
          {task.repoUrl && (
            <a
              href={task.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              <span>Repo</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {task.runUrl && (
            <a
              href={task.runUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-ink whitespace-nowrap shrink-0"
            >
              <span>Actions</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-5">
        {activeTab === 'progress' && (
          <div className="space-y-6">
            <div>
              <p className="text-sm leading-relaxed text-ink-secondary">{task.summaryUz}</p>
            </div>

            {/* 4-step live stepper */}
            <ol className="space-y-3 border-y border-line py-4">
              {STEP_ORDER.map((step) => {
                const state = getStepState(step.key, task.phase);
                return (
                  <li key={step.key} className="flex items-center gap-3 text-sm">
                    {state === 'done' && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    )}
                    {state === 'active' && (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-ink" />
                    )}
                    {state === 'error' && (
                      <AlertCircle className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
                    )}
                    {state === 'pending' && (
                      <Circle className="h-4 w-4 shrink-0 text-line-strong" />
                    )}
                    <span
                      className={
                        state === 'active' || state === 'done'
                          ? 'font-medium text-ink'
                          : state === 'error'
                          ? 'font-medium text-red-700 dark:text-red-400'
                          : 'text-ink-muted'
                      }
                    >
                      {step.label}
                    </span>
                  </li>
                );
              })}
            </ol>

            {/* Self-healing note */}
            {task.phase === 'healing' && (
              <div className="rounded-xl border border-line bg-surface-muted px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                Xatolik aniqlandi. AI loglarni tahlil qilib, skriptni avtomatik tuzatmoqda (
                {task.healAttempt}/{task.maxHealAttempts}-urinish).
              </div>
            )}

            {/* Large file release upload progress */}
            {task.uploadProgress && (
              <div className="space-y-2 rounded-xl border border-line bg-surface-muted p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-ink">
                    Yuklanmoqda: {task.uploadProgress.fileName}
                  </span>
                  <span className="font-mono tabular-nums text-ink-muted">
                    {task.uploadProgress.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full bg-accent transition-transform duration-150 origin-left"
                    style={{ transform: `scaleX(${task.uploadProgress.percent / 100})` }}
                  />
                </div>
                <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                  {formatBytes(task.uploadProgress.loaded)} / {formatBytes(task.uploadProgress.total)}
                </p>
              </div>
            )}

            {/* Output Download Cards */}
            {task.outputAssets.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-ink">Natija fayllari</h3>
                <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                  {task.outputAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between gap-3 bg-surface-muted/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-ink">{asset.name}</p>
                        <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                          {formatBytes(asset.size)}
                        </p>
                      </div>
                      <a
                        href={asset.downloadUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={asset.name}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Yuklab olish</span>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Live GitHub Actions Job Steps */}
            {task.jobs.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-ink">GitHub Actions bosqichlari</h3>
                {task.jobs.map((job) => (
                  <div key={job.id} className="space-y-1.5">
                    <p className="text-xs font-medium text-ink-secondary">{job.name}</p>
                    <ul className="space-y-1">
                      {job.steps.map((s) => (
                        <li
                          key={s.number}
                          className="flex items-center justify-between gap-2 py-0.5 text-xs"
                        >
                          <span className="truncate text-ink-secondary">
                            <span className="mr-1.5 font-mono text-[11px] tabular-nums text-ink-muted">
                              {s.number}.
                            </span>
                            {s.name}
                          </span>
                          <span
                            className={`shrink-0 font-mono text-[11px] ${
                              s.conclusion === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : s.conclusion === 'failure'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-ink-muted'
                            }`}
                          >
                            {s.conclusion || s.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {/* Last error log & optional manual log paste for CORS fallback */}
            {(task.phase === 'failed' || task.lastErrorLog) && (
              <div className="space-y-3 border-t border-line pt-4">
                {task.errorMessage && (
                  <p className="text-xs font-medium text-red-700 dark:text-red-400">
                    {task.errorMessage}
                  </p>
                )}
                {task.lastErrorLog && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-ink">So'nggi xatolik tafsiloti</p>
                    <pre className="max-h-48 overflow-auto rounded-xl border border-line bg-surface-muted p-3 font-mono text-[11px] leading-relaxed text-ink-secondary whitespace-pre-wrap">
                      {task.lastErrorLog}
                    </pre>
                  </div>
                )}

                {task.phase === 'failed' && task.owner && task.taskName && (
                  <div className="space-y-2">
                    <label className="block text-xs text-ink-secondary">
                      {task.rawLogCorsBlocked
                        ? "Brauzer CORS cheklovi tufayli to'liq xom log o'qilmadi. GitHub Actions dan xatolik matnini nusxalab shu yerga qo'ysangiz, AI uni tuzatib qayta ishga tushiradi:"
                        : "Qo'shimcha xatolik matni bilan qayta tuzatish:"}
                    </label>
                    <textarea
                      rows={3}
                      value={pastedLog}
                      onChange={(e) => setPastedLog(e.target.value)}
                      placeholder="GitHub Actions xatolik logini shu yerga joylashtiring..."
                      className="w-full rounded-xl border border-line bg-surface-muted p-2.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isAnyTaskRunning || !pastedLog.trim()}
                      onClick={() => {
                        onManualHeal(task, pastedLog.trim());
                        setPastedLog('');
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Log bilan qayta tuzatish</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Activity Timeline */}
            <div className="space-y-2 border-t border-line pt-4">
              <h3 className="text-xs font-semibold text-ink">Faoliyat jurnali</h3>
              <ul className="space-y-1.5">
                {task.logs.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-2.5 text-xs leading-relaxed">
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted pt-0.5">
                      {formatTimeOfDay(entry.timestamp)}
                    </span>
                    <span
                      className={
                        entry.tone === 'error'
                          ? 'text-red-700 dark:text-red-400'
                          : entry.tone === 'warning'
                          ? 'text-amber-800 dark:text-amber-300'
                          : entry.tone === 'success'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-ink-secondary'
                      }
                    >
                      {entry.message}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'script' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium text-ink">{task.scriptFilename}</span>
              <button
                type="button"
                onClick={() => handleCopy('script', task.scriptCode)}
                className="inline-flex items-center gap-1.5 text-xs text-ink-secondary hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'script' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'script' ? 'Nusxalandi' : 'Nusxalash'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-line bg-surface-muted p-4 font-mono text-[12px] leading-relaxed text-ink">
              <code>{task.scriptCode}</code>
            </pre>
          </div>
        )}

        {activeTab === 'workflow' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-medium text-ink">.github/workflows/run.yml</span>
              <button
                type="button"
                onClick={() => handleCopy('workflow', task.workflowYaml)}
                className="inline-flex items-center gap-1.5 text-xs text-ink-secondary hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'workflow' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'workflow' ? 'Nusxalandi' : 'Nusxalash'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-line bg-surface-muted p-4 font-mono text-[12px] leading-relaxed text-ink">
              <code>{task.workflowYaml}</code>
            </pre>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full shrink-0 lg:block">{panelContent}</div>
      <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
          onClick={onClose}
          aria-hidden="true"
        />
        <div className="relative z-10 h-full w-full max-w-md">{panelContent}</div>
      </div>
    </>
  );
};
