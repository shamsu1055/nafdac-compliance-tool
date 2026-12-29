import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Crosshair,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileDiff,
  FileText,
  Loader2,
  Pin,
  PinOff,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type { ComplianceAnalysis, ComplianceIssue, IssueSeverity } from '../../shared/types.ts';
import {
  detectRestrictedIngredients,
  type RestrictedIngredientMatch,
} from '../../shared/restrictedIngredients.ts';
import { ArtworkLightboxModal } from './ArtworkLightboxModal.tsx';
import type { EditorArtworkPanel } from './Modals.tsx';
import { RegulationLinkedText } from './RegulationLinkedText.tsx';
import { ResubmissionDiffModal } from './ResubmissionDiffModal.tsx';
import { useAuthenticatedArtworkPanels } from '../utils/artworkBlob.ts';
import { usePdfPreviewImage } from '../utils/pdfRender.ts';

interface ResultsViewProps {
  analysis: ComplianceAnalysis;
  previewUrls: string[];
  previewMimes: string[];
  panelRoles?: string[];
  authKey?: string | null;
  isSaving: boolean;
  onSelectRegulation: (section: string) => void;
  onSelectIngredient: (ingredient: string) => void;
  onAddIssue: (panels: EditorArtworkPanel[], activePanelIndex: number) => void;
  onEditIssue: (
    issue: ComplianceIssue,
    panels: EditorArtworkPanel[],
    activePanelIndex: number
  ) => void;
  onDeleteIssue: (issueId: string) => void;
  onUpdateMetadata: (payload: {
    product_name: string;
    brand_name: string;
    manufacturer_address_detected: string;
  }) => Promise<boolean>;
  onUpdateCheckedCorrections: (indices: number[]) => void;
  onUpdateOfficerNotes: (
    notes: string,
    options?: { silent?: boolean; analysisId?: string }
  ) => Promise<boolean>;
  onAnalysisUpdated: (updated: ComplianceAnalysis) => void;
  onOpenAdvisory?: () => void;
  onNotify?: (message: string) => void;
}

interface ReasoningSection {
  label: string | null;
  body: string;
}

type SeverityFilter = 'All' | IssueSeverity;

