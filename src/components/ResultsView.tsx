import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type { ComplianceAnalysis, ComplianceIssue, IssueSeverity } from '../../shared/types.ts';
import { ArtworkLightboxModal } from './ArtworkLightboxModal.tsx';
import { RegulationLinkedText } from './RegulationLinkedText.tsx';

interface ResultsViewProps {
  analysis: ComplianceAnalysis;
  previewUrl: string | null;
  previewMime: string | null;
  isSaving: boolean;
  onSelectRegulation: (section: string) => void;
  onSelectIngredient: (ingredient: string) => void;
  onAddIssue: () => void;
  onEditIssue: (issue: ComplianceIssue) => void;
  onDeleteIssue: (issueId: string) => void;
  onUpdateMetadata: (payload: {
    product_name: string;
    brand_name: string;
    manufacturer_address_detected: string;
  }) => Promise<boolean>;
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
  previewUrl,
  previewMime,
  isSaving,
  onSelectRegulation,
  onSelectIngredient,
  onAddIssue,
  onEditIssue,
  onDeleteIssue,
  onUpdateMetadata,
  onNotify,
}) => {
  const resolvedArtworkUrl =
    previewUrl ||
    (analysis.has_artwork
      ? `/api/analyses/${encodeURIComponent(analysis.id)}/artwork`
      : null);
  const resolvedArtworkMime = previewMime || analysis.file_mime || 'image/png';

  const [hoveredIssueText, setHoveredIssueText] = useState<string>('');
  const [hoveredIngredient, setHoveredIngredient] = useState<string>('');
  const [copiedDirective, setCopiedDirective] = useState(false);
  const [copiedChecklist, setCopiedChecklist] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showLabelPreview, setShowLabelPreview] = useState<boolean>(Boolean(resolvedArtworkUrl));
  const [artworkLoadFailed, setArtworkLoadFailed] = useState(false);
  const [pinArtwork, setPinArtwork] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('All');

  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editProductName, setEditProductName] = useState(analysis.product_name);
  const [editBrandName, setEditBrandName] = useState(analysis.brand_name);
  const [editAddress, setEditAddress] = useState(analysis.manufacturer_address_detected);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [ingredientFilter, setIngredientFilter] = useState('');
  const [checkedCorrections, setCheckedCorrections] = useState<Set<number>>(() => new Set());

  useEffect(() => {
    setShowLabelPreview(Boolean(resolvedArtworkUrl));
    setArtworkLoadFailed(false);
    setLightboxOpen(false);
    setSeverityFilter('All');
    setIsEditingMeta(false);
    setEditProductName(analysis.product_name);
    setEditBrandName(analysis.brand_name);
    setEditAddress(analysis.manufacturer_address_detected);
    setMetaError(null);
    setIngredientFilter('');
    setCheckedCorrections(new Set());
  }, [analysis.id, resolvedArtworkUrl]);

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
  const hasDisplayableArtwork = Boolean(resolvedArtworkUrl) && !artworkLoadFailed;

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
      return next;
    });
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

  const severityTabs: Array<{ id: SeverityFilter; label: string; count: number; accent?: string }> = [
    { id: 'All', label: 'All findings', count: analysis.issues.length },
    { id: 'Critical', label: 'Critical', count: severityCounts.Critical, accent: 'text-[var(--status-err-ink)]' },
    { id: 'Major', label: 'Major', count: severityCounts.Major, accent: 'text-[var(--status-warn-ink)]' },
    { id: 'Minor', label: 'Minor', count: severityCounts.Minor, accent: 'text-[var(--ink-muted)]' },
  ];

  return (
    <div className="space-y-8">
      {/* Vetting Verdict Masthead & Accession Ledger */}
      <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-6 sm:p-8">
        {isEditingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <h2 className="text-[var(--ink-primary)]">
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
                  className="px-3.5 py-2 rounded-lg type-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 disabled:opacity-50"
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
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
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
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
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
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3.5 py-2.5 type-body text-[var(--ink-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                />
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
              <div className="min-w-0">
                <h1 className="text-[var(--ink-primary)]">
                  {analysis.product_name}
                </h1>
                <p className="mt-2 type-sm tabular-nums text-[var(--ink-muted)]">
                  {analysis.file_name || 'Submitted artwork'} · Vetted {formattedDate}
                </p>
              </div>

              <div className="flex flex-col items-start md:items-end gap-2 shrink-0">
                <div
                  className={`inline-flex items-center gap-2 type-heading font-semibold ${
                    isCompliant
                      ? 'text-[var(--status-ok-ink)]'
                      : 'text-[var(--status-err-ink)]'
                  }`}
                >
                  {isCompliant ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 shrink-0" />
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
                        className="inline-flex items-center gap-1.5 text-[var(--accent-ink)] hover:underline underline-offset-4 font-semibold"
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
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-6 flex-1">
                <div>
                  <dt className="type-sm font-medium text-[var(--ink-muted)]">
                    Brand or trademark
                  </dt>
                  <dd className="mt-0.5 type-body font-medium text-[var(--ink-primary)]">
                    {analysis.brand_name || 'Not separately declared'}
                  </dd>
                </div>
                <div>
                  <dt className="type-sm font-medium text-[var(--ink-muted)]">
                    Manufacturer and location address
                  </dt>
                  <dd className="mt-0.5 type-body font-medium text-[var(--ink-primary)]">
                    {analysis.manufacturer_address_detected || 'Not stated on label'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setIsEditingMeta(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] type-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 self-start"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit details</span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* Main Two-Column Inspection Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Primary Findings & Corrections Column (8 cols) */}
        <div className="lg:col-span-8 lg:order-2 space-y-8">
          <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
            {/* Sovereign Botanical Emerald Directive Banner */}
            <div className="p-6 sm:p-8 bg-[#073D27] dark:bg-[#0B3324] border-b border-[#052B1B] text-white">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div className="flex items-center gap-3">
                  <h2 className="text-white">
                    Compliance directive and findings
                  </h2>
                  {isSaving && (
                    <span className="type-sm text-emerald-200/85">Saving...</span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyDirective}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/18 border border-white/20 type-sm font-medium text-white transition-colors duration-150 whitespace-nowrap"
                  >
                    {copiedDirective ? (
                      <Check className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedDirective ? 'Copied' : 'Copy directive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAddIssue}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#073D27] hover:bg-emerald-50 type-sm font-semibold transition-colors duration-150 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add finding</span>
                  </button>
                </div>
              </div>

              <p className="type-body text-emerald-50/95 max-w-[64ch]">
                <RegulationLinkedText
                  text={directiveLead}
                  onSelectRegulation={onSelectRegulation}
                  linkClassName="text-emerald-200 hover:text-white underline decoration-emerald-300/60 underline-offset-[3px] font-semibold tabular-nums cursor-pointer"
                />
              </p>
            </div>

            {/* Connected Underline Tab Bar for Severity Triage */}
            {analysis.issues.length > 0 && (
              <div className="px-6 sm:px-8 bg-[var(--surface-subtle)]/55 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div
                  className="flex flex-wrap items-center gap-6"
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
                        className={`relative py-3.5 type-sm font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 tabular-nums ${
                          isActive
                            ? 'text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        } disabled:opacity-35 disabled:pointer-events-none`}
                      >
                        <span className={tab.accent && !isActive ? tab.accent : undefined}>
                          {tab.label}
                        </span>
                        <span className="ml-1.5 text-[var(--ink-muted)] font-normal">
                          ({tab.count})
                        </span>
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-primary)] dark:bg-emerald-400"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {severityFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSeverityFilter('All')}
                    className="type-sm font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap py-2"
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
                    const isHighlighted =
                      hoveredIngredient.length > 0 &&
                      issue.description.toLowerCase().includes(hoveredIngredient);
                    const isConfirmingDelete = confirmDeleteId === issue.id;

                    return (
                      <div
                        key={issue.id}
                        onMouseEnter={() => setHoveredIssueText(issue.description.toLowerCase())}
                        onMouseLeave={() => setHoveredIssueText('')}
                        className={`py-5 first:pt-0 last:pb-0 transition-colors duration-150 rounded-lg ${
                          isHighlighted ? 'bg-[var(--status-warn-bg)] px-4 -mx-4' : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-2 min-w-0 flex-1 max-w-[64ch]">
                            <div className="flex flex-wrap items-center gap-2 type-sm tabular-nums">
                              <span className="font-semibold text-[var(--ink-muted)]">
                                {originalIndex + 1}.
                              </span>
                              <span className={`font-semibold ${severityColor(issue.severity)}`}>
                                {issue.severity}
                              </span>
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

                          <div className="flex items-center gap-1 shrink-0 pt-0.5">
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-2 type-sm">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteIssue(issue.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-3 py-1 rounded-lg bg-[var(--status-err-ink)] text-white font-semibold whitespace-nowrap"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-3 py-1 rounded-lg border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditIssue(issue)}
                                  aria-label="Edit finding"
                                  className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--accent-ink)] hover:bg-[var(--surface-subtle)] transition-colors duration-150"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(issue.id)}
                                  aria-label="Remove finding"
                                  className="p-2 rounded-lg text-[var(--ink-muted)] hover:text-[var(--status-err-ink)] hover:bg-[var(--surface-subtle)] transition-colors duration-150"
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
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 mb-5 border-b border-[var(--border-subtle)]">
                <div>
                  <h2 className="text-[var(--ink-primary)]">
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
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-page)] type-sm font-semibold text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  {copiedChecklist ? (
                    <Check className="w-4 h-4 text-[var(--accent-ink)]" />
                  ) : (
                    <ClipboardCheck className="w-4 h-4" />
                  )}
                  <span>{copiedChecklist ? 'Checklist copied' : 'Copy applicant checklist'}</span>
                </button>
              </div>

              <ol className="divide-y divide-[var(--border-subtle)]">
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
                            : 'border-[var(--border-strong)] bg-[var(--surface-sheet)] hover:border-[var(--accent-primary)]'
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
        </div>

        {/* Left Inspection Rail (4 cols): Artwork Proof, Reasoning & Ingredients */}
        <div className="lg:col-span-4 lg:order-1 space-y-6">
          {showLabelPreview && hasDisplayableArtwork && resolvedArtworkUrl && (
            <section
              className={`bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-5 ${
                pinArtwork ? 'lg:sticky lg:top-[76px] z-20 shadow-md' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2 className="text-[var(--ink-primary)]">
                  Submitted artwork
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPinArtwork((v) => !v)}
                    aria-pressed={pinArtwork}
                    title={pinArtwork ? 'Unpin artwork while scrolling' : 'Pin artwork while scrolling'}
                    className={`hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-md type-sm font-medium transition-colors duration-150 ${
                      pinArtwork
                        ? 'bg-[var(--accent-tint)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {pinArtwork ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                    <span>{pinArtwork ? 'Pinned' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    title="Inspect full-size artwork with zoom and rotate"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 whitespace-nowrap"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Zoom</span>
                  </button>
                </div>
              </div>

              {resolvedArtworkMime === 'application/pdf' ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="w-full rounded-lg bg-[var(--surface-subtle)] p-6 text-center hover:bg-[var(--accent-tint)]/60 transition-colors duration-150"
                >
                  <FileText className="w-8 h-8 text-[var(--accent-ink)] mx-auto mb-2" />
                  <p className="type-sm font-medium text-[var(--ink-primary)] truncate">
                    {analysis.file_name}
                  </p>
                  <p className="type-sm font-semibold text-[var(--accent-ink)] mt-1">
                    Open full PDF proof
                  </p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Open full-size zoomable label artwork"
                  className="group relative block w-full p-3 rounded-lg bg-[var(--surface-canvas)] cursor-zoom-in overflow-hidden"
                >
                  <img
                    src={resolvedArtworkUrl}
                    alt={`Uploaded label for ${analysis.product_name}`}
                    referrerPolicy="no-referrer"
                    onError={() => setArtworkLoadFailed(true)}
                    className="w-full max-h-72 object-contain rounded"
                  />
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B1612]/85 text-white type-sm font-medium opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150">
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Click to zoom</span>
                  </span>
                </button>
              )}
            </section>
          )}

          {/* Structured Audit Reasoning Summary */}
          {reasoningSections.length > 0 && (
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-6">
              <h2 className="text-[var(--ink-primary)] pb-3.5 border-b border-[var(--border-subtle)]">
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
          <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-6">
            <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <h2 className="text-[var(--ink-primary)]">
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
                  Select any ingredient to inspect its cosmetic function and regulatory safety notes.
                </p>

                {analysis.ingredients_list.length >= 10 && (
                  <div className="relative mb-3.5">
                    <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ingredientFilter}
                      onChange={(e) => setIngredientFilter(e.target.value)}
                      placeholder="Filter ingredients..."
                      aria-label="Filter declared ingredients"
                      className="w-full pl-9 pr-8 py-2 type-sm rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
                    />
                    {ingredientFilter && (
                      <button
                        type="button"
                        onClick={() => setIngredientFilter('')}
                        aria-label="Clear ingredient filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {filteredIngredients.length > 0 ? (
                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {filteredIngredients.map((ing) => {
                      const ingLower = ing.toLowerCase();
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
                            isFlagged
                              ? `${ing}: referenced in a compliance finding. Select to inspect.`
                              : `Inspect ${ing}`
                          }
                          className={`w-full py-2 px-2 -mx-2 rounded-md flex items-center justify-between gap-2 type-sm transition-colors duration-150 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                            isHoverMatched || isFlagged
                              ? 'bg-[var(--status-warn-bg)] text-[var(--status-warn-ink)] font-semibold'
                              : 'text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--accent-ink)] font-medium'
                          }`}
                        >
                          <span className="truncate">{ing}</span>
                          {isFlagged && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-[var(--status-warn-ink)] shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          {isFlagged && <span className="sr-only">(flagged in findings)</span>}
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
                <dl className="space-y-3">
                  {analysis.key_ingredient_uses.map((item) => (
                    <div key={item.ingredient}>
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

      {/* Interactive Zoom / Pan / Rotate Artwork Lightbox */}
      {lightboxOpen && hasDisplayableArtwork && resolvedArtworkUrl && (
        <ArtworkLightboxModal
          src={resolvedArtworkUrl}
          mimeType={resolvedArtworkMime}
          fileName={analysis.file_name}
          productName={analysis.product_name}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};
