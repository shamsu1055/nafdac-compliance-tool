import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ComplianceAnalysis } from '../../shared/types.ts';

interface AdvisoryReportViewProps {
  analysis: ComplianceAnalysis;
  onBack: () => void;
}

export const AdvisoryReportView: React.FC<AdvisoryReportViewProps> = ({ analysis, onBack }) => {
  const [logoError, setLogoError] = useState(false);

  const reportCode = `CHPD-${analysis.id.slice(0, 8).toUpperCase()}`;
  const generatedDate = new Date(analysis.updated_at || analysis.created_at).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const directiveLead =
    analysis.compliance_directive[0] ||
    (analysis.compliance_status === 'Compliant'
      ? `The submitted label for ${analysis.product_name} appears compliant with the Cosmetics Products Labelling Regulations, 2021.`
      : `Analysis of ${analysis.product_name} reveals non-compliance with the Cosmetics Products Labelling Regulations, 2021.`);

  const handleDownloadText = () => {
    const lines = [
      'NAFDAC: COSMETICS AND HOUSEHOLD PRODUCTS DIVISION',
      'OFFICIAL COMPLIANCE ADVISORY',
      '==================================================',
      `Advisory Reference: ${reportCode}`,
      `Date Issued: ${generatedDate}`,
      `Product Name: ${analysis.product_name}`,
      analysis.brand_name ? `Brand Name: ${analysis.brand_name}` : null,
      `Manufacturer Address: ${analysis.manufacturer_address_detected || 'Not stated'}`,
      `Compliance Assessment: ${analysis.compliance_status}`,
      '',
      'DECLARED INGREDIENTS',
      '--------------------------------------------------',
      analysis.ingredients_list.length > 0 ? analysis.ingredients_list.join(', ') : 'None detected on label.',
      '',
      'COMPLIANCE DIRECTIVE & FINDINGS',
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
      'RECOMMENDED ARTWORK ACTIONS',
      '--------------------------------------------------',
      ...(analysis.suggested_corrections.length > 0
        ? analysis.suggested_corrections.map((c, idx) => `${idx + 1}. ${c}`)
        : ['No artwork modifications required.']),
      '',
      '--------------------------------------------------',
      'Advisory Notice: This document is an automated pre-submission vetting advisory and does not substitute for a formal NAFDAC registration certificate.',
    ].filter((line): line is string => line !== null);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = analysis.product_name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'report';
    a.href = url;
    a.download = `nafdac-advisory-${safeName}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const isCompliant = analysis.compliance_status === 'Compliant';

  return (
    <div className="space-y-6">
      {/* Toolbar (hidden on print) */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 type-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to vetting report</span>
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Download text</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white type-sm font-semibold transition-colors duration-150 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print or save PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Official Advisory Sheet */}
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
              <h1 className="text-[#063B25]">
                Official Compliance Advisory
              </h1>
              <p className="type-sm font-medium text-[#095234] mt-1">
                NAFDAC · Cosmetics and Household Products Division
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right type-sm tabular-nums text-[#4E635A] space-y-0.5">
            <p className="font-semibold text-[#0B1612]">{reportCode}</p>
            <p>{generatedDate}</p>
          </div>
        </header>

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
              {analysis.issues.length} regulatory {analysis.issues.length === 1 ? 'finding' : 'findings'}
            </p>
          </div>
        </div>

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
          <h2 className="text-[#063B25] mb-4">
            Compliance directive and regulatory findings
          </h2>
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

        {/* Advisory Disclaimer Footer */}
        <footer className="pt-7 type-sm text-[#4E635A] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <p>
            Automated pre-submission vetting advisory. Does not substitute for a formal NAFDAC registration certificate.
          </p>
          <p className="tabular-nums shrink-0 font-medium text-[#2C3D36]">Ref: {reportCode}</p>
        </footer>
      </article>
    </div>
  );
};
