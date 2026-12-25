import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, CheckCircle2, Cloud, CloudOff, ExternalLink, Loader2, X } from 'lucide-react';
import type {
  CloudSyncStatus,
  ComplianceIssue,
  IssueSeverity,
  RegulationRecord,
} from '../../shared/types.ts';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  serifTitle?: boolean;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  serifTitle = false,
  maxWidthClass = 'max-w-2xl',
  onClose,
  children,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-[#050C09]/75 dark:bg-[#040A08]/82 backdrop-blur-xs modal-backdrop-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-[var(--surface-sheet)] border border-[var(--border-strong)] rounded-xl shadow-2xl overflow-hidden modal-panel-in`}
      >
        <div className="relative overflow-hidden px-6 py-5 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 flex items-start justify-between gap-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-emerald-950/[0.06] to-transparent dark:from-emerald-900/20"
          />
          <div className="relative z-10 min-w-0">
            <h2
              className={`text-[var(--ink-primary)] ${
                serifTitle ? 'font-gazette font-medium' : ''
              }`}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="type-sm font-medium text-[var(--accent-ink)] mt-0.5 tabular-nums">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="relative z-10 p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 sm:p-7">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

/* --- 1. Regulation Reference Modal --- */
interface RegulationModalProps {
  section: string;
  onClose: () => void;
  onOpenInGazette?: (section: string) => void;
}

export const RegulationModal: React.FC<RegulationModalProps> = ({
  section,
  onClose,
  onOpenInGazette,
}) => {
  const [loading, setLoading] = useState(true);
  const [regulation, setRegulation] = useState<RegulationRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/regulations/${encodeURIComponent(section)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Regulation not found');
        return data.regulation as RegulationRecord;
      })
      .then((reg) => {
        if (!cancelled) {
          setRegulation(reg);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load regulation text.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [section]);

  return (
    <ModalShell
      title={regulation?.topic || section}
      subtitle={regulation?.section_number || section}
      serifTitle
      onClose={onClose}
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-3 type-body text-[var(--ink-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-ink)]" />
          <span>Loading official Gazette wording...</span>
        </div>
      ) : error || !regulation ? (
        <p className="type-body text-[var(--status-err-ink)]">
          {error || 'The specific wording for this section was not found in the database.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="p-5 sm:p-6 rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-subtle)] max-h-[60vh] overflow-y-auto">
            <p className="font-gazette type-body text-[var(--ink-primary)] max-w-[65ch] whitespace-pre-line">
              {regulation.rule_text}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="type-sm text-[var(--ink-muted)]">
              Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021) · Verbatim Gazette text
            </p>
            {onOpenInGazette && (
              <button
                type="button"
                onClick={() => onOpenInGazette(regulation.section_number)}
                className="inline-flex items-center gap-1.5 type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
              >
                <span>Open in Gazette</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* --- 2. Ingredient Information Modal --- */
interface IngredientModalProps {
  ingredient: string;
  prefilledUse?: string;
  onClose: () => void;
}

export const IngredientModal: React.FC<IngredientModalProps> = ({
  ingredient,
  prefilledUse,
  onClose,
}) => {
  const [loading, setLoading] = useState(!prefilledUse);
  const [description, setDescription] = useState<string | null>(prefilledUse || null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledUse) {
      setDescription(prefilledUse);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/ingredient-info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ingredient }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not retrieve ingredient information.');
        return data.description as string;
      })
      .then((desc) => {
        if (!cancelled) {
          setDescription(desc);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to reach analysis service.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [ingredient, prefilledUse]);

  return (
    <ModalShell
      title={ingredient}
      subtitle="Ingredient regulatory profile"
      serifTitle
      maxWidthClass="max-w-lg"
      onClose={onClose}
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-3 type-body text-[var(--ink-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-ink)]" />
          <span>Analyzing ingredient function and precautions...</span>
        </div>
      ) : error ? (
        <p className="type-body text-[var(--status-err-ink)]">{error}</p>
      ) : (
        <p className="type-body text-[var(--ink-secondary)] max-w-[60ch]">
          {description}
        </p>
      )}
    </ModalShell>
  );
};

/* --- 3. Add / Edit Regulatory Finding Modal --- */
interface IssueEditorModalProps {
  initialIssue: ComplianceIssue | null;
  regulations: RegulationRecord[];
  onSave: (payload: { description: string; regulation_cited: string; severity: IssueSeverity }) => void;
  onClose: () => void;
}

export const IssueEditorModal: React.FC<IssueEditorModalProps> = ({
  initialIssue,
  regulations,
  onSave,
  onClose,
}) => {
  const [description, setDescription] = useState(initialIssue?.description || '');
  const [regulationCited, setRegulationCited] = useState(
    initialIssue?.regulation_cited || regulations[0]?.section_number || 'Regulation 3(6)'
  );
  const [severity, setSeverity] = useState<IssueSeverity>(initialIssue?.severity || 'Major');
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !regulationCited.trim()) {
      setValidationError('Both finding description and regulation citation are required.');
      return;
    }
    onSave({
      description: description.trim(),
      regulation_cited: regulationCited.trim(),
      severity,
    });
  };

  return (
    <ModalShell
      title={initialIssue ? 'Edit regulatory finding' : 'Add regulatory finding'}
      subtitle="Officer review override"
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {validationError && (
          <p className="type-sm font-medium text-[var(--status-err-ink)]">{validationError}</p>
        )}

        <div>
          <label
            htmlFor="issue-desc"
            className="block type-sm font-semibold text-[var(--ink-primary)] mb-2"
          >
            Deficiency description
          </label>
          <textarea
            id="issue-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the specific labelling non-compliance found..."
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-4 py-3 type-body text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="issue-reg"
              className="block type-sm font-semibold text-[var(--ink-primary)] mb-2"
            >
              NAFDAC regulation section
            </label>
            <select
              id="issue-reg"
              value={regulationCited}
              onChange={(e) => setRegulationCited(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            >
              {regulations.map((reg) => (
                <option key={reg.id} value={reg.section_number}>
                  {reg.section_number}: {reg.topic}
                </option>
              ))}
              {!regulations.some((r) => r.section_number === regulationCited) && (
                <option value={regulationCited}>{regulationCited}</option>
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="issue-severity"
              className="block type-sm font-semibold text-[var(--ink-primary)] mb-2"
            >
              Severity level
            </label>
            <select
              id="issue-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-sm text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
            >
              <option value="Critical">Critical</option>
              <option value="Major">Major</option>
              <option value="Minor">Minor</option>
            </select>
          </div>
        </div>

        <div className="pt-4 flex items-center justify-end gap-3 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg type-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)]"
          >
            Save finding
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* --- 4. Officer Quick Guide & Shortcuts Modal --- */
interface QuickGuideModalProps {
  onClose: () => void;
}

export const QuickGuideModal: React.FC<QuickGuideModalProps> = ({ onClose }) => {
  const steps = [
    {
      n: '1',
      title: 'Upload single or multi-panel artwork',
      body: 'Drop up to 4 photos (front, back, side, carton) for one product, or switch to Batch queue to vet up to 10 SKUs sequentially.',
    },
    {
      n: '2',
      title: 'Inspect pinpoint highlights & zoomed proof',
      body: 'Hover or click any finding to pulse its exact spot on the bottle image. Click Zoom to pan, zoom, and rotate fine print.',
    },
    {
      n: '3',
      title: 'Edit findings, add private notes & verify re-submissions',
      body: 'Click any citation to read the verbatim 2021 law, save private NAFDAC notes, or click Verify re-submission to diff revised artwork.',
    },
    {
      n: '4',
      title: 'Export Official Advisory & backup archive',
      body: 'Use Export advisory to print or save an A4 PDF. Export JSON backups anytime in Vetting archive.',
    },
  ];

  const shortcuts = [
    { key: 'Esc', label: 'Close any open modal or zoom lightbox' },
    { key: '+ / -', label: 'Zoom in or out inside Artwork Lightbox' },
    { key: 'R', label: 'Rotate label 90° clockwise in Lightbox' },
    { key: '← / →', label: 'Switch panels in multi-panel Lightbox' },
  ];

  return (
    <ModalShell
      title="Officer quick guide"
      subtitle="NAFDAC CHP Label Vetting Studio · S.I. No. 79 of 2021"
      serifTitle
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-6">
        <ol className="space-y-3.5">
          {steps.map((s) => (
            <li
              key={s.n}
              className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[var(--surface-page)] border border-[var(--border-subtle)]"
            >
              <span className="w-7 h-7 rounded-full bg-[var(--accent-primary)] text-white type-sm font-bold flex items-center justify-center shrink-0 mt-0.5">
                {s.n}
              </span>
              <div className="min-w-0">
                <p className="type-body font-semibold text-[var(--ink-primary)]">{s.title}</p>
                <p className="type-sm text-[var(--ink-secondary)] mt-0.5">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="pt-4 border-t border-[var(--border-subtle)]">
          <p className="type-sm font-semibold text-[var(--ink-primary)] mb-2.5">
            Keyboard shortcuts
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {shortcuts.map((sc) => (
              <div
                key={sc.key}
                className="flex items-center gap-2.5 type-sm text-[var(--ink-secondary)]"
              >
                <kbd className="px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-[var(--ink-primary)] font-mono text-[12px] font-semibold shrink-0">
                  {sc.key}
                </kbd>
                <span>{sc.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* --- 5. Google Cloud Sync Setup & Status Modal --- */
interface CloudSyncSetupModalProps {
  status: CloudSyncStatus | null;
  onClose: () => void;
}

export const CloudSyncSetupModal: React.FC<CloudSyncSetupModalProps> = ({ status, onClose }) => {
  const isConnected = Boolean(status?.connected);

  const steps = [
    {
      n: '1',
      title: 'Create or open a free Google Cloud / Firebase project',
      body: 'Go to console.firebase.google.com (uses your Google account, free Spark tier is plenty). Click "Add project" or open your existing project.',
    },
    {
      n: '2',
      title: 'Enable Firestore Database & Cloud Storage',
      body: 'In the left sidebar, open Build -> Firestore Database -> Create database (Standard, default location). Optionally open Build -> Storage -> Get started to also sync label photos.',
    },
    {
      n: '3',
      title: 'Download your Service Account JSON key',
      body: 'Click the gear icon -> Project settings -> Service accounts -> "Generate new private key". This downloads a small .json file.',
    },
    {
      n: '4',
      title: 'Paste 2 secrets into Google AI Studio (or Render)',
      body: 'In Settings -> Secrets / Environment Variables for ai-officer-chp.ai.studio, add GOOGLE_SERVICE_ACCOUNT_JSON (paste the JSON file contents) and optionally GCS_BUCKET_NAME (your bucket name, e.g. my-project.firebasestorage.app), then redeploy.',
    },
  ];

  return (
    <ModalShell
      title="Google Cloud sync"
      subtitle="Firestore dossier archive + Cloud Storage artwork backup"
      serifTitle
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-5 max-h-[72vh] overflow-y-auto pr-1">
        {/* Current connection status banner */}
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 ${
            isConnected
              ? 'bg-[var(--status-ok-bg)]/60 border-[var(--accent-primary)]/30'
              : status?.error
              ? 'bg-[var(--status-err-bg)]/60 border-[var(--status-err-ink)]/30'
              : 'bg-[var(--surface-page)] border-[var(--border-subtle)]'
          }`}
        >
          {isConnected ? (
            <CheckCircle2 className="w-5 h-5 text-[var(--status-ok-ink)] shrink-0 mt-0.5" />
          ) : status?.error ? (
            <CloudOff className="w-5 h-5 text-[var(--status-err-ink)] shrink-0 mt-0.5" />
          ) : (
            <Cloud className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="type-body font-semibold text-[var(--ink-primary)]">
              {isConnected
                ? `Connected to Google Cloud (${status?.project_id || 'default project'})`
                : status?.error
                ? 'Google Cloud sync configuration error'
                : 'Running in Local Mode (Google Cloud not connected yet)'}
            </p>
            <p className="type-sm text-[var(--ink-secondary)] mt-0.5">
              {isConnected
                ? status?.bucket_name
                  ? `Dossiers sync to Firestore and label photos sync to Cloud Storage bucket "${status.bucket_name}".`
                  : 'Dossiers sync to Firestore. Add GCS_BUCKET_NAME to also sync label photos across restarts.'
                : status?.error
                ? status.error
                : 'Your vetting records currently save to local storage + browser backup. Connect Google Cloud in 2 minutes so every officer and device stays synced permanently.'}
            </p>
          </div>
        </div>

        <ol className="space-y-3">
          {steps.map((s) => (
            <li
              key={s.n}
              className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[var(--surface-page)] border border-[var(--border-subtle)]"
            >
              <span className="w-6 h-6 rounded-full bg-[var(--accent-primary)] text-white text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {s.n}
              </span>
              <div className="min-w-0">
                <p className="type-sm font-semibold text-[var(--ink-primary)]">{s.title}</p>
                <p className="type-sm text-[var(--ink-secondary)] mt-0.5">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)]/70 border border-[var(--border-subtle)] space-y-1.5">
          <p className="text-[12px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Required Secret Names
          </p>
          <div className="flex flex-wrap gap-2 font-mono text-[12px] text-[var(--ink-primary)]">
            <code className="px-2.5 py-1 rounded-md bg-[var(--surface-sheet)] border border-[var(--border-subtle)]">
              GOOGLE_SERVICE_ACCOUNT_JSON
            </code>
            <code className="px-2.5 py-1 rounded-md bg-[var(--surface-sheet)] border border-[var(--border-subtle)]">
              GCS_BUCKET_NAME
            </code>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <a
            href="https://console.firebase.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4"
          >
            <span>Open Firebase / Google Cloud Console</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
