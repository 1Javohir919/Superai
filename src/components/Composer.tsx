import React, { useEffect, useRef } from 'react';
import { ArrowUp, FileText, Paperclip, Square, X } from 'lucide-react';
import { AttachedFileMeta } from '../types';
import { formatBytes } from '../lib/format';

export interface PendingFile {
  meta: AttachedFileMeta;
  file: File;
}

interface ComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSend: () => void;
  onStop?: () => void;
  pendingFiles: PendingFile[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  isBusy: boolean;
  isTaskRunning: boolean;
  modelLabel: string;
  placeholder?: string;
  fileError?: string | null;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  pendingFiles,
  onAddFiles,
  onRemoveFile,
  isBusy,
  isTaskRunning,
  modelLabel,
  placeholder = "Savolingizni yozing yoki superkompyuter uchun vazifa bering...",
  fileError,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const canSend = (value.trim().length > 0 || pendingFiles.length > 0) && !isBusy;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) onSend();
    }
  };

  return (
    <div className="w-full">
      <div className="rounded-2xl border border-line-strong bg-surface transition-colors focus-within:border-ink-muted">
        {pendingFiles.length > 0 && (
          <div className="flex flex-col divide-y divide-line border-b border-line px-4 py-2">
            {pendingFiles.map(({ meta }) => (
              <div key={meta.id} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <div className="flex min-w-0 items-center gap-2 text-ink">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                  <span className="truncate font-medium">{meta.name}</span>
                  <span className="shrink-0 font-mono tabular-nums text-ink-muted">
                    {formatBytes(meta.size)}
                  </span>
                  <span aria-hidden="true" className="text-ink-muted">
                    ·
                  </span>
                  <span className="shrink-0 text-ink-muted">
                    {meta.uploadMode === 'repo' ? 'Repozitoriyga' : 'Release asset'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveFile(meta.id)}
                  aria-label={`${meta.name} faylini olib tashlash`}
                  className="shrink-0 rounded-md p-1 text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="px-4 pt-3.5 pb-2">
          <textarea
            ref={textareaRef}
            rows={2}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-3 px-3 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isBusy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              title="Istalgan fayl biriktirish (2 GB gacha)"
            >
              <Paperclip className="h-4 w-4" />
              <span>Fayl biriktirish</span>
            </button>
            <span className="hidden truncate text-xs text-ink-muted sm:inline">
              {modelLabel}
              {isTaskRunning ? " · 1 ta vazifa bajarilmoqda" : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isBusy && onStop ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="To'xtatish"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-ink transition-colors hover:bg-accent-hover cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Yuborish"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-ink transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {fileError && (
        <p className="mt-2 text-xs text-red-700 dark:text-red-400">{fileError}</p>
      )}
    </div>
  );
};
