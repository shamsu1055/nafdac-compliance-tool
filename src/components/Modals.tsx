import React, { useEffect, useState } from 'react';
import { ArrowRight, Loader2, X } from 'lucide-react';
import type { ComplianceIssue, IssueSeverity, RegulationRecord } from '../../shared/types.ts';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="fixed inset-0 bg-stone-950/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-[#1B1A18] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-xl overflow-hidden`}
      >
        <div className="px-6 py-5 border-b border-stone-200 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#141311] flex items-start justify-between gap-4">
          <div className="min-w-0">
            {subtitle && (
              <p className="text-[13px] font-mono font-semibold text-[#0B4533] dark:text-emerald-400">
                {subtitle}
              </p>
            )}
            <h3 className="font-editorial text-xl font-semibold text-stone-950 dark:text-stone-50 mt-0.5 leading-snug">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-200/70 dark:hover:bg-stone-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 sm:p-7">{children}</div>
      </div>
    </div>
  );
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
      onClose={onClose}
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-3 text-[15px] text-stone-600 dark:text-stone-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B4533] dark:text-emerald-400" />
          <span>Loading official Gazette wording...</span>
        </div>
      ) : error || !regulation ? (
        <p className="text-[15px] text-rose-700 dark:text-rose-400 leading-relaxed">
          {error || 'The specific wording for this section was not found in the database.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="p-5 sm:p-6 rounded-xl bg-[#FBF9F5] dark:bg-[#141311] border border-stone-200 dark:border-stone-800 max-h-[60vh] overflow-y-auto">
            <p className="text-[16.5px] text-stone-900 dark:text-stone-100 leading-[1.85] max-w-[65ch] whitespace-pre-line">
              {regulation.rule_text}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[13px] text-stone-500 dark:text-stone-400">
              Source: Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021) — Verbatim Gazette Text
            </p>
            {onOpenInGazette && (
              <button
                type="button"
                onClick={() => onOpenInGazette(regulation.section_number)}
                className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0B4533] dark:text-emerald-400 hover:underline underline-offset-2 whitespace-nowrap shrink-0"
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
      subtitle="Ingredient Regulatory Profile"
      maxWidthClass="max-w-lg"
      onClose={onClose}
    >
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-3 text-[15px] text-stone-600 dark:text-stone-400">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B4533] dark:text-emerald-400" />
          <span>Analyzing ingredient function and precautions...</span>
        </div>
      ) : error ? (
        <p className="text-[15px] text-rose-700 dark:text-rose-400 leading-relaxed">{error}</p>
      ) : (
        <p className="text-[16px] text-stone-800 dark:text-stone-200 leading-[1.82] max-w-[60ch]">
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
      title={initialIssue ? 'Edit Regulatory Finding' : 'Add Manual Regulatory Finding'}
      subtitle="Officer Review Override"
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {validationError && (
          <p className="text-[13.5px] font-medium text-rose-700 dark:text-rose-400">{validationError}</p>
        )}

        <div>
          <label
            htmlFor="issue-desc"
            className="block text-[14px] font-semibold text-stone-800 dark:text-stone-200 mb-2"
          >
            Deficiency Description
          </label>
          <textarea
            id="issue-desc"
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the specific labelling non-compliance found..."
            className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#141311] px-4 py-3 text-[15px] leading-relaxed text-stone-950 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="issue-reg"
              className="block text-[14px] font-semibold text-stone-800 dark:text-stone-200 mb-2"
            >
              NAFDAC Regulation Section
            </label>
            <select
              id="issue-reg"
              value={regulationCited}
              onChange={(e) => setRegulationCited(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-[14px] text-stone-950 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
            >
              {regulations.map((reg) => (
                <option key={reg.id} value={reg.section_number}>
                  {reg.section_number} — {reg.topic}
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
              className="block text-[14px] font-semibold text-stone-800 dark:text-stone-200 mb-2"
            >
              Severity Level
            </label>
            <select
              id="issue-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#141311] px-3.5 py-2.5 text-[14px] text-stone-950 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
            >
              <option value="Critical">Critical</option>
              <option value="Major">Major</option>
              <option value="Minor">Minor</option>
            </select>
          </div>
        </div>

        <div className="pt-4 flex items-center justify-end gap-3 border-t border-stone-200 dark:border-stone-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-[14px] font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl text-[14px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors"
          >
            Save Finding
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
