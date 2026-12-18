import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type {
  AnalysisSummary,
  ComplianceAnalysis,
  ComplianceIssue,
  IssueSeverity,
  RegulationRecord,
  UsageSnapshot,
} from '../shared/types.ts';
import { AdvisoryReportView } from './components/AdvisoryReportView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { InspectorView } from './components/InspectorView.tsx';
import { IngredientModal, IssueEditorModal, RegulationModal } from './components/Modals.tsx';
import { CurvedStudioHero } from './components/CurvedStudioHero.tsx';
import { RegulationsLibraryView } from './components/RegulationsLibraryView.tsx';
import { ResultsView } from './components/ResultsView.tsx';
import { type AppView, TopHeader } from './components/TopHeader.tsx';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('landing');
  const [isExitingHero, setIsExitingHero] = useState(false);
  const [morphOrigin, setMorphOrigin] = useState<'initial' | 'from-hero' | 'to-hero'>('initial');
  const heroExitTimerRef = useRef<number | null>(null);

  // Theme state synced with <html class="dark"> (Soft Mint Studio light default)
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );

  // Upload & analysis state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  // Active analysis & persistent SQLite data
  const [activeAnalysis, setActiveAnalysis] = useState<ComplianceAnalysis | null>(null);
  const [historyList, setHistoryList] = useState<AnalysisSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [regulations, setRegulations] = useState<RegulationRecord[]>([]);
  const [regulationsLoading, setRegulationsLoading] = useState(true);
  const [usageSnapshot, setUsageSnapshot] = useState<UsageSnapshot | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [isSavingEdits, setIsSavingEdits] = useState(false);

  // Modals & toast feedback
  const [selectedRegulation, setSelectedRegulation] = useState<string | null>(null);
  const [gazetteFocusSection, setGazetteFocusSection] = useState<string | null>(null);
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(null);
  const [editingIssueModal, setEditingIssueModal] = useState<{
    open: boolean;
    issue: ComplianceIssue | null;
  }>({ open: false, issue: null });
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Clean up object URLs on file change
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      setPreviewMime(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    setPreviewMime(selectedFile.type);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/analyses');
      if (res.ok) {
        const data = await res.json();
        setHistoryList(data.analyses || []);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const fetchRegulations = useCallback(async () => {
    try {
      const res = await fetch('/api/regulations');
      if (res.ok) {
        const data = await res.json();
        setRegulations(data.regulations || []);
      }
    } finally {
      setRegulationsLoading(false);
    }
  }, []);

  const fetchUsage = useCallback(async () => {
    try {
      const res = await fetch('/api/usage');
      if (res.ok) {
        const data = (await res.json()) as UsageSnapshot;
        setUsageSnapshot(data);
      }
    } finally {
      setUsageLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory();
    fetchRegulations();
    fetchUsage();
  }, [fetchHistory, fetchRegulations, fetchUsage]);

  // Keep rolling 60-second RPM pace fresh while viewing the landing page
  useEffect(() => {
    if (activeView !== 'inspector') return;
    fetchUsage();
    const interval = window.setInterval(() => {
      fetchUsage();
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [activeView, fetchUsage]);

  const handleUpdateUsageLimits = async (payload: {
    daily_limit: number;
    rpm_limit: number;
  }): Promise<boolean> => {
    try {
      const res = await fetch('/api/usage/limits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not update quota limits.');
      }
      setUsageSnapshot(data as UsageSnapshot);
      showToast('Daily quota limits updated');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save quota limits.');
      return false;
    }
  };

  const handleToggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle('dark', nextDark);
    try {
      localStorage.setItem('nafdac_theme', nextDark ? 'dark' : 'light');
    } catch {
      // ignore storage restrictions
    }
  };

  useEffect(() => {
    return () => {
      if (heroExitTimerRef.current !== null) {
        window.clearTimeout(heroExitTimerRef.current);
      }
    };
  }, []);

  const handleTransitionFromHero = useCallback(
    (targetView: Exclude<AppView, 'landing'>) => {
      if (isExitingHero) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        setMorphOrigin('initial');
        setActiveView(targetView);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      setIsExitingHero(true);
      heroExitTimerRef.current = window.setTimeout(() => {
        heroExitTimerRef.current = null;
        setIsExitingHero(false);
        setMorphOrigin('from-hero');
        setActiveView(targetView);
        window.scrollTo({ top: 0, behavior: 'auto' });
      }, 340);
    },
    [isExitingHero]
  );

  const handleBrandClick = useCallback(() => {
    if (heroExitTimerRef.current !== null) {
      window.clearTimeout(heroExitTimerRef.current);
      heroExitTimerRef.current = null;
    }
    setIsExitingHero(false);
    setMorphOrigin('to-hero');
    setActiveView('landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSelectView = useCallback((view: Exclude<AppView, 'landing'>) => {
    setMorphOrigin('initial');
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleStartNewInspection = () => {
    setSelectedFile(null);
    setAnalyzeError(null);
    setActiveAnalysis(null);
    setMorphOrigin('initial');
    setActiveView('inspector');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSubmitAnalysis = async () => {
    if (!selectedFile) return;
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    setIsAnalyzing(true);
    setAnalyzeError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('category', 'Cosmetics');

      const res = await fetch('/api/analyze', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Label compliance analysis failed.');
      }

      setActiveAnalysis(data as ComplianceAnalysis);
      setActiveView('results');
      window.scrollTo({ top: 0, behavior: 'auto' });
      fetchHistory();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        showToast('Label vetting cancelled');
        return;
      }
      setAnalyzeError(err instanceof Error ? err.message : 'Unable to complete label analysis.');
    } finally {
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
      }
      setIsAnalyzing(false);
      fetchUsage();
    }
  };

  const handleCancelAnalysis = () => {
    analysisAbortRef.current?.abort();
    analysisAbortRef.current = null;
    setIsAnalyzing(false);
  };

  const handleOpenSavedAnalysis = async (id: string) => {
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(id)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not load saved analysis.');
      }
      // Clear current upload preview since this is a previously archived record
      setSelectedFile(null);
      setActiveAnalysis(data as ComplianceAnalysis);
      setActiveView('results');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open saved analysis.');
    }
  };

  const persistUpdatedIssues = async (nextIssues: ComplianceIssue[]) => {
    if (!activeAnalysis) return;
    setIsSavingEdits(true);
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ issues: nextIssues }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save finding changes.');
      }
      setActiveAnalysis(data as ComplianceAnalysis);
      fetchHistory();
      showToast('Compliance findings updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleUpdateMetadata = async (payload: {
    product_name: string;
    brand_name: string;
    manufacturer_address_detected: string;
  }): Promise<boolean> => {
    if (!activeAnalysis) return false;
    setIsSavingEdits(true);
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(activeAnalysis.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save product details.');
      }
      setActiveAnalysis(data as ComplianceAnalysis);
      fetchHistory();
      showToast('Product details updated');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save product details.');
      return false;
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleSaveIssue = (payload: {
    description: string;
    regulation_cited: string;
    severity: IssueSeverity;
  }) => {
    if (!activeAnalysis) return;
    const target = editingIssueModal.issue;
    let nextIssues: ComplianceIssue[];

    if (target) {
      nextIssues = activeAnalysis.issues.map((item) =>
        item.id === target.id ? { ...item, ...payload } : item
      );
    } else {
      const newIssue: ComplianceIssue = {
        id: crypto.randomUUID ? crypto.randomUUID() : `issue-${Date.now()}`,
        ...payload,
      };
      nextIssues = [...activeAnalysis.issues, newIssue];
    }

    setEditingIssueModal({ open: false, issue: null });
    persistUpdatedIssues(nextIssues);
  };

  const handleDeleteIssue = (issueId: string) => {
    if (!activeAnalysis) return;
    const nextIssues = activeAnalysis.issues.filter((i) => i.id !== issueId);
    persistUpdatedIssues(nextIssues);
  };

  const handleDeleteSavedAnalysis = async (id: string) => {
    try {
      const res = await fetch(`/api/analyses/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Could not delete inspection record.');
      }
      setHistoryList((prev) => prev.filter((item) => item.id !== id));
      if (activeAnalysis?.id === id) {
        setActiveAnalysis(null);
      }
      showToast('Inspection deleted');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const matchedIngredientUse =
    selectedIngredient && activeAnalysis
      ? activeAnalysis.key_ingredient_uses.find(
          (item) => item.ingredient.toLowerCase() === selectedIngredient.toLowerCase()
        )?.uses
      : undefined;

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-page)] text-[var(--ink-primary)]">
      {activeView === 'landing' ? (
        <CurvedStudioHero
          historyCount={historyList.length}
          isDark={isDark}
          isExiting={isExitingHero}
          isReturning={morphOrigin === 'to-hero'}
          onSelectView={handleTransitionFromHero}
          onStartVetting={() => handleTransitionFromHero('inspector')}
          onSelectRegulation={setSelectedRegulation}
          onToggleTheme={handleToggleTheme}
        />
      ) : (
        <div
          className={`min-h-screen flex flex-col ${
            morphOrigin === 'from-hero' ? 'workbench-morph-enter' : ''
          }`}
        >
          <TopHeader
            activeView={activeView}
            hasActiveAnalysis={Boolean(activeAnalysis)}
            historyCount={historyList.length}
            isDark={isDark}
            onBrandClick={handleBrandClick}
            onSelectView={handleSelectView}
            onStartNewInspection={handleStartNewInspection}
            onOpenAdvisory={() => {
              setMorphOrigin('initial');
              setActiveView('advisory');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            onToggleTheme={handleToggleTheme}
          />

          {/* Workspace Viewport */}
          <main
            id="vetting-workbench"
            className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-8 lg:px-10 py-8 sm:py-10"
          >
            <div key={activeView} className="view-fade-enter">
              {activeView === 'inspector' && (
                <InspectorView
                  selectedFile={selectedFile}
                  previewUrl={previewUrl}
                  isAnalyzing={isAnalyzing}
                  errorMessage={analyzeError}
                  recentAnalyses={historyList}
                  usage={usageSnapshot}
                  usageLoading={usageLoading}
                  onSelectFile={setSelectedFile}
                  onSubmitAnalysis={handleSubmitAnalysis}
                  onCancelAnalysis={handleCancelAnalysis}
                  onOpenAnalysis={handleOpenSavedAnalysis}
                  onViewAllHistory={() => handleSelectView('history')}
                  onSelectRegulation={setSelectedRegulation}
                  onClearError={() => setAnalyzeError(null)}
                  onRefreshUsage={fetchUsage}
                  onUpdateUsageLimits={handleUpdateUsageLimits}
                />
              )}

              {activeView === 'results' && activeAnalysis && (
                <ResultsView
                  analysis={activeAnalysis}
                  previewUrl={previewUrl}
                  previewMime={previewMime}
                  isSaving={isSavingEdits}
                  onSelectRegulation={setSelectedRegulation}
                  onSelectIngredient={setSelectedIngredient}
                  onAddIssue={() => setEditingIssueModal({ open: true, issue: null })}
                  onEditIssue={(issue) => setEditingIssueModal({ open: true, issue })}
                  onDeleteIssue={handleDeleteIssue}
                  onUpdateMetadata={handleUpdateMetadata}
                  onNotify={showToast}
                />
              )}

              {activeView === 'advisory' && activeAnalysis && (
                <AdvisoryReportView
                  analysis={activeAnalysis}
                  onBack={() => {
                    setMorphOrigin('initial');
                    setActiveView('results');
                    window.scrollTo({ top: 0, behavior: 'auto' });
                  }}
                />
              )}

              {activeView === 'history' && (
                <HistoryView
                  analyses={historyList}
                  loading={historyLoading}
                  onOpenAnalysis={handleOpenSavedAnalysis}
                  onDeleteAnalysis={handleDeleteSavedAnalysis}
                  onNewInspection={handleStartNewInspection}
                />
              )}

              {activeView === 'regulations' && (
                <RegulationsLibraryView
                  regulations={regulations}
                  loading={regulationsLoading}
                  initialFocusSection={gazetteFocusSection}
                  onClearInitialFocus={() => setGazetteFocusSection(null)}
                  onNotify={showToast}
                />
              )}
            </div>
          </main>

          {/* Institutional Attribution Footer */}
          <footer className="w-full border-t border-[var(--border-subtle)] mt-auto no-print bg-[var(--surface-sheet)]/60">
            <div className="w-full max-w-[1200px] mx-auto px-5 sm:px-8 lg:px-10 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 type-sm text-[var(--ink-muted)]">
              <span className="font-medium text-[var(--ink-secondary)]">
                NAFDAC · Cosmetics and Household Products Division
              </span>
              <span>Babagana, Shamsuddeen</span>
            </div>
          </footer>
        </div>
      )}

      {/* Modals */}
      {selectedRegulation && (
        <RegulationModal
          section={selectedRegulation}
          onClose={() => setSelectedRegulation(null)}
          onOpenInGazette={(section) => {
            setSelectedRegulation(null);
            setGazetteFocusSection(section);
            if (activeView === 'landing') {
              handleTransitionFromHero('regulations');
            } else {
              setMorphOrigin('initial');
              setActiveView('regulations');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }
          }}
        />
      )}

      {selectedIngredient && (
        <IngredientModal
          ingredient={selectedIngredient}
          prefilledUse={matchedIngredientUse}
          onClose={() => setSelectedIngredient(null)}
        />
      )}

      {editingIssueModal.open && (
        <IssueEditorModal
          initialIssue={editingIssueModal.issue}
          regulations={regulations}
          onSave={handleSaveIssue}
          onClose={() => setEditingIssueModal({ open: false, issue: null })}
        />
      )}

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 no-print flex items-center gap-3 px-4.5 py-2.5 rounded-full bg-[var(--accent-primary)] text-white type-sm font-medium shadow-lg"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="opacity-75 hover:opacity-100 transition-opacity duration-150"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
