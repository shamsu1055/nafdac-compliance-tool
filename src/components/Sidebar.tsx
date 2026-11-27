import React, { useState } from 'react';
import {
  BookOpen,
  Clock,
  FileSearch,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';

export type AppView = 'inspector' | 'results' | 'advisory' | 'history' | 'regulations';

interface SidebarProps {
  activeView: AppView;
  historyCount: number;
  isDark: boolean;
  mobileOpen: boolean;
  onSelectView: (view: AppView) => void;
  onToggleTheme: () => void;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  historyCount,
  isDark,
  mobileOpen,
  onSelectView,
  onToggleTheme,
  onCloseMobile,
}) => {
  const [logoError, setLogoError] = useState(false);

  const navItems: Array<{
    id: AppView;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'inspector', label: 'Label Vetting', icon: FileSearch },
    { id: 'history', label: 'Vetting Archive', icon: Clock, count: historyCount },
    { id: 'regulations', label: 'Regulations Gazette', icon: BookOpen },
  ];

  const isNavActive = (id: AppView) => {
    if (id === 'inspector' && (activeView === 'inspector' || activeView === 'results' || activeView === 'advisory')) {
      return true;
    }
    return activeView === id;
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#FBF9F5] dark:bg-[#171614] border-r border-stone-200/90 dark:border-stone-800">
      {/* Institutional Brand Lockup */}
      <div className="h-[72px] px-5 flex items-center justify-between border-b border-stone-200/90 dark:border-stone-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('inspector');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 rounded-md"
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
          <span className="font-editorial font-semibold text-[16px] tracking-tight text-stone-900 dark:text-stone-100 whitespace-nowrap">
            CHPD AI Vetting
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-2 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3.5 py-6 space-y-1.5 overflow-y-auto" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-[14.5px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400 ${
                active
                  ? 'bg-[#0B4533] text-[#FBF9F5] dark:bg-emerald-900/50 dark:text-emerald-100'
                  : 'text-stone-700 hover:text-stone-950 hover:bg-stone-200/60 dark:text-stone-300 dark:hover:text-stone-50 dark:hover:bg-stone-800/70'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    active ? 'text-emerald-200 dark:text-emerald-300' : 'text-stone-500 dark:text-stone-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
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
      </nav>

      {/* Footer Utilities */}
      <div className="p-4 border-t border-stone-200/90 dark:border-stone-800 space-y-3.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-[13.5px] font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B4533] dark:focus-visible:ring-emerald-400"
        >
          <span className="flex items-center gap-2.5 whitespace-nowrap">
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-stone-600" />}
            <span>{isDark ? 'Light Paper Theme' : 'Dark Slate Theme'}</span>
          </span>
        </button>

        <div className="px-3.5 pt-0.5 text-[12.5px] text-stone-600 dark:text-stone-400 leading-relaxed">
          <p className="font-medium text-stone-700 dark:text-stone-300">Cosmetics &amp; Household Products</p>
          <p className="text-stone-500 dark:text-stone-400 mt-0.5">Babagana, Shamsuddeen</p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[264px] shrink-0 no-print">{sidebarContent}</aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-stone-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-[264px] max-w-[84vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
