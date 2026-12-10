import React, { useEffect, useRef, useState } from 'react';
import { Download, Menu, Moon, Plus, ShieldCheck, Sun, X } from 'lucide-react';

export type AppView = 'inspector' | 'results' | 'advisory' | 'history' | 'regulations';

interface TopHeaderProps {
  activeView: AppView;
  hasActiveAnalysis: boolean;
  historyCount: number;
  isDark: boolean;
  onBrandClick: () => void;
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
  onBrandClick,
  onSelectView,
  onStartNewInspection,
  onOpenAdvisory,
  onToggleTheme,
}) => {
  const headerRef = useRef<HTMLElement | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isCoverCleared, setIsCoverCleared] = useState(activeView !== 'inspector');

  const isInspectorCoverView = activeView === 'inspector';
  const isHidden = isInspectorCoverView && !isCoverCleared;

  useEffect(() => {
    const updateScrollState = () => {
      const y = window.scrollY;
      setIsScrolled(y > 8);
      if (isInspectorCoverView) {
        const workbench = document.getElementById('vetting-workbench');
        if (workbench) {
          setIsCoverCleared(workbench.getBoundingClientRect().top <= 110);
        } else {
          setIsCoverCleared(y >= window.innerHeight * 1.15);
        }
      } else {
        setIsCoverCleared(true);
      }
    };
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
    };
  }, [isInspectorCoverView]);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    if (isHidden) {
      el.setAttribute('inert', '');
      setMobileMenuOpen(false);
    } else {
      el.removeAttribute('inert');
    }
  }, [isHidden]);

  const navItems: Array<{
    id: AppView;
    label: string;
    count?: number;
  }> = [
    { id: 'inspector', label: 'Label vetting' },
    { id: 'history', label: 'Vetting archive', count: historyCount },
    { id: 'regulations', label: 'Regulations gazette' },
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

  const handleBrandAction = () => {
    setMobileMenuOpen(false);
    onBrandClick();
  };

  const showResultsActions = activeView === 'results' && hasActiveAnalysis;

  const positionAndVisibilityClass = isInspectorCoverView
    ? isHidden
      ? 'fixed top-0 inset-x-0 opacity-0 -translate-y-2 pointer-events-none bg-[var(--surface-sheet)]/94 backdrop-blur-md border-b border-[var(--border-subtle)]'
      : 'fixed top-0 inset-x-0 opacity-100 translate-y-0 pointer-events-auto bg-[var(--surface-sheet)]/94 backdrop-blur-md border-b border-[var(--border-subtle)] shadow-[0_12px_32px_-20px_rgba(0,0,0,0.65)]'
    : isScrolled || mobileMenuOpen
    ? 'sticky top-0 opacity-100 translate-y-0 bg-[var(--surface-sheet)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] shadow-2xs'
    : 'sticky top-0 opacity-100 translate-y-0 bg-[var(--surface-page)] border-b border-[var(--border-subtle)]/80';

  return (
    <header
      ref={headerRef}
      aria-hidden={isHidden || undefined}
      className={`z-40 w-full no-print transition-[opacity,transform,background-color,border-color] duration-200 ease-[var(--ease-snappy)] ${positionAndVisibilityClass}`}
    >
      <div className="w-full max-w-[1200px] mx-auto px-5 sm:px-8 lg:px-10 h-[68px] flex items-center justify-between gap-6">
        {/* Brand Masthead Lockup */}
        <button
          type="button"
          onClick={handleBrandAction}
          className="flex items-center gap-3 text-left shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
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
            <div className="w-9 h-9 rounded-lg bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
          )}
          <span className="font-gazette text-[length:var(--text-brand)] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] whitespace-nowrap shrink-0">
            NAFDAC <span className="text-[var(--accent-ink)] font-normal">· CHP Vetter</span>
          </span>
        </button>

        {/* Single-Line Desktop Navigation */}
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
                className={`relative h-full inline-flex items-center gap-1.5 type-sm transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-sm ${
                  active
                    ? 'font-semibold text-[var(--accent-ink)]'
                    : 'font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`tabular-nums ${
                      active
                        ? 'text-[var(--accent-ink)] font-semibold'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--accent-primary)] dark:bg-[var(--accent-ink)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Contextual Actions & Quiet Theme Switch */}
        <div className="flex items-center gap-2 shrink-0">
          {showResultsActions && (
            <>
              <button
                type="button"
                onClick={onStartNewInspection}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New vetting</span>
              </button>
              <button
                type="button"
                onClick={onOpenAdvisory}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Export advisory</span>
                <span className="sm:hidden">Export</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {isDark ? (
              <Sun className="w-[18px] h-[18px] text-[#E6D19E]" />
            ) : (
              <Moon className="w-[18px] h-[18px]" />
            )}
          </button>

          {/* Mobile Navigation Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[var(--border-subtle)] bg-[var(--surface-sheet)]">
          <nav
            aria-label="Mobile navigation"
            className="max-w-[1200px] mx-auto px-5 py-3 flex flex-col gap-1"
          >
            {navItems.map((item) => {
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg type-body transition-colors duration-150 text-left ${
                    active
                      ? 'bg-[var(--accent-tint)] text-[var(--accent-ink)] font-semibold'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] font-medium'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="type-sm tabular-nums text-[var(--ink-muted)]">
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
                className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-lg type-body font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 text-left"
              >
                <Plus className="w-4 h-4" />
                <span>New vetting</span>
              </button>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};
