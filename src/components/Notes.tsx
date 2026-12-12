import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { cn } from '../lib/utils';
import { erpService } from '../services/erpService';
import { EnterpriseModal } from './ui/EnterpriseModal';
import {
  DEFAULT_NOTES_UI_CONFIG,
  NotesConfigModal,
  NotesUiConfig,
} from './notes/NotesConfigModal';
import { NotesWorkbench, WorkspaceNote } from './notes/NotesWorkbench';

const NOTES_UI_STORAGE_KEY = 'tallyflow_notes_ui_config_v1';

export function Notes() {
  const { user } = useAuth();
  const { notesPageUiStyle = 'classic' } = useSettings();
  const { language, t } = useLanguage();
  const { showNotification } = useNotification();

  const companyId = user?.companyId || '';
  const userId = user?.uid || '';

  const [notes, setNotes] = useState<WorkspaceNote[]>([]);
  const [activeNote, setActiveNote] = useState<WorkspaceNote | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [pendingDeleteNote, setPendingDeleteNote] = useState<WorkspaceNote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  const [notesUiConfig, setNotesUiConfig] = useState<NotesUiConfig>(() => {
    try {
      const saved = localStorage.getItem(NOTES_UI_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_NOTES_UI_CONFIG, ...JSON.parse(saved) };
      }
    } catch {}
    return DEFAULT_NOTES_UI_CONFIG;
  });

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestNotesRef = useRef<WorkspaceNote[]>([]);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  latestNotesRef.current = notes;

  const formatNoteDate = (isoOrDate?: string) => {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(d.getTime())) {
      return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
    }
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
  };

  const loadNotes = async (forceRefresh: boolean = false) => {
    if (!companyId || !userId) {
      setNotes([]);
      setActiveNote(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const loaded = await erpService.getUserNotes(companyId, userId, forceRefresh);
      const normalized: WorkspaceNote[] = (Array.isArray(loaded) ? loaded : []).map((n: any) => ({
        id: String(n.id),
        title: String(n.title || ''),
        content: String(n.content || ''),
        category: String(n.category || 'General'),
        pinned: Boolean(n.pinned),
        date: String(n.date || formatNoteDate(n.updatedAtIso || n.createdAtIso)),
        createdAtIso: n.createdAtIso,
        updatedAtIso: n.updatedAtIso,
      }));
      setNotes(normalized);
      setActiveNote((prev) => {
        if (!prev) return normalized[0] || null;
        return normalized.find((item) => item.id === prev.id) || normalized[0] || null;
      });
      setLastSyncedAt(
        new Date().toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    } catch (err) {
      console.error('Error loading notes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    loadNotes(false);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [companyId, userId]);

  const persistNote = async (note: WorkspaceNote, notifyOnSuccess = false) => {
    if (!companyId || !userId || !note?.id) return;
    setSaving(true);
    try {
      await erpService.saveUserNote(companyId, userId, note);
      setLastSyncedAt(
        new Date().toLocaleTimeString(language === 'bn' ? 'bn-BD' : 'en-US', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
      if (notifyOnSuccess) {
        showNotification(t('notesWb.savedSuccess'));
      }
    } catch (err) {
      console.error('Error saving note:', err);
      showNotification(t('notesWb.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const addNote = async () => {
    if (!companyId || !userId) return;
    const nowIso = new Date().toISOString();
    const newNote: WorkspaceNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: t('notesWb.newNote'),
      content: '',
      category: 'General',
      pinned: false,
      date: formatNoteDate(nowIso),
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveNote(newNote);
    await persistNote(newNote);
  };

  const updateNote = (id: string, field: keyof WorkspaceNote, value: any) => {
    const nowIso = new Date().toISOString();
    const updatedDate = formatNoteDate(nowIso);
    let updatedTarget: WorkspaceNote | null = null;

    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== id) return n;
        updatedTarget = {
          ...n,
          [field]: value,
          date: updatedDate,
          updatedAtIso: nowIso,
        };
        return updatedTarget;
      })
    );

    setActiveNote((prev) => {
      if (!prev || prev.id !== id) return prev;
      return {
        ...prev,
        [field]: value,
        date: updatedDate,
        updatedAtIso: nowIso,
      };
    });

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    const immediate = field === 'pinned' || field === 'category';
    saveTimerRef.current = setTimeout(
      () => {
        const latest = latestNotesRef.current.find((n) => n.id === id) || updatedTarget;
        if (latest) {
          persistNote(latest);
        }
      },
      immediate ? 150 : 900
    );
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteNote || !companyId || !userId) return;
    const targetId = pendingDeleteNote.id;
    setDeleting(true);
    try {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      await erpService.deleteUserNote(companyId, userId, targetId);
      setNotes((prev) => {
        const next = prev.filter((n) => n.id !== targetId);
        if (activeNote?.id === targetId) {
          setActiveNote(next[0] || null);
        }
        return next;
      });
      setPendingDeleteNote(null);
      showNotification(t('notesWb.deletedSuccess'));
    } catch (err) {
      console.error('Error deleting note:', err);
      showNotification(t('notesWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  // Keyboard support for custom Delete Confirmation EnterpriseModal (Enter confirm, Esc handled by modal)
  useEffect(() => {
    if (!pendingDeleteNote) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' && document.activeElement?.getAttribute('data-confirm-cancel') === 'true') {
          return;
        }
        e.preventDefault();
        handleConfirmDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteNote, deleting]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (filterMode === 'pinned' && !n.pinned) return false;
      if (filterMode !== 'all' && filterMode !== 'pinned' && (n.category || 'General') !== filterMode) {
        return false;
      }
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        (n.category || '').toLowerCase().includes(q)
      );
    });
  }, [notes, searchQuery, filterMode]);

  const handleSaveNotesConfig = (next: NotesUiConfig) => {
    setNotesUiConfig(next);
    try {
      localStorage.setItem(NOTES_UI_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const handleExportTxt = (note: WorkspaceNote) => {
    const content = `${note.title || t('notesWb.untitled')}\nDate: ${note.date}\nCategory: ${note.category || 'General'}\n${'='.repeat(40)}\n\n${note.content || ''}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeTitle = (note.title || 'memo').replace(/[^a-zA-Z0-9_-]/g, '_');
    link.download = `${safeTitle}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {notesPageUiStyle === 'workbench' ? (
        <NotesWorkbench
          notes={notes}
          filteredNotes={filteredNotes}
          activeNote={activeNote}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          filterMode={filterMode}
          onFilterModeChange={setFilterMode}
          loading={loading}
          saving={saving}
          lastSyncedLabel={lastSyncedAt || t('notesWb.saved')}
          uiConfig={notesUiConfig}
          onOpenConfig={() => setIsConfigOpen(true)}
          onRefresh={() => loadNotes(true)}
          onSelectNote={setActiveNote}
          onAddNote={addNote}
          onUpdateNote={updateNote}
          onSaveNow={(note) => persistNote(note, true)}
          onRequestDelete={(note) => setPendingDeleteNote(note)}
          onExportTxt={handleExportTxt}
        />
      ) : (
        <div className="flex flex-col lg:flex-row h-[calc(100dvh-3.5rem)] bg-background font-mono transition-colors overflow-hidden">
          {/* Sidebar */}
          <div
            className={cn(
              'w-full lg:w-80 border-r border-border flex flex-col min-h-0 transition-all',
              activeNote && 'hidden lg:flex'
            )}
          >
            <div className="p-4 border-b border-border flex justify-between items-center bg-card shrink-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] uppercase tracking-widest text-gray-500">Memos &amp; Notes</h2>
                {saving && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
              </div>
              <button
                type="button"
                onClick={addNote}
                aria-label={t('notesWb.newNote')}
                className="p-1.5 hover:bg-foreground/10 rounded transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 text-foreground" />
              </button>
            </div>

            {/* Scoped Search & Filter */}
            <div className="p-2.5 border-b border-border bg-card/50 space-y-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('notesWb.searchPlaceholder')}
                  className="w-full pl-8 pr-7 py-1.5 bg-background border border-border rounded text-xs text-foreground outline-none focus:border-foreground"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('common.clear')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
              {loading && notes.length === 0 ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : filteredNotes.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {t('notesWb.noSearchMatches')}
                </div>
              ) : (
                filteredNotes.map((note) => (
                  <div
                    key={note.id}
                    onClick={() => setActiveNote(note)}
                    className={cn(
                      'p-4 border-b border-border cursor-pointer transition-colors group',
                      activeNote?.id === note.id ? 'bg-foreground/5' : 'hover:bg-foreground/5'
                    )}
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      {note.pinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                      <h3 className="text-sm text-foreground truncate flex-1">
                        {note.title || t('notesWb.untitled')}
                      </h3>
                    </div>
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-[10px] text-gray-600 uppercase">{note.date}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateNote(note.id, 'pinned', !note.pinned);
                          }}
                          title={note.pinned ? t('notesWb.unpinNote') : t('notesWb.pinNote')}
                          className="p-1 text-muted-foreground hover:text-amber-500 transition-colors cursor-pointer"
                        >
                          {note.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteNote(note);
                          }}
                          aria-label={t('notesWb.deleteNote')}
                          className="p-1 text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Editor */}
          <div
            className={cn(
              'flex-1 min-h-0 flex flex-col bg-background transition-all',
              !activeNote && 'hidden lg:flex'
            )}
          >
            {activeNote ? (
              <>
                <div className="p-4 lg:p-6 border-b border-border bg-card flex items-center gap-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveNote(null)}
                    aria-label={t('notesWb.backToList')}
                    className="p-2 hover:bg-foreground/5 rounded lg:hidden cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 text-gray-500" />
                  </button>
                  <div className="flex-1 min-w-0">
                    <input
                      type="text"
                      value={activeNote.title || ''}
                      onChange={(e) => updateNote(activeNote.id, 'title', e.target.value)}
                      onBlur={() => persistNote(activeNote)}
                      className="w-full bg-transparent border-none text-xl lg:text-2xl text-foreground outline-none placeholder:text-gray-400"
                      placeholder={t('notesWb.titlePlaceholder')}
                    />
                    <div className="mt-1 text-[9px] lg:text-[10px] text-gray-600 uppercase tracking-widest">
                      {t('notesWb.lastEdited')}: {activeNote.date}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteNote(activeNote)}
                    aria-label={t('notesWb.deleteNote')}
                    className="p-2 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 p-4 lg:p-6">
                  <textarea
                    value={activeNote.content || ''}
                    onChange={(e) => updateNote(activeNote.id, 'content', e.target.value)}
                    onBlur={() => persistNote(activeNote)}
                    className="w-full h-full bg-transparent border-none text-foreground/80 outline-none resize-none leading-relaxed text-sm lg:text-base"
                    placeholder={t('notesWb.contentPlaceholder')}
                  />
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-gray-400 p-6 text-center">
                <StickyNote className="w-12 h-12 mb-4 opacity-20" />
                <p className="text-sm uppercase tracking-widest opacity-50">{t('notesWb.emptyDesc')}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Workbench Config Modal */}
      <NotesConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={notesUiConfig}
        onSave={handleSaveNotesConfig}
      />

      {/* Custom EnterpriseModal Delete Confirmation */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteNote)}
        onClose={() => !deleting && setPendingDeleteNote(null)}
        title={t('notesWb.confirmDeleteTitle')}
        subtitle={pendingDeleteNote?.title || t('notesWb.untitled')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">{t('notesWb.enterHint')}</span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                data-confirm-cancel="true"
                disabled={deleting}
                onClick={() => setPendingDeleteNote(null)}
                className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                ref={deleteConfirmBtnRef}
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t('notesWb.confirmDeleteBtn')}</span>
              </button>
            </div>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-foreground leading-relaxed">
          {t('notesWb.confirmDeleteDesc')}
        </p>
      </EnterpriseModal>
    </>
  );
}
