import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Loader2, X } from 'lucide-react';
import type { ComplianceIssue, IssueSeverity, RegulationRecord } from '../../shared/types.ts';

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
        className="fixed inset-0 bg-[#050C09]/75 dark:bg-[#040A08]/82 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-[var(--surface-sheet)] border border-[var(--border-strong)] rounded-xl shadow-2xl overflow-hidden`}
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
