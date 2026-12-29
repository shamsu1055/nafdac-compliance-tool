import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Cloud, Download, HelpCircle, Menu, Moon, Plus, ShieldCheck, Sun, X } from 'lucide-react';

export type AppView = 'landing' | 'inspector' | 'results' | 'advisory' | 'history' | 'regulations';

interface TopHeaderProps {
  activeView: Exclude<AppView, 'landing'>;
  hasActiveAnalysis: boolean;
  historyCount: number;
  isDark: boolean;
  firebaseUser: {
    uid: string;
    displayName: string | null;
    email: string | null;
    photoURL: string | null;
  } | null;
  authReady: boolean;
  isSigningIn: boolean;
  onBrandClick: () => void;
  onSelectView: (view: Exclude<AppView, 'landing'>) => void;
  onStartNewInspection: () => void;
  onOpenAdvisory: () => void;
  onOpenQuickGuide: () => void;
  onOpenCloudSync: () => void;
  onSignInGoogle: () => void;
  onToggleTheme: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeView,
  hasActiveAnalysis,
  historyCount,
  isDark,
  firebaseUser,
  authReady,
  isSigningIn,
  onBrandClick,
  onSelectView,
  onStartNewInspection,
  onOpenAdvisory,
  onOpenQuickGuide,
  onOpenCloudSync,
  onSignInGoogle,
  onToggleTheme,
}) => {
  const [logoError, setLogoError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const updateScrollState = () => {
      setIsScrolled(window.scrollY > 8);
    };
    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScrollState);
    };
  }, []);

  const navItems: Array<{
    id: Exclude<AppView, 'landing'>;
    label: string;
    count?: number;
  }> = [
    { id: 'inspector', label: 'Label vetting' },
    { id: 'history', label: 'Vetting archive', count: historyCount },
    { id: 'regulations', label: 'Regulations gazette' },
  ];

  const isNavActive = (id: Exclude<AppView, 'landing'>) => {
    if (
      id === 'inspector' &&
      (activeView === 'inspector' || activeView === 'results' || activeView === 'advisory')
    ) {
      return true;
    }
    return activeView === id;
  };

  const handleNavClick = (view: Exclude<AppView, 'landing'>) => {
    onSelectView(view);
    setMobileMenuOpen(false);
  };

  const handleBrandAction = () => {
    setMobileMenuOpen(false);
    onBrandClick();
  };

  const showResultsActions = activeView === 'results' && hasActiveAnalysis;

  const headerBarClass =
    isScrolled || mobileMenuOpen
      ? 'sticky top-0 bg-[var(--surface-sheet)]/94 backdrop-blur-md border-b border-[var(--border-subtle)] shadow-[0_8px_24px_-18px_rgba(8,72,45,0.22)]'
      : 'sticky top-0 bg-[var(--surface-page)]/92 backdrop-blur-sm border-b border-[var(--border-subtle)]/75';

  return (
    <header
      className={`z-40 w-full no-print transition-[background-color,border-color,box-shadow] duration-200 ease-[var(--ease-snappy)] ${headerBarClass}`}
    >
      <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-3">
        {/* Brand Masthead Lockup — returns smoothly to the studio landing cover */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleBrandAction}
            title="Return to studio cover"
            className="flex items-center gap-2.5 text-left shrink-0 rounded-full pr-1.5 py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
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
              <div className="w-9 h-9 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
            )}
            <span className="font-gazette text-[length:var(--text-brand)] font-semibold tracking-[-0.015em] text-[var(--ink-primary)] whitespace-nowrap shrink-0">
              NAFDAC
              <span
                className={`text-[var(--accent-ink)] font-normal ${
                  showResultsActions ? 'hidden sm:inline lg:hidden xl:inline' : 'hidden sm:inline'
                }`}
              >
                {' '}
                · CHP AI Vetting
              </span>
            </span>
          </button>
        </div>

        {/* Single-Line Desktop Navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden lg:flex items-center gap-1 xl:gap-1.5 shrink-0"
        >
          {navItems.map((item) => {
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative inline-flex items-center gap-1 px-3 xl:px-3.5 py-1.5 xl:py-2 rounded-full type-sm transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                  active
                    ? 'text-[var(--accent-ink)] font-semibold'
                    : 'font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]/70'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="top-nav-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[var(--accent-tint)] -z-10"
                  />
                )}
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`tabular-nums ${
                      active ? 'text-[var(--accent-ink)] font-semibold' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    ({item.count})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Contextual Pill Actions & Matching Mint/Dark Theme Pill */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {showResultsActions && (
            <>
              <button
                type="button"
                onClick={onStartNewInspection}
                title="Start a new label vetting"
                className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 xl:px-3.5 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>
                  New<span className="hidden xl:inline"> vetting</span>
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenAdvisory}
                title="Export official NAFDAC advisory report"
                className="inline-flex items-center gap-1.5 h-9 px-3.5 xl:px-4 rounded-full type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>
                  Export<span className="hidden xl:inline"> advisory</span>
                </span>
              </button>
            </>
          )}

          {/* Firebase Cloud Sync / Google Account Pill */}
          {firebaseUser ? (
            <button
              type="button"
              onClick={onOpenCloudSync}
              title={`Cloud synced as ${firebaseUser.email || firebaseUser.displayName || 'Google Account'}`}
              className={`relative inline-flex items-center justify-center h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--accent-primary)]/35 hover:border-[var(--accent-primary)] text-[var(--ink-primary)] type-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                showResultsActions ? 'w-9 p-0' : 'w-9 p-0 xl:w-auto xl:gap-2 xl:pl-1.5 xl:pr-3'
              }`}
            >
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-[var(--accent-primary)] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  {(firebaseUser.displayName || firebaseUser.email || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              {!showResultsActions && (
                <span className="hidden xl:inline text-[var(--accent-ink)] font-semibold">Synced</span>
              )}
              <span
                aria-hidden="true"
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--surface-sheet)] ${
                  showResultsActions ? '' : 'xl:hidden'
                }`}
              />
            </button>
          ) : (
            <button
              type="button"
              disabled={!authReady || isSigningIn}
              onClick={onSignInGoogle}
              title="Sign in with Google for Google Cloud Sync"
              className={`hidden sm:inline-flex items-center justify-center gap-1.5 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50 text-[var(--ink-primary)] hover:text-[var(--accent-ink)] type-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                showResultsActions ? 'w-9 p-0' : 'px-3.5'
              }`}
            >
              <Cloud className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
              {!showResultsActions && (
                <span>{isSigningIn ? 'Signing in...' : 'Sign in'}</span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenQuickGuide}
            aria-label="Open officer quick guide and shortcuts"
            title="Officer quick guide & shortcuts"
            className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--accent-ink)] transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light studio theme' : 'Switch to dark emerald theme'}
            title={isDark ? 'Switch to light studio theme' : 'Switch to dark emerald theme'}
            className={`inline-flex items-center justify-center gap-1.5 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-primary)] type-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
              showResultsActions ? 'w-9 p-0 xl:w-auto xl:px-3.5' : 'w-9 p-0 sm:w-auto sm:px-3.5'
            }`}
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-[#E6D19E] shrink-0" />
                <span className={showResultsActions ? 'hidden xl:inline' : 'hidden sm:inline'}>Mint</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[var(--accent-ink)] shrink-0" />
                <span className={showResultsActions ? 'hidden xl:inline' : 'hidden sm:inline'}>Dark</span>
              </>
            )}
          </button>

          {/* Mobile & Tablet Navigation Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-[var(--surface-sheet)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile & Tablet Dropdown Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-[var(--border-subtle)] bg-[var(--surface-sheet)]">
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
                  className={`w-full flex items-center justify-between px-4 py-2.5 rounded-full type-body transition-colors duration-150 text-left ${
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
                className="w-full flex items-center gap-2 px-4 py-2.5 rounded-full type-body font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 text-left"
              >
                <Plus className="w-4 h-4" />
                <span>New vetting</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (firebaseUser) {
                  onOpenCloudSync();
                } else {
                  onSignInGoogle();
                }
              }}
              className="w-full flex items-center gap-2 px-4 py-2.5 rounded-full type-body font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-tint)]/60 transition-colors duration-150 text-left"
            >
              <Cloud className="w-4 h-4" />
              <span>
                {firebaseUser
                  ? `Cloud Sync (${firebaseUser.email || 'Connected'})`
                  : isSigningIn
                  ? 'Signing in...'
                  : 'Sign in with Google'}
              </span>
            </button>
          </nav>
        </div>
      )}
    </header>
  );
};
