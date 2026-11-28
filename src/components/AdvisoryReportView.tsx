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
      'NAFDAC — COSMETICS AND HOUSEHOLD PRODUCTS DIVISION',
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
          className="inline-flex items-center gap-2 text-[14.5px] font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Vetting Report</span>
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] hover:bg-stone-100 dark:hover:bg-stone-800 text-[13.5px] font-semibold text-stone-800 dark:text-stone-200 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Download Text</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] text-[13.5px] font-semibold transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Official Advisory Document */}
      <article className="print-container max-w-[820px] mx-auto bg-white text-stone-900 border border-stone-300 rounded-2xl p-8 sm:p-14 shadow-xs">
        {/* Document Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-7 border-b-2 border-[#0B4533]">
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
              <div className="w-16 h-16 rounded-xl bg-[#0B4533] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-8 h-8" />
              </div>
            )}
            <div>
              <h1 className="text-2xl sm:text-[28px] font-semibold text-[#062C20] tracking-tight">
                Official Compliance Advisory
              </h1>
              <p className="text-[13px] font-mono text-[#0B4533] mt-1">
                NAFDAC · Cosmetics and Household Products Division AI Vetting Assistant
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right font-mono text-[13px] tabular-nums text-stone-600 space-y-1">
            <p className="font-semibold text-stone-950">{reportCode}</p>
            <p>{generatedDate}</p>
          </div>
        </header>

        {/* Product & Assessment Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 py-7 border-b border-stone-200 print-avoid-break">
          <div>
            <p className="text-[13px] font-medium text-stone-500">Product Identification</p>
            <p className="font-editorial text-2xl font-semibold text-stone-950 mt-1">{analysis.product_name}</p>
            {analysis.brand_name && (
              <p className="text-[14px] text-stone-700 mt-1.5">Brand: {analysis.brand_name}</p>
            )}
            <p className="text-[14px] text-stone-700 mt-1 leading-relaxed">
              Manufacturer: {analysis.manufacturer_address_detected || 'Not stated'}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-[13px] font-medium text-stone-500">Compliance Assessment</p>
            <div
              className={`inline-flex items-center gap-2 mt-1.5 font-editorial text-2xl font-semibold ${
                isCompliant ? 'text-[#0B4533]' : 'text-rose-700'
              }`}
            >
              {isCompliant ? <CheckCircle2 className="w-6 h-6" /> : <XCircle className="w-6 h-6" />}
              <span>{analysis.compliance_status}</span>
            </div>
            <p className="text-[13px] font-mono tabular-nums text-stone-600 mt-1.5">
              {analysis.issues.length} regulatory {analysis.issues.length === 1 ? 'finding' : 'findings'}
            </p>
          </div>
        </div>

        {/* Ingredients Overview */}
        <section className="py-7 border-b border-stone-200 print-avoid-break">
          <h2 className="text-base font-semibold text-stone-950 mb-2.5">Declared Ingredients</h2>
          <p className="text-[14.5px] font-mono text-stone-700 leading-[1.82] max-w-[68ch]">
            {analysis.ingredients_list.length > 0
              ? analysis.ingredients_list.join(', ')
              : 'No ingredients declaration detected on label.'}
          </p>
        </section>

        {/* Unified Compliance Directive & Findings */}
        <section className="py-7 border-b border-stone-200">
          <h2 className="text-base font-semibold text-[#062C20] mb-4">
            Compliance Directive &amp; Regulatory Findings
          </h2>
          <div className="p-5 sm:p-6 rounded-xl bg-[#0B4533] text-[#FBF9F5] text-[16px] leading-[1.82] mb-6 print-avoid-break">
            <p className="max-w-[65ch]">{directiveLead}</p>
          </div>

          {analysis.issues.length > 0 && (
            <ol className="space-y-4">
              {analysis.issues.map((issue, idx) => (
                <li
                  key={issue.id}
                  className="text-[16px] text-stone-900 leading-[1.82] max-w-[65ch] flex gap-3.5 print-avoid-break"
                >
                  <span className="font-editorial text-base tabular-nums text-rose-700 font-semibold shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>
                    {issue.description}{' '}
                    <span className="font-mono text-[13.5px] font-semibold text-rose-800">
                      [{issue.severity} · {issue.regulation_cited}]
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Recommended Corrections */}
        {analysis.suggested_corrections.length > 0 && (
          <section className="py-7 border-b border-stone-200 print-avoid-break">
            <h2 className="text-base font-semibold text-stone-950 mb-4">Recommended Artwork Actions</h2>
            <ol className="space-y-3.5 text-[16px] text-stone-800 leading-[1.82] max-w-[65ch]">
              {analysis.suggested_corrections.map((correction, i) => (
                <li key={i} className="flex gap-3.5">
                  <span className="font-editorial text-base tabular-nums text-[#0B4533] font-semibold shrink-0">
                    {String(i + 1).padStart(2, '0')}.
                  </span>
                  <span>{correction}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Advisory Disclaimer Footer */}
        <footer className="pt-7 text-[13px] text-stone-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2 leading-relaxed">
          <p>
            Automated pre-submission vetting advisory — does not substitute for a formal NAFDAC registration
            certificate.
          </p>
          <p className="font-mono shrink-0 text-stone-500">Ref: {reportCode}</p>
        </footer>
      </article>
    </div>
  );
};
