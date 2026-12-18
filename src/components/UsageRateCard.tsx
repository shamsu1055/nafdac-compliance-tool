import React, { useEffect, useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { UsageSnapshot } from '../../shared/types.ts';

interface UsageRateCardProps {
  usage: UsageSnapshot | null;
  loading: boolean;
  onRefresh: () => void;
  onUpdateLimits: (payload: { daily_limit: number; rpm_limit: number }) => Promise<boolean>;
}

const DAILY_PRESETS = [
  { value: 20, label: '20 RPD (Free preview tier)' },
  { value: 50, label: '50 RPD (Standard free tier)' },
  { value: 250, label: '250 RPD (Developer tier)' },
  { value: 500, label: '500 RPD (Team tier)' },
  { value: 1500, label: '1,500 RPD (Pay-as-you-go)' },
] as const;

function formatTokensCompact(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return String(count);
}

function formatCountdown(resetAtIso: string, nowMs: number): string {
  const diffMs = Math.max(0, new Date(resetAtIso).getTime() - nowMs);
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${minutes}m`;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export const UsageRateCard: React.FC<UsageRateCardProps> = ({
  usage,
  loading,
  onRefresh,
  onUpdateLimits,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [editingLimits, setEditingLimits] = useState(false);
  const [dailyInput, setDailyInput] = useState('250');
  const [rpmInput, setRpmInput] = useState('10');
  const [savingLimits, setSavingLimits] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (usage && !editingLimits) {
      setDailyInput(String(usage.daily_limit));
      setRpmInput(String(usage.rpm_limit));
    }
  }, [usage, editingLimits]);

  const handleSaveLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    const daily = Number(dailyInput);
    const rpm = Number(rpmInput);
    if (!Number.isInteger(daily) || daily < 1 || daily > 100000) {
      setLimitError('Daily limit must be a whole number between 1 and 100,000.');
      return;
    }
    if (!Number.isInteger(rpm) || rpm < 1 || rpm > 2000) {
      setLimitError('Per-minute limit must be a whole number between 1 and 2,000.');
      return;
    }

    setLimitError(null);
    setSavingLimits(true);
    const ok = await onUpdateLimits({ daily_limit: daily, rpm_limit: rpm });
    setSavingLimits(false);
    if (ok) {
      setEditingLimits(false);
    }
  };

  if (loading && !usage) {
    return (
      <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 animate-pulse">
        <div className="h-5 w-48 bg-[var(--surface-subtle)] rounded-full mb-4" />
        <div className="grid grid-cols-3 gap-4">
          <div className="h-12 bg-[var(--surface-subtle)] rounded-xl" />
          <div className="h-12 bg-[var(--surface-subtle)] rounded-xl" />
          <div className="h-12 bg-[var(--surface-subtle)] rounded-xl" />
        </div>
      </section>
    );
  }

  if (!usage) return null;

  const pctUsed = Math.min(100, Math.round((usage.requests_today / Math.max(1, usage.daily_limit)) * 100));
  const isExhausted = usage.remaining_today === 0;
  const isLow = !isExhausted && pctUsed >= 80;

  const remainingTextClass = isExhausted
    ? 'text-[var(--status-err-ink)]'
    : isLow
    ? 'text-[var(--status-warn-ink)]'
    : 'text-[var(--accent-ink)]';

  const barFillClass = isExhausted
    ? 'bg-[var(--status-err-ink)]'
    : isLow
    ? 'bg-[var(--status-warn-ink)]'
    : 'bg-[var(--accent-primary)] dark:bg-[var(--accent-ink)]';

  const matchedPreset = DAILY_PRESETS.some((p) => p.value === Number(dailyInput))
    ? String(Number(dailyInput))
    : 'custom';

  return (
    <section
      aria-labelledby="quota-card-heading"
      className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-7 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <h2
            id="quota-card-heading"
            className="font-display-tight type-heading font-bold tracking-[-0.02em] text-[var(--ink-primary)]"
          >
            Daily API quota and rate pace
          </h2>
          <p className="mt-1 type-sm tabular-nums text-[var(--ink-muted)]">
            {usage.model} · Resets in {formatCountdown(usage.reset_at_iso, nowMs)} (Midnight PT)
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh usage counts"
            title="Refresh live counts"
            className="p-2 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingLimits((v) => !v);
              setLimitError(null);
            }}
            aria-expanded={editingLimits}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-page)] hover:bg-[var(--surface-subtle)] type-sm font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{editingLimits ? 'Close calibration' : 'Calibrate limits'}</span>
          </button>
        </div>
      </div>

      {/* Inline Limit Calibrator Using Select Control */}
      {editingLimits && (
        <form
          onSubmit={handleSaveLimits}
          className="py-5 border-b border-[var(--border-subtle)] space-y-4"
        >
          <p className="type-sm text-[var(--ink-secondary)] max-w-[62ch]">
            Match the daily (RPD) and per-minute (RPM) limits from your Google AI Studio quota tier for{' '}
            <strong className="font-semibold text-[var(--ink-primary)]">{usage.model}</strong>.
          </p>

          {limitError && (
            <p className="type-sm font-medium text-[var(--status-err-ink)]">{limitError}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="quota-tier-preset"
                className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                Quota tier preset
              </label>
              <select
                id="quota-tier-preset"
                value={matchedPreset}
                onChange={(e) => {
                  if (e.target.value !== 'custom') {
                    setDailyInput(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2 type-sm text-[var(--ink-primary)] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              >
                {DAILY_PRESETS.map((preset) => (
                  <option key={preset.value} value={String(preset.value)}>
                    {preset.label}
                  </option>
                ))}
                <option value="custom">Custom daily limit</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="quota-daily-limit"
                className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                Daily limit (RPD)
              </label>
              <input
                id="quota-daily-limit"
                type="number"
                min={1}
                max={100000}
                value={dailyInput}
                onChange={(e) => setDailyInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2 type-sm tabular-nums text-[var(--ink-primary)] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="quota-rpm-limit"
                className="block type-sm font-semibold text-[var(--ink-primary)] mb-1.5"
              >
                Per-minute limit (RPM)
              </label>
              <input
                id="quota-rpm-limit"
                type="number"
                min={1}
                max={2000}
                value={rpmInput}
                onChange={(e) => setRpmInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-canvas)] px-3 py-2 type-sm tabular-nums text-[var(--ink-primary)] transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingLimits(false)}
              className="px-4 py-1.5 rounded-full type-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingLimits}
              className="px-4.5 py-1.5 rounded-full type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 disabled:opacity-50 cursor-pointer"
            >
              {savingLimits ? 'Saving...' : 'Save limits'}
            </button>
          </div>
        </form>
      )}

      {/* 3-Column Tabular Metrics */}
      <dl className="py-5 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
        <div className="pb-4 sm:pb-0 sm:pr-5">
          <dt className="type-sm font-medium text-[var(--ink-muted)]">
            Requests made today
          </dt>
          <dd className="mt-1 type-heading font-semibold tabular-nums text-[var(--ink-primary)]">
            {usage.requests_today.toLocaleString()}
          </dd>
          <p className="mt-0.5 type-sm text-[var(--ink-muted)] tabular-nums">
            of {usage.daily_limit.toLocaleString()} daily limit
          </p>
        </div>

        <div className="py-4 sm:py-0 sm:px-5">
          <dt className="type-sm font-medium text-[var(--ink-muted)]">
            Remaining today
          </dt>
          <dd className={`mt-1 type-heading font-semibold tabular-nums ${remainingTextClass}`}>
            {usage.remaining_today.toLocaleString()}
          </dd>
          <p className="mt-0.5 type-sm text-[var(--ink-muted)] tabular-nums">
            {usage.remaining_today === 1
              ? '1 label scan left'
              : `${usage.remaining_today.toLocaleString()} label scans left`}
          </p>
        </div>

        <div className="pt-4 sm:pt-0 sm:pl-5">
          <dt className="type-sm font-medium text-[var(--ink-muted)]">
            Current 60s pace
          </dt>
          <dd className="mt-1 type-heading font-semibold tabular-nums text-[var(--ink-primary)]">
            {usage.requests_last_minute}
            <span className="type-body font-normal text-[var(--ink-muted)]">
              {' '}
              / {usage.rpm_limit}
            </span>
          </dd>
          <p className="mt-0.5 type-sm text-[var(--ink-muted)] tabular-nums">
            {usage.avg_tokens_per_scan > 0
              ? `Avg ${formatTokensCompact(usage.avg_tokens_per_scan)} tokens per scan`
              : '~8k tokens per scan est.'}
          </p>
        </div>
      </dl>

      {/* Daily Progress Bar */}
      <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2">
        <div
          className="h-2 w-full rounded-full bg-[var(--accent-tint)]/75 dark:bg-[var(--surface-canvas)] overflow-hidden"
          role="progressbar"
          aria-valuenow={usage.requests_today}
          aria-valuemin={0}
          aria-valuemax={usage.daily_limit}
          aria-label="Daily API request quota usage"
        >
          <div
            className={`h-full w-full origin-left rounded-full transition-transform duration-200 ease-[var(--ease-snappy)] ${barFillClass}`}
            style={{ transform: `scaleX(${pctUsed / 100})` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 type-sm text-[var(--ink-muted)] tabular-nums">
          <span>
            <strong className="font-semibold text-[var(--ink-primary)]">{pctUsed}%</strong> of daily quota used
            {usage.tokens_today > 0 && (
              <>
                {' '}
                · {formatTokensCompact(usage.tokens_today)} tokens today
              </>
            )}
          </span>

          <span>
            {usage.ingredient_lookups_today > 0
              ? `Ingredient lookups today: ${usage.ingredient_lookups_today}`
              : 'Archived reports and Gazette searches use 0 requests'}
          </span>
        </div>
      </div>
    </section>
  );
};
