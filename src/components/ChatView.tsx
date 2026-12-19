import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';
import { ChatMessage, TaskExecution } from '../types';
import { formatBytes, formatDuration } from '../lib/format';
import { Composer, PendingFile } from './Composer';
import { MarkdownText } from './MarkdownText';

interface ChatViewProps {
  messages: ChatMessage[];
  inputValue: string;
  onInputChange: (next: string) => void;
  onSend: (overrideText?: string) => void;
  onStopAi: () => void;
  pendingFiles: PendingFile[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  isAiThinking: boolean;
  isTaskRunning: boolean;
  modelLabel: string;
  isAiReady: boolean;
  isGitHubReady: boolean;
  greetingName: string;
  fileError: string | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenSettings: () => void;
  onOpenRepos: () => void;
}

const STARTER_PROMPTS = [
  {
    title: '3D sahna render qilish',
    subtitle: 'Blender · 1080p PNG',
    prompt:
      "Blender yordamida minimalist keramik vaza va yumshoq yorug'likli 3D sahna yaratib, 1080p PNG formatda render qilib ber.",
  },
  {
    title: 'Videoni siqish va konvertatsiya',
    subtitle: 'FFmpeg · 720p H.264',
    prompt:
      "Biriktirilgan videoni FFmpeg orqali 720p H.264 (MP4) formatiga sifatini saqlagan holda siqib ber.",
  },
  {
    title: "Ma'lumotlarni tahlil qilish",
    subtitle: 'Python · Grafik va CSV',
    prompt:
      "Python bilan 1000 qatorlik sintetik savdo jadvali yaratib, oylik o'sish grafigi (PNG) va qisqa hisobot (CSV) tayyorla.",
  },
  {
    title: "Oddiy tushuntirish so'rash",
    subtitle: "To'g'ridan-to'g'ri javob",
    prompt:
      "GitHub Actions qanday qilib bepul Linux muhiti beradi va 14 GB disk cheklovidan qanday oqilona foydalanish mumkin?",
  },
];

function TaskInlineCard({
  task,
  isSelected,
  onSelect,
  onOpenRepos,
}: {
  task: TaskExecution;
  isSelected: boolean;
  onSelect: () => void;
  onOpenRepos: () => void;
}) {
  const isActive =
    task.phase === 'planning' ||
    task.phase === 'provisioning' ||
    task.phase === 'running' ||
    task.phase === 'healing';

  const durationText = task.finishedAt
    ? formatDuration(task.finishedAt - task.startedAt)
    : task.uploadProgress
    ? `Yuklanmoqda ${task.uploadProgress.percent}%`
    : 'Jarayonda';

  return (
    <div className="mt-4 space-y-3">
      <button
        type="button"
        onClick={onSelect}
        className={`flex w-full items-center justify-between gap-4 rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
          isSelected
            ? 'border-ink-muted bg-surface'
            : 'border-line bg-surface hover:border-line-strong'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          {isActive && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-ink" />}
          {task.phase === 'completed' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
          )}
          {(task.phase === 'failed' || task.phase === 'cancelled') && (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-700 dark:text-red-400" />
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{task.statusLabel}</p>
            <p className="mt-0.5 truncate text-xs text-ink-muted tabular-nums">
              <span className="font-mono">{task.taskName}</span>
              <span aria-hidden="true"> · </span>
              <span>{durationText}</span>
              {task.healAttempt > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>
                    Tuzatish {task.healAttempt}/{task.maxHealAttempts}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary whitespace-nowrap shrink-0">
          <span>Tafsilotlar</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </button>

      {task.phase === 'completed' && task.outputAssets.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <div className="divide-y divide-line">
            {task.outputAssets.map((asset) => (
              <div
                key={asset.id}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-ink-muted" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{asset.name}</p>
                    <p className="font-mono text-xs tabular-nums text-ink-muted">
                      {formatBytes(asset.size)}
                    </p>
                  </div>
                </div>
                <a
                  href={asset.downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={asset.name}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Yuklab olish</span>
                </a>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-muted/60 px-4 py-2 text-xs text-ink-muted">
            <span>Natijalarni saqlab olgach, vaqtinchalik repozitoriyni o'chirishingiz mumkin.</span>
            <button
              type="button"
              onClick={onOpenRepos}
              className="font-medium text-ink-secondary underline decoration-line-strong underline-offset-4 hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
            >
              Tozalash
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  inputValue,
  onInputChange,
  onSend,
  onStopAi,
  pendingFiles,
  onAddFiles,
  onRemoveFile,
  isAiThinking,
  isTaskRunning,
  modelLabel,
  isAiReady,
  isGitHubReady,
  greetingName,
  fileError,
  selectedTaskId,
  onSelectTask,
  onOpenSettings,
  onOpenRepos,
}) => {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isAiThinking]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  const isEmpty = messages.length === 0;
  const setupMissing = !isAiReady || !isGitHubReady;

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-ink-muted bg-canvas/90">
          <div className="flex flex-col items-center gap-2 text-center">
            <Upload className="h-6 w-6 text-ink" />
            <p className="text-sm font-medium text-ink">Fayllarni shu yerga tashlang</p>
            <p className="text-xs text-ink-muted">
              25 MB gacha repoga, 2 GB gacha GitHub Release ga yuklanadi
            </p>
          </div>
        </div>
      )}

      {isEmpty ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10 sm:px-8">
          <div className="w-full max-w-2xl">
            <div className="mb-8 text-center">
              <h1 className="font-serif text-[clamp(1.85rem,3.4vw,2.65rem)] font-normal tracking-tight text-ink text-balance">
                {greetingName ? `Qanday vazifani bajaramiz, ${greetingName}?` : 'Qanday vazifani bajaramiz?'}
              </h1>
              <p className="mt-2.5 text-sm text-ink-muted">
                Ubuntu Linux superkompyuter ko'prigi · 4 vCPU · 16 GB RAM · 14 GB SSD
              </p>
            </div>

            <Composer
              value={inputValue}
              onChange={onInputChange}
              onSend={() => onSend()}
              onStop={onStopAi}
              pendingFiles={pendingFiles}
              onAddFiles={onAddFiles}
              onRemoveFile={onRemoveFile}
              isBusy={isAiThinking}
              isTaskRunning={isTaskRunning}
              modelLabel={modelLabel}
              fileError={fileError}
            />

            {setupMissing && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-muted px-4 py-2.5 text-xs text-ink-secondary">
                <span>
                  {!isAiReady && !isGitHubReady
                    ? "Boshlash uchun Sozlamalarda AI API kaliti va GitHub PAT kiriting."
                    : !isAiReady
                    ? "Suhbatlashish uchun AI API kalitini kiriting."
                    : "Og'ir vazifalarni ishga tushirish uchun GitHub PAT kiriting."}
                </span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sozlamalarni ochish
                </button>
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => onInputChange(item.prompt)}
                  className="flex flex-col items-start rounded-xl border border-line bg-surface/70 px-4 py-3 text-left transition-colors hover:border-line-strong hover:bg-surface cursor-pointer"
                >
                  <span className="text-[13px] font-medium text-ink">{item.title}</span>
                  <span className="mt-0.5 text-xs text-ink-muted">{item.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto flex w-full max-w-3xl flex-col space-y-7">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl bg-surface-muted px-4 py-3 text-[15px] leading-relaxed text-ink">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="mb-2 space-y-1 border-b border-line pb-2">
                          {msg.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="flex items-center gap-2 text-xs text-ink-secondary"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                              <span className="truncate font-medium">{att.name}</span>
                              <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-muted">
                                {formatBytes(att.size)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="w-full min-w-0">
                      {msg.isError ? (
                        <div className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-red-700 dark:text-red-400">
                          {msg.content}
                        </div>
                      ) : (
                        <MarkdownText content={msg.content} />
                      )}

                      {msg.task && (
                        <TaskInlineCard
                          task={msg.task}
                          isSelected={selectedTaskId === msg.task.id}
                          onSelect={() => onSelectTask(msg.task!.id)}
                          onOpenRepos={onOpenRepos}
                        />
                      )}
                    </div>
                  )}
                </div>
              ))}

              {isAiThinking && (
                <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Rejalashtirilmoqda...</span>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          <div className="shrink-0 bg-canvas px-4 pt-2 pb-4 sm:px-8">
            <div className="mx-auto w-full max-w-3xl">
              <Composer
                value={inputValue}
                onChange={onInputChange}
                onSend={() => onSend()}
                onStop={onStopAi}
                pendingFiles={pendingFiles}
                onAddFiles={onAddFiles}
                onRemoveFile={onRemoveFile}
                isBusy={isAiThinking}
                isTaskRunning={isTaskRunning}
                modelLabel={modelLabel}
                placeholder="Javob yozing yoki yangi vazifa bering..."
                fileError={fileError}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