function parseReasoningSummary(raw: string): ReasoningSection[] {
  const cleaned = raw.replace(/\*\*/g, '').trim();
  if (!cleaned) return [];

  let rawChunks = cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s+/, '').trim())
    .filter(Boolean);

  if (rawChunks.length === 1) {
    const numberedSplit = cleaned
      .split(/(?=(?:^|\s)(?:\d+\.|Step\s+\d+:)\s+)/i)
      .map((s) => s.trim())
      .filter(Boolean);

    if (numberedSplit.length > 1) {
      rawChunks = numberedSplit;
    } else {
      const sentences = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)/g)?.map((s) => s.trim()) || [cleaned];
      if (sentences.length > 2) {
        const grouped: string[] = [];
        for (let i = 0; i < sentences.length; i += 2) {
          grouped.push(sentences.slice(i, i + 2).join(' '));
        }
        rawChunks = grouped;
      }
    }
  }

  return rawChunks.map((chunk) => {
    const withoutStepNum = chunk.replace(/^(?:\d+\.\s*|Step\s+\d+:\s*)/i, '').trim();
    const labelMatch = withoutStepNum.match(/^([A-Za-z0-9 &/'()-]{3,42}):\s+(.+)$/);
    if (labelMatch) {
      return {
        label: labelMatch[1].trim(),
        body: labelMatch[2].trim(),
      };
    }
    return {
      label: null,
      body: withoutStepNum,
    };
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  analysis,
  previewUrls,
  previewMimes,
  panelRoles = [],
  authKey,
  isSaving,
  onSelectRegulation,
  onSelectIngredient,
  onAddIssue,
  onEditIssue,
  onDeleteIssue,
  onUpdateMetadata,
  onUpdateCheckedCorrections,
  onUpdateOfficerNotes,
  onAnalysisUpdated,
  onOpenAdvisory,
  onNotify,
}) => {
  const rawArtworkPanels = useMemo(() => {
    if (previewUrls.length > 0) {
      return previewUrls.map((url, idx) => ({
        src: url,
        mimeType: previewMimes[idx] || analysis.file_mime || 'image/png',
        label:
          previewUrls.length === 1
            ? analysis.file_name || 'Submitted artwork'
            : panelRoles[idx] ||
              (idx === 0 ? 'Front / PDP' : idx === 1 ? 'Back / Info' : `Panel ${idx + 1}`),
      }));
    }
    const count = analysis.artwork_count ?? (analysis.has_artwork ? 1 : 0);
    if (count <= 0) return [];
    const mimes = analysis.artwork_mimes || [];
    return Array.from({ length: count }, (_, idx) => ({
      src:
        idx === 0
          ? `/api/analyses/${encodeURIComponent(analysis.id)}/artwork`
          : `/api/analyses/${encodeURIComponent(analysis.id)}/artworks/${idx}`,
      mimeType: mimes[idx] || analysis.file_mime || 'image/png',
      label:
        count === 1
          ? analysis.file_name || 'Submitted artwork'
          : idx === 0
          ? 'Front / PDP'
          : idx === 1
          ? 'Back / Info'
          : `Panel ${idx + 1}`,
    }));
  }, [
    previewUrls,
    previewMimes,
    panelRoles,
    analysis.id,
    analysis.has_artwork,
    analysis.artwork_count,
    analysis.artwork_mimes,
    analysis.file_mime,
    analysis.file_name,
  ]);

  const artworkPanels = useAuthenticatedArtworkPanels(rawArtworkPanels, authKey);
  const [activePanelIndex, setActivePanelIndex] = useState(0);
  const currentPanel = artworkPanels[activePanelIndex] || artworkPanels[0] || null;
  const resolvedArtworkUrl = currentPanel?.resolvedSrc || null;
  const resolvedArtworkLoading = Boolean(currentPanel?.loading);
  const resolvedArtworkMime = currentPanel?.mimeType || analysis.file_mime || 'image/png';
  const { resolvedImageUrl: displayArtworkUrl, isPdfRendering } = usePdfPreviewImage(
    resolvedArtworkUrl,
    resolvedArtworkMime
  );
  const lightboxPanels = useMemo(
    () =>
      artworkPanels
        .map((p, idx) => ({ ...p, panelIndex: idx }))
        .filter((p) => Boolean(p.resolvedSrc))
        .map((p) => ({
          src: p.resolvedSrc!,
          mimeType: p.mimeType,
          label: p.label,
          panelIndex: p.panelIndex,
        })),
    [artworkPanels]
  );

  const [hoveredIssueText, setHoveredIssueText] = useState<string>('');
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const [hoveredIngredient, setHoveredIngredient] = useState<string>('');
  const [copiedDirective, setCopiedDirective] = useState(false);
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showLabelPreview, setShowLabelPreview] = useState<boolean>(rawArtworkPanels.length > 0);
  const [artworkLoadFailed, setArtworkLoadFailed] = useState(false);
  const [pinArtwork, setPinArtwork] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [resubmissionOpen, setResubmissionOpen] = useState(false);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [showPins, setShowPins] = useState(true);

  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('All');

  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editProductName, setEditProductName] = useState(analysis.product_name);
  const [editBrandName, setEditBrandName] = useState(analysis.brand_name);
  const [editAddress, setEditAddress] = useState(analysis.manufacturer_address_detected);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [ingredientFilter, setIngredientFilter] = useState('');
  const [checkedCorrections, setCheckedCorrections] = useState<Set<number>>(
    () => new Set(analysis.checked_corrections || [])
  );
  const [officerNotesDraft, setOfficerNotesDraft] = useState<string>(analysis.officer_notes || '');
  const [notesSaveStatus, setNotesSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const notesTimerRef = useRef<number | null>(null);
  const notesDraftRef = useRef<string>(analysis.officer_notes || '');
  const notesDirtyRef = useRef<boolean>(false);
  const notesAnalysisIdRef = useRef<string>(analysis.id);

  const flushOfficerNotes = useCallback(
    async (silent = true) => {
      if (notesTimerRef.current !== null) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
      }
      if (!notesDirtyRef.current) return;
      const draftToSave = notesDraftRef.current;
      const targetId = notesAnalysisIdRef.current;
      notesDirtyRef.current = false;
      setNotesSaveStatus('saving');
      const ok = await onUpdateOfficerNotes(draftToSave, { silent, analysisId: targetId });
      if (notesAnalysisIdRef.current === targetId) {
        if (ok) {
          setNotesSaveStatus(notesDirtyRef.current ? 'dirty' : 'saved');
        } else {
          notesDirtyRef.current = true;
          setNotesSaveStatus('error');
        }
      }
    },
    [onUpdateOfficerNotes]
  );

  // Flush any pending unsaved officer notes when switching dossiers or unmounting
  useEffect(() => {
    return () => {
      if (notesTimerRef.current !== null) {
        window.clearTimeout(notesTimerRef.current);
        notesTimerRef.current = null;
      }
      if (notesDirtyRef.current) {
        notesDirtyRef.current = false;
        void onUpdateOfficerNotes(notesDraftRef.current, {
          silent: true,
          analysisId: notesAnalysisIdRef.current,
        });
      }
    };
  }, [analysis.id, onUpdateOfficerNotes]);

  useEffect(() => {
    setShowLabelPreview(rawArtworkPanels.length > 0);
    setActivePanelIndex(0);
    setArtworkLoadFailed(false);
    setLightboxOpen(false);
    setResubmissionOpen(false);
    setActiveIssueId(null);
    setSeverityFilter('All');
    setIsEditingMeta(false);
    setEditProductName(analysis.product_name);
    setEditBrandName(analysis.brand_name);
    setEditAddress(analysis.manufacturer_address_detected);
    setMetaError(null);
    setIngredientFilter('');
    setCheckedCorrections(new Set(analysis.checked_corrections || []));
    const initialNotes = analysis.officer_notes || '';
    setOfficerNotesDraft(initialNotes);
    notesDraftRef.current = initialNotes;
    notesDirtyRef.current = false;
    notesAnalysisIdRef.current = analysis.id;
    setNotesSaveStatus('saved');
  }, [analysis.id, rawArtworkPanels.length]);

  useEffect(() => {
    if (!isEditingMeta) {
      setEditProductName(analysis.product_name);
      setEditBrandName(analysis.brand_name);
      setEditAddress(analysis.manufacturer_address_detected);
    }
  }, [
    analysis.product_name,
    analysis.brand_name,
    analysis.manufacturer_address_detected,
    isEditingMeta,
  ]);

  const isCompliant = analysis.compliance_status === 'Compliant';
  const hasDisplayableArtwork =
    Boolean(currentPanel) && !currentPanel?.failed && !artworkLoadFailed;

  const reasoningSections = useMemo(
    () => parseReasoningSummary(analysis.analysis_reasoning || ''),
    [analysis.analysis_reasoning]
  );

  const severityCounts = useMemo(() => {
    const counts: Record<IssueSeverity, number> = { Critical: 0, Major: 0, Minor: 0 };
    for (const issue of analysis.issues) {
      counts[issue.severity] = (counts[issue.severity] || 0) + 1;
    }
    return counts;
  }, [analysis.issues]);

  const indexedIssues = useMemo(
    () => analysis.issues.map((issue, idx) => ({ issue, originalIndex: idx })),
    [analysis.issues]
  );

  const visibleIssues = useMemo(() => {
    if (severityFilter === 'All') return indexedIssues;
    return indexedIssues.filter(({ issue }) => issue.severity === severityFilter);
  }, [indexedIssues, severityFilter]);

  useEffect(() => {
    if (severityFilter !== 'All' && severityCounts[severityFilter] === 0) {
      setSeverityFilter('All');
    }
  }, [severityFilter, severityCounts]);

  const flaggedIngredients = useMemo(() => {
    const flagged = new Set<string>();
    if (analysis.issues.length === 0 || analysis.ingredients_list.length === 0) return flagged;

    const combinedIssuesText = analysis.issues.map((i) => i.description).join('\n');
    for (const ing of analysis.ingredients_list) {
      const cleaned = ing.trim();
      if (cleaned.length < 3) continue;
      const pattern = new RegExp(`\\b${escapeRegExp(cleaned)}\\b`, 'i');
      if (pattern.test(combinedIssuesText)) {
        flagged.add(cleaned.toLowerCase());
      }
    }
    return flagged;
  }, [analysis.ingredients_list, analysis.issues]);

  const restrictedMatches = useMemo<RestrictedIngredientMatch[]>(() => {
    if ((analysis.product_category || 'Cosmetics') !== 'Cosmetics') return [];
    return detectRestrictedIngredients(analysis.ingredients_list);
  }, [analysis.product_category, analysis.ingredients_list]);

  const prohibitedMatches = useMemo(
    () => restrictedMatches.filter((m) => m.entry.level === 'Prohibited'),
    [restrictedMatches]
  );

  const controlledMatches = useMemo(
    () => restrictedMatches.filter((m) => m.entry.level === 'Controlled'),
    [restrictedMatches]
  );

  const restrictedByIngredient = useMemo(() => {
    const map = new Map<string, RestrictedIngredientMatch>();
    for (const match of restrictedMatches) {
      map.set(match.declaredIngredient.toLowerCase(), match);
    }
    return map;
  }, [restrictedMatches]);

  const filteredIngredients = useMemo(() => {
    const q = ingredientFilter.trim().toLowerCase();
    if (!q) return analysis.ingredients_list;
    return analysis.ingredients_list.filter((ing) => ing.toLowerCase().includes(q));
  }, [analysis.ingredients_list, ingredientFilter]);

  const directiveLead =
    analysis.compliance_directive[0] ||
    (isCompliant
      ? `The submitted label for ${analysis.product_name} appears compliant with the Cosmetics Products Labelling Regulations, 2021.`
      : `Analysis of ${analysis.product_name} reveals ${analysis.issues.length} non-compliance ${
          analysis.issues.length === 1 ? 'finding' : 'findings'
        } under the Cosmetics Products Labelling Regulations, 2021. The following corrections are required prior to market approval:`);

  const handleCopyDirective = async () => {
    try {
      const lines = [
        directiveLead,
        ...analysis.issues.map((issue, i) => {
          const hasCitation = issue.description
            .toLowerCase()
            .includes(issue.regulation_cited.toLowerCase());
          const body = hasCitation
            ? issue.description
            : `${issue.description} (${issue.regulation_cited})`;
          return `${i + 1}. ${body}`;
        }),
      ];
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedDirective(true);
      onNotify?.('Compliance directive copied to clipboard');
      window.setTimeout(() => setCopiedDirective(false), 2000);
    } catch {
      onNotify?.('Clipboard access unavailable in this browser context.');
    }
  };

  const handleCopyChecklist = async () => {
    try {
      const lines = [
        `Required Label Artwork Revisions: ${analysis.product_name}`,
        `Reference: Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021)`,
        '',
        ...analysis.suggested_corrections.map((item, idx) => `${idx + 1}. ${item}`),
      ];
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedChecklist(true);
      onNotify?.('Applicant revision checklist copied');
      window.setTimeout(() => setCopiedChecklist(false), 2000);
    } catch {
      onNotify?.('Clipboard access unavailable in this browser context.');
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProductName.trim()) {
      setMetaError('Product name cannot be empty.');
      return;
    }
    setMetaError(null);
    const ok = await onUpdateMetadata({
      product_name: editProductName.trim(),
      brand_name: editBrandName.trim(),
      manufacturer_address_detected: editAddress.trim() || 'Not stated',
    });
    if (ok) {
      setIsEditingMeta(false);
    }
  };

  const toggleCorrectionCheck = (index: number) => {
    setCheckedCorrections((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else {
        next.add(index);
      }
      onUpdateCheckedCorrections(Array.from(next).sort((a: number, b: number) => a - b));
      return next;
    });
  };

  const handleNotesChange = (value: string) => {
    setOfficerNotesDraft(value);
    notesDraftRef.current = value;
    notesDirtyRef.current = true;
    setNotesSaveStatus('dirty');
    if (notesTimerRef.current !== null) {
      window.clearTimeout(notesTimerRef.current);
    }
    notesTimerRef.current = window.setTimeout(() => {
      void flushOfficerNotes(true);
    }, 1000);
  };

  const formattedDate = new Date(analysis.updated_at || analysis.created_at).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const severityColor = (severity: IssueSeverity) => {
    if (severity === 'Critical') return 'text-[var(--status-err-ink)]';
    if (severity === 'Major') return 'text-[var(--status-warn-ink)]';
    return 'text-[var(--ink-muted)]';
  };

  const checkedProgressPct =
    analysis.suggested_corrections.length > 0
      ? Math.round((checkedCorrections.size / analysis.suggested_corrections.length) * 100)
      : 0;

  const severityTabs: Array<{ id: SeverityFilter; label: string; count: number; accent?: string }> = [
    { id: 'All', label: 'All findings', count: analysis.issues.length },
    { id: 'Critical', label: 'Critical', count: severityCounts.Critical, accent: 'text-[var(--status-err-ink)]' },
    { id: 'Major', label: 'Major', count: severityCounts.Major, accent: 'text-[var(--status-warn-ink)]' },
    { id: 'Minor', label: 'Minor', count: severityCounts.Minor, accent: 'text-[var(--ink-muted)]' },
  ];

  return (
    <div className="space-y-8">
      {/* Vetting Verdict Masthead & Accession Ledger */}
      <section className="relative overflow-hidden bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#DAE7C7]/45 to-transparent dark:from-emerald-900/25"
        />
        <div className="relative z-10">
          {isEditingMeta ? (
            <form onSubmit={handleSaveMeta} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
                    Edit product and manufacturer details
                  </h2>
                  <p className="type-sm text-[var(--ink-muted)] mt-0.5">
                    Update accession particulars recorded for this compliance report
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingMeta(false);
                      setMetaError(null);
                      setEditProductName(analysis.product_name);
                      setEditBrandName(analysis.brand_name);
                      setEditAddress(analysis.manufacturer_address_detected);
                    }}
                    className="px-4 py-2 rounded-full type-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-4.5 py-2 rounded-full type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-sheet)]"
                  >
                    {isSaving ? 'Saving...' : 'Save details'}
                  </button>
                </div>
              </div>

              {metaError && (
                <p className="type-sm font-medium text-[var(--status-err-ink)]">{metaError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="edit-product-name"
                    className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
                  >
                    Product name
                  </label>
                  <input
                    id="edit-product-name"
                    type="text"
                    value={editProductName}
                    onChange={(e) => setEditProductName(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="edit-brand-name"
                    className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
                  >
                    Brand or trademark
                  </label>
                  <input
                    id="edit-brand-name"
                    type="text"
                    value={editBrandName}
                    onChange={(e) => setEditBrandName(e.target.value)}
                    placeholder="Optional brand or trademark name"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="edit-manufacturer-address"
                    className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
                  >
                    Manufacturer and location address
                  </label>
                  <input
                    id="edit-manufacturer-address"
                    type="text"
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Full factory location address as declared on label"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
                  />
                </div>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div className="min-w-0">
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-medium mb-3">
                    Compliance Vetting Report · {analysis.product_category || 'Cosmetics'}
                    {(analysis.product_category || 'Cosmetics') === 'Cosmetics'
                      ? ' · S.I. No. 79 of 2021'
                      : ''}
                  </span>
                  <h1 className="text-[var(--ink-primary)]">
                    {analysis.product_name}
                  </h1>
                  <p className="mt-2 type-sm tabular-nums text-[var(--ink-muted)]">
                    {analysis.file_name || 'Submitted artwork'} · Vetted {formattedDate}
                  </p>
                </div>

                <div className="flex flex-col items-start md:items-end gap-2.5 shrink-0">
                  <div
                    className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border type-body font-semibold ${
                      isCompliant
                        ? 'bg-[var(--status-ok-bg)] border-[var(--status-ok-border)] text-[var(--status-ok-ink)]'
                        : 'bg-[var(--status-err-bg)] border-[var(--status-err-border)] text-[var(--status-err-ink)]'
                    }`}
                  >
                    {isCompliant ? (
                      <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                    ) : (
                      <XCircle className="w-4.5 h-4.5 shrink-0" />
                    )}
                    <span>{analysis.compliance_status}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 type-sm tabular-nums text-[var(--ink-muted)]">
                    <span>
                      {analysis.issues.length} {analysis.issues.length === 1 ? 'finding' : 'findings'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{analysis.ingredients_list.length} ingredients</span>
                    {hasDisplayableArtwork && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => setShowLabelPreview((v) => !v)}
                          className="inline-flex items-center gap-1.5 text-[var(--accent-ink)] hover:underline underline-offset-4 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                        >
                          {showLabelPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          <span>{showLabelPreview ? 'Hide artwork' : 'Show artwork'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Structured Accession Ledger */}
              <div className="mt-6 pt-5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                <dl className="grid grid-cols-1 sm:grid-cols-2 sm:divide-x sm:divide-[var(--border-subtle)] flex-1">
                  <div className="pb-4 sm:pb-0 sm:pr-6">
                    <dt className="type-sm font-medium text-[var(--ink-muted)]">
                      Brand or trademark
                    </dt>
                    <dd className="mt-1 type-body font-medium text-[var(--ink-primary)]">
                      {analysis.brand_name || 'Not separately declared'}
                    </dd>
                  </div>
                  <div className="pt-4 border-t border-[var(--border-subtle)] sm:pt-0 sm:border-t-0 sm:pl-6">
                    <dt className="type-sm font-medium text-[var(--ink-muted)]">
                      Manufacturer and location address
                    </dt>
                    <dd className="mt-1 type-body font-medium text-[var(--ink-primary)]">
                      {analysis.manufacturer_address_detected || 'Not stated on label'}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => setIsEditingMeta(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 self-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit details</span>
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* Main Two-Column Inspection Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Primary Findings & Corrections Column (8 cols) */}
        <div className="lg:col-span-8 lg:order-2 space-y-8">
          {/* NAFDAC Prohibited & Controlled Cosmetic Ingredients Watchlist Banner */}
          {restrictedMatches.length > 0 && (
            <section
              role="alert"
              className={`rounded-2xl p-5 sm:p-6 border ${
                prohibitedMatches.length > 0
                  ? 'bg-[var(--status-err-bg)] border-2 border-[var(--status-err-border)]'
                  : 'bg-[var(--status-warn-bg)] border border-[var(--status-warn-border)]'
              }`}
            >
              <div className="flex items-start gap-3.5">
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    prohibitedMatches.length > 0
                      ? 'bg-[var(--status-err-ink)] text-white'
                      : 'bg-[var(--status-warn-ink)] text-white'
                  }`}
                >
                  <ShieldAlert className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      className={`font-display-tight font-bold ${
                        prohibitedMatches.length > 0
                          ? 'text-[var(--status-err-ink)]'
                          : 'text-[var(--status-warn-ink)]'
                      }`}
                    >
                      {prohibitedMatches.length > 0
                        ? `Prohibited cosmetic ${
                            prohibitedMatches.length === 1 ? 'ingredient' : 'ingredients'
                          } detected (${prohibitedMatches.length})`
                        : `Controlled ingredient watchlist (${controlledMatches.length})`}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${
                        prohibitedMatches.length > 0
                          ? 'bg-[var(--status-err-ink)] text-white'
                          : 'bg-[var(--status-warn-ink)] text-white'
                      }`}
                    >
                      NAFDAC Safety Watchlist
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {restrictedMatches.map((match) => {
                      const isBanned = match.entry.level === 'Prohibited';
                      return (
                        <div
                          key={`${match.entry.id}-${match.declaredIngredient}`}
                          className="p-3.5 rounded-xl bg-[var(--surface-sheet)]/90 border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                                  isBanned
                                    ? 'bg-[var(--status-err-bg)] text-[var(--status-err-ink)] border border-[var(--status-err-border)]'
                                    : 'bg-[var(--status-warn-bg)] text-[var(--status-warn-ink)] border border-[var(--status-warn-border)]'
                                }`}
                              >
                                {match.entry.level}
                              </span>
                              <button
                                type="button"
                                onClick={() => onSelectIngredient(match.declaredIngredient)}
                                className="type-body font-bold text-[var(--ink-primary)] hover:underline underline-offset-4 cursor-pointer"
                              >
                                {match.declaredIngredient}
                              </button>
                              <span className="text-[12px] text-[var(--ink-muted)]">
                                · {match.entry.category}
                              </span>
                            </div>
                            <p className="type-sm text-[var(--ink-secondary)] mt-1">
                              {match.entry.summary}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onSelectRegulation(match.entry.regulationRef)}
                            className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 shrink-0 self-start cursor-pointer"
                          >
                            {match.entry.regulationRef}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}

          <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_14px_34px_-26px_rgba(8,72,45,0.18)]">
            {/* Deep Forest-Green Compliance Directive Banner */}
            <div className="relative overflow-hidden p-6 sm:p-8 bg-[#08482D] dark:bg-[#0B3525] border-b border-[#0E5637] dark:border-[#1B523C] text-[#F5F8EF]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#DAE7C7]/[0.09] via-transparent to-black/15"
              />
              <div className="relative z-10">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                  <div className="flex items-center gap-3">
                    <h2 className="font-display-tight font-bold text-[#F5F8EF]">
                      Compliance directive and findings
                    </h2>
                    {isSaving && (
                      <span className="type-sm text-emerald-200/85">Saving...</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(analysis.issues.length > 0 || analysis.latest_resubmission) && (
                      <button
                        type="button"
                        onClick={() => setResubmissionOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DAE7C7]/20 hover:bg-[#DAE7C7]/30 border border-[#DAE7C7]/55 type-sm font-semibold text-[#F5F8EF] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DAE7C7]"
                      >
                        <FileDiff className="w-4 h-4 text-[#DAE7C7]" />
                        <span>
                          {analysis.latest_resubmission ? 'Re-submission diff' : 'Verify re-submission'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleCopyDirective}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/12 hover:bg-white/20 border border-white/25 type-sm font-medium text-[#F5F8EF] transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DAE7C7]"
                    >
                      {copiedDirective ? (
                        <Check className="w-4 h-4 text-[#DAE7C7]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                      <span>{copiedDirective ? 'Copied' : 'Copy directive'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddIssue(lightboxPanels, activePanelIndex)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F5F8EF] text-[#08482D] hover:bg-white type-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DAE7C7]"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add finding</span>
                    </button>
                  </div>
                </div>

                <p className="type-body text-[#E7F0EB] max-w-[64ch]">
                  <RegulationLinkedText
                    text={directiveLead}
                    onSelectRegulation={onSelectRegulation}
                    linkClassName="text-[#DAE7C7] hover:text-white underline decoration-[#DAE7C7]/70 underline-offset-[3px] font-semibold tabular-nums cursor-pointer"
                  />
                </p>
              </div>
            </div>

            {/* Soft Mint Pill Severity Triage Bar */}
            {analysis.issues.length > 0 && (
              <div className="px-6 sm:px-8 py-3.5 bg-[var(--surface-page)]/75 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div
                  className="flex flex-wrap items-center gap-2"
                  role="tablist"
                  aria-label="Filter findings by severity"
                >
                  {severityTabs.map((tab) => {
                    const isActive = severityFilter === tab.id;
                    const isEmpty = tab.id !== 'All' && tab.count === 0;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        disabled={isEmpty}
                        onClick={() => setSeverityFilter(tab.id)}
                        className={`relative px-3.5 py-1.5 rounded-full type-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                          isActive
                            ? 'text-white'
                            : 'bg-[var(--surface-sheet)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                        } disabled:opacity-35 disabled:pointer-events-none`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="severity-tab-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                            className="absolute inset-0 rounded-full bg-[var(--accent-primary)] -z-0"
                          />
                        )}
                        <span className={`relative z-10 ${tab.accent && !isActive ? tab.accent : ''}`}>
                          {tab.label}
                        </span>
                        <span
                          className={`relative z-10 ml-1.5 font-normal ${
                            isActive ? 'text-white/80' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          ({tab.count})
                        </span>
                      </button>
                    );
                  })}
                </div>

                {severityFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSeverityFilter('All')}
                    className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                  >
                    Show all findings
                  </button>
                )}
              </div>
            )}

            {/* Numbered Statutory Findings List */}
            <div className="p-6 sm:p-8">
              {visibleIssues.length > 0 ? (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {visibleIssues.map(({ issue, originalIndex }) => {
                    const isPinSelected = activeIssueId === issue.id || hoveredPinId === issue.id;
                    const isHighlighted =
                      isPinSelected ||
                      (hoveredIngredient.length > 0 &&
                        issue.description.toLowerCase().includes(hoveredIngredient));
                    const isConfirmingDelete = confirmDeleteId === issue.id;
                    const findingNumber = String(originalIndex + 1).padStart(2, '0');
                    const hasBox = Array.isArray(issue.box_2d) && issue.box_2d.length === 4;

                    return (
                      <div
                        id={`finding-row-${issue.id}`}
                        key={issue.id}
                        onMouseEnter={() => {
                          setHoveredIssueText(issue.description.toLowerCase());
                          if (hasBox) {
                            setActiveIssueId(issue.id);
                            if (
                              typeof issue.panel_index === 'number' &&
                              issue.panel_index < artworkPanels.length
                            ) {
                              setActivePanelIndex(issue.panel_index);
                            }
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredIssueText('');
                        }}
                        onClick={() => {
                          if (hasBox) {
                            setActiveIssueId((prev) => (prev === issue.id ? null : issue.id));
                            setShowPins(true);
                            if (
                              typeof issue.panel_index === 'number' &&
                              issue.panel_index < artworkPanels.length
                            ) {
                              setActivePanelIndex(issue.panel_index);
                            }
                          }
                        }}
                        className={`py-5 first:pt-0 last:pb-0 transition-colors duration-150 ${
                          isHighlighted
                            ? 'bg-[var(--status-warn-bg)] border-l-2 border-l-[var(--status-warn-ink)] pl-4 pr-4 -mx-4 rounded-r-lg'
                            : ''
                        } ${hasBox ? 'cursor-pointer' : ''}`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="flex items-start gap-4 min-w-0 flex-1 max-w-[66ch]">
                            <span
                              className={`type-heading font-semibold tabular-nums leading-snug w-8 shrink-0 ${severityColor(
                                issue.severity
                              )}`}
                            >
                              {findingNumber}
                            </span>

                            <div className="space-y-2 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 type-sm tabular-nums">
                                <span className={`font-semibold ${severityColor(issue.severity)}`}>
                                  {issue.severity}
                                </span>
                                {hasBox && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D95D1E]/12 text-[#B84710] dark:text-[#F6A57E] text-[11px] font-semibold">
                                    <Crosshair className="w-3 h-3" />
                                    <span>Pinned on label</span>
                                  </span>
                                )}
                                <span aria-hidden="true" className="text-[var(--border-strong)]">
                                  ·
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onSelectRegulation(issue.regulation_cited)}
                                  className="text-[var(--accent-ink)] hover:underline underline-offset-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                                >
                                  {issue.regulation_cited}
                                </button>
                              </div>
                              <p className="type-body text-[var(--ink-primary)]">
                                <RegulationLinkedText
                                  text={issue.description}
                                  onSelectRegulation={onSelectRegulation}
                                />
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 pt-0.5 pl-12 sm:pl-0">
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-2 type-sm">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteIssue(issue.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-3 py-1 rounded-lg bg-[var(--status-err-ink)] text-white font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--status-err-ink)]"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditIssue(issue, lightboxPanels, activePanelIndex);
                                  }}
                                  aria-label="Edit finding"
                                  className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent-ink)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(issue.id);
                                  }}
                                  aria-label="Remove finding"
                                  className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--status-err-ink)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 text-center">
                  <CheckCircle2 className="w-8 h-8 text-[var(--status-ok-ink)] mx-auto mb-3" />
                  <h3 className="text-[var(--ink-primary)]">
                    No regulatory deficiencies recorded
                  </h3>
                  <p className="type-body text-[var(--ink-secondary)] mt-1 max-w-md mx-auto">
                    All vetted NAFDAC labelling particulars passed review. Use Add finding above to append an officer note if required.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Actionable Recommended Artwork Revisions Checklist */}
          {analysis.suggested_corrections.length > 0 && (
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
                    Recommended artwork revisions
                  </h2>
                  <p className="mt-1 type-sm text-[var(--ink-muted)] tabular-nums">
                    {checkedCorrections.size > 0
                      ? `${checkedCorrections.size} of ${analysis.suggested_corrections.length} revisions verified by officer`
                      : 'Mark items as verified during re-submission review or copy the checklist for the applicant.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyChecklist}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  {copiedChecklist ? (
                    <Check className="w-4 h-4 text-[var(--accent-ink)]" />
                  ) : (
                    <ClipboardCheck className="w-4 h-4" />
                  )}
                  <span>{copiedChecklist ? 'Checklist copied' : 'Copy applicant checklist'}</span>
                </button>
              </div>

              {checkedCorrections.size > 0 && (
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full rounded-full bg-[var(--accent-tint)]/75 dark:bg-[var(--border-subtle)] overflow-hidden mt-4 mb-5"
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] dark:bg-[var(--accent-ink)] transition-[width] duration-200 ease-[var(--ease-snappy)]"
                    style={{ width: `${checkedProgressPct}%` }}
                  />
                </div>
              )}

              <ol
                className={`divide-y divide-[var(--border-subtle)] ${
                  checkedCorrections.size > 0 ? '' : 'mt-5'
                }`}
              >
                {analysis.suggested_corrections.map((correction, index) => {
                  const isChecked = checkedCorrections.has(index);
                  return (
                    <li
                      key={index}
                      className="py-4 first:pt-0 last:pb-0 flex items-start gap-3.5 type-body max-w-[64ch]"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Mark revision ${index + 1} as verified`}
                        onClick={() => toggleCorrectionCheck(index)}
                        className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                          isChecked
                            ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                            : 'border-[var(--border-strong)] bg-[var(--surface-page)] hover:border-[var(--accent-primary)]'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="tabular-nums font-semibold text-[var(--accent-ink)] shrink-0">
                          {index + 1}.
                        </span>
                        <span
                          className={
                            isChecked
                              ? 'text-[var(--ink-muted)] line-through'
                              : 'text-[var(--ink-primary)]'
                          }
                        >
                          <RegulationLinkedText
                            text={correction}
                            onSelectRegulation={onSelectRegulation}
                          />
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {/* Private Internal Officer Notes (Persisted in DB, never printed on Applicant Advisory) */}
          <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)] no-print">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
                  Internal officer notes
                </h2>
                <p className="type-sm text-[var(--ink-muted)] mt-0.5">
                  Private to NAFDAC vetting records · Excluded from the printed Official Compliance Advisory.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {notesSaveStatus === 'saving' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)] type-sm font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-ink)]" />
                    <span>Saving…</span>
                  </span>
                ) : notesSaveStatus === 'error' ? (
                  <button
                    type="button"
                    onClick={() => void flushOfficerNotes(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--status-err-bg)] border border-[var(--status-err-border)] text-[var(--status-err-ink)] type-sm font-semibold cursor-pointer"
                  >
                    <span>Retry save</span>
                  </button>
                ) : notesSaveStatus === 'dirty' ? (
                  <button
                    type="button"
                    onClick={() => void flushOfficerNotes(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save now</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-tint)]/75 text-[var(--accent-ink)] type-sm font-medium">
                    <Check className="w-3.5 h-3.5" />
                    <span>Auto-saved</span>
                  </span>
                )}
              </div>
            </div>
            <textarea
              value={officerNotesDraft}
              onChange={(e) => handleNotesChange(e.target.value)}
              onBlur={() => {
                if (notesDirtyRef.current) {
                  void flushOfficerNotes(true);
                }
              }}
              rows={3}
              placeholder="Record internal follow-up remarks, NAPAMS file numbers, or supervisor comments..."
              aria-label="Internal officer notes"
              className="mt-4 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-page)] px-4 py-3 type-body text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)] resize-y"
            />
          </section>
        </div>

        {/* Left Inspection Rail (4 cols): Studio-Plinth Artwork Proof, Reasoning & Ingredient Pills */}
        <div className="lg:col-span-4 lg:order-1 space-y-6">
          {showLabelPreview && hasDisplayableArtwork && (resolvedArtworkUrl || resolvedArtworkLoading) && (
            <section
              className={`bg-[var(--surface-sheet)] border rounded-2xl p-5 transition-colors duration-150 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)] ${
                pinArtwork
                  ? 'lg:sticky lg:top-[84px] z-20 shadow-lg border-[var(--border-strong)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
                  Submitted artwork
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  {indexedIssues.some(
                    ({ issue }) =>
                      Array.isArray(issue.box_2d) &&
                      issue.box_2d.length === 4 &&
                      (issue.panel_index ?? 0) === activePanelIndex
                  ) && (
                    <button
                      type="button"
                      onClick={() => setShowPins((v) => !v)}
                      aria-pressed={showPins}
                      title={showPins ? 'Hide issue pinpoint highlights' : 'Show issue pinpoint highlights'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full type-sm font-medium border transition-colors duration-150 cursor-pointer ${
                        showPins
                          ? 'bg-[#D95D1E]/12 border-[#D95D1E]/40 text-[#B84710] dark:text-[#F6A57E]'
                          : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>Pins</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPinArtwork((v) => !v)}
                    aria-pressed={pinArtwork}
                    title={pinArtwork ? 'Unpin artwork while scrolling' : 'Pin artwork while scrolling'}
                    className={`hidden lg:inline-flex items-center gap-1 px-3 py-1 rounded-full type-sm font-medium border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      pinArtwork
                        ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/40 text-[var(--accent-ink)]'
                        : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {pinArtwork ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                    <span>{pinArtwork ? 'Pinned' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!resolvedArtworkUrl}
                    onClick={() => setLightboxOpen(true)}
                    title="Inspect full-size artwork with zoom and rotate"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Zoom</span>
                  </button>
                </div>
              </div>

              {artworkPanels.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 mb-3">
                  {artworkPanels.map((panel, idx) => (
                    <button
                      key={`${panel.src}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActivePanelIndex(idx);
                        setArtworkLoadFailed(false);
                      }}
                      className={`px-3 py-1 rounded-full type-sm font-medium border transition-colors cursor-pointer ${
                        idx === activePanelIndex
                          ? 'bg-[var(--accent-tint)] border-[var(--accent-primary)]/45 text-[var(--accent-ink)] font-semibold'
                          : 'bg-[var(--surface-page)] border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {panel.label}
                    </button>
                  ))}
                </div>
              )}

              {resolvedArtworkLoading || isPdfRendering || !resolvedArtworkUrl ? (
                <div className="w-full h-56 rounded-xl bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] flex items-center justify-center animate-pulse">
                  <span className="type-sm font-medium text-[var(--ink-muted)]">
                    {isPdfRendering ? 'Rendering PDF proof...' : 'Loading label artwork...'}
                  </span>
                </div>
              ) : !displayArtworkUrl && resolvedArtworkMime === 'application/pdf' ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="w-full rounded-xl bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] p-7 text-center hover:border-[var(--accent-primary)]/50 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  <FileText className="w-8 h-8 text-[var(--accent-ink)] mx-auto mb-2" />
                  <p className="type-sm font-medium text-[var(--ink-primary)] truncate">
                    {analysis.file_name}
                  </p>
                  <p className="type-sm font-semibold text-[var(--accent-ink)] mt-1">
                    Open full PDF proof
                  </p>
                </button>
              ) : displayArtworkUrl ? (
                <div className="space-y-2.5">
                  <div className="group relative w-full p-5 rounded-xl bg-[#E3ECD7] dark:bg-[#10241C] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 overflow-hidden transition-colors duration-150 flex items-center justify-center">
                    <div className="relative inline-block max-w-full">
                      <img
                        src={displayArtworkUrl}
                        alt={`Uploaded label for ${analysis.product_name}`}
                        referrerPolicy="no-referrer"
                        onError={() => setArtworkLoadFailed(true)}
                        onClick={() => setLightboxOpen(true)}
                        className="block max-w-full max-h-80 object-contain rounded-lg cursor-zoom-in"
                      />
                      {/* Interactive Pinpoint Bounding Boxes */}
                      {showPins &&
                        indexedIssues
                          .filter(
                            ({ issue }) =>
                              Array.isArray(issue.box_2d) &&
                              issue.box_2d.length === 4 &&
                              (issue.panel_index ?? 0) === activePanelIndex
                          )
                          .map(({ issue, originalIndex }) => {
                            const [ymin, xmin, ymax, xmax] = issue.box_2d!;
                            const isSelected =
                              activeIssueId === issue.id || hoveredPinId === issue.id;
                            const pinNum = String(originalIndex + 1).padStart(2, '0');
                            return (
                              <button
                                key={issue.id}
                                type="button"
                                onMouseEnter={() => setHoveredPinId(issue.id)}
                                onMouseLeave={() =>
                                  setHoveredPinId((prev) => (prev === issue.id ? null : prev))
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveIssueId(issue.id);
                                  const rowEl = document.getElementById(`finding-row-${issue.id}`);
                                  rowEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                }}
                                title={`Finding ${pinNum} (${issue.regulation_cited}): ${issue.description}`}
                                style={{
                                  top: `${ymin / 10}%`,
                                  left: `${xmin / 10}%`,
                                  height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                                  width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                                }}
                                className={`absolute rounded-md border-2 transition-all duration-150 cursor-pointer ${
                                  isSelected
                                    ? 'border-[#D95D1E] bg-[#D95D1E]/22 ring-2 ring-[#D95D1E]/60 pinpoint-active-pulse z-20'
                                    : 'border-[#D95D1E]/80 bg-[#D95D1E]/10 hover:bg-[#D95D1E]/20 z-10'
                                }`}
                              >
                                <span className="absolute -top-2.5 -left-2.5 px-1.5 py-0.5 rounded-full bg-[#D95D1E] text-white text-[10px] font-bold leading-none shadow-sm">
                                  {pinNum}
                                </span>
                              </button>
                            );
                          })}
                    </div>
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      className="absolute bottom-3.5 right-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#08482D]/92 text-white type-sm font-medium opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5 text-[#DAE7C7]" />
                      <span>Inspect proof</span>
                    </button>
                  </div>

                  {/* Two-Way Pinpoint Hover / Selection Preview Strip */}
                  {showPins && (() => {
                    const previewTargetId = hoveredPinId || activeIssueId;
                    if (!previewTargetId) return null;
                    const entry = indexedIssues.find(
                      ({ issue }) =>
                        issue.id === previewTargetId &&
                        Array.isArray(issue.box_2d) &&
                        issue.box_2d.length === 4 &&
                        (issue.panel_index ?? 0) === activePanelIndex
                    );
                    if (!entry) return null;
                    const pinNum = String(entry.originalIndex + 1).padStart(2, '0');
                    return (
                      <div className="px-3.5 py-2.5 rounded-xl bg-[var(--surface-page)] border border-[#D95D1E]/35 flex items-start gap-2.5">
                        <span className="px-1.5 py-0.5 rounded-full bg-[#D95D1E] text-white text-[11px] font-bold tabular-nums shrink-0 mt-0.5">
                          {pinNum}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold text-[var(--accent-ink)] tabular-nums">
                            {entry.issue.severity} · {entry.issue.regulation_cited}
                          </p>
                          <p className="text-[12.5px] leading-snug text-[var(--ink-secondary)] line-clamp-2 mt-0.5">
                            {entry.issue.description}
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : null}
            </section>
          )}

          {/* Structured Audit Reasoning Summary */}
          {reasoningSections.length > 0 && (
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
              <h2 className="font-display-tight font-bold text-[var(--ink-primary)] pb-3.5 border-b border-[var(--border-subtle)]">
                Audit reasoning
              </h2>
              <div className="divide-y divide-[var(--border-subtle)]">
                {reasoningSections.map((item, idx) => (
                  <div key={idx} className="py-4 last:pb-0">
                    {item.label && (
                      <h3 className="text-[var(--ink-primary)] mb-1">
                        {item.label}
                      </h3>
                    )}
                    <p className="type-body text-[var(--ink-secondary)] max-w-[60ch]">
                      <RegulationLinkedText
                        text={item.body}
                        onSelectRegulation={onSelectRegulation}
                      />
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Declared & Flagged Ingredients Panel */}
          <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
            <div className="flex items-baseline justify-between gap-2 pb-3.5 border-b border-[var(--border-subtle)]">
              <h2 className="font-display-tight font-bold text-[var(--ink-primary)]">
                Declared ingredients
              </h2>
              <div className="flex items-center gap-2 type-sm tabular-nums text-[var(--ink-muted)]">
                {flaggedIngredients.size > 0 && (
                  <>
                    <span className="text-[var(--status-warn-ink)] font-semibold">
                      {flaggedIngredients.size} flagged
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{analysis.ingredients_list.length} total</span>
              </div>
            </div>

            {analysis.ingredients_list.length > 0 ? (
              <div className="pt-3.5">
                <p className="type-sm text-[var(--ink-muted)] mb-3.5">
                  Select any ingredient to inspect its function and regulatory safety notes.
                </p>

                {analysis.ingredients_list.length >= 10 && (
                  <div className="relative mb-3.5">
                    <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ingredientFilter}
                      onChange={(e) => setIngredientFilter(e.target.value)}
                      placeholder="Filter ingredients..."
                      aria-label="Filter declared ingredients"
                      className="w-full pl-9.5 pr-8 py-2 type-sm rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
                    />
                    {ingredientFilter && (
                      <button
                        type="button"
                        onClick={() => setIngredientFilter('')}
                        aria-label="Clear ingredient filter"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-full"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {filteredIngredients.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {filteredIngredients.map((ing) => {
                      const ingLower = ing.toLowerCase();
                      const restricted = restrictedByIngredient.get(ingLower);
                      const isProhibited = restricted?.entry.level === 'Prohibited';
                      const isControlled = restricted?.entry.level === 'Controlled';
                      const isFlagged = flaggedIngredients.has(ingLower);
                      const isHoverMatched =
                        hoveredIssueText.length > 0 && hoveredIssueText.includes(ingLower);

                      return (
                        <button
                          key={ing}
                          type="button"
                          onMouseEnter={() => setHoveredIngredient(ingLower)}
                          onMouseLeave={() => setHoveredIngredient('')}
                          onClick={() => onSelectIngredient(ing)}
                          title={
                            isProhibited
                              ? `${ing}: PROHIBITED cosmetic substance (${restricted?.entry.canonicalName}). Select to inspect.`
                              : isControlled
                              ? `${ing}: CONTROLLED cosmetic substance (${restricted?.entry.canonicalName}). Select to inspect.`
                              : isFlagged
                              ? `${ing}: referenced in a compliance finding. Select to inspect.`
                              : `Inspect ${ing}`
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full type-sm border transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                            isProhibited
                              ? 'bg-[var(--status-err-bg)] border-[var(--status-err-border)] text-[var(--status-err-ink)] font-bold'
                              : isControlled || isHoverMatched || isFlagged
                              ? 'bg-[var(--status-warn-bg)] border-[var(--status-warn-border)] text-[var(--status-warn-ink)] font-semibold'
                              : 'bg-[var(--surface-page)] border-[var(--border-subtle)] text-[var(--ink-primary)] hover:bg-[var(--accent-tint)] hover:border-[var(--accent-primary)]/40 hover:text-[var(--accent-ink)] font-medium'
                          }`}
                        >
                          <span className="truncate max-w-[200px]">{ing}</span>
                          {isProhibited ? (
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (isControlled || isFlagged) && (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="type-sm text-[var(--ink-muted)]">
                    No declared ingredients match “{ingredientFilter}”.
                  </p>
                )}
              </div>
            ) : (
              <p className="pt-3.5 type-body text-[var(--ink-secondary)]">
                No ingredient declaration was detected on this label.
              </p>
            )}

            {analysis.key_ingredient_uses.length > 0 && (
              <div className="mt-6 pt-5 border-t border-[var(--border-subtle)]">
                <h3 className="text-[var(--ink-primary)] mb-3">
                  Key functional ingredients
                </h3>
                <dl className="divide-y divide-[var(--border-subtle)]">
                  {analysis.key_ingredient_uses.map((item) => (
                    <div key={item.ingredient} className="py-3 first:pt-0 last:pb-0">
                      <dt className="type-sm font-semibold text-[var(--accent-ink)]">
                        {item.ingredient}
                      </dt>
                      <dd className="type-body text-[var(--ink-secondary)] max-w-[60ch] mt-0.5">
                        {item.uses}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Sticky Mobile / Tablet Quick Action Bar */}
      <div className="lg:hidden fixed bottom-3 inset-x-4 z-30 no-print flex items-center justify-center pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-full bg-[var(--surface-sheet)]/95 backdrop-blur-md border border-[var(--border-strong)] shadow-xl">
          {hasDisplayableArtwork && (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-primary)] text-[13px] font-semibold cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Zoom</span>
            </button>
          )}
          {(analysis.issues.length > 0 || analysis.latest_resubmission) && (
            <button
              type="button"
              onClick={() => setResubmissionOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-primary)] text-[13px] font-semibold cursor-pointer"
            >
              <FileDiff className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
              <span>Diff</span>
            </button>
          )}
          {onOpenAdvisory && (
            <button
              type="button"
              onClick={onOpenAdvisory}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent-primary)] text-white text-[13px] font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Advisory PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Zoom / Pan / Rotate Artwork Lightbox (Portaled to document.body) */}
      {lightboxOpen && hasDisplayableArtwork && resolvedArtworkUrl && (
        <ArtworkLightboxModal
          src={resolvedArtworkUrl}
          mimeType={resolvedArtworkMime}
          fileName={analysis.file_name}
          productName={analysis.product_name}
          panels={lightboxPanels}
          initialPanelIndex={Math.max(
            0,
            lightboxPanels.findIndex((p) => p.panelIndex === activePanelIndex)
          )}
          issues={indexedIssues}
          initialShowPins={showPins}
          activeIssueId={activeIssueId}
          onSelectIssue={setActiveIssueId}
          onClose={() => setLightboxOpen(false)}
        />
      )}

      {/* Side-by-Side & Wipe-Slider Re-Submission Diff Modal */}
      {resubmissionOpen && (
        <ResubmissionDiffModal
          analysis={analysis}
          originalArtworkUrl={artworkPanels[0]?.resolvedSrc || null}
          originalPanels={lightboxPanels.map((p) => ({
            src: p.src,
            mimeType: p.mimeType,
            label: p.label,
          }))}
          authKey={authKey}
          onUpdatedAnalysis={(updated) => {
            onAnalysisUpdated(updated);
            onNotify?.('Re-submission verification complete');
          }}
          onSelectRegulation={(sec) => {
            setResubmissionOpen(false);
            onSelectRegulation(sec);
          }}
          onClose={() => setResubmissionOpen(false)}
        />
      )}
    </div>
  );
};
