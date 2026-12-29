import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  FileJson,
  Info,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  UX_FEATURE_META,
  UX_PAGE_META,
  UXCategory,
  UXFeatureKey,
  UXOverrideValue,
  UXPageKey,
  resolveUXFeature,
} from '../../config/uxMatrixConfig';
import { useUXMatrix } from '../../contexts/UXMatrixContext';
import { ConfigToggleRow } from '../ui/ConfigToggleRow';
import {
  ActionButtonStatus,
  ActionProgressButton,
  AnimatedNumber,
  ConfirmPulseButton,
  ErrorShake,
  ExpandableSurface,
  ProgressiveActionGroup,
  SegmentedTabs,
  ShimmerText,
  SuccessCheck,
  TextReveal,
} from '../ui/uxMotion';

interface FounderUXMatrixViewProps {
  showNotification: (
    message: React.ReactNode,
    type?: 'success' | 'error' | 'info' | 'warning'
  ) => void;
}

type CategoryFilter = 'all' | UXCategory;

const CATEGORY_TABS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All (20)' },
  { id: 'loading', label: 'Loading' },
  { id: 'typography', label: 'Typography' },
  { id: 'feedback', label: 'Feedback' },
  { id: 'interaction', label: 'Interaction' },
  { id: 'layout', label: 'Layout' },
];

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function FounderUXMatrixView({ showNotification }: FounderUXMatrixViewProps) {
  const {
    config,
    updateGlobal,
    updatePageOverride,
    applyPreset,
    resetToDefault,
    exportJson,
    exportSnippet,
  } = useUXMatrix();

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedMode, setCopiedMode] = useState<'json' | 'snippet' | null>(null);
  const [exportPreview, setExportPreview] = useState<{
    mode: 'json' | 'snippet';
    text: string;
  } | null>(null);

  // Interactive micro-demo state
  const [demoExpanded, setDemoExpanded] = useState(false);
  const [demoNumber, setDemoNumber] = useState(12450);
  const [demoShake, setDemoShake] = useState(0);
  const [demoRevealKey, setDemoRevealKey] = useState(0);
  const [demoBtnStatus, setDemoBtnStatus] = useState<ActionButtonStatus>('idle');

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return UX_FEATURE_META.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.labelBn.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        String(item.index) === q
      );
    });
  }, [categoryFilter, searchQuery]);

  const enabledGlobalCount = useMemo(
    () => UX_FEATURE_META.filter((f) => config.global[f.key]).length,
    [config.global]
  );

  const overrideCount = useMemo(() => {
    let total = 0;
    for (const page of UX_PAGE_META) {
      const overrides = config.pages[page.key];
      if (overrides) total += Object.keys(overrides).length;
    }
    return total;
  }, [config.pages]);

  const cyclePageOverride = (page: UXPageKey, key: UXFeatureKey) => {
    const current = config.pages[page]?.[key];
    // Cycle: Inherit (undefined) -> Force ON (true) -> Force OFF (false) -> Inherit (null)
    let next: UXOverrideValue;
    if (current === undefined) {
      next = true;
    } else if (current === true) {
      next = false;
    } else {
      next = null;
    }
    updatePageOverride(page, key, next);
  };

  const handleCopy = async (mode: 'json' | 'snippet') => {
    const text = mode === 'json' ? exportJson() : exportSnippet();
    const ok = await copyTextSafely(text);
    setExportPreview({ mode, text });
    if (ok) {
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2200);
      showNotification(
        mode === 'json'
          ? 'Default UX Matrix JSON copied to clipboard.'
          : 'Default TypeScript config snippet copied to clipboard.',
        'success'
      );
    } else {
      showNotification(
        'Clipboard unavailable — preview opened below for manual copy.',
        'warning'
      );
    }
  };

  const runDemoButton = () => {
    setDemoBtnStatus('loading');
    window.setTimeout(() => {
      setDemoBtnStatus('success');
      window.setTimeout(() => setDemoBtnStatus('idle'), 1400);
    }, 900);
  };

  return (
    <div className="flex flex-col gap-3 w-full min-h-0">
      {/* Permanent Control Header */}
      <div className="rounded-xl border border-border bg-card p-3 shadow-[var(--shadow-surface)] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-primary/10 text-primary border border-primary/20 shrink-0">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </span>
            <h2 className="text-xs sm:text-sm font-black uppercase tracking-wider text-foreground">
              UX &amp; Motion Matrix (Founder Lock)
            </h2>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[9px] font-bold uppercase tracking-widest">
              <ShieldCheck className="w-3 h-3" />
              Zero Firestore Cost
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleCopy('json')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-foreground text-[11px] font-bold transition-colors cursor-pointer"
            >
              {copiedMode === 'json' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <FileJson className="w-3.5 h-3.5 text-primary" />
              )}
              <span>Copy Default Config JSON</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy('snippet')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 text-[11px] font-bold transition-opacity cursor-pointer"
            >
              {copiedMode === 'snippet' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Code2 className="w-3.5 h-3.5" />
              )}
              <span>Export Default File Snippet</span>
            </button>
          </div>
        </div>

        {/* Summary Stats + Bulk Presets + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                applyPreset('minimal');
                showNotification('Minimal ERP preset locked locally.', 'info');
              }}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer',
                config.preset === 'minimal'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-foreground border-border hover:bg-muted'
              )}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Minimal ERP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                applyPreset('balanced');
                showNotification('Balanced default preset applied.', 'success');
              }}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer',
                config.preset === 'balanced'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-foreground border-border hover:bg-muted'
              )}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Balanced</span>
            </button>
            <button
              type="button"
              onClick={() => {
                applyPreset('showcase');
                showNotification('Full Showcase preset enabled (ERP tables kept flat).', 'success');
              }}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer',
                config.preset === 'showcase'
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-foreground border-border hover:bg-muted'
              )}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Full Showcase</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetToDefault();
                showNotification('Reset UX Matrix to bundled defaults.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground text-[11px] font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Default</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-[11px] font-semibold text-foreground tabular-nums">
              Global ON: {enabledGlobalCount}/20
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-[11px] font-semibold text-foreground tabular-nums">
              Page Locks: {overrideCount}
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter feature or #..."
              className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)] w-48"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedTabs<CategoryFilter>
            groupId="founder-ux-category"
            items={CATEGORY_TABS}
            value={categoryFilter}
            onChange={(next) => setCategoryFilter(next)}
            page="default"
            ariaLabel="Filter UX features by category"
          />
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-muted border border-border" />
              Inherit
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/20 border border-emerald-500/40" />
              Force ON
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/20 border border-rose-500/40" />
              Force OFF
            </span>
          </div>
        </div>
      </div>

      {/* Scrollable Matrix Table with Sticky Header */}
      <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-surface)] overflow-hidden">
        <div className="overflow-x-auto max-h-[68vh] overflow-y-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20 bg-muted/95 backdrop-blur-sm border-b border-border">
              <tr>
                <th className="py-2.5 px-3 text-center font-bold uppercase tracking-wider text-[10px] text-muted-foreground w-10 align-middle">
                  #
                </th>
                <th className="py-2.5 px-3 text-left font-bold uppercase tracking-wider text-[10px] text-muted-foreground min-w-[260px] align-middle">
                  UX / Motion Feature
                </th>
                <th className="py-2.5 px-3 text-center font-bold uppercase tracking-wider text-[10px] text-muted-foreground w-[140px] align-middle">
                  Global Default
                </th>
                {UX_PAGE_META.map((page) => (
                  <th
                    key={page.key}
                    title={page.description}
                    className="py-2.5 px-2 text-center font-bold uppercase tracking-wider text-[10px] text-muted-foreground min-w-[100px] align-middle"
                  >
                    <div>{page.label}</div>
                    <div className="text-[9px] font-medium normal-case tracking-normal opacity-75">
                      {page.labelBn}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filteredFeatures.map((feat) => (
                <tr
                  key={feat.key}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <td className="py-2 px-3 text-center font-mono font-bold text-muted-foreground align-middle">
                    {feat.index}
                  </td>
                  <td className="py-2 px-3 text-left align-middle">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-foreground">
                          {feat.label}
                        </span>
                        <span className="text-[10px] font-mono text-muted-foreground">
                          {feat.key}
                        </span>
                        {feat.landingRecommendedOnly && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/25 text-[9px] font-bold uppercase">
                            Landing Only
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {feat.descriptionBn}
                      </span>
                      {feat.riskNote && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400">
                          <Info className="w-3 h-3 shrink-0" />
                          <span>{feat.riskNote}</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2 px-3 align-middle">
                    <div className="flex items-center justify-center">
                      <ConfigToggleRow
                        label=""
                        value={Boolean(config.global[feat.key])}
                        onChange={(val) => updateGlobal(feat.key, val)}
                        compact
                        onText="ON"
                        offText="OFF"
                      />
                    </div>
                  </td>
                  {UX_PAGE_META.map((page) => {
                    const rawOverride = config.pages[page.key]?.[feat.key];
                    const resolved = resolveUXFeature(config, feat.key, page.key);
                    const stateLabel =
                      rawOverride === true
                        ? 'LOCK ON'
                        : rawOverride === false
                          ? 'LOCK OFF'
                          : resolved
                            ? 'INH: ON'
                            : 'INH: OFF';

                    return (
                      <td key={page.key} className="py-2 px-2 text-center align-middle">
                        <button
                          type="button"
                          onClick={() => cyclePageOverride(page.key, feat.key)}
                          title={`Click to cycle override for ${feat.label} on ${page.label}: Inherit -> Force ON -> Force OFF`}
                          className={cn(
                            'inline-flex items-center justify-center min-w-[78px] px-2 py-1 rounded-md border text-[10px] font-bold tracking-wide transition-colors cursor-pointer',
                            rawOverride === true
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                              : rawOverride === false
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35 hover:bg-rose-500/25'
                                : 'bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground'
                          )}
                        >
                          {stateLabel}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Preview Sandbox (Tests Current Matrix Live) */}
      <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-foreground">
              Live Primitive Sandbox
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Test how active global defaults behave immediately without reloading.
            </p>
          </div>
          <ProgressiveActionGroup
            page="default"
            maxVisible={2}
            actions={[
              {
                id: 'replay-reveal',
                label: 'Replay Reveal',
                onClick: () => setDemoRevealKey((k) => k + 1),
                shortcut: 'R',
                primary: true,
              },
              {
                id: 'bump-kpi',
                label: 'Update KPI',
                onClick: () => setDemoNumber((n) => n + 750),
                shortcut: 'K',
              },
              {
                id: 'shake-test',
                label: 'Trigger Error Shake',
                onClick: () => setDemoShake((s) => s + 1),
                shortcut: 'E',
                danger: true,
              },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              #2 Text Reveal &amp; #3 Shimmer
            </div>
            <TextReveal key={demoRevealKey} className="text-sm font-bold text-foreground" page="default">
              Quarterly Ledger Ready
            </TextReveal>
            <div>
              <ShimmerText className="text-xs font-semibold text-primary" page="default">
                Syncing vouchers smoothly...
              </ShimmerText>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background/60 p-3 space-y-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              #6 Number Pop-in &amp; #8 Check
            </div>
            <div className="flex items-center justify-between gap-2">
              <AnimatedNumber
                value={`৳ ${demoNumber.toLocaleString('en-US')}`}
                className="text-lg font-black text-foreground"
                page="default"
              />
              <SuccessCheck key={demoNumber} size={20} page="default" />
            </div>
          </div>

          <ErrorShake
            shakeKey={demoShake}
            page="default"
            className="rounded-xl border border-border bg-background/60 p-3 space-y-2"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              #13 Progress &amp; #15 Pulse Confirm
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <ActionProgressButton
                status={demoBtnStatus}
                idleLabel="Run Save"
                loadingLabel="Saving..."
                successLabel="Saved"
                onClick={runDemoButton}
                page="default"
              />
              <ConfirmPulseButton
                label="Lock"
                confirmLabel="Confirm?"
                onConfirm={() => showNotification('Confirmed inline pulse action.', 'success')}
                page="default"
              />
            </div>
          </ErrorShake>

          <ExpandableSurface
            groupId="founder-ux-demo-expand"
            expanded={demoExpanded}
            onToggle={() => setDemoExpanded((v) => !v)}
            page="default"
            summary={
              <div className="text-xs font-bold text-foreground">
                #16 Expandable Surface
              </div>
            }
            className="bg-background/60"
          >
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Isolated inside its own LayoutGroup so expansion never interferes with tabs or other panels.
            </p>
          </ExpandableSurface>
        </div>
      </div>

      {/* Export Preview Drawer */}
      {exportPreview && (
        <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-foreground">
              {exportPreview.mode === 'json'
                ? 'Default Config JSON Preview'
                : 'TypeScript Default Snippet (src/config/uxMatrixConfig.ts)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(exportPreview.mode)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-bold cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copy Again</span>
              </button>
              <button
                type="button"
                onClick={() => setExportPreview(null)}
                className="px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {exportPreview.mode === 'snippet'
              ? 'To bake these defaults permanently (zero Firestore reads): paste this snippet over DEFAULT_UX_MATRIX in src/config/uxMatrixConfig.ts, commit, and rebuild.'
              : 'JSON snapshot for archiving or importing later. Use "Copy TS Snippet" to bake defaults into src/config/uxMatrixConfig.ts.'}
          </p>
          <textarea
            readOnly
            value={exportPreview.text}
            rows={12}
            className="w-full rounded-xl border border-border bg-muted/40 p-3 font-mono text-[11px] text-foreground focus:outline-none"
          />
        </div>
      )}
    </div>
  );
}
