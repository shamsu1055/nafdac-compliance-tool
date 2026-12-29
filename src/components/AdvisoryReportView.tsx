import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileDiff,
  Image as ImageIcon,
  Printer,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ComplianceAnalysis, ComplianceIssue } from '../../shared/types.ts';
import { detectRestrictedIngredients } from '../../shared/restrictedIngredients.ts';
import { useAuthenticatedArtworkPanels } from '../utils/artworkBlob.ts';
import { usePdfPreviewImage } from '../utils/pdfRender.ts';

interface AdvisoryReportViewProps {
  analysis: ComplianceAnalysis;
  previewUrls?: string[];
  previewMimes?: string[];
  panelRoles?: string[];
  authKey?: string | null;
  defaultOfficerName?: string;
  onNotify?: (message: string) => void;
  onBack: () => void;
}

interface AdvisoryFilingMeta {
  napamsFileNo: string;
  applicantName: string;
  reviewingOfficer: string;
}

const META_STORAGE_PREFIX = 'nafdac_advisory_meta_v1_';

function readStoredFilingMeta(analysisId: string, defaultOfficerName: string): AdvisoryFilingMeta {
  try {
    const raw = localStorage.getItem(`${META_STORAGE_PREFIX}${analysisId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdvisoryFilingMeta>;
      return {
        napamsFileNo: typeof parsed.napamsFileNo === 'string' ? parsed.napamsFileNo : '',
        applicantName: typeof parsed.applicantName === 'string' ? parsed.applicantName : '',
        reviewingOfficer:
          typeof parsed.reviewingOfficer === 'string'
            ? parsed.reviewingOfficer
            : defaultOfficerName,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    napamsFileNo: '',
    applicantName: '',
    reviewingOfficer: defaultOfficerName,
  };
}

interface AdvisoryProofPanelProps {
  src: string | null;
  mimeType: string;
  label: string;
  panelIndex: number;
  productName: string;
  pinnedIssues: Array<{ issue: ComplianceIssue; originalIndex: number }>;
}

const AdvisoryProofPanel: React.FC<AdvisoryProofPanelProps> = ({
  src,
  mimeType,
  label,
  panelIndex,
  productName,
  pinnedIssues,
}) => {
  const { resolvedImageUrl, isPdfRendering } = usePdfPreviewImage(src, mimeType);
  const panelIssues = pinnedIssues.filter(({ issue }) => (issue.panel_index ?? 0) === panelIndex);

  return (
    <div className="print-avoid-break rounded-xl border border-[#D5DFDA] bg-[#F7FAF5] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#D5DFDA]">
        <p className="type-sm font-semibold text-[#063B25]">{label}</p>
        <p className="text-[12px] font-medium text-[#4E635A] tabular-nums">
          {panelIssues.length}{' '}
          {panelIssues.length === 1 ? 'annotated callout' : 'annotated callouts'}
        </p>
      </div>

      <div className="flex items-center justify-center bg-white rounded-lg border border-[#E2ECE6] p-4">
        {isPdfRendering ? (
          <p className="type-sm text-[#4E635A] py-12">Rendering PDF proof for print...</p>
        ) : resolvedImageUrl ? (
          <div className="relative inline-block max-w-full">
            <img
              src={resolvedImageUrl}
              alt={`${productName} — ${label}`}
              className="block max-w-full max-h-[480px] object-contain rounded-sm"
            />
            {panelIssues.map(({ issue, originalIndex }) => {
              if (!Array.isArray(issue.box_2d) || issue.box_2d.length !== 4) return null;
              const [ymin, xmin, ymax, xmax] = issue.box_2d;
              const pinNum = String(originalIndex + 1).padStart(2, '0');
              return (
                <div
                  key={issue.id}
                  style={{
                    top: `${ymin / 10}%`,
                    left: `${xmin / 10}%`,
                    height: `${Math.max(4, (ymax - ymin) / 10)}%`,
                    width: `${Math.max(4, (xmax - xmin) / 10)}%`,
                  }}
                  className="absolute rounded-sm border-2 border-[#D95D1E] bg-[#D95D1E]/15"
                >
                  <span className="absolute -top-2.5 -left-2.5 px-1.5 py-0.5 rounded-full bg-[#D95D1E] text-white text-[10px] font-bold leading-none tabular-nums">
                    {pinNum}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="type-sm text-[#4E635A] py-10">Artwork preview unavailable for this panel.</p>
        )}
      </div>

      {panelIssues.length > 0 && (
        <ol className="space-y-1.5 pt-1">
          {panelIssues.map(({ issue, originalIndex }) => {
            const pinNum = String(originalIndex + 1).padStart(2, '0');
            return (
              <li key={issue.id} className="text-[12.5px] leading-snug text-[#2C3D36] flex gap-2.5">
                <span className="px-1.5 py-0.5 rounded-full bg-[#D95D1E] text-white text-[10.5px] font-bold tabular-nums shrink-0 h-fit mt-0.5">
                  {pinNum}
                </span>
                <span>
                  <strong className="text-[#0B1612]">
                    {issue.severity} · {issue.regulation_cited}:
                  </strong>{' '}
                  {issue.description}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

export const AdvisoryReportView: React.FC<AdvisoryReportViewProps> = ({
  analysis,
  previewUrls = [],
  previewMimes = [],
  panelRoles = [],
  authKey,
  defaultOfficerName = '',
  onNotify,
  onBack,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [copiedNapams, setCopiedNapams] = useState(false);

  const [filingMeta, setFilingMeta] = useState<AdvisoryFilingMeta>(() =>
    readStoredFilingMeta(analysis.id, defaultOfficerName)
  );
  const [includeResubmission, setIncludeResubmission] = useState<boolean>(
    Boolean(analysis.latest_resubmission)
  );
  const [includeAnnotatedProof, setIncludeAnnotatedProof] = useState<boolean>(true);

  useEffect(() => {
    setFilingMeta(readStoredFilingMeta(analysis.id, defaultOfficerName));
    setIncludeResubmission(Boolean(analysis.latest_resubmission));
  }, [analysis.id, defaultOfficerName, analysis.latest_resubmission]);

  const updateFilingMeta = (field: keyof AdvisoryFilingMeta, value: string) => {
    setFilingMeta((prev) => {
      const next = { ...prev, [field]: value };
      try {
        localStorage.setItem(`${META_STORAGE_PREFIX}${analysis.id}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Resolve artwork panels for Page 2 Annotated Proof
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

  const resolvedPanels = useAuthenticatedArtworkPanels(rawArtworkPanels, authKey);
  const hasAnyArtwork = resolvedPanels.some((p) => Boolean(p.resolvedSrc) && !p.failed);

  const pinnedIssues = useMemo(
    () =>
      analysis.issues
        .map((issue, originalIndex) => ({ issue, originalIndex }))
        .filter(({ issue }) => Array.isArray(issue.box_2d) && issue.box_2d.length === 4),
    [analysis.issues]
  );

  // Panels to print on Page 2: any panel with callouts, or panel 0 if artwork exists with no boxes
  const proofPanelsToRender = useMemo(() => {
    const valid = resolvedPanels
      .map((p, idx) => ({ ...p, panelIndex: idx }))
      .filter((p) => Boolean(p.resolvedSrc) && !p.failed);
    if (valid.length === 0) return [];
    const withPins = valid.filter((p) =>
      pinnedIssues.some(({ issue }) => (issue.panel_index ?? 0) === p.panelIndex)
    );
    return withPins.length > 0 ? withPins : [valid[0]];
  }, [resolvedPanels, pinnedIssues]);

  const restrictedMatches = useMemo(() => {
    if ((analysis.product_category || 'Cosmetics') !== 'Cosmetics') return [];
    return detectRestrictedIngredients(analysis.ingredients_list);
  }, [analysis.product_category, analysis.ingredients_list]);

  const reportCode = `CHPD-${analysis.id.slice(0, 8).toUpperCase()}`;
  const generatedDate = new Date(analysis.updated_at || analysis.created_at).toLocaleDateString(
    undefined,
    {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }
  );

  const isHousehold = analysis.product_category === 'Household Products';
  const statuteTitle = isHousehold
    ? 'NAFDAC Household & Chemical Product Labelling Standards'
    : 'Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021)';

  const directiveLead =
    analysis.compliance_directive[0] ||
    (analysis.compliance_status === 'Compliant'
      ? `The submitted label for ${analysis.product_name} appears compliant with the ${statuteTitle}.`
      : `Analysis of ${analysis.product_name} reveals non-compliance with the ${statuteTitle}.`);

  const buildPlainTextMemo = (forNapams: boolean): string => {
    const latest = analysis.latest_resubmission;
    const lines: Array<string | null> = [
      forNapams
        ? 'NAFDAC · COSMETICS AND HOUSEHOLD PRODUCTS DIVISION — LABEL VETTING ADVISORY'
        : 'NAFDAC: COSMETICS AND HOUSEHOLD PRODUCTS DIVISION',
      forNapams ? null : 'OFFICIAL COMPLIANCE ADVISORY',
      '==================================================',
      `Advisory Reference: ${reportCode}`,
      filingMeta.napamsFileNo.trim()
        ? `NAPAMS File / Application No.: ${filingMeta.napamsFileNo.trim()}`
        : null,
      filingMeta.applicantName.trim()
        ? `Applicant / Company Name: ${filingMeta.applicantName.trim()}`
        : null,
      `Date Issued: ${generatedDate}`,
      `Product Category: ${analysis.product_category || 'Cosmetics'}`,
      `Product Name: ${analysis.product_name}`,
      analysis.brand_name ? `Brand Name: ${analysis.brand_name}` : null,
      `Manufacturer Address: ${analysis.manufacturer_address_detected || 'Not stated'}`,
      `Compliance Assessment: ${analysis.compliance_status}`,
      filingMeta.reviewingOfficer.trim()
        ? `Reviewing Officer: ${filingMeta.reviewingOfficer.trim()}`
        : null,
      '',
      ...(restrictedMatches.length > 0
        ? [
            'PROHIBITED / CONTROLLED INGREDIENT WATCHLIST ALERT',
            '--------------------------------------------------',
            ...restrictedMatches.map(
              (m) =>
                `- [${m.entry.level.toUpperCase()}] ${m.declaredIngredient} (${m.entry.category} · ${m.entry.regulationRef}): ${m.entry.summary}`
            ),
            '',
          ]
        : []),
      'COMPLIANCE DIRECTIVE & REGULATORY FINDINGS',
      '--------------------------------------------------',
      directiveLead,
      '',
      ...(analysis.issues.length > 0
        ? analysis.issues.map(
            (issue, idx) =>
              `${idx + 1}. [${issue.severity}] ${issue.description} (${issue.regulation_cited})`
          )
        : ['No regulatory deficiencies identified.']),
      '',
      'REQUIRED ARTWORK REVISIONS',
      '--------------------------------------------------',
      ...(analysis.suggested_corrections.length > 0
        ? analysis.suggested_corrections.map((c, idx) => `${idx + 1}. ${c}`)
        : ['No artwork modifications required.']),
      '',
      ...(includeResubmission && latest
        ? [
            'RE-SUBMISSION VERIFICATION VERDICT',
            '--------------------------------------------------',
            `Verdict: ${latest.overall_verdict}`,
            `Checked On: ${new Date(latest.checked_at).toLocaleString()}`,
            `Summary: ${latest.summary}`,
            ...latest.item_verdicts.map(
              (v, idx) => `${idx + 1}. [${v.status}] ${v.original_issue} — ${v.evidence}`
            ),
            ...(latest.new_issues.length > 0
              ? [
                  '',
                  'New Issues Identified in Revised Artwork:',
                  ...latest.new_issues.map(
                    (ni, idx) =>
                      `${idx + 1}. [${ni.severity} · ${ni.regulation_cited}] ${ni.description}`
                  ),
                ]
              : []),
            '',
          ]
        : []),
      'DECLARED INGREDIENTS',
      '--------------------------------------------------',
      analysis.ingredients_list.length > 0
        ? analysis.ingredients_list.join(', ')
        : 'None detected on label.',
      '',
      '--------------------------------------------------',
      'Advisory Notice: This document is an automated pre-submission vetting advisory and does not substitute for a formal NAFDAC registration certificate.',
    ];
    return lines.filter((line): line is string => line !== null).join('\n');
  };

  const handleCopyForNapams = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextMemo(true));
      setCopiedNapams(true);
      onNotify?.('Formal advisory copied for NAPAMS / Email');
      window.setTimeout(() => setCopiedNapams(false), 2200);
    } catch {
      onNotify?.('Clipboard access unavailable in this browser context.');
    }
  };

  const handleDownloadText = () => {
    const content = buildPlainTextMemo(false);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName =
      analysis.product_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40) || 'report';
    a.href = url;
    a.download = `nafdac-advisory-${safeName}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const isCompliant = analysis.compliance_status === 'Compliant';
  const latestResub = analysis.latest_resubmission || null;
  const hasFilingMeta = Boolean(
    filingMeta.napamsFileNo.trim() ||
      filingMeta.applicantName.trim() ||
      filingMeta.reviewingOfficer.trim()
  );

  return (
    <div className="space-y-6">
      {/* Toolbar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 type-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to vetting report</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyForNapams}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap cursor-pointer"
          >
            {copiedNapams ? (
              <Check className="w-4 h-4 text-[var(--accent-ink)]" />
            ) : (
              <ClipboardCopy className="w-4 h-4 text-[var(--accent-ink)]" />
            )}
            <span>{copiedNapams ? 'Copied for NAPAMS' : 'Copy for NAPAMS / Email'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download text</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print or save PDF</span>
          </button>
        </div>
      </div>

      {/* Optional Official Filing Details & Print Options (no-print) */}
      <section className="no-print max-w-[840px] mx-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-sheet)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="type-body font-bold text-[var(--ink-primary)]">
              Advisory filing particulars &amp; print options
            </h2>
            <p className="type-sm text-[var(--ink-muted)]">
              Optional NAPAMS and officer fields appear on the printed PDF and copied memo.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="advisory-napams-no"
              className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              NAPAMS File / App No.
            </label>
            <input
              id="advisory-napams-no"
              type="text"
              value={filingMeta.napamsFileNo}
              onChange={(e) => updateFilingMeta('napamsFileNo', e.target.value)}
              placeholder="e.g. NAFDAC/CHP/2026/0418"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 type-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="advisory-applicant"
              className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Applicant / Company Name
            </label>
            <input
              id="advisory-applicant"
              type="text"
              value={filingMeta.applicantName}
              onChange={(e) => updateFilingMeta('applicantName', e.target.value)}
              placeholder="e.g. Acme Cosmetics Nigeria Ltd."
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 type-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="advisory-officer"
              className="block text-[12px] font-semibold text-[var(--ink-secondary)] mb-1"
            >
              Reviewing Officer
            </label>
            <input
              id="advisory-officer"
              type="text"
              value={filingMeta.reviewingOfficer}
              onChange={(e) => updateFilingMeta('reviewingOfficer', e.target.value)}
              placeholder="Officer full name / rank"
              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-page)] px-3 py-2 type-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
            />
          </div>
        </div>

        {(hasAnyArtwork || latestResub) && (
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--border-subtle)]">
            {hasAnyArtwork && (
              <label className="inline-flex items-center gap-2 type-sm font-medium text-[var(--ink-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeAnnotatedProof}
                  onChange={(e) => setIncludeAnnotatedProof(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                />
                <ImageIcon className="w-4 h-4 text-[var(--accent-ink)]" />
                <span>
                  Include Page 2 Annotated Artwork Proof
                  {pinnedIssues.length > 0 ? ` (${pinnedIssues.length} callouts)` : ''}
                </span>
              </label>
            )}

            {latestResub && (
              <label className="inline-flex items-center gap-2 type-sm font-medium text-[var(--ink-primary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeResubmission}
                  onChange={(e) => setIncludeResubmission(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--accent-primary)] cursor-pointer"
                />
                <FileDiff className="w-4 h-4 text-[var(--accent-ink)]" />
                <span>Include Re-submission Verification Verdict</span>
              </label>
            )}
          </div>
        )}
      </section>

      {/* Printable Official Advisory Sheet (Page 1) */}
      <article className="print-container max-w-[840px] mx-auto bg-white text-[#0B1612] border border-[#D5DFDA] rounded-xl p-8 sm:p-14 shadow-2xs">
        {/* Document Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-7 border-b-2 border-[#095234]">
          <div className="flex items-center gap-5">
            {!logoError ? (
              <img
                src="/static/nafdac-logo.png"
                alt="NAFDAC Seal"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-16 h-16 object-contain shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-[#095234] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-8 h-8" />
              </div>
            )}
            <div>
              <h1 className="text-[#063B25]">Official Compliance Advisory</h1>
              <p className="type-sm font-medium text-[#095234] mt-1">
                NAFDAC · Cosmetics and Household Products Division ·{' '}
                {analysis.product_category || 'Cosmetics'}
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right type-sm tabular-nums text-[#4E635A] space-y-0.5">
            <p className="font-semibold text-[#0B1612]">{reportCode}</p>
            <p>{generatedDate}</p>
          </div>
        </header>

        {/* Optional Institutional Filing Particulars Strip */}
        {hasFilingMeta && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 px-5 mt-6 rounded-xl bg-[#F5F8EF] border border-[#D5DFDA] print-avoid-break">
            {filingMeta.napamsFileNo.trim() && (
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#4E635A]">
                  NAPAMS File / App No.
                </p>
                <p className="type-sm font-bold text-[#0B1612] tabular-nums mt-0.5">
                  {filingMeta.napamsFileNo.trim()}
                </p>
              </div>
            )}
            {filingMeta.applicantName.trim() && (
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#4E635A]">
                  Applicant / Company
                </p>
                <p className="type-sm font-bold text-[#0B1612] mt-0.5">
                  {filingMeta.applicantName.trim()}
                </p>
              </div>
            )}
            {filingMeta.reviewingOfficer.trim() && (
              <div>
                <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#4E635A]">
                  Reviewing Officer
                </p>
                <p className="type-sm font-bold text-[#0B1612] mt-0.5">
                  {filingMeta.reviewingOfficer.trim()}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Product & Assessment Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 py-7 border-b border-[#D5DFDA] print-avoid-break">
          <div>
            <p className="type-sm font-medium text-[#4E635A]">Product identification</p>
            <p className="font-gazette type-heading font-semibold text-[#0B1612] mt-1">
              {analysis.product_name}
            </p>
            {analysis.brand_name && (
              <p className="type-sm text-[#2C3D36] mt-1.5">Brand: {analysis.brand_name}</p>
            )}
            <p className="type-sm text-[#2C3D36] mt-1">
              Manufacturer: {analysis.manufacturer_address_detected || 'Not stated'}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="type-sm font-medium text-[#4E635A]">Compliance assessment</p>
            <div
              className={`inline-flex items-center gap-2 mt-1.5 type-heading font-semibold ${
                isCompliant ? 'text-[#084C30]' : 'text-[#A61B1B]'
              }`}
            >
              {isCompliant ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
              <span>{analysis.compliance_status}</span>
            </div>
            <p className="type-sm tabular-nums text-[#4E635A] mt-1.5">
              {analysis.issues.length} regulatory{' '}
              {analysis.issues.length === 1 ? 'finding' : 'findings'}
            </p>
          </div>
        </div>

        {/* Prohibited / Controlled Cosmetic Ingredients Alert (if present) */}
        {restrictedMatches.length > 0 && (
          <section className="py-6 border-b border-[#D5DFDA] print-avoid-break">
            <div className="p-5 rounded-xl bg-[#FCECEB] border border-[#F3C1BD]">
              <div className="flex items-center gap-2 text-[#A61B1B] font-bold type-body mb-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <span>NAFDAC Prohibited &amp; Controlled Cosmetic Ingredients Watchlist Alert</span>
              </div>
              <ul className="space-y-2 text-[13.5px] text-[#2C3D36]">
                {restrictedMatches.map((m) => (
                  <li key={`${m.entry.id}-${m.declaredIngredient}`}>
                    <strong className="text-[#A61B1B]">
                      [{m.entry.level.toUpperCase()}] {m.declaredIngredient}
                    </strong>{' '}
                    ({m.entry.category} · {m.entry.regulationRef}): {m.entry.summary}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Ingredients Overview */}
        <section className="py-7 border-b border-[#D5DFDA] print-avoid-break">
          <h2 className="text-[#0B1612] mb-2">Declared ingredients</h2>
          <p className="type-body text-[#2C3D36] max-w-[65ch]">
            {analysis.ingredients_list.length > 0
              ? analysis.ingredients_list.join(', ')
              : 'No ingredients declaration detected on label.'}
          </p>
        </section>

        {/* Unified Compliance Directive & Findings */}
        <section className="py-7 border-b border-[#D5DFDA]">
          <h2 className="text-[#063B25] mb-4">Compliance directive and regulatory findings</h2>
          <div className="p-5 sm:p-6 rounded-xl bg-[#073D27] text-white type-body mb-6 print-avoid-break">
            <p className="max-w-[65ch]">{directiveLead}</p>
          </div>

          {analysis.issues.length > 0 && (
            <ol className="space-y-4">
              {analysis.issues.map((issue, idx) => (
                <li
                  key={issue.id}
                  className="type-body text-[#0B1612] max-w-[65ch] flex gap-3 print-avoid-break"
                >
                  <span className="tabular-nums text-[#A61B1B] font-semibold shrink-0">
                    {idx + 1}.
                  </span>
                  <span>
                    {issue.description}{' '}
                    <span className="type-sm font-semibold tabular-nums text-[#A61B1B]">
                      ({issue.severity} · {issue.regulation_cited})
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Recommended Revisions */}
        {analysis.suggested_corrections.length > 0 && (
          <section className="py-7 border-b border-[#D5DFDA] print-avoid-break">
            <h2 className="text-[#0B1612] mb-4">Recommended artwork revisions</h2>
            <ol className="space-y-3.5 type-body text-[#2C3D36] max-w-[65ch]">
              {analysis.suggested_corrections.map((correction, i) => (
                <li key={i} className="flex gap-3">
                  <span className="tabular-nums text-[#095234] font-semibold shrink-0">
                    {i + 1}.
                  </span>
                  <span>{correction}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Optional Re-submission Verification Verdict Section */}
        {includeResubmission && latestResub && (
          <section className="py-7 border-b border-[#D5DFDA] print-avoid-break">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-[#063B25]">Re-submission verification verdict</h2>
              <span className="type-sm tabular-nums text-[#4E635A]">
                Verified {new Date(latestResub.checked_at).toLocaleDateString()}
              </span>
            </div>

            <div
              className={`p-4 rounded-xl border mb-4 ${
                latestResub.overall_verdict === 'Ready for Approval'
                  ? 'bg-[#E4F2EB] border-[#B4D9C6] text-[#08482D]'
                  : 'bg-[#FEF4E2] border-[#F2D29B] text-[#8A4F00]'
              }`}
            >
              <div className="flex items-center gap-2 font-bold type-body">
                {latestResub.overall_verdict === 'Ready for Approval' ? (
                  <CheckCircle2 className="w-4.5 h-4.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4.5 h-4.5 shrink-0" />
                )}
                <span>{latestResub.overall_verdict}</span>
              </div>
              <p className="type-sm text-[#0B1612] mt-1">{latestResub.summary}</p>
            </div>

            <ol className="space-y-2.5 text-[13.5px] text-[#2C3D36]">
              {latestResub.item_verdicts.map((item, idx) => (
                <li key={idx} className="flex gap-2.5 print-avoid-break">
                  <span className="font-semibold tabular-nums text-[#095234] shrink-0">
                    {idx + 1}.
                  </span>
                  <span>
                    <strong
                      className={
                        item.status === 'Resolved'
                          ? 'text-[#08482D]'
                          : item.status === 'Partially Resolved'
                          ? 'text-[#8A4F00]'
                          : 'text-[#A61B1B]'
                      }
                    >
                      [{item.status}]
                    </strong>{' '}
                    {item.original_issue} — <span className="text-[#4E635A]">{item.evidence}</span>
                  </span>
                </li>
              ))}
            </ol>

            {latestResub.new_issues.length > 0 && (
              <div className="mt-4 pt-3 border-t border-[#E2ECE6]">
                <p className="type-sm font-semibold text-[#A61B1B] mb-2">
                  Newly spotted issues on revised artwork:
                </p>
                <ul className="space-y-1.5 text-[13px] text-[#2C3D36]">
                  {latestResub.new_issues.map((ni, idx) => (
                    <li key={idx}>
                      • {ni.description}{' '}
                      <strong className="text-[#A61B1B]">
                        ({ni.severity} · {ni.regulation_cited})
                      </strong>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Advisory Disclaimer & Officer Sign-Off Footer */}
        <footer className="pt-7 type-sm text-[#4E635A] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            {filingMeta.reviewingOfficer.trim() && (
              <p className="font-semibold text-[#0B1612]">
                Vetted by: {filingMeta.reviewingOfficer.trim()} · Cosmetics &amp; Household Products
                Division
              </p>
            )}
            <p>
              Automated pre-submission vetting advisory. Does not substitute for a formal NAFDAC
              registration certificate.
            </p>
          </div>
          <p className="tabular-nums shrink-0 font-medium text-[#2C3D36]">Ref: {reportCode}</p>
        </footer>

        {/* Optional Page 2: Annex A · Annotated Label Artwork Proof */}
        {includeAnnotatedProof && proofPanelsToRender.length > 0 && (
          <section className="print-page-break mt-10 pt-8 border-t-2 border-[#095234] space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-[#063B25] font-bold">
                  Annex A · Annotated Label Artwork Proof
                </h2>
                <p className="type-sm text-[#4E635A] mt-0.5">
                  {analysis.product_name} · Numbered callouts correspond directly to the findings
                  listed on Page 1.
                </p>
              </div>
              <span className="type-sm tabular-nums font-medium text-[#4E635A]">
                Ref: {reportCode}
              </span>
            </div>

            <div className="space-y-6">
              {proofPanelsToRender.map((panel) => (
                <AdvisoryProofPanel
                  key={panel.panelIndex}
                  src={panel.resolvedSrc}
                  mimeType={panel.mimeType}
                  label={panel.label}
                  panelIndex={panel.panelIndex}
                  productName={analysis.product_name}
                  pinnedIssues={pinnedIssues}
                />
              ))}
            </div>
          </section>
        )}
      </article>
    </div>
  );
};
