import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { EnterpriseModal } from '../ui/EnterpriseModal';
import { useLanguage } from '../../contexts/LanguageContext';
import { useNotification } from '../../contexts/NotificationContext';
import { erpService } from '../../services/erpService';
import { AIByokConfig, AIByokProvider } from '../../types';
import { cn } from '../../lib/utils';
import { isVisibleFocusableElement } from '../voucher/types';

interface AIInsightsByokModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentConfig: AIByokConfig | null;
  onSaveConfig: (config: AIByokConfig) => void;
  onClearConfig: () => void;
}

const GEMINI_MODEL_OPTIONS = [
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemini-4-neon',
];

const OPENAI_MODEL_OPTIONS = [
  'gpt-4o-mini',
  'gpt-4o',
  'gpt-4.1-mini',
  'llama-3.3-70b-versatile',
];

export const maskApiKey = (raw: string): string => {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
};

export const AIInsightsByokModal: React.FC<AIInsightsByokModalProps> = ({
  isOpen,
  onClose,
  currentConfig,
  onSaveConfig,
  onClearConfig,
}) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const formRef = useRef<HTMLFormElement>(null);

  const [provider, setProvider] = useState<AIByokProvider>(
    currentConfig?.provider || 'gemini'
  );
  const [model, setModel] = useState<string>(
    currentConfig?.model || 'gemini-2.5-flash'
  );
  const [customModel, setCustomModel] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>(
    currentConfig?.baseUrl || 'https://api.openai.com/v1'
  );
  const [apiKey, setApiKey] = useState<string>(currentConfig?.apiKey || '');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const p: AIByokProvider = currentConfig?.provider || 'gemini';
    const presets = p === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS;
    const savedModel = currentConfig?.model || presets[0];
    setProvider(p);
    if (presets.includes(savedModel)) {
      setModel(savedModel);
      setCustomModel('');
    } else {
      setModel(presets[0]);
      setCustomModel(savedModel);
    }
    setBaseUrl(currentConfig?.baseUrl || 'https://api.openai.com/v1');
    setApiKey(currentConfig?.apiKey || '');
    setShowKey(false);
    setTestFeedback(null);
  }, [currentConfig, isOpen]);

  const effectiveModel = customModel.trim() || model;

  const handleProviderChange = (nextProvider: AIByokProvider) => {
    setProvider(nextProvider);
    setTestFeedback(null);
    const presets =
      nextProvider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS;
    setModel(presets[0]);
    setCustomModel('');
    if (nextProvider === 'openai_compatible' && !baseUrl.trim()) {
      setBaseUrl('https://api.openai.com/v1');
    }
  };

  const handleFormEnter = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const scope = formRef.current;
    if (!scope) return;
    const focusables = Array.from(
      scope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter((el) => isVisibleFocusableElement(el));
    const idx = focusables.indexOf(e.currentTarget as HTMLElement);
    if (idx !== -1 && idx + 1 < focusables.length) {
      e.preventDefault();
      focusables[idx + 1].focus();
    }
  };

  const buildDraftConfig = (): AIByokConfig => ({
    provider,
    apiKey: apiKey.trim(),
    model: effectiveModel,
    baseUrl: provider === 'openai_compatible' ? baseUrl.trim() : undefined,
  });

  const handleTest = async () => {
    const draft = buildDraftConfig();
    if (!draft.apiKey) {
      setTestFeedback({ ok: false, message: t('invAdvWb.validationRequired') });
      return;
    }
    setTesting(true);
    setTestFeedback(null);
    try {
      const result = await erpService.testAIByokConnection(draft);
      const msg = t('aiWb.byokTestSuccess', {
        latency: result.latencyMs,
        model: result.model,
      });
      setTestFeedback({ ok: true, message: msg });
      showNotification(msg, 'success');
    } catch (err: any) {
      const errMsg = err?.message || t('aiWb.byokTestFailed');
      setTestFeedback({ ok: false, message: errMsg });
      showNotification(errMsg, 'error');
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const draft = buildDraftConfig();
    if (!draft.apiKey) {
      setTestFeedback({ ok: false, message: t('invAdvWb.validationRequired') });
      return;
    }
    onSaveConfig(draft);
    onClose();
  };

  const modelOptions =
    provider === 'gemini' ? GEMINI_MODEL_OPTIONS : OPENAI_MODEL_OPTIONS;

  return (
    <EnterpriseModal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={t('aiWb.byokModalTitle')}
      subtitle={t('aiWb.byokModalSubtitle')}
      icon={<KeyRound className="w-4 h-4 text-primary" />}
      footer={
        <div className="flex items-center justify-between gap-2 w-full flex-wrap">
          <div>
            {currentConfig?.apiKey && (
              <button
                type="button"
                onClick={() => {
                  onClearConfig();
                  setApiKey('');
                  setTestFeedback(null);
                  onClose();
                }}
                className="h-9 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('aiWb.byokClearKey')}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !apiKey.trim()}
              className="h-9 px-3.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-primary" />
              )}
              <span>{testing ? t('aiWb.byokTesting') : t('aiWb.byokTestKey')}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted text-xs font-semibold cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="byok-config-form"
              disabled={!apiKey.trim()}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{t('aiWb.byokSaveKey')}</span>
            </button>
          </div>
        </div>
      }
    >
      <form
        id="byok-config-form"
        ref={formRef}
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Local Privacy Notice */}
        <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed font-medium">
            {t('aiWb.byokLocalNotice')}
          </p>
        </div>

        {/* Provider */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {t('aiWb.byokProvider')}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleProviderChange('gemini')}
              className={cn(
                'px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer',
                provider === 'gemini'
                  ? 'border-primary bg-primary/10 text-primary shadow-2xs'
                  : 'border-border bg-background text-foreground hover:bg-muted/50'
              )}
            >
              {t('aiWb.byokProviderGemini')}
            </button>
            <button
              type="button"
              onClick={() => handleProviderChange('openai_compatible')}
              className={cn(
                'px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-all cursor-pointer',
                provider === 'openai_compatible'
                  ? 'border-primary bg-primary/10 text-primary shadow-2xs'
                  : 'border-border bg-background text-foreground hover:bg-muted/50'
              )}
            >
              {t('aiWb.byokProviderOpenAiCompat')}
            </button>
          </div>
        </div>

        {/* OpenAI-Compatible Endpoint URL */}
        {provider === 'openai_compatible' && (
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('aiWb.byokBaseUrl')}
            </label>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              onKeyDown={handleFormEnter}
              placeholder="https://api.openai.com/v1"
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
            />
          </div>
        )}

        {/* Model Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('aiWb.byokModel')}
            </label>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              onKeyDown={handleFormEnter}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary cursor-pointer"
            >
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('aiWb.byokCustomModel')}
            </label>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              onKeyDown={handleFormEnter}
              placeholder={model}
              className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-mono text-foreground outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* API Key Input with Mask Toggle */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('aiWb.byokApiKey')} *
            </label>
            {currentConfig?.apiKey && (
              <span className="text-[10px] font-mono text-muted-foreground">
                {maskApiKey(currentConfig.apiKey)}
              </span>
            )}
          </div>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setTestFeedback(null);
              }}
              onKeyDown={handleFormEnter}
              autoComplete="off"
              spellCheck={false}
              placeholder={t('aiWb.byokApiKeyPlaceholder')}
              className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-10 text-xs font-mono text-foreground outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? t('aiWb.byokHideKey') : t('aiWb.byokShowKey')}
              title={showKey ? t('aiWb.byokHideKey') : t('aiWb.byokShowKey')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Connection Test Result */}
        {testFeedback && (
          <div
            className={cn(
              'p-3 rounded-xl border text-xs flex items-start gap-2',
              testFeedback.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            )}
          >
            {testFeedback.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="font-medium break-words">{testFeedback.message}</span>
          </div>
        )}
      </form>
    </EnterpriseModal>
  );
};
