import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSearch,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AnalysisSummary } from '../../shared/types.ts';

interface HistoryViewProps {
  analyses: AnalysisSummary[];
  loading: boolean;
  onOpenAnalysis: (id: string) => void;
  onDeleteAnalysis: (id: string) => void;
  onNewInspection: () => void;
}

type StatusFilter = 'All' | 'Non-Compliant' | 'Compliant';

export const HistoryView: React.FC<HistoryViewProps> = ({
  analyses,
  loading,
  onOpenAnalysis,
  onDeleteAnalysis,
  onNewInspection,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return analyses.filter((item) => {
      if (statusFilter !== 'All' && item.compliance_status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.product_name.toLowerCase().includes(q) ||
        item.brand_name.toLowerCase().includes(q) ||
        item.file_name.toLowerCase().includes(q)
      );
    });
  }, [analyses, query, statusFilter]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-stone-300/80 dark:border-stone-800">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-stone-950 dark:text-stone-50">
            Vetting Archive
          </h1>
          <p className="mt-2 text-[16px] text-stone-700 dark:text-stone-300 leading-[1.78] max-w-[60ch]">
            Reopen, amend officer findings, or export saved NAFDAC compliance advisories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products or files..."
              aria-label="Search saved analyses"
              className="w-60 sm:w-72 pl-10 pr-3.5 py-2.5 text-[14px] rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
            />
          </div>

          <div
            className="inline-flex p-1 rounded-xl bg-stone-200/70 dark:bg-stone-800/80 border border-stone-300/70 dark:border-stone-700/80"
            role="group"
            aria-label="Filter by compliance status"
          >
            {(['All', 'Non-Compliant', 'Compliant'] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3.5 py-1.5 text-[13.5px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white dark:bg-[#1B1A18] text-stone-950 dark:text-stone-50 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="divide-y divide-stone-200 dark:divide-stone-800">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="px-6 py-5 flex items-center justify-between animate-pulse">
                <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-52" />
                <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-28" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Clock className="w-9 h-9 text-stone-400 mx-auto mb-3.5" />
            <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50">
              {analyses.length === 0 ? 'No saved vetting reports yet' : 'No matching reports'}
            </h2>
            <p className="mt-2 text-[16px] text-stone-700 dark:text-stone-300 max-w-[54ch] mx-auto leading-[1.78]">
              {analyses.length === 0
                ? 'Every product label you vet is archived here so you can refine findings or generate official advisories.'
                : 'Adjust your search keyword or status filter to view other archived reports.'}
            </p>
            {analyses.length === 0 && (
              <button
                type="button"
                onClick={onNewInspection}
                className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] text-[14.5px] font-semibold transition-colors"
              >
                <FileSearch className="w-4 h-4" />
                <span>Vet First Label</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 text-[13px] font-semibold text-stone-600 dark:text-stone-400 bg-[#FBF9F5] dark:bg-[#141311]">
                  <th className="py-3.5 px-6">Product</th>
                  <th className="py-3.5 px-4 text-right">Findings</th>
                  <th className="py-3.5 px-5">Assessment</th>
                  <th className="py-3.5 px-5 text-right">Date Vetted</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/90 dark:divide-stone-800 text-[15px]">
                {filtered.map((item) => {
                  const isCompliant = item.compliance_status === 'Compliant';
                  const isConfirming = confirmDeleteId === item.id;
                  const dateLabel = new Date(item.updated_at || item.created_at).toLocaleDateString(undefined, {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  });

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[#FBF9F5] dark:hover:bg-stone-800/40 transition-colors"
                    >
                      <td className="py-4 px-6">
                        <button
                          type="button"
                          onClick={() => onOpenAnalysis(item.id)}
                          className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-sm"
                        >
                          <p className="font-semibold text-stone-950 dark:text-stone-100 group-hover:text-[#0B4533] dark:group-hover:text-emerald-400 transition-colors">
                            {item.product_name}
                          </p>
                          {item.file_name && (
                            <p className="text-[13px] text-stone-500 dark:text-stone-400 font-mono truncate max-w-sm mt-0.5">
                              {item.file_name}
                            </p>
                          )}
                        </button>
                      </td>
                      <td className="py-4 px-4 text-right font-mono text-[14px] tabular-nums text-stone-800 dark:text-stone-200">
                        {item.issues_count}
                      </td>
                      <td className="py-4 px-5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[14px] font-semibold ${
                            isCompliant
                              ? 'text-[#0B4533] dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {isCompliant ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : (
                            <XCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{item.compliance_status}</span>
                        </span>
                      </td>
                      <td className="py-4 px-5 text-right font-mono text-[13.5px] tabular-nums text-stone-600 dark:text-stone-400 whitespace-nowrap">
                        {dateLabel}
                      </td>
                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteAnalysis(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-4">
                            <button
                              type="button"
                              onClick={() => onOpenAnalysis(item.id)}
                              className="text-[14px] font-semibold text-[#0B4533] dark:text-emerald-400 hover:underline"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              aria-label={`Delete ${item.product_name}`}
                              className="p-1.5 rounded-lg text-stone-500 hover:text-rose-700 dark:text-stone-400 dark:hover:text-rose-400 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
