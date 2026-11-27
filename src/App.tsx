import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Menu, PlusCircle, X } from 'lucide-react';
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
import { RegulationsLibraryView } from './components/RegulationsLibraryView.tsx';
import { ResultsView } from './components/ResultsView.tsx';
import { type AppView, Sidebar } from './components/Sidebar.tsx';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('inspector');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Theme state synced with <html class="dark">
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

  const handleStartNewInspection = () => {
    setSelectedFile(null);
    setAnalyzeError(null);
    setActiveAnalysis(null);
    setActiveView('inspector');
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

  const breadcrumbLabel = () => {
    if (activeView === 'inspector') return 'Label Vetting';
    if (activeView === 'results') return activeAnalysis?.product_name || 'Vetting Report';
    if (activeView === 'advisory') return 'Official Compliance Advisory';
    if (activeView === 'history') return 'Vetting Archive';
    return 'Regulations Gazette';
  };

  const matchedIngredientUse =
    selectedIngredient && activeAnalysis
      ? activeAnalysis.key_ingredient_uses.find(
          (item) => item.ingredient.toLowerCase() === selectedIngredient.toLowerCase()
        )?.uses
      : undefined;

  return (
    <div className="min-h-screen flex bg-[#F7F5F0] dark:bg-[#121210] text-stone-900 dark:text-stone-100">
      <Sidebar
        activeView={activeView}
        historyCount={historyList.length}
        isDark={isDark}
        mobileOpen={mobileMenuOpen}
        onSelectView={(view) => {
          if (view === 'inspector' && activeAnalysis && activeView !== 'inspector') {
            setActiveView('inspector');
          } else {
            setActiveView(view);
          }
        }}
        onToggleTheme={handleToggleTheme}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Contextual Top Bar */}
        <header className="h-[72px] px-4 sm:px-8 bg-[#FBF9F5]/95 dark:bg-[#171614]/95 backdrop-blur-sm border-b border-stone-200/90 dark:border-stone-800 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-stone-700 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2.5 text-[14.5px] min-w-0">
              <span className="text-stone-500 dark:text-stone-400 hidden sm:inline whitespace-nowrap">
                Division Desk
              </span>
              <span className="text-stone-300 dark:text-stone-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-stone-950 dark:text-stone-50 truncate">
                {breadcrumbLabel()}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeView === 'results' && activeAnalysis && (
              <>
                <button
                  type="button"
                  onClick={handleStartNewInspection}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-[13.5px] font-medium text-stone-700 dark:text-stone-200 hover:text-stone-950 dark:hover:text-white hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">New Vetting</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('advisory')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Advisory</span>
                </button>
              </>
            )}

            {activeView !== 'inspector' && activeView !== 'results' && (
              <button
                type="button"
                onClick={handleStartNewInspection}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-4 h-4" />
                <span>New Vetting</span>
              </button>
            )}
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 w-full max-w-[1180px] mx-auto px-5 sm:px-9 py-9">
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
              onViewAllHistory={() => setActiveView('history')}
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
              onBack={() => setActiveView('results')}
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
        </main>
      </div>

      {/* Modals */}
      {selectedRegulation && (
        <RegulationModal
          section={selectedRegulation}
          onClose={() => setSelectedRegulation(null)}
          onOpenInGazette={(section) => {
            setSelectedRegulation(null);
            setGazetteFocusSection(section);
            setActiveView('regulations');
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
          className="fixed bottom-6 right-6 z-50 no-print flex items-center gap-3 px-4 py-3 rounded-xl bg-stone-950 dark:bg-stone-100 text-[#FBF9F5] dark:text-stone-950 text-[13.5px] font-medium shadow-lg"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
