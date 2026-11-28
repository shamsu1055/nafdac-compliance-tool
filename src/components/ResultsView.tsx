import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Beaker,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  FileText,
  Lightbulb,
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
  const [pinArtwork, setPinArtwork] = useState(true);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Severity filter state
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('All');

  // Inline editable metadata state
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editProductName, setEditProductName] = useState(analysis.product_name);
  const [editBrandName, setEditBrandName] = useState(analysis.brand_name);
  const [editAddress, setEditAddress] = useState(analysis.manufacturer_address_detected);
  const [metaError, setMetaError] = useState<string | null>(null);

  // Ingredient quick filter
  const [ingredientFilter, setIngredientFilter] = useState('');

  // Corrections officer review checkboxes
  const [checkedCorrections, setCheckedCorrections] = useState<Set<number>>(() => new Set());

  // Reset per-report UI state when switching to a different analysis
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

  // Sync edit fields if analysis updates externally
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

  // Severity breakdown counts
  const severityCounts = useMemo(() => {
    const counts: Record<IssueSeverity, number> = { Critical: 0, Major: 0, Minor: 0 };
    for (const issue of analysis.issues) {
      counts[issue.severity] = (counts[issue.severity] || 0) + 1;
    }
    return counts;
  }, [analysis.issues]);

  // Preserve original 1-based numbering even when filtering by severity
  const indexedIssues = useMemo(
    () => analysis.issues.map((issue, idx) => ({ issue, originalIndex: idx })),
    [analysis.issues]
  );

  const visibleIssues = useMemo(() => {
    if (severityFilter === 'All') return indexedIssues;
    return indexedIssues.filter(({ issue }) => issue.severity === severityFilter);
  }, [indexedIssues, severityFilter]);

  // Reset severity filter back to All if the selected severity now has 0 items
  useEffect(() => {
    if (severityFilter !== 'All' && severityCounts[severityFilter] === 0) {
      setSeverityFilter('All');
    }
  }, [severityFilter, severityCounts]);

  // Always-visible flagged ingredients detection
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
        `Required Label Artwork Revisions — ${analysis.product_name}`,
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
    if (severity === 'Critical') return 'text-rose-700 dark:text-rose-400';
    if (severity === 'Major') return 'text-amber-800 dark:text-amber-300';
    return 'text-stone-700 dark:text-stone-300';
  };

  const severityTabs: Array<{ id: SeverityFilter; label: string; count: number; accent?: string }> = [
    { id: 'All', label: 'All Findings', count: analysis.issues.length },
    { id: 'Critical', label: 'Critical', count: severityCounts.Critical, accent: 'text-rose-700 dark:text-rose-400' },
    { id: 'Major', label: 'Major', count: severityCounts.Major, accent: 'text-amber-800 dark:text-amber-300' },
    { id: 'Minor', label: 'Minor', count: severityCounts.Minor, accent: 'text-stone-700 dark:text-stone-300' },
  ];

  return (
    <div className="space-y-8">
      {/* Vetting Verdict Header with Inline Editable Metadata */}
      <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-9">
        {isEditingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200/90 dark:border-stone-800">
              <div>
                <p className="text-[13px] font-mono text-[#0B4533] dark:text-emerald-400 font-medium">
                  Officer Accession Override
                </p>
                <h2 className="text-xl font-semibold text-stone-950 dark:text-stone-50 mt-0.5">
                  Edit Product &amp; Manufacturer Details
                </h2>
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
                  className="px-3.5 py-2 rounded-xl text-[13.5px] font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : 'Save Details'}
                </button>
              </div>
            </div>

            {metaError && (
              <p className="text-[14px] font-medium text-rose-700 dark:text-rose-400">{metaError}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="edit-product-name"
                  className="block text-[13.5px] font-semibold text-stone-800 dark:text-stone-200 mb-1.5"
                >
                  Product Name
                </label>
                <input
                  id="edit-product-name"
                  type="text"
                  value={editProductName}
                  onChange={(e) => setEditProductName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311] px-3.5 py-2.5 text-[15px] text-stone-950 dark:text-stone-50 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-brand-name"
                  className="block text-[13.5px] font-semibold text-stone-800 dark:text-stone-200 mb-1.5"
                >
                  Brand / Trademark
                </label>
                <input
                  id="edit-brand-name"
                  type="text"
                  value={editBrandName}
                  onChange={(e) => setEditBrandName(e.target.value)}
                  placeholder="Optional brand or trademark name"
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311] px-3.5 py-2.5 text-[15px] text-stone-950 dark:text-stone-50 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-manufacturer-address"
                  className="block text-[13.5px] font-semibold text-stone-800 dark:text-stone-200 mb-1.5"
                >
                  Manufacturer &amp; Location Address
                </label>
                <input
                  id="edit-manufacturer-address"
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  placeholder="Full factory location address as declared on label"
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311] px-3.5 py-2.5 text-[15px] text-stone-950 dark:text-stone-50 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
                />
              </div>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
              <div className="min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-stone-600 dark:text-stone-400 font-mono tabular-nums">
                  <span>{analysis.file_name || 'Uploaded Artwork'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Vetted {formattedDate}</span>
                </div>
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-stone-950 dark:text-stone-50 leading-tight">
                  {analysis.product_name}
                </h1>
              </div>

              <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
                <div
                  className={`inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl border text-[15px] font-semibold ${
                    isCompliant
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-200'
                      : 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/60 dark:border-rose-900 dark:text-rose-200'
                  }`}
                >
                  {isCompliant ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0" />
                  )}
                  <span>{analysis.compliance_status}</span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[13.5px] font-mono tabular-nums text-stone-700 dark:text-stone-300">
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
                        className="inline-flex items-center gap-1.5 text-[#0B4533] dark:text-emerald-400 hover:underline font-sans font-semibold"
                      >
                        {showLabelPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        <span>{showLabelPreview ? 'Hide Artwork' : 'Show Artwork'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Structured Accession Metadata Strip */}
            <div className="mt-6 pt-6 border-t border-stone-200/90 dark:border-stone-800 flex flex-col sm:flex-row sm:items-start justify-between gap-5">
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-[15px] flex-1">
                <div>
                  <dt className="text-[13px] font-medium text-stone-600 dark:text-stone-400">
                    Brand / Trademark
                  </dt>
                  <dd className="mt-1 font-medium text-stone-950 dark:text-stone-50">
                    {analysis.brand_name || 'Not separately declared'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] font-medium text-stone-600 dark:text-stone-400">
                    Manufacturer &amp; Location Address
                  </dt>
                  <dd className="mt-1 font-medium text-stone-950 dark:text-stone-50 leading-relaxed">
                    {analysis.manufacturer_address_detected || 'Not stated on label'}
                  </dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setIsEditingMeta(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300/90 dark:border-stone-700 text-[13px] font-semibold text-stone-700 dark:text-stone-200 hover:text-[#0B4533] dark:hover:text-emerald-300 hover:border-[#0B4533] dark:hover:border-emerald-400 transition-colors whitespace-nowrap shrink-0 self-start"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit Details</span>
              </button>
            </div>
          </>
        )}
      </section>

      {/* Main Two-Column Reading Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Right Column First on Desktop (8 cols): Primary Compliance Directive & Findings + Corrections */}
        <div className="lg:col-span-8 lg:order-2 space-y-8">
          <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl overflow-hidden">
            {/* Institutional Forest-Ink Directive Banner */}
            <div className="p-6 sm:p-8 bg-[#0B4533] dark:bg-[#083024] border-b border-[#062C20] text-[#FBF9F5]">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                <div className="flex items-center gap-3">
                  <FileText className="w-5 h-5 text-emerald-200 shrink-0" />
                  <h2 className="text-xl sm:text-[22px] font-semibold text-white tracking-tight">
                    Compliance Directive &amp; Findings
                  </h2>
                  {isSaving && (
                    <span className="text-xs font-mono text-emerald-200/80">Saving...</span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyDirective}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-[13.5px] font-medium text-white transition-colors whitespace-nowrap"
                  >
                    {copiedDirective ? (
                      <Check className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span>{copiedDirective ? 'Copied' : 'Copy Directive'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAddIssue}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FBF9F5] text-[#062C20] hover:bg-white text-[13.5px] font-semibold transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Finding</span>
                  </button>
                </div>
              </div>

              <p className="text-[16.5px] text-emerald-50 leading-[1.82] max-w-[64ch]">
                <RegulationLinkedText
                  text={directiveLead}
                  onSelectRegulation={onSelectRegulation}
                  linkClassName="text-emerald-200 hover:text-white underline decoration-emerald-300/60 underline-offset-[3px] font-semibold cursor-pointer"
                />
              </p>
            </div>

            {/* Interactive Severity Triage & Filter Strip */}
            {analysis.issues.length > 0 && (
              <div className="px-6 sm:px-8 py-3.5 bg-[#FBF9F5] dark:bg-[#161513] border-b border-stone-200/90 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
                <div
                  className="inline-flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter findings by severity"
                >
                  {severityTabs.map((tab) => {
                    const isActive = severityFilter === tab.id;
                    const isEmpty = tab.id !== 'All' && tab.count === 0;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        disabled={isEmpty}
                        onClick={() => setSeverityFilter(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums border ${
                          isActive
                            ? 'bg-white dark:bg-[#1B1A18] border-stone-300 dark:border-stone-600 text-stone-950 dark:text-stone-50 shadow-xs'
                            : 'border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100 hover:bg-stone-200/50 dark:hover:bg-stone-800/60'
                        } disabled:opacity-40 disabled:pointer-events-none`}
                      >
                        <span className={tab.accent && !isActive ? tab.accent : undefined}>
                          {tab.label}
                        </span>
                        <span className="ml-1.5 font-mono text-[12px] text-stone-500 dark:text-stone-400">
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {severityFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSeverityFilter('All')}
                    className="text-[13px] font-semibold text-[#0B4533] dark:text-emerald-400 hover:underline whitespace-nowrap"
                  >
                    Show all findings
                  </button>
                )}
              </div>
            )}

            {/* Unified Numbered Findings List */}
            <div className="p-6 sm:p-8">
              {visibleIssues.length > 0 ? (
                <div className="divide-y divide-stone-200/90 dark:divide-stone-800">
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
                        className={`py-5 first:pt-1 last:pb-1 transition-colors rounded-xl ${
                          isHighlighted ? 'bg-amber-50/80 dark:bg-amber-950/30 px-4 -mx-4' : ''
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                          <div className="space-y-2.5 min-w-0 flex-1 max-w-[64ch]">
                            <div className="flex flex-wrap items-center gap-2.5 text-[13.5px] font-mono tabular-nums">
                              <span className="font-editorial text-base font-semibold text-stone-500 dark:text-stone-400">
                                {String(originalIndex + 1).padStart(2, '0')}.
                              </span>
                              <span className={`font-sans font-semibold ${severityColor(issue.severity)}`}>
                                {issue.severity}
                              </span>
                              <span aria-hidden="true" className="text-stone-300 dark:text-stone-700">
                                ·
                              </span>
                              <button
                                type="button"
                                onClick={() => onSelectRegulation(issue.regulation_cited)}
                                className="text-[#0B4533] dark:text-emerald-300 hover:underline font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-sm"
                              >
                                {issue.regulation_cited}
                              </button>
                            </div>
                            <p className="text-[16.5px] text-stone-900 dark:text-stone-100 leading-[1.82]">
                              <RegulationLinkedText
                                text={issue.description}
                                onSelectRegulation={onSelectRegulation}
                              />
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 pt-1">
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteIssue(issue.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold whitespace-nowrap"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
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
                                  className="p-2 rounded-lg text-stone-500 hover:text-[#0B4533] dark:text-stone-400 dark:hover:text-emerald-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(issue.id)}
                                  aria-label="Remove finding"
                                  className="p-2 rounded-lg text-stone-500 hover:text-rose-700 dark:text-stone-400 dark:hover:text-rose-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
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
                <div className="py-10 text-center rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311]">
                  <CheckCircle2 className="w-8 h-8 text-[#0B4533] dark:text-emerald-400 mx-auto mb-3" />
                  <p className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    No regulatory deficiencies recorded
                  </p>
                  <p className="text-[14.5px] text-stone-700 dark:text-stone-300 mt-1.5 max-w-md mx-auto leading-relaxed">
                    All vetted NAFDAC labelling particulars passed review. Use “Add Finding” to append an officer note
                    if required.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Actionable Recommended Artwork Corrections Checklist */}
          {analysis.suggested_corrections.length > 0 && (
            <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <div>
                  <div className="flex items-center gap-2.5">
                    <Lightbulb className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                    <h2 className="text-xl font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
                      Recommended Artwork Corrections
                    </h2>
                  </div>
                  <p className="mt-1 text-[13.5px] text-stone-600 dark:text-stone-400 tabular-nums">
                    {checkedCorrections.size > 0
                      ? `${checkedCorrections.size} of ${analysis.suggested_corrections.length} items verified by officer`
                      : 'Check off items as you verify revisions or copy the checklist for the applicant.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyChecklist}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311] text-[13.5px] font-semibold text-stone-800 dark:text-stone-200 hover:border-[#0B4533] dark:hover:border-emerald-400 hover:text-[#0B4533] dark:hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedChecklist ? (
                    <Check className="w-4 h-4 text-[#0B4533] dark:text-emerald-400" />
                  ) : (
                    <ClipboardCheck className="w-4 h-4" />
                  )}
                  <span>{copiedChecklist ? 'Checklist Copied' : 'Copy Applicant Checklist'}</span>
                </button>
              </div>

              <ol className="divide-y divide-stone-200/80 dark:divide-stone-800">
                {analysis.suggested_corrections.map((correction, index) => {
                  const isChecked = checkedCorrections.has(index);
                  return (
                    <li
                      key={index}
                      className="py-4 first:pt-0 last:pb-0 flex items-start gap-3.5 text-[16px] leading-[1.8] max-w-[64ch]"
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Mark correction ${index + 1} as verified`}
                        onClick={() => toggleCorrectionCheck(index)}
                        className={`mt-1 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 ${
                          isChecked
                            ? 'bg-[#0B4533] border-[#0B4533] text-white dark:bg-emerald-500 dark:border-emerald-500 dark:text-stone-950'
                            : 'border-stone-400 dark:border-stone-600 bg-white dark:bg-[#141311] hover:border-[#0B4533] dark:hover:border-emerald-400'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                      </button>

                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <span className="font-editorial text-base font-semibold tabular-nums text-[#0B4533] dark:text-emerald-400 shrink-0">
                          {String(index + 1).padStart(2, '0')}.
                        </span>
                        <span
                          className={
                            isChecked
                              ? 'text-stone-500 dark:text-stone-400 line-through decoration-stone-400/70'
                              : 'text-stone-900 dark:text-stone-100'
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

        {/* Left Column (4 cols): Sticky Artwork Frame, Audit Reasoning & Ingredients */}
        <div className="lg:col-span-4 lg:order-1 space-y-6">
          {showLabelPreview && hasDisplayableArtwork && resolvedArtworkUrl && (
            <section
              className={`bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-5 transition-shadow ${
                pinArtwork ? 'lg:sticky lg:top-24 z-10 shadow-sm' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2 className="text-base font-semibold text-stone-950 dark:text-stone-50">
                  Submitted Label Artwork
                </h2>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPinArtwork((v) => !v)}
                    aria-pressed={pinArtwork}
                    title={pinArtwork ? 'Unpin artwork from scrolling' : 'Pin artwork while scrolling'}
                    className={`hidden lg:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                      pinArtwork
                        ? 'bg-[#0B4533]/10 dark:bg-emerald-500/15 text-[#0B4533] dark:text-emerald-300'
                        : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    {pinArtwork ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
                    <span>{pinArtwork ? 'Pinned' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    title="Inspect full-size artwork with zoom & rotate"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors whitespace-nowrap"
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
                  className="w-full rounded-xl border border-stone-200 dark:border-stone-800 p-6 text-center bg-[#FBF9F5] dark:bg-[#141311] hover:border-[#0B4533] dark:hover:border-emerald-400 transition-colors"
                >
                  <FileText className="w-8 h-8 text-[#0B4533] dark:text-emerald-400 mx-auto mb-2" />
                  <p className="text-[13.5px] font-mono text-stone-800 dark:text-stone-200 truncate">
                    {analysis.file_name}
                  </p>
                  <p className="text-[12.5px] font-semibold text-[#0B4533] dark:text-emerald-400 mt-1.5">
                    Open full PDF viewer
                  </p>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label="Open full-size zoomable label artwork"
                  className="group relative block w-full p-3 rounded-xl bg-[#F1EDE5] dark:bg-[#141311] border border-stone-200/80 dark:border-stone-800 hover:border-[#0B4533] dark:hover:border-emerald-400 transition-colors cursor-zoom-in overflow-hidden"
                >
                  <img
                    src={resolvedArtworkUrl}
                    alt={`Uploaded label for ${analysis.product_name}`}
                    referrerPolicy="no-referrer"
                    onError={() => setArtworkLoadFailed(true)}
                    className="w-full max-h-72 object-contain rounded-lg"
                  />
                  <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950/80 text-white text-[12px] font-medium opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Click to zoom</span>
                  </span>
                </button>
              )}
            </section>
          )}

          {/* Structured Audit Reasoning Summary */}
          {reasoningSections.length > 0 && (
            <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <ClipboardList className="w-[18px] h-[18px] text-[#0B4533] dark:text-emerald-400 shrink-0" />
                <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
                  Audit Reasoning Summary
                </h2>
              </div>
              <ol className="divide-y divide-stone-200/90 dark:divide-stone-800">
                {reasoningSections.map((item, idx) => (
                  <li key={idx} className="py-4 first:pt-1 last:pb-1">
                    {item.label ? (
                      <>
                        <p className="text-[15px] font-semibold text-stone-950 dark:text-stone-50 mb-1.5">
                          {item.label}
                        </p>
                        <p className="text-[15.5px] text-stone-800 dark:text-stone-200 leading-[1.8] max-w-[60ch]">
                          <RegulationLinkedText
                            text={item.body}
                            onSelectRegulation={onSelectRegulation}
                          />
                        </p>
                      </>
                    ) : (
                      <div className="flex items-start gap-2.5">
                        <span className="font-editorial text-[15px] font-semibold tabular-nums text-[#0B4533] dark:text-emerald-400 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <p className="text-[15.5px] text-stone-800 dark:text-stone-200 leading-[1.8] max-w-[60ch]">
                          <RegulationLinkedText
                            text={item.body}
                            onSelectRegulation={onSelectRegulation}
                          />
                        </p>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Declared & Flagged Ingredients Panel */}
          <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <Beaker className="w-[18px] h-[18px] text-[#0B4533] dark:text-emerald-400 shrink-0" />
                <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
                  Declared Ingredients
                </h2>
              </div>
              <div className="flex items-center gap-2 text-[13px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
                {flaggedIngredients.size > 0 && (
                  <>
                    <span className="text-amber-800 dark:text-amber-300 font-semibold">
                      {flaggedIngredients.size} flagged
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>{analysis.ingredients_list.length}</span>
              </div>
            </div>

            {analysis.ingredients_list.length > 0 ? (
              <>
                <p className="text-[14px] text-stone-700 dark:text-stone-300 mb-3.5 leading-relaxed">
                  Select any ingredient to inspect its cosmetic function and safety notes.
                </p>

                {/* Quick Ingredient Filter for Longer Formulas */}
                {analysis.ingredients_list.length >= 10 && (
                  <div className="relative mb-3.5">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={ingredientFilter}
                      onChange={(e) => setIngredientFilter(e.target.value)}
                      placeholder="Filter ingredients..."
                      aria-label="Filter declared ingredients"
                      className="w-full pl-8 pr-8 py-2 text-[13.5px] rounded-xl border border-stone-300 dark:border-stone-700 bg-[#FBF9F5] dark:bg-[#141311] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
                    />
                    {ingredientFilter && (
                      <button
                        type="button"
                        onClick={() => setIngredientFilter('')}
                        aria-label="Clear ingredient filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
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
                              ? `${ing} — referenced in a compliance finding. Click to inspect.`
                              : `Click to inspect ${ing}`
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-mono rounded-lg border transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 ${
                            isHoverMatched
                              ? 'bg-amber-200/90 border-amber-500 text-amber-950 dark:bg-amber-800/60 dark:border-amber-400 dark:text-amber-50'
                              : isFlagged
                              ? 'bg-amber-50 border-amber-400/90 text-amber-950 dark:bg-amber-950/40 dark:border-amber-500/70 dark:text-amber-200'
                              : 'bg-[#FBF9F5] border-stone-200 text-stone-900 hover:border-[#0B4533] hover:text-[#0B4533] dark:bg-[#141311] dark:border-stone-700 dark:text-stone-100 dark:hover:border-emerald-400 dark:hover:text-emerald-300'
                          }`}
                        >
                          {isFlagged && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{ing}</span>
                          {isFlagged && <span className="sr-only">(flagged in findings)</span>}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[13.5px] text-stone-600 dark:text-stone-400">
                    No declared ingredients match “{ingredientFilter}”.
                  </p>
                )}
              </>
            ) : (
              <p className="text-[14.5px] text-stone-700 dark:text-stone-300">
                No ingredient declaration was detected on this label.
              </p>
            )}

            {analysis.key_ingredient_uses.length > 0 && (
              <div className="mt-6 pt-5 border-t border-stone-200/90 dark:border-stone-800">
                <h3 className="text-[14.5px] font-semibold text-stone-950 dark:text-stone-50 mb-3.5">
                  Key Functional Ingredients
                </h3>
                <dl className="space-y-3.5">
                  {analysis.key_ingredient_uses.map((item) => (
                    <div key={item.ingredient}>
                      <dt className="text-[13.5px] font-mono font-semibold text-[#0B4533] dark:text-emerald-400">
                        {item.ingredient}
                      </dt>
                      <dd className="text-[15px] text-stone-800 dark:text-stone-200 leading-[1.75] max-w-[60ch] mt-1">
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
