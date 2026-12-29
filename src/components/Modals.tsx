import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  CloudOff,
  Crosshair,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import type {
  ComplianceIssue,
  IssueSeverity,
  RegulationRecord,
} from '../../shared/types.ts';
import { usePdfPreviewImage } from '../utils/pdfRender.ts';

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
export interface EditorArtworkPanel {
  src: string;
  mimeType: string;
  label: string;
  panelIndex: number;
}

interface IssueEditorModalProps {
  initialIssue: ComplianceIssue | null;
  regulations: RegulationRecord[];
  artworkPanels?: EditorArtworkPanel[];
  defaultPanelIndex?: number;
  onSave: (payload: {
    description: string;
    regulation_cited: string;
    severity: IssueSeverity;
    box_2d?: [number, number, number, number];
    panel_index?: number;
  }) => void;
  onClose: () => void;
}

export const IssueEditorModal: React.FC<IssueEditorModalProps> = ({
  initialIssue,
  regulations,
  artworkPanels = [],
  defaultPanelIndex = 0,
  onSave,
  onClose,
}) => {
  const [description, setDescription] = useState(initialIssue?.description || '');
  const [regulationCited, setRegulationCited] = useState(
    initialIssue?.regulation_cited || regulations[0]?.section_number || 'Regulation 3(6)'
  );
  const [severity, setSeverity] = useState<IssueSeverity>(initialIssue?.severity || 'Major');
  const [box2d, setBox2d] = useState<[number, number, number, number] | undefined>(
    Array.isArray(initialIssue?.box_2d) && initialIssue.box_2d.length === 4
      ? initialIssue.box_2d
      : undefined
  );
  const [panelIndex, setPanelIndex] = useState<number>(
    typeof initialIssue?.panel_index === 'number' ? initialIssue.panel_index : defaultPanelIndex
  );
  const [pinPickerOpen, setPinPickerOpen] = useState<boolean>(
    Boolean(Array.isArray(initialIssue?.box_2d) && initialIssue.box_2d.length === 4)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const imgBoxRef = useRef<HTMLDivElement | null>(null);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);
  const [draftBox, setDraftBox] = useState<[number, number, number, number] | null>(null);

  const activePanel =
    artworkPanels.find((p) => p.panelIndex === panelIndex) || artworkPanels[0] || null;
  const { resolvedImageUrl: pickerImageUrl } = usePdfPreviewImage(
    pinPickerOpen && activePanel ? activePanel.src : null,
    activePanel?.mimeType || 'image/png'
  );

  const toNormalizedCoords = (e: React.PointerEvent<HTMLDivElement>): { x: number; y: number } | null => {
    const el = imgBoxRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1000, Math.round(((e.clientX - rect.left) / rect.width) * 1000)));
    const y = Math.max(0, Math.min(1000, Math.round(((e.clientY - rect.top) / rect.height) * 1000)));
    return { x, y };
  };

  const handlePinPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toNormalizedCoords(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawStartRef.current = pt;
    setDraftBox([pt.y, pt.x, pt.y, pt.x]);
  };

  const handlePinPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawStartRef.current) return;
    const pt = toNormalizedCoords(e);
    if (!pt) return;
    const start = drawStartRef.current;
    setDraftBox([
      Math.min(start.y, pt.y),
      Math.min(start.x, pt.x),
      Math.max(start.y, pt.y),
      Math.max(start.x, pt.x),
    ]);
  };

  const handlePinPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawStartRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const start = drawStartRef.current;
    drawStartRef.current = null;
    const pt = toNormalizedCoords(e) || start;
    let ymin = Math.min(start.y, pt.y);
    let xmin = Math.min(start.x, pt.x);
    let ymax = Math.max(start.y, pt.y);
    let xmax = Math.max(start.x, pt.x);

    // If user clicked without dragging, create a clean target box centered on the click
    if (ymax - ymin < 25 && xmax - xmin < 25) {
      const half = 60;
      ymin = Math.max(0, pt.y - half);
      xmin = Math.max(0, pt.x - half);
      ymax = Math.min(1000, pt.y + half);
      xmax = Math.min(1000, pt.x + half);
    }

    setDraftBox(null);
    setBox2d([ymin, xmin, ymax, xmax]);
    if (activePanel) {
      setPanelIndex(activePanel.panelIndex);
    }
  };

  const displayedBox = draftBox || box2d;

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
      ...(box2d ? { box_2d: box2d, panel_index: activePanel?.panelIndex ?? panelIndex } : {}),
    });
  };

  return (
    <ModalShell
      title={initialIssue ? 'Edit regulatory finding' : 'Add regulatory finding'}
      subtitle="Officer review override"
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-5 max-h-[76vh] overflow-y-auto pr-1">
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
            rows={3}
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

        {/* Optional Manual Pinpoint Location Picker */}
        {artworkPanels.length > 0 && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPinPickerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
                <span>
                  {box2d
                    ? pinPickerOpen
                      ? 'Hide pinpoint editor'
                      : 'Edit pinpoint location on label'
                    : pinPickerOpen
                    ? 'Hide pinpoint editor'
                    : 'Pin location on label artwork (optional)'}
                </span>
              </button>
              {box2d && (
                <button
                  type="button"
                  onClick={() => setBox2d(undefined)}
                  className="text-[12px] font-semibold text-[var(--status-err-ink)] hover:underline cursor-pointer"
                >
                  Clear pin
                </button>
              )}
            </div>

            {pinPickerOpen && (
              <div className="space-y-2.5">
                {artworkPanels.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {artworkPanels.map((p) => (
                      <button
                        key={p.panelIndex}
                        type="button"
                        onClick={() => {
                          setPanelIndex(p.panelIndex);
                          setBox2d(undefined);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[12px] font-medium border cursor-pointer transition-colors ${
                          (activePanel?.panelIndex ?? 0) === p.panelIndex
                            ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/45 text-[var(--accent-ink)] font-semibold'
                            : 'bg-[var(--surface-sheet)] border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}

                <p className="text-[12px] text-[var(--ink-muted)]">
                  Click and drag on the label image to draw a highlight box, or click once to drop a marker.
                </p>

                <div className="rounded-lg bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] p-3 flex items-center justify-center">
                  {pickerImageUrl ? (
                    <div
                      ref={imgBoxRef}
                      onPointerDown={handlePinPointerDown}
                      onPointerMove={handlePinPointerMove}
                      onPointerUp={handlePinPointerUp}
                      onPointerCancel={handlePinPointerUp}
                      className="relative inline-block max-w-full cursor-crosshair select-none touch-none"
                    >
                      <img
                        src={pickerImageUrl}
                        alt="Draw pinpoint highlight on label"
                        draggable={false}
                        className="block max-h-60 max-w-full object-contain rounded-md pointer-events-none"
                      />
                      {displayedBox && (
                        <div
                          style={{
                            top: `${displayedBox[0] / 10}%`,
                            left: `${displayedBox[1] / 10}%`,
                            height: `${Math.max(3, (displayedBox[2] - displayedBox[0]) / 10)}%`,
                            width: `${Math.max(3, (displayedBox[3] - displayedBox[1]) / 10)}%`,
                          }}
                          className="pointer-events-none absolute rounded-md border-2 border-[#D95D1E] bg-[#D95D1E]/22 ring-2 ring-[#D95D1E]/45"
                        />
                      )}
                    </div>
                  ) : (
                    <span className="py-8 text-[12.5px] text-[var(--ink-muted)]">
                      Loading artwork preview…
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 flex items-center justify-end gap-3 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg type-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)] cursor-pointer"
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
      title: 'Upload, paste, or drop PDF & photo panels',
      body: 'Drop up to 4 photos or multi-page PDF dielines, or press Ctrl+V to paste a screenshot directly onto the vetting stage.',
    },
    {
      n: '2',
      title: 'Inspect pinpoint highlights & zoomed proof',
      body: 'Hover or click any finding or pin to cross-highlight its exact spot on the bottle image. Click Zoom to pan, zoom to cursor, and rotate fine print.',
    },
    {
      n: '3',
      title: 'Edit findings, pin manually & verify re-submissions',
      body: 'Click any citation to read the verbatim 2021 law, draw manual pinpoint boxes when adding findings, or click Verify re-submission to diff revised artwork.',
    },
    {
      n: '4',
      title: 'Export Official Advisory & backup archive',
      body: 'Use Export advisory to print or save an A4 PDF. Export JSON backups anytime in Vetting archive.',
    },
  ];

  const shortcuts = [
    { key: 'Ctrl+V', label: 'Paste screenshot directly into Upload or Diff' },
    { key: 'Esc', label: 'Close any open modal or zoom lightbox' },
    { key: '+ / -', label: 'Zoom in or out inside Artwork Lightbox' },
    { key: '0', label: 'Reset zoom & rotation in Artwork Lightbox' },
    { key: 'R', label: 'Rotate label 90° clockwise in Lightbox' },
    { key: 'P', label: 'Toggle pinpoint highlights in Lightbox' },
    { key: '← / →', label: 'Switch panels in multi-panel Lightbox' },
    { key: '/', label: 'Focus search inside Regulations Gazette' },
  ];

  return (
    <ModalShell
      title="Officer quick guide"
      subtitle="NAFDAC · CHP AI Vetting Assistant · S.I. No. 79 of 2021"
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

/* --- 5. Firebase Cloud Sync & Google Account Modal --- */
interface CloudSyncSetupModalProps {
  user: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  authReady: boolean;
  isSigningIn: boolean;
  isSyncing: boolean;
  syncedCount: number;
  bookmarksCount: number;
  lastSyncedAt: string | null;
  syncError: string | null;
  projectId: string;
  upgradeUrl: string;
  isQuotaError: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => void;
  onClose: () => void;
}

export const CloudSyncSetupModal: React.FC<CloudSyncSetupModalProps> = ({
  user,
  authReady,
  isSigningIn,
  isSyncing,
  syncedCount,
  bookmarksCount,
  lastSyncedAt,
  syncError,
  projectId,
  upgradeUrl,
  isQuotaError,
  onSignIn,
  onSignOut,
  onSyncNow,
  onClose,
}) => {
  const isSignedIn = Boolean(user);

  const syncedItems = [
    {
      n: '1',
      title: 'Vetting dossiers & regulatory findings',
      body: 'Every label inspection, detected ingredient list, NAFDAC citation, and compliance directive stays synced privately to your account across devices.',
    },
    {
      n: '2',
      title: 'Uploaded label artwork & re-submission proofs',
      body: 'Front, back, side, carton, and revised packaging images or PDFs are saved inside this app’s private cloud archive—never mixed into your personal Google Drive.',
    },
    {
      n: '3',
      title: 'Officer notes, checklists & Gazette bookmarks',
      body: 'Internal reviewing remarks, verified revision checklists, pinned 2021 regulation clauses, and studio theme follow your Google sign-in.',
    },
  ];

  const initials = (user?.displayName || user?.email || 'NA')
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <ModalShell
      title="Google Cloud Sync"
      subtitle="Google Sign-In · Private dossier & label artwork archive"
      serifTitle
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-5 max-h-[74vh] overflow-y-auto pr-1">
        {/* Account & Sync Banner */}
        <div
          className={`p-4 rounded-xl border flex items-start gap-3.5 ${
            syncError
              ? 'bg-[var(--status-err-bg)]/60 border-[var(--status-err-ink)]/30'
              : isSignedIn
              ? 'bg-[var(--status-ok-bg)]/60 border-[var(--accent-primary)]/30'
              : 'bg-[var(--surface-page)] border-[var(--border-subtle)]'
          }`}
        >
          {isSignedIn ? (
            user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Officer account'}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
              />
            ) : (
              <span className="w-10 h-10 rounded-full bg-[var(--accent-primary)] text-white type-sm font-bold flex items-center justify-center shrink-0">
                {initials}
              </span>
            )
          ) : syncError ? (
            <CloudOff className="w-5 h-5 text-[var(--status-err-ink)] shrink-0 mt-0.5" />
          ) : (
            <Cloud className="w-5 h-5 text-[var(--accent-ink)] shrink-0 mt-0.5" />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="type-body font-semibold text-[var(--ink-primary)] truncate">
                {isSignedIn
                  ? user?.displayName || user?.email || 'Signed in with Google'
                  : 'Sign in with Google to enable cloud sync'}
              </p>
              {isSignedIn && !syncError && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-primary)]/12 text-[var(--accent-ink)] text-[11px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Live
                </span>
              )}
            </div>
            <p className="type-sm text-[var(--ink-secondary)] mt-0.5 break-words">
              {syncError ? (
                syncError
              ) : isSignedIn ? (
                <>
                  {user?.email} · {syncedCount} {syncedCount === 1 ? 'dossier' : 'dossiers'} synced
                  {bookmarksCount > 0 ? ` · ${bookmarksCount} Gazette bookmarks` : ''}
                  {lastSyncedAt
                    ? ` · Updated ${new Date(lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
                </>
              ) : (
                'Right now dossiers save locally on this server and browser. Sign in with your Google account to sync your archive securely across devices.'
              )}
            </p>
            {isQuotaError && (
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 mt-2 type-sm font-semibold text-[var(--accent-ink)] hover:underline"
              >
                <span>Open Firestore usage &amp; upgrade options</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {/* Primary Action Row */}
        {!isSignedIn ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[var(--accent-tint)]/55 border border-[var(--accent-primary)]/25">
            <div className="min-w-0">
              <p className="type-sm font-semibold text-[var(--ink-primary)]">
                Private per-officer cloud archive
              </p>
              <p className="text-[12.5px] text-[var(--ink-secondary)] mt-0.5">
                Only your verified Google account can read or modify your synced dossiers and label artwork.
              </p>
            </div>
            <button
              type="button"
              disabled={!authReady || isSigningIn}
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white type-sm font-semibold transition-colors cursor-pointer shrink-0"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
              <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-page)] border border-[var(--border-subtle)]">
            <div className="text-[12.5px] text-[var(--ink-muted)] truncate">
              Cloud workspace: <span className="font-mono text-[var(--ink-secondary)]">{projectId}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSyncing}
                onClick={onSyncNow}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white type-sm font-semibold transition-colors cursor-pointer"
              >
                {isSyncing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSyncing ? 'Syncing...' : 'Sync archive now'}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {/* What Syncs Overview */}
        <ol className="space-y-2.5">
          {syncedItems.map((s) => (
            <li
              key={s.n}
              className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--surface-page)] border border-[var(--border-subtle)]"
            >
              <span className="w-6 h-6 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                {s.n}
              </span>
              <div className="min-w-0">
                <p className="type-sm font-semibold text-[var(--ink-primary)]">{s.title}</p>
                <p className="text-[13px] leading-[1.5] text-[var(--ink-secondary)] mt-0.5">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <p className="text-[12px] leading-[1.5] text-[var(--ink-muted)]">
          Your uploaded label images, PDFs, and compliance reports are stored exclusively in this app’s private Google Cloud workspace—completely separate from your personal Google Drive storage.
        </p>

        <div className="flex items-center justify-end pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-[var(--surface-subtle)] hover:bg-[var(--border-subtle)]/70 text-[var(--ink-primary)] type-sm font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
