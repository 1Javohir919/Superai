import React from 'react';
import {
  FolderGit2,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import { AppSettings, Conversation } from '../types';
import { formatRelativeDateUz } from '../lib/format';

interface SidebarProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  activeView: 'chat' | 'repos';
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenRepos: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  settings: AppSettings;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onCloseMobile,
  onCollapseDesktop,
  conversations,
  activeConversationId,
  activeView,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onOpenRepos,
  onOpenSettings,
  onToggleTheme,
  settings,
}) => {
  const sidebarBody = (
    <aside className="flex h-full w-[264px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="flex h-14 items-center justify-between px-4">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="font-serif text-xl font-medium tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          Ufq
        </button>
        <button
          type="button"
          onClick={() => {
            onCollapseDesktop();
            onCloseMobile();
          }}
          aria-label="Yon panelni yopish"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink cursor-pointer"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex h-10 w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-hover whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MessageSquarePlus className="h-4 w-4 text-ink-secondary" />
          <span>Yangi suhbat</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-1">
        <p className="px-2 pb-1.5 text-xs font-medium text-ink-muted">So'nggi suhbatlar</p>
        {conversations.length === 0 ? (
          <p className="px-2 py-4 text-xs leading-relaxed text-ink-muted">
            Hali suhbatlar yo'q. Yangi savol bering yoki vazifa yuboring.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {conversations.map((conv) => {
              const isActive = activeView === 'chat' && conv.id === activeConversationId;
              return (
                <li key={conv.id} className="group relative flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      onCloseMobile();
                    }}
                    className={`flex min-w-0 flex-1 flex-col rounded-lg px-2.5 py-2 pr-8 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-surface-hover text-ink'
                        : 'text-ink-secondary hover:bg-surface-hover/70 hover:text-ink'
                    }`}
                  >
                    <span className="truncate text-[13px] font-medium">{conv.title}</span>
                    <span className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                      {formatRelativeDateUz(conv.updatedAt)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    aria-label="Suhbatni o'chirish"
                    className="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted opacity-0 transition-opacity hover:bg-surface hover:text-red-700 group-hover:opacity-100 focus-visible:opacity-100 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-line p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenRepos();
            onCloseMobile();
          }}
          className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            activeView === 'repos'
              ? 'bg-surface-hover text-ink'
              : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <FolderGit2 className="h-4 w-4 text-ink-muted" />
          <span>Repozitoriylar</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Settings className="h-4 w-4 text-ink-muted" />
          <span>Sozlamalar</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface-hover hover:text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          {settings.theme === 'dark' ? (
            <Sun className="h-4 w-4 text-ink-muted" />
          ) : (
            <Moon className="h-4 w-4 text-ink-muted" />
          )}
          <span>{settings.theme === 'dark' ? "Yorug' mavzu" : 'Tungi mavzu'}</span>
        </button>

        {settings.githubUsername && (
          <div className="mt-2 flex items-center gap-2.5 border-t border-line pt-2.5 px-2">
            {settings.githubAvatarUrl ? (
              <img
                src={settings.githubAvatarUrl}
                alt={settings.githubUsername}
                referrerPolicy="no-referrer"
                className="h-6 w-6 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-medium text-ink">
                {settings.githubUsername[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink">@{settings.githubUsername}</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className={`hidden lg:block h-full shrink-0 ${isOpen ? 'w-[264px]' : 'w-0 overflow-hidden'}`}>
        {isOpen && sidebarBody}
      </div>

      {/* Mobile slide-over sidebar */}
      {isOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
};
