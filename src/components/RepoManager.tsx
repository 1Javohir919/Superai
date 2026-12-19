import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, Loader2, RefreshCw, Search, Trash2 } from 'lucide-react';
import { GitHubRepoItem } from '../types';
import { deleteRepo, listUserRepos } from '../lib/github';
import { formatBytes, formatRelativeDateUz } from '../lib/format';

interface RepoManagerProps {
  githubPat: string;
  onOpenSettings: () => void;
}

type RepoFilter = 'all' | 'tasks';

export const RepoManager: React.FC<RepoManagerProps> = ({ githubPat, onOpenSettings }) => {
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RepoFilter>('tasks');
  const [search, setSearch] = useState('');
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hasPat = githubPat.trim().length > 0;

  const fetchRepos = useCallback(async () => {
    if (!hasPat) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const data = await listUserRepos(githubPat);
      setRepos(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [githubPat, hasPat]);

  useEffect(() => {
    if (hasPat) {
      fetchRepos();
    } else {
      setRepos([]);
    }
  }, [hasPat, fetchRepos]);

  const taskRepoCount = useMemo(
    () => repos.filter((r) => r.name.startsWith('ai-task-')).length,
    [repos]
  );

  const filteredRepos = useMemo(() => {
    const query = search.trim().toLowerCase();
    return repos.filter((repo) => {
      if (filter === 'tasks' && !repo.name.startsWith('ai-task-')) return false;
      if (query && !repo.name.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [repos, filter, search]);

  const handleDelete = async (repo: GitHubRepoItem) => {
    setDeletingId(repo.id);
    setError(null);
    setNotice(null);
    try {
      await deleteRepo(githubPat, repo.owner.login, repo.name);
      setRepos((prev) => prev.filter((r) => r.id !== repo.id));
      setConfirmId(null);
      setNotice(`"${repo.name}" repozitoriyi muvaffaqiyatli o'chirildi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
      <div className="mx-auto w-full max-w-4xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <h1 className="font-serif text-2xl font-normal tracking-tight text-ink">
              Repozitoriylarni boshqarish (Tozalash)
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">
              Natijalarni yuklab olgandan so'ng vaqtinchalik <span className="font-mono">ai-task-*</span>{' '}
              repozitoriylarini bu yerdan o'chiring. O'chirish uchun tokeningizda{' '}
              <span className="font-mono">delete_repo</span> huquqi bo'lishi kerak.
            </p>
          </div>
          {hasPat && (
            <button
              type="button"
              onClick={fetchRepos}
              disabled={loading}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-surface-hover disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yangilash</span>
            </button>
          )}
        </div>

        {!hasPat ? (
          <div className="rounded-2xl border border-line bg-surface px-6 py-12 text-center">
            <p className="text-sm font-medium text-ink">GitHub hisobi ulanmagan</p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">
              Repozitoriylar ro'yxatini ko'rish va eski vazifalarni o'chirish uchun Sozlamalarda
              GitHub Personal Access Token (PAT) kiriting.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-5 inline-flex h-9 items-center rounded-lg bg-accent px-4 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover cursor-pointer"
            >
              Sozlamalarni ochish
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-lg bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setFilter('tasks')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === 'tasks' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Vazifa repolari ({taskRepoCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === 'all' ? 'bg-surface text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Barchasi ({repos.length})
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nomi bo'yicha qidirish..."
                  className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-ink-muted focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-line bg-surface px-4 py-3 text-xs text-red-700 dark:text-red-400">
                {error}
              </div>
            )}

            {notice && (
              <div className="rounded-xl border border-line bg-surface px-4 py-3 text-xs text-emerald-700 dark:text-emerald-400">
                {notice}
              </div>
            )}

            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              {loading && repos.length === 0 ? (
                <div className="divide-y divide-line">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="flex items-center justify-between px-5 py-4">
                      <div className="space-y-2">
                        <div className="h-3.5 w-44 rounded bg-surface-muted" />
                        <div className="h-3 w-64 rounded bg-surface-muted" />
                      </div>
                      <div className="h-8 w-20 rounded-lg bg-surface-muted" />
                    </div>
                  ))}
                </div>
              ) : filteredRepos.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm text-ink-secondary">
                    {filter === 'tasks'
                      ? "Vaqtinchalik ai-task-* repozitoriylari topilmadi."
                      : "Qidiruvga mos repozitoriylar topilmadi."}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {filteredRepos.map((repo) => {
                    const isTaskRepo = repo.name.startsWith('ai-task-');
                    const isConfirming = confirmId === repo.id;
                    const isDeleting = deletingId === repo.id;

                    return (
                      <li
                        key={repo.id}
                        className={`flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors ${
                          isTaskRepo ? 'bg-surface-muted/55' : 'hover:bg-surface-muted/30'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <a
                              href={repo.html_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[13px] font-medium text-ink hover:underline underline-offset-4"
                            >
                              <span className="truncate">{repo.name}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-ink-muted" />
                            </a>
                          </div>
                          <p className="mt-1 text-xs text-ink-muted tabular-nums">
                            {isTaskRepo && (
                              <>
                                <span className="font-medium text-amber-800 dark:text-amber-300">
                                  Vaqtinchalik vazifa
                                </span>
                                <span aria-hidden="true"> · </span>
                              </>
                            )}
                            <span>{repo.private ? 'Shaxsiy' : 'Ommaviy'}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{formatBytes(repo.size * 1024)}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{formatRelativeDateUz(repo.created_at)}</span>
                          </p>
                          {repo.description && (
                            <p className="mt-0.5 truncate text-xs text-ink-secondary">
                              {repo.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmId(null)}
                                className="inline-flex h-8 items-center rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Bekor qilish
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDelete(repo)}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-700 px-3 text-xs font-medium text-white transition-colors hover:bg-red-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {isDeleting && <Loader2 className="h-3 w-3 animate-spin" />}
                                <span>Tasdiqlash</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmId(repo.id)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-red-300 hover:text-red-700 dark:hover:border-red-800 dark:hover:text-red-400 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>O'chirish</span>
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
