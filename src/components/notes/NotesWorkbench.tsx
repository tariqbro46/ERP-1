import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Loader2,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { cn } from '../../lib/utils';
import { NotesUiConfig } from './NotesConfigModal';

export interface WorkspaceNote {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: boolean;
  date: string;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export const NOTE_CATEGORIES = ['General', 'Tax', 'Vendor', 'Audit', 'Reminder'] as const;

interface NotesWorkbenchProps {
  notes: WorkspaceNote[];
  filteredNotes: WorkspaceNote[];
  activeNote: WorkspaceNote | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterMode: string;
  onFilterModeChange: (mode: string) => void;
  loading: boolean;
  saving: boolean;
  lastSyncedLabel: string;
  uiConfig: NotesUiConfig;
  onOpenConfig: () => void;
  onRefresh: () => void;
  onSelectNote: (note: WorkspaceNote | null) => void;
  onAddNote: () => void;
  onUpdateNote: (id: string, field: keyof WorkspaceNote, value: any) => void;
  onSaveNow: (note: WorkspaceNote) => void;
  onRequestDelete: (note: WorkspaceNote) => void;
  onExportTxt: (note: WorkspaceNote) => void;
}

export const NotesWorkbench: React.FC<NotesWorkbenchProps> = ({
  notes,
  filteredNotes,
  activeNote,
  searchQuery,
  onSearchChange,
  filterMode,
  onFilterModeChange,
  loading,
  saving,
  lastSyncedLabel,
  uiConfig,
  onOpenConfig,
  onRefresh,
  onSelectNote,
  onAddNote,
  onUpdateNote,
  onSaveNow,
  onRequestDelete,
  onExportTxt,
}) => {
  const { t } = useLanguage();
  const pinnedCount = notes.filter((n) => n.pinned).length;
  const activeContent = activeNote?.content || '';
  const wordCount = activeContent.trim() ? activeContent.trim().split(/\s+/).length : 0;
  const charCount = activeContent.length;

  const getCategoryLabel = (cat: string) => {
    const key = `notesWb.cat.${cat}`;
    const resolved = t(key);
    return resolved || cat;
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-3.5rem)] bg-background text-foreground overflow-hidden">
      {/* Sticky Workbench Toolbar */}
      <div className="shrink-0 bg-card border-b border-border px-4 sm:px-6 py-3 z-20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
              <StickyNote className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-foreground truncate">
                {t('notesWb.title')}
              </h1>
              <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                {t('notesWb.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t('notesWb.searchPlaceholder')}
                className="pl-8 pr-7 py-1.5 bg-background border border-border rounded-lg text-xs text-foreground placeholder:text-muted-foreground w-48 sm:w-64 focus:outline-none focus:border-primary"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={t('common.clear')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {uiConfig.showCategoryFilter && (
              <select
                value={filterMode}
                onChange={(e) => onFilterModeChange(e.target.value)}
                aria-label={t('notesWb.categoryLabel')}
                className="px-2.5 py-1.5 bg-background border border-border rounded-lg text-xs font-medium text-foreground focus:outline-none focus:border-primary"
              >
                <option value="all">{t('notesWb.filterAll')}</option>
                <option value="pinned">{t('notesWb.filterPinned')}</option>
                {NOTE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {getCategoryLabel(cat)}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span className="hidden md:inline">{t('common.refresh')}</span>
            </button>

            <button
              type="button"
              onClick={onAddNote}
              className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('notesWb.newNote')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenConfig}
              className={cn(
                'px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                uiConfig.enableStripeView
                  ? 'border-emerald-600/40 bg-emerald-600/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-border bg-background hover:bg-muted text-foreground'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('settingsWb.configure')}</span>
            </button>
          </div>
        </div>

        {/* Toggleable Summary Strip */}
        {uiConfig.showSummaryStrip && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 pt-3 border-t border-border/70">
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('notesWb.totalNotes')}</span>
              <span className="text-sm font-bold tabular-nums text-foreground">{notes.length}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('notesWb.pinnedNotes')}</span>
              <span className="text-sm font-bold tabular-nums text-amber-600 dark:text-amber-400">{pinnedCount}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('notesWb.filteredNotes')}</span>
              <span className="text-sm font-bold tabular-nums text-primary">{filteredNotes.length}</span>
            </div>
            <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center justify-between">
              <span className="text-[11px] font-medium text-muted-foreground">{t('notesWb.lastUpdated')}</span>
              <span className="text-xs font-semibold text-foreground inline-flex items-center gap-1">
                {saving ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-primary" />
                    <span>{t('notesWb.saving')}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                    <span className="truncate max-w-[110px]">{lastSyncedLabel}</span>
                  </>
                )}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Memo Ledger Sidebar */}
        <div
          className={cn(
            'w-full lg:w-80 shrink-0 border-r border-border bg-card/40 flex flex-col min-h-0',
            activeNote && 'hidden lg:flex'
          )}
        >
          <div className="flex-1 overflow-y-auto divide-y divide-border/60">
            {loading && notes.length === 0 ? (
              <div className="py-12 flex items-center justify-center text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                {t('notesWb.noSearchMatches')}
              </div>
            ) : (
              filteredNotes.map((note, idx) => {
                const isSelected = activeNote?.id === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => onSelectNote(note)}
                    className={cn(
                      'px-4 py-3 cursor-pointer transition-colors group border-l-2',
                      isSelected
                        ? 'bg-primary/10 border-l-primary'
                        : uiConfig.enableStripeView && idx % 2 === 1
                          ? 'bg-muted/35 border-l-transparent hover:bg-muted/60'
                          : 'border-l-transparent hover:bg-muted/40'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {note.pinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                          <h3 className="text-xs font-bold text-foreground truncate">
                            {note.title || t('notesWb.untitled')}
                          </h3>
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1">
                          {note.content || t('notesWb.contentPlaceholder')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateNote(note.id, 'pinned', !note.pinned);
                          }}
                          title={note.pinned ? t('notesWb.unpinNote') : t('notesWb.pinNote')}
                          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-amber-500 cursor-pointer"
                        >
                          {note.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestDelete(note);
                          }}
                          title={t('notesWb.deleteNote')}
                          className="p-1 rounded hover:bg-rose-500/10 text-muted-foreground hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between mt-2 text-[10px] text-muted-foreground">
                      <span className="px-1.5 py-0.5 rounded bg-muted border border-border/60 font-medium">
                        {getCategoryLabel(note.category || 'General')}
                      </span>
                      {uiConfig.showTimestamps && <span className="tabular-nums">{note.date}</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Active Memo Editor Pane */}
        <div
          className={cn(
            'flex-1 min-w-0 min-h-0 flex flex-col bg-background',
            !activeNote && 'hidden lg:flex'
          )}
        >
          {activeNote ? (
            <>
              <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-border bg-card/60 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <button
                    type="button"
                    onClick={() => onSelectNote(null)}
                    aria-label={t('notesWb.backToList')}
                    className="p-1.5 rounded-lg border border-border hover:bg-muted lg:hidden cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={activeNote.title || ''}
                    onChange={(e) => onUpdateNote(activeNote.id, 'title', e.target.value)}
                    onBlur={() => onSaveNow(activeNote)}
                    placeholder={t('notesWb.titlePlaceholder')}
                    className="w-full bg-transparent border-none text-base sm:text-lg font-bold text-foreground outline-none placeholder:text-muted-foreground"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeNote.category || 'General'}
                    onChange={(e) => onUpdateNote(activeNote.id, 'category', e.target.value)}
                    aria-label={t('notesWb.categoryLabel')}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-medium text-foreground focus:outline-none focus:border-primary"
                  >
                    {NOTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryLabel(cat)}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => onUpdateNote(activeNote.id, 'pinned', !activeNote.pinned)}
                    className={cn(
                      'px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                      activeNote.pinned
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                        : 'border-border bg-background hover:bg-muted text-foreground'
                    )}
                  >
                    {activeNote.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">
                      {activeNote.pinned ? t('notesWb.unpinNote') : t('notesWb.pinNote')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSaveNow(activeNote)}
                    disabled={saving}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span className="hidden sm:inline">{t('notesWb.saveNote')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onExportTxt(activeNote)}
                    className="px-2.5 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{t('notesWb.exportTxt')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRequestDelete(activeNote)}
                    className="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{t('notesWb.deleteNote')}</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto">
                <textarea
                  value={activeNote.content || ''}
                  onChange={(e) => onUpdateNote(activeNote.id, 'content', e.target.value)}
                  onBlur={() => onSaveNow(activeNote)}
                  placeholder={t('notesWb.contentPlaceholder')}
                  className="w-full h-full min-h-[280px] bg-transparent border-none text-foreground/90 outline-none resize-none leading-relaxed text-sm"
                />
              </div>

              {(uiConfig.showTimestamps || uiConfig.showWordCount) && (
                <div className="shrink-0 px-4 sm:px-6 py-2.5 border-t border-border bg-card/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  {uiConfig.showTimestamps && (
                    <span>
                      {t('notesWb.lastEdited')}: <strong className="text-foreground">{activeNote.date}</strong>
                    </span>
                  )}
                  {uiConfig.showWordCount && (
                    <div className="flex items-center gap-4 tabular-nums ml-auto">
                      <span>{t('notesWb.words')}: <strong className="text-foreground">{wordCount}</strong></span>
                      <span>{t('notesWb.chars')}: <strong className="text-foreground">{charCount}</strong></span>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-12 h-12 rounded-2xl bg-muted border border-border flex items-center justify-center mb-4">
                <StickyNote className="w-6 h-6 text-muted-foreground" />
              </div>
              <h3 className="text-sm font-bold text-foreground">{t('notesWb.emptyTitle')}</h3>
              <p className="text-xs text-muted-foreground max-w-sm mt-1">{t('notesWb.emptyDesc')}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
