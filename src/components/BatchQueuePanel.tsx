import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  Layers,
  Loader2,
  Play,
  Square,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import type { ComplianceAnalysis, UsageSnapshot } from '../../shared/types.ts';
import { optimizeLabelFile } from '../utils/imageCompress.ts';
import { renderPdfFileToImages } from '../utils/pdfRender.ts';

export interface BatchQueueItem {
  id: string;
  file: File;
  status: 'queued' | 'analyzing' | 'done' | 'error';
  analysis?: ComplianceAnalysis;
  error?: string;
}

interface BatchQueuePanelProps {
  items: BatchQueueItem[];
  isRunning: boolean;
  paceNotice: string | null;
  usage: UsageSnapshot | null;
  onAddFiles: (files: File[]) => void;
  onRemoveItem: (id: string) => void;
  onClearFinished: () => void;
  onStartBatch: () => void;
  onStopBatch: () => void;
  onOpenReport: (analysis: ComplianceAnalysis) => void;
}

const MAX_BATCH = 10;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);

export const BatchQueuePanel: React.FC<BatchQueuePanelProps> = ({
  items,
  isRunning,
  paceNotice,
  usage,
  onAddFiles,
  onRemoveItem,
  onClearFinished,
  onStartBatch,
  onStopBatch,
  onOpenReport,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFiles = async (rawList: FileList | null) => {
    setLocalError(null);
    if (!rawList || rawList.length === 0) return;
    const slots = MAX_BATCH - items.length;
    if (slots <= 0) {
      setLocalError(`Batch queue is limited to ${MAX_BATCH} SKUs at a time.`);
      return;
    }
    const picked = Array.from(rawList).slice(0, slots);
    for (const f of picked) {
      if (!ACCEPTED_TYPES.has(f.type)) {
        setLocalError(`"${f.name}" is not a supported PNG, JPG, WEBP, or PDF file.`);
        return;
      }
      if (f.size > MAX_FILE_SIZE) {
        setLocalError(`"${f.name}" exceeds the 10 MB limit.`);
        return;
      }
    }
    const processed: File[] = [];
    for (const f of picked) {
      if (f.type === 'application/pdf') {
        const rendered = await renderPdfFileToImages(f, 1);
        processed.push(...rendered);
      } else {
        processed.push(await optimizeLabelFile(f));
      }
    }
    onAddFiles(processed);
  };

  const completedItems = items.filter((i) => i.status === 'done' && i.analysis);
  const queuedCount = items.filter((i) => i.status === 'queued' || i.status === 'error').length;

  const handleExportCsv = () => {
    if (completedItems.length === 0) return;
    const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
    const header = [
      'File Name',
      'Product Name',
      'Brand',
      'Assessment',
      'Findings Count',
      'Top Citations',
      'Vetted At',
    ];
    const rows = completedItems.map((it) => {
      const a = it.analysis!;
      const citations = Array.from(new Set(a.issues.map((iss) => iss.regulation_cited))).join('; ');
      return [
        esc(it.file.name),
        esc(a.product_name),
        esc(a.brand_name),
        esc(a.compliance_status),
        String(a.issues.length),
        esc(citations || 'None'),
        esc(a.created_at),
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nafdac-batch-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_18px_42px_-28px_rgba(8,72,45,0.2)]">
      {/* Drop Zone */}
      <div className="p-4 sm:p-5">
        {localError && (
          <div className="mb-3 p-3 rounded-xl bg-[var(--status-err-bg)] border border-[var(--status-err-border)] text-[var(--status-err-ink)] type-sm">
            {localError}
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!isRunning) void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => !isRunning && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (!isRunning && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`rounded-xl border-[1.75px] border-dashed px-6 py-8 text-center transition-colors ${
            isRunning
              ? 'border-[var(--border-subtle)] bg-[var(--surface-page)]/40 opacity-65 cursor-not-allowed'
              : isDragging
              ? 'border-[var(--accent-primary)] bg-[var(--accent-tint)]/70 cursor-pointer'
              : 'border-[var(--accent-primary)]/40 bg-[var(--surface-page)]/55 hover:bg-[var(--accent-tint)]/30 cursor-pointer'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.pdf"
            onChange={(e) => {
              void handleFiles(e.target.files);
              if (inputRef.current) inputRef.current.value = '';
            }}
            className="hidden"
          />
          <span className="w-11 h-11 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] inline-flex items-center justify-center mb-3">
            <Layers className="w-5 h-5" />
          </span>
          <p className="font-display-tight type-heading font-bold text-[var(--ink-primary)]">
            Drop up to {MAX_BATCH} product labels for batch vetting
          </p>
          <p className="mt-1 type-sm text-[var(--ink-muted)] max-w-[48ch] mx-auto">
            Each file is vetted as its own SKU and paced automatically under your{' '}
            {usage?.rpm_limit ?? 10} scans/min rate limit.
          </p>
        </div>

        {/* Queue Table */}
        {items.length > 0 && (
          <div className="mt-5 rounded-xl border border-[var(--border-subtle)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--surface-subtle)]/75 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 type-sm">
              <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                Batch queue ({completedItems.length}/{items.length} completed)
              </span>
              <div className="flex items-center gap-2">
                {completedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sheet)] hover:bg-[var(--surface-page)] text-[var(--accent-ink)] font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
                {!isRunning && completedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearFinished}
                    className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-medium cursor-pointer"
                  >
                    Clear finished
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] max-h-[340px] overflow-y-auto bg-[var(--surface-sheet)]">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="type-sm font-semibold text-[var(--ink-primary)] truncate">
                      {item.analysis?.product_name || item.file.name}
                    </p>
                    <p className="text-[12px] text-[var(--ink-muted)] truncate">
                      {item.file.name}
                      {item.error ? ` · ${item.error}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {item.status === 'queued' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-muted)] text-[12px] font-medium">
                        Queued
                      </span>
                    )}
                    {item.status === 'analyzing' && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] text-[12px] font-semibold">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Auditing...</span>
                      </span>
                    )}
                    {item.status === 'error' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--status-err-bg)] text-[var(--status-err-ink)] text-[12px] font-semibold">
                        Failed
                      </span>
                    )}
                    {item.status === 'done' && item.analysis && (
                      <>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${
                            item.analysis.compliance_status === 'Compliant'
                              ? 'bg-[var(--status-ok-bg)] text-[var(--status-ok-ink)]'
                              : 'bg-[var(--status-err-bg)] text-[var(--status-err-ink)]'
                          }`}
                        >
                          {item.analysis.compliance_status === 'Compliant' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          <span>
                            {item.analysis.compliance_status} ({item.analysis.issues.length})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenReport(item.analysis!)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--accent-tint)] hover:bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:text-white text-[12px] font-semibold transition-colors cursor-pointer"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </>
                    )}

                    {!isRunning && item.status !== 'analyzing' && (
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                        className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--status-err-ink)] hover:bg-[var(--status-err-bg)] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="px-5 sm:px-6 py-4 bg-[var(--surface-subtle)]/55 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
        <p className="type-sm text-[var(--ink-muted)]">
          {paceNotice ||
            (items.length === 0
              ? 'Ideal for vetting a multi-variant product line (e.g., 5 shower gel scents) in one run.'
              : `${queuedCount} SKU(s) ready to process sequentially.`)}
        </p>

        {isRunning ? (
          <button
            type="button"
            onClick={onStopBatch}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--status-err-ink)] text-white type-body font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Square className="w-4 h-4 fill-current" />
            <span>Stop queue</span>
          </button>
        ) : (
          <div className="inline-flex items-center justify-center rounded-full border-[1.6px] border-dashed border-[var(--accent-primary)]/75 p-[5px]">
            <button
              type="button"
              disabled={queuedCount === 0}
              onClick={onStartBatch}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 disabled:cursor-not-allowed text-white type-body font-semibold transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start batch vetting ({queuedCount})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
