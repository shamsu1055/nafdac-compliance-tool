import React, { useEffect, useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { UsageSnapshot } from '../../shared/types.ts';

interface UsageRateCardProps {
  usage: UsageSnapshot | null;
  loading: boolean;
  onRefresh: () => void;
  onUpdateLimits: (payload: { daily_limit: number; rpm_limit: number }) => Promise<boolean>;
}

const DAILY_PRESETS = [20, 50, 250, 500, 1500] as const;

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
      <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-7 animate-pulse">
        <div className="h-5 w-48 bg-stone-200 dark:bg-stone-800 rounded mb-4" />
        <div className="grid grid-cols-3 gap-4">
          <div className="h-14 bg-stone-100 dark:bg-stone-800/70 rounded-xl" />
          <div className="h-14 bg-stone-100 dark:bg-stone-800/70 rounded-xl" />
          <div className="h-14 bg-stone-100 dark:bg-stone-800/70 rounded-xl" />
        </div>
      </section>
    );
  }

  if (!usage) return null;

  const pctUsed = Math.min(100, Math.round((usage.requests_today / Math.max(1, usage.daily_limit)) * 100));
  const isExhausted = usage.remaining_today === 0;
  const isLow = !isExhausted && pctUsed >= 80;

  const remainingTextClass = isExhausted
    ? 'text-rose-700 dark:text-rose-400'
    : isLow
    ? 'text-amber-800 dark:text-amber-300'
    : 'text-[#0B4533] dark:text-emerald-400';

  const barFillClass = isExhausted
    ? 'bg-rose-600 dark:bg-rose-500'
    : isLow
    ? 'bg-amber-600 dark:bg-amber-400'
    : 'bg-[#0B4533] dark:bg-emerald-500';

  return (
    <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-6 sm:p-8">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg font-semibold text-stone-950 dark:text-stone-50 tracking-tight">
            Daily API Quota &amp; Rate Calculator
          </h2>
          <p className="mt-1 text-[13px] font-mono tabular-nums text-stone-600 dark:text-stone-400">
            {usage.model} · Resets in {formatCountdown(usage.reset_at_iso, nowMs)} (Midnight PT)
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            aria-label="Refresh usage counts"
            title="Refresh live counts"
            className="p-2 rounded-lg text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingLimits((v) => !v);
              setLimitError(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[13px] font-semibold text-stone-700 dark:text-stone-200 hover:border-[#0B4533] dark:hover:border-emerald-400 hover:text-[#0B4533] dark:hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{editingLimits ? 'Close' : 'Set Limit'}</span>
          </button>
        </div>
      </div>

      {/* Inline Limit Calibrator */}
      {editingLimits && (
        <form
          onSubmit={handleSaveLimits}
          className="mb-6 p-4 sm:p-5 rounded-xl bg-[#FBF9F5] dark:bg-[#141311] border border-stone-200 dark:border-stone-800 space-y-4"
        >
          <p className="text-[13.5px] text-stone-700 dark:text-stone-300 leading-relaxed">
            Set the daily (RPD) and per-minute (RPM) limits shown for{' '}
            <span className="font-mono text-stone-950 dark:text-stone-100">{usage.model}</span> in your
            Google AI Studio dashboard so remaining scan counts stay exact.
          </p>

          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
            <span className="text-stone-500 dark:text-stone-400 mr-1">Daily presets:</span>
            {DAILY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDailyInput(String(preset))}
                className={`px-2.5 py-1 rounded-lg font-mono tabular-nums border transition-colors ${
                  Number(dailyInput) === preset
                    ? 'bg-[#0B4533] text-[#FBF9F5] border-[#0B4533] dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                    : 'bg-white dark:bg-[#1B1A18] border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-[#0B4533] dark:hover:border-emerald-400'
                }`}
              >
                {preset.toLocaleString()}
              </button>
            ))}
          </div>

          {limitError && (
            <p className="text-[13px] font-medium text-rose-700 dark:text-rose-400">{limitError}</p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="quota-daily-limit"
                className="block text-[13px] font-semibold text-stone-800 dark:text-stone-200 mb-1"
              >
                Daily Request Limit (RPD)
              </label>
              <input
                id="quota-daily-limit"
                type="number"
                min={1}
                max={100000}
                value={dailyInput}
                onChange={(e) => setDailyInput(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] px-3 py-2 text-[14px] font-mono tabular-nums text-stone-950 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
              />
            </div>

            <div>
              <label
                htmlFor="quota-rpm-limit"
                className="block text-[13px] font-semibold text-stone-800 dark:text-stone-200 mb-1"
              >
                Per-Minute Limit (RPM)
              </label>
              <input
                id="quota-rpm-limit"
                type="number"
                min={1}
                max={2000}
                value={rpmInput}
                onChange={(e) => setRpmInput(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] px-3 py-2 text-[14px] font-mono tabular-nums text-stone-950 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingLimits(false)}
              className="px-3.5 py-1.5 rounded-lg text-[13px] font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingLimits}
              className="px-4 py-1.5 rounded-lg text-[13px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors disabled:opacity-50"
            >
              {savingLimits ? 'Saving...' : 'Save Limits'}
            </button>
          </div>
        </form>
      )}

      {/* 3-Column Tabular Metrics */}
      <dl className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-stone-200/90 dark:divide-stone-800">
        <div className="pb-4 sm:pb-0 sm:pr-5">
          <dt className="text-[13px] font-medium text-stone-600 dark:text-stone-400">
            Requests Made Today
          </dt>
          <dd className="mt-1 text-2xl font-mono font-semibold tabular-nums text-stone-950 dark:text-stone-50">
            {usage.requests_today.toLocaleString()}
          </dd>
          <p className="mt-0.5 text-[13px] text-stone-600 dark:text-stone-400 tabular-nums">
            of {usage.daily_limit.toLocaleString()} daily limit
          </p>
        </div>

        <div className="py-4 sm:py-0 sm:px-5">
          <dt className="text-[13px] font-medium text-stone-600 dark:text-stone-400">
            Remaining Today
          </dt>
          <dd className={`mt-1 text-2xl font-mono font-semibold tabular-nums ${remainingTextClass}`}>
            {usage.remaining_today.toLocaleString()}
          </dd>
          <p className="mt-0.5 text-[13px] text-stone-600 dark:text-stone-400 tabular-nums">
            {usage.remaining_today === 1
              ? '1 label scan remaining'
              : `${usage.remaining_today.toLocaleString()} label scans left`}
          </p>
        </div>

        <div className="pt-4 sm:pt-0 sm:pl-5">
          <dt className="text-[13px] font-medium text-stone-600 dark:text-stone-400">
            Current Pace (60s)
          </dt>
          <dd className="mt-1 text-2xl font-mono font-semibold tabular-nums text-stone-950 dark:text-stone-50">
            {usage.requests_last_minute}
            <span className="text-base font-normal text-stone-400 dark:text-stone-500">
              {' '}
              / {usage.rpm_limit}
            </span>
          </dd>
          <p className="mt-0.5 text-[13px] text-stone-600 dark:text-stone-400 tabular-nums">
            {usage.avg_tokens_per_scan > 0
              ? `Avg ${formatTokensCompact(usage.avg_tokens_per_scan)} tokens / scan`
              : '~8k tokens / scan est.'}
          </p>
        </div>
      </dl>

      {/* Daily Progress Bar */}
      <div className="mt-5 pt-4 border-t border-stone-200/80 dark:border-stone-800 space-y-2">
        <div
          className="h-2 w-full rounded-full bg-stone-200/90 dark:bg-stone-800 overflow-hidden"
          role="progressbar"
          aria-valuenow={usage.requests_today}
          aria-valuemin={0}
          aria-valuemax={usage.daily_limit}
          aria-label="Daily API request quota usage"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${barFillClass}`}
            style={{ width: `${pctUsed}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px] text-stone-600 dark:text-stone-400 tabular-nums">
          <span>
            <strong className="font-mono text-stone-900 dark:text-stone-100">{pctUsed}%</strong> of daily
            quota used
            {usage.tokens_today > 0 && (
              <>
                {' '}
                · <span className="font-mono">{formatTokensCompact(usage.tokens_today)}</span> tokens today
              </>
            )}
          </span>

          <span>
            {usage.ingredient_lookups_today > 0
              ? `Ingredient lookups today: ${usage.ingredient_lookups_today} (separate Flash-Lite quota)`
              : 'Archived reports & Gazette searches use 0 requests'}
          </span>
        </div>
      </div>
    </section>
  );
};
