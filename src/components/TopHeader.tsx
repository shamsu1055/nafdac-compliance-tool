import React, { useState } from 'react';
import { Download, Menu, Moon, PlusCircle, ShieldCheck, Sun, X } from 'lucide-react';

export type AppView = 'inspector' | 'results' | 'advisory' | 'history' | 'regulations';

interface TopHeaderProps {
  activeView: AppView;
  hasActiveAnalysis: boolean;
  historyCount: number;
  isDark: boolean;
  onSelectView: (view: AppView) => void;
  onStartNewInspection: () => void;
  onOpenAdvisory: () => void;
  onToggleTheme: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeView,
  hasActiveAnalysis,
  historyCount,
  isDark,
  onSelectView,
  onStartNewInspection,
  onOpenAdvisory,
  onToggleTheme,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{
    id: AppView;
    label: string;
    count?: number;
  }> = [
    { id: 'inspector', label: 'Label Vetting' },
    { id: 'history', label: 'Vetting Archive', count: historyCount },
    { id: 'regulations', label: 'Regulations Gazette' },
  ];

  const isNavActive = (id: AppView) => {
    if (
      id === 'inspector' &&
      (activeView === 'inspector' || activeView === 'results' || activeView === 'advisory')
    ) {
      return true;
    }
    return activeView === id;
  };

  const handleNavClick = (view: AppView) => {
    onSelectView(view);
    setMobileMenuOpen(false);
  };

  const showResultsActions = activeView === 'results' && hasActiveAnalysis;

  return (
    <header className="sticky top-0 z-30 w-full bg-[#FBF9F5]/95 dark:bg-[#171614]/95 backdrop-blur-sm border-b border-stone-200/90 dark:border-stone-800 no-print">
      <div className="w-full max-w-[1120px] mx-auto px-5 sm:px-9 h-[72px] flex items-center justify-between gap-6">
        {/* Zone 1: Institutional Brand Lockup */}
        <button
          type="button"
          onClick={() => handleNavClick('inspector')}
          className="flex items-center gap-3 text-left shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
        >
          {!logoError ? (
            <img
              src="/static/nafdac-logo.png"
              alt="NAFDAC Seal"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-9 h-9 object-contain shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[#0B4533] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
          )}
          <span className="font-editorial font-semibold text-[16.5px] tracking-tight text-stone-950 dark:text-stone-50 whitespace-nowrap shrink-0">
            CHP AI VETTER
          </span>
        </button>

        {/* Zone 2: Primary Editorial Navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden md:flex items-center gap-8 h-full"
        >
          {navItems.map((item) => {
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative h-full inline-flex items-center gap-2 text-[14.5px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-sm ${
                  active
                    ? 'font-semibold text-[#0B4533] dark:text-emerald-300'
                    : 'font-medium text-stone-600 hover:text-stone-950 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono text-[12px] tabular-nums ${
                      active
                        ? 'text-[#0B4533]/80 dark:text-emerald-300/80'
                        : 'text-stone-400 dark:text-stone-500'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0B4533] dark:bg-emerald-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Control, Contextual Actions & Mobile Menu */}
        <div className="flex items-center gap-2.5 shrink-0">
          {showResultsActions ? (
            <>
              <button
                type="button"
                onClick={onStartNewInspection}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[13.5px] font-medium text-stone-700 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                <span>New Vetting</span>
              </button>
              <button
                type="button"
                onClick={onOpenAdvisory}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-[13.5px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Export Advisory</span>
                <span className="sm:hidden">Export</span>
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Switch to Light Paper Theme' : 'Switch to Dark Slate Theme'}
                title={isDark ? 'Light Paper Theme' : 'Dark Slate Theme'}
                className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-stone-700 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
              >
                {isDark ? (
                  <Sun className="w-[18px] h-[18px] text-amber-400" />
                ) : (
                  <Moon className="w-[18px] h-[18px] text-stone-600" />
                )}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to Light Paper Theme' : 'Switch to Dark Slate Theme'}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13.5px] font-medium text-stone-700 dark:text-stone-200 border border-stone-200/90 dark:border-stone-800 hover:bg-stone-200/50 dark:hover:bg-stone-800/80 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-stone-600 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isDark ? 'Light Paper Theme' : 'Dark Slate Theme'}
              </span>
            </button>
          )}

          {/* Mobile Navigation Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-stone-700 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Header Dropdown Panel (no side drawer) */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#171614]">
          <nav
            aria-label="Mobile navigation"
            className="max-w-[1120px] mx-auto px-5 py-3 flex flex-col gap-1"
          >
            {navItems.map((item) => {
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-[15px] transition-colors text-left ${
                    active
                      ? 'bg-[#0B4533] text-[#FBF9F5] dark:bg-emerald-900/50 dark:text-emerald-100 font-semibold'
                      : 'text-stone-700 hover:bg-stone-200/60 dark:text-stone-300 dark:hover:bg-stone-800/70 font-medium'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-emerald-200' : 'text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}

            {showResultsActions && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onStartNewInspection();
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-[15px] font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800/70 transition-colors text-left"
              >
                <PlusCircle className="w-4 h-4" />
                <span>New Vetting</span>
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};
