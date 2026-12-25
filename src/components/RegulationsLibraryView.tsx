import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  List,
  Search,
  Type,
  X,
} from 'lucide-react';
import type { RegulationRecord } from '../../shared/types.ts';
import {
  buildHighlightRegex,
  countTextMatches,
  detectCrossReferences,
  formatVerbatimCitation,
  getChapterIdForSection,
  getProvisionElementId,
  groupRegulationsIntoChapters,
  matchesRegulation,
  parseSearchTerms,
  segmentHighlightedText,
} from '../utils/gazetteSearch.ts';

interface RegulationsLibraryViewProps {
  regulations: RegulationRecord[];
  loading: boolean;
  initialFocusSection?: string | null;
  syncedBookmarks?: string[];
  onBookmarksChange?: (nextBookmarks: string[]) => void;
  onClearInitialFocus?: () => void;
  onNotify?: (message: string) => void;
}

type SectionFilter = 'All' | 'Regulations' | 'Schedules' | 'Bookmarked';
type TextScale = 'standard' | 'large';

const QUICK_TOPICS = [
  'Ingredients',
  'Expiry date',
  'Batch number',
  'Origin',
  'Small container',
  'Claims',
  'Hair dyes',
  'Soap',
  'Penalties',
] as const;

const BOOKMARKS_STORAGE_KEY = 'nafdac_gazette_bookmarks_v1';
const TEXT_SCALE_STORAGE_KEY = 'nafdac_gazette_text_scale_v1';

interface HighlightedTextProps {
  text: string;
  regex: RegExp | null;
  baseOffset: number;
  activeMatchIndex: number;
}

const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  regex,
  baseOffset,
  activeMatchIndex,
}) => {
  if (!regex) {
    return <>{text}</>;
  }

  const segments = segmentHighlightedText(text, regex);

  return (
    <>
      {segments.map((segment, idx) => {
        if (!segment.isMatch) {
          return <React.Fragment key={idx}>{segment.text}</React.Fragment>;
        }
        const globalIndex = baseOffset + segment.localMatchIndex;
        const isCurrent = globalIndex === activeMatchIndex;
        return (
          <mark
            key={idx}
            data-gazette-match={globalIndex}
            className={
              isCurrent
                ? 'bg-amber-300 dark:bg-amber-300 text-[#0B1612] rounded-[3px] px-0.5 font-semibold ring-2 ring-amber-700/50 transition-colors duration-150'
                : 'bg-amber-200/80 dark:bg-amber-400/25 text-[#0B1612] dark:text-amber-100 rounded-[3px] px-0.5 font-medium transition-colors duration-150'
            }
          >
            {segment.text}
          </mark>
        );
      })}
    </>
  );
};

export const RegulationsLibraryView: React.FC<RegulationsLibraryViewProps> = ({
  regulations,
  loading,
  initialFocusSection,
  syncedBookmarks,
  onBookmarksChange,
  onClearInitialFocus,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [wholeWord, setWholeWord] = useState(false);
  const [sectionGroup, setSectionGroup] = useState<SectionFilter>('All');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [collapsedChapterIds, setCollapsedChapterIds] = useState<Set<string>>(() => new Set());
  const [activeChapterId, setActiveChapterId] = useState<string>('');
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const [bookmarkedSections, setBookmarkedSections] = useState<Set<string>>(() => {
    if (Array.isArray(syncedBookmarks)) {
      return new Set(syncedBookmarks);
    }
    if (typeof window === 'undefined') return new Set();
    try {
      const raw = localStorage.getItem(BOOKMARKS_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (!Array.isArray(syncedBookmarks)) return;
    setBookmarkedSections(new Set(syncedBookmarks));
  }, [syncedBookmarks]);

  const [textScale, setTextScale] = useState<TextScale>(() => {
    if (typeof window === 'undefined') return 'standard';
    try {
      return localStorage.getItem(TEXT_SCALE_STORAGE_KEY) === 'large' ? 'large' : 'standard';
    } catch {
      return 'standard';
    }
  });

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const readingContainerRef = useRef<HTMLDivElement | null>(null);
  const spotlightTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const searchTerms = useMemo(() => parseSearchTerms(search), [search]);
  const highlightRegex = useMemo(
    () => buildHighlightRegex(searchTerms, wholeWord),
    [searchTerms, wholeWord]
  );
  const isSearching = searchTerms.length > 0;

  const allChapters = useMemo(() => groupRegulationsIntoChapters(regulations), [regulations]);

  const filteredChapters = useMemo(() => {
    return allChapters
      .map((chapter) => {
        if (sectionGroup === 'Regulations' && chapter.group !== 'Regulations') {
          return null;
        }
        if (sectionGroup === 'Schedules' && chapter.group !== 'Schedules') {
          return null;
        }

        const matchingProvisions = chapter.provisions.filter((reg) => {
          if (sectionGroup === 'Bookmarked' && !bookmarkedSections.has(reg.section_number)) {
            return false;
          }
          if (!isSearching) return true;
          return matchesRegulation(reg, searchTerms, wholeWord);
        });

        if (matchingProvisions.length === 0) return null;

        return {
          ...chapter,
          provisions: matchingProvisions,
        };
      })
      .filter((ch): ch is NonNullable<typeof ch> => ch !== null);
  }, [allChapters, sectionGroup, bookmarkedSections, isSearching, searchTerms, wholeWord]);

  const visibleProvisionCount = useMemo(
    () => filteredChapters.reduce((acc, ch) => acc + ch.provisions.length, 0),
    [filteredChapters]
  );

  const matchLayout = useMemo(() => {
    const chapterMeta = new Map<
      string,
      {
        codeOffset: number;
        titleOffset: number;
        totalMatches: number;
      }
    >();
    const provisionMeta = new Map<
      number,
      {
        sectionOffset: number;
        bodyOffset: number;
        totalMatches: number;
      }
    >();

    if (!highlightRegex) {
      return { totalMatches: 0, chapterMeta, provisionMeta };
    }

    let runningOffset = 0;

    for (const chapter of filteredChapters) {
      const isExpanded = isSearching || !collapsedChapterIds.has(chapter.id);
      const titleOffset = runningOffset;
      const titleCount = countTextMatches(chapter.title, highlightRegex);
      runningOffset += titleCount;

      const codeOffset = runningOffset;
      const codeCount = countTextMatches(chapter.code, highlightRegex);
      runningOffset += codeCount;

      let chapterMatches = codeCount + titleCount;

      if (isExpanded) {
        for (const reg of chapter.provisions) {
          const showSubHeader = chapter.provisions.length > 1;
          const sectionOffset = runningOffset;
          const sectionCount = showSubHeader
            ? countTextMatches(reg.section_number, highlightRegex)
            : 0;
          runningOffset += sectionCount;

          const bodyOffset = runningOffset;
          const bodyCount = countTextMatches(reg.rule_text, highlightRegex);
          runningOffset += bodyCount;

          const provCount = sectionCount + bodyCount;
          chapterMatches += provCount;
          provisionMeta.set(reg.id, {
            sectionOffset,
            bodyOffset,
            totalMatches: provCount,
          });
        }
      }

      chapterMeta.set(chapter.id, {
        codeOffset,
        titleOffset,
        totalMatches: chapterMatches,
      });
    }

    return {
      totalMatches: runningOffset,
      chapterMeta,
      provisionMeta,
    };
  }, [filteredChapters, highlightRegex, isSearching, collapsedChapterIds]);

  useEffect(() => {
    setActiveMatchIndex(0);
  }, [search, wholeWord, sectionGroup]);

  const scrollToMatch = useCallback((index: number) => {
    const container = readingContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`[data-gazette-match="${index}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const handleStepMatch = useCallback(
    (delta: 1 | -1) => {
      if (matchLayout.totalMatches === 0) return;
      setActiveMatchIndex((prev) => {
        const next = (prev + delta + matchLayout.totalMatches) % matchLayout.totalMatches;
        window.requestAnimationFrame(() => scrollToMatch(next));
        return next;
      });
    },
    [matchLayout.totalMatches, scrollToMatch]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(window.scrollY > 480);

      if (filteredChapters.length === 0) return;
      const offsetTop = 140;
      let currentId = filteredChapters[0].id;
      for (const ch of filteredChapters) {
        const el = document.getElementById(ch.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= offsetTop) {
          currentId = ch.id;
        } else {
          break;
        }
      }
      setActiveChapterId(currentId);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [filteredChapters]);

  const triggerSpotlight = useCallback((elementId: string) => {
    if (spotlightTimerRef.current) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    setSpotlightId(elementId);
    spotlightTimerRef.current = window.setTimeout(() => {
      setSpotlightId(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (spotlightTimerRef.current) window.clearTimeout(spotlightTimerRef.current);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const jumpToTarget = useCallback(
    (chapterId: string, specificProvisionId?: string) => {
      setCollapsedChapterIds((prev) => {
        if (!prev.has(chapterId)) return prev;
        const next = new Set(prev);
        next.delete(chapterId);
        return next;
      });

      const scrollNow = () => {
        const targetId = specificProvisionId || chapterId;
        const el =
          document.getElementById(targetId) || document.getElementById(chapterId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          triggerSpotlight(el.id);
          setActiveChapterId(chapterId);
        }
      };

      const isCurrentlyVisible = filteredChapters.some((ch) => ch.id === chapterId);
      if (!isCurrentlyVisible) {
        setSectionGroup('All');
        setSearch('');
        window.setTimeout(scrollNow, 60);
      } else {
        window.requestAnimationFrame(scrollNow);
      }
    },
    [filteredChapters, triggerSpotlight]
  );

  useEffect(() => {
    if (!initialFocusSection || loading || regulations.length === 0) return;

    const normalized = initialFocusSection.trim().toLowerCase();
    const matchedReg =
      regulations.find((r) => r.section_number.toLowerCase() === normalized) ||
      regulations.find((r) => r.section_number.toLowerCase().startsWith(normalized)) ||
      regulations.find((r) => normalized.includes(r.section_number.toLowerCase()));

    const chapterId = getChapterIdForSection(matchedReg?.section_number || initialFocusSection);
    const provisionId = matchedReg ? getProvisionElementId(matchedReg.section_number) : undefined;

    setSectionGroup('All');
    setSearch('');
    setCollapsedChapterIds((prev) => {
      const next = new Set(prev);
      next.delete(chapterId);
      return next;
    });

    const timer = window.setTimeout(() => {
      const el =
        (provisionId ? document.getElementById(provisionId) : null) ||
        document.getElementById(chapterId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        triggerSpotlight(el.id);
        setActiveChapterId(chapterId);
      }
      onClearInitialFocus?.();
    }, 80);

    return () => window.clearTimeout(timer);
  }, [initialFocusSection, loading, regulations, triggerSpotlight, onClearInitialFocus]);

  const toggleChapter = (chapterId: string) => {
    if (isSearching) return;
    setCollapsedChapterIds((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) {
        next.delete(chapterId);
      } else {
        next.add(chapterId);
      }
      return next;
    });
  };

  const allCollapsed =
    !isSearching &&
    filteredChapters.length > 0 &&
    filteredChapters.every((ch) => collapsedChapterIds.has(ch.id));

  const handleToggleExpandAll = () => {
    if (allCollapsed) {
      setCollapsedChapterIds(new Set());
    } else {
      setCollapsedChapterIds(new Set(filteredChapters.map((ch) => ch.id)));
    }
  };

  const toggleBookmark = (sectionNumber: string) => {
    setBookmarkedSections((prev) => {
      const next = new Set(prev);
      const added = !next.has(sectionNumber);
      if (added) {
        next.add(sectionNumber);
      } else {
        next.delete(sectionNumber);
      }
      const nextArr = Array.from(next);
      try {
        localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(nextArr));
      } catch {
        // ignore storage errors
      }
      onBookmarksChange?.(nextArr);
      onNotify?.(added ? `Bookmarked ${sectionNumber}` : `Removed bookmark for ${sectionNumber}`);
      return next;
    });
  };

  const handleCopyCitation = async (reg: RegulationRecord) => {
    const formatted = formatVerbatimCitation(reg);
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedId(reg.id);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 2000);
      onNotify?.(`Copied verbatim citation for ${reg.section_number}`);
    } catch {
      onNotify?.('Clipboard access unavailable in this browser context.');
    }
  };

  const handleChangeTextScale = (nextScale: TextScale) => {
    setTextScale(nextScale);
    try {
      localStorage.setItem(TEXT_SCALE_STORAGE_KEY, nextScale);
    } catch {
      // ignore storage errors
    }
  };

  const filterTabs: Array<{ id: SectionFilter; label: string; count?: number }> = [
    { id: 'All', label: 'All', count: regulations.length },
    {
      id: 'Regulations',
      label: 'Regulations',
      count: regulations.filter((r) => r.section_number.startsWith('Regulation ')).length,
    },
    {
      id: 'Schedules',
      label: 'Schedules',
      count: regulations.filter((r) => r.section_number.includes('Schedule')).length,
    },
    {
      id: 'Bookmarked',
      label: 'Bookmarked',
      count: bookmarkedSections.size,
    },
  ];

  const proseSizeClass =
    textScale === 'large'
      ? 'text-[1.125rem] leading-[1.82]'
      : 'type-body';

  return (
    <div className="space-y-8">
      {/* Soft Mint Studio Gazette Masthead & Search */}
      <header className="relative overflow-hidden bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl p-6 sm:p-8 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.18)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#DAE7C7]/45 to-transparent dark:from-emerald-900/25"
        />
        <div className="relative z-10 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--accent-tint)] text-[var(--accent-ink)] type-sm font-medium mb-3">
                Official Gazette · S.I. No. 79 of 2021
              </span>
              <h1 className="text-[var(--ink-primary)]">
                Cosmetics Products Labelling Regulations, 2021
              </h1>
              <p className="mt-2 type-sm tabular-nums text-[var(--ink-muted)]">
                {regulations.length} verbatim provisions across 22 Regulations and 2 Schedules
              </p>
            </div>

            {/* Reading Controls */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isSearching && filteredChapters.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleExpandAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] type-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  {allCollapsed ? (
                    <>
                      <ChevronsUpDown className="w-4 h-4" />
                      <span>Expand all</span>
                    </>
                  ) : (
                    <>
                      <ChevronsDownUp className="w-4 h-4" />
                      <span>Collapse all</span>
                    </>
                  )}
                </button>
              )}

              <div
                className="inline-flex items-center p-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)]"
                role="group"
                aria-label="Reading text size"
              >
                <button
                  type="button"
                  onClick={() => handleChangeTextScale('standard')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                    textScale === 'standard'
                      ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Standard</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeTextScale('large')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                    textScale === 'large'
                      ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Type className="w-4 h-4" />
                  <span>Large</span>
                </button>
              </div>
            </div>
          </div>

          {/* Search Input + Match Stepper + Connected Section Filter */}
          <div className="pt-5 border-t border-[var(--border-subtle)] space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && search) {
                      e.preventDefault();
                      setSearch('');
                    } else if (e.key === 'Enter' && isSearching && matchLayout.totalMatches > 0) {
                      e.preventDefault();
                      handleStepMatch(e.shiftKey ? -1 : 1);
                    }
                  }}
                  placeholder='Search keywords or exact phrases (e.g. "net content", expiry, hair dyes)...'
                  aria-label="Search NAFDAC Cosmetics Labelling Regulations"
                  className="w-full pl-11 pr-28 py-2.5 type-body rounded-full border border-[var(--border-subtle)] bg-[var(--surface-page)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
                />

                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {search && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setWholeWord((w) => !w)}
                    aria-pressed={wholeWord}
                    title="Match whole words only"
                    className={`px-3 py-1 rounded-full type-sm font-medium border transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      wholeWord
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                        : 'bg-[var(--surface-sheet)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    Exact
                  </button>
                </div>
              </div>

              {isSearching && (
                <div className="flex items-center justify-between md:justify-start gap-2.5 px-4 py-2 rounded-full bg-[var(--surface-page)] border border-[var(--border-subtle)] shrink-0">
                  <span className="type-sm tabular-nums text-[var(--ink-secondary)] whitespace-nowrap">
                    {matchLayout.totalMatches > 0 ? (
                      <>
                        <strong className="text-[var(--accent-ink)] font-semibold">
                          {activeMatchIndex + 1}
                        </strong>
                        <span className="text-[var(--ink-muted)]"> / </span>
                        {matchLayout.totalMatches}{' '}
                        {matchLayout.totalMatches === 1 ? 'match' : 'matches'}
                      </>
                    ) : (
                      '0 matches'
                    )}
                  </span>

                  <div className="flex items-center gap-1 border-l border-[var(--border-subtle)] pl-2">
                    <button
                      type="button"
                      disabled={matchLayout.totalMatches === 0}
                      onClick={() => handleStepMatch(-1)}
                      aria-label="Previous match"
                      title="Previous match (Shift+Enter)"
                      className="p-1.5 rounded-full text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={matchLayout.totalMatches === 0}
                      onClick={() => handleStepMatch(1)}
                      aria-label="Next match"
                      title="Next match (Enter)"
                      className="p-1.5 rounded-full text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 disabled:pointer-events-none transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Single-Row Pill Segmented Filter & Soft Mint Quick-Lookup Chips */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
              <div
                className="inline-flex flex-wrap sm:flex-nowrap max-w-full shrink-0 p-1 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-subtle)] self-start"
                role="group"
                aria-label="Filter regulations by section group"
              >
                {filterTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSectionGroup(tab.id)}
                    className={`px-3.5 py-1.5 type-sm font-medium rounded-full transition-colors duration-150 whitespace-nowrap shrink-0 tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                      sectionGroup === tab.id
                        ? 'bg-[var(--surface-sheet)] text-[var(--ink-primary)] font-semibold shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {tab.label}
                    {typeof tab.count === 'number' && (
                      <span className="ml-1.5 text-[var(--ink-muted)] font-normal">
                        ({tab.count})
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {isSearching ? (
                <p className="type-sm text-[var(--ink-muted)] tabular-nums min-w-0">
                  Showing <strong className="text-[var(--ink-primary)] font-semibold">{visibleProvisionCount}</strong>{' '}
                  {visibleProvisionCount === 1 ? 'provision' : 'provisions'} across{' '}
                  <strong className="text-[var(--ink-primary)] font-semibold">{filteredChapters.length}</strong>{' '}
                  {filteredChapters.length === 1 ? 'section' : 'sections'}
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 type-sm min-w-0">
                  <span className="text-[var(--ink-muted)] mr-1">Common lookups:</span>
                  {QUICK_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => {
                        setSearch(topic);
                        if (sectionGroup === 'Bookmarked') setSectionGroup('All');
                      }}
                      className="px-2.5 py-0.5 rounded-full bg-[var(--surface-page)] hover:bg-[var(--accent-tint)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/35 text-[var(--ink-secondary)] hover:text-[var(--accent-ink)] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Section Jumper (< lg) */}
      {!loading && filteredChapters.length > 0 && (
        <div className="lg:hidden flex items-center gap-2.5 min-w-0 w-full">
          <List className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <label htmlFor="mobile-gazette-jump" className="sr-only">
            Jump to Gazette section
          </label>
          <select
            id="mobile-gazette-jump"
            value={activeChapterId || filteredChapters[0]?.id || ''}
            onChange={(e) => jumpToTarget(e.target.value)}
            className="flex-1 min-w-0 w-full max-w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-sheet)] px-3.5 py-2.5 type-sm text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]"
          >
            {filteredChapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.shortCode}: {ch.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Main Two-Column Statutory Reading Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sticky Gazette Contents Rail (Desktop) */}
        <aside
          aria-label="Gazette Table of Contents"
          className="hidden lg:block lg:col-span-4 xl:col-span-3 sticky top-24"
        >
          <div className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-[0_14px_34px_-26px_rgba(8,72,45,0.16)]">
            <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)]/70 flex items-baseline justify-between gap-2">
              <h2 className="font-display-tight type-body font-bold text-[var(--ink-primary)]">
                Gazette contents
              </h2>
              <span className="type-sm tabular-nums text-[var(--ink-muted)]">
                {filteredChapters.length} {filteredChapters.length === 1 ? 'part' : 'parts'}
              </span>
            </div>

            {loading ? (
              <div className="p-4 space-y-2.5 animate-pulse">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-7 rounded-md bg-[var(--surface-subtle)]" />
                ))}
              </div>
            ) : filteredChapters.length === 0 ? (
              <p className="p-4 type-sm text-[var(--ink-muted)]">
                No sections match your current filter.
              </p>
            ) : (
              <nav className="max-h-[calc(100vh-12.5rem)] overflow-y-auto p-2 space-y-0.5">
                {filteredChapters.map((ch) => {
                  const isActive = activeChapterId === ch.id;
                  const chMatches = matchLayout.chapterMeta.get(ch.id)?.totalMatches || 0;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => jumpToTarget(ch.id)}
                      className={`relative w-full text-left pl-3.5 pr-3 py-2 rounded-lg transition-colors duration-150 flex items-baseline justify-between gap-2 type-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                        isActive
                          ? 'bg-[var(--accent-tint)] text-[var(--accent-ink)] font-semibold'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--accent-primary)] dark:bg-[var(--accent-ink)]"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <span className="block truncate">
                          <span
                            className={`tabular-nums mr-1.5 ${
                              isActive ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {ch.shortCode}
                          </span>
                          {ch.title}
                        </span>
                      </div>

                      {isSearching && chMatches > 0 ? (
                        <span className="tabular-nums text-[var(--status-warn-ink)] font-semibold shrink-0">
                          {chMatches}
                        </span>
                      ) : ch.provisions.length > 1 ? (
                        <span
                          className={`tabular-nums shrink-0 ${
                            isActive ? 'text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {ch.provisions.length}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </aside>

        {/* Verbatim Gazette Reading Canvas */}
        <div ref={readingContainerRef} className="lg:col-span-8 xl:col-span-9 space-y-5 min-w-0">
          {loading ? (
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl p-8 space-y-6 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="h-5 bg-[var(--surface-subtle)] rounded w-1/3" />
                  <div className="h-4 bg-[var(--surface-subtle)] rounded w-full" />
                  <div className="h-4 bg-[var(--surface-subtle)] rounded w-5/6" />
                </div>
              ))}
            </section>
          ) : filteredChapters.length === 0 ? (
            <section className="bg-[var(--surface-sheet)] border border-[var(--border-subtle)] rounded-xl py-16 px-6 text-center">
              <BookOpen className="w-8 h-8 text-[var(--ink-muted)] mx-auto mb-3.5" />
              <h2 className="text-[var(--ink-primary)]">
                {sectionGroup === 'Bookmarked' && bookmarkedSections.size === 0
                  ? 'No bookmarked provisions yet'
                  : 'No matching provisions found'}
              </h2>
              <p className="type-body text-[var(--ink-secondary)] mt-2 max-w-md mx-auto">
                {sectionGroup === 'Bookmarked' && bookmarkedSections.size === 0
                  ? 'Pin any regulation clause using its bookmark action to keep frequently cited provisions at hand.'
                  : 'Try another keyword, turn off Exact word matching, or switch back to All sections.'}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="px-4 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150"
                  >
                    Clear search
                  </button>
                ) : (
                  sectionGroup !== 'All' && (
                    <button
                      type="button"
                      onClick={() => setSectionGroup('All')}
                      className="px-4 py-2 rounded-lg type-sm font-semibold bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white transition-colors duration-150"
                    >
                      Show all sections
                    </button>
                  )
                )}
              </div>
            </section>
          ) : (
            filteredChapters.map((chapter) => {
              const isExpanded = isSearching || !collapsedChapterIds.has(chapter.id);
              const chMeta = matchLayout.chapterMeta.get(chapter.id);
              const isChapterSpotlighted = spotlightId === chapter.id;

              return (
                <section
                  key={chapter.id}
                  id={chapter.id}
                  className={`scroll-mt-24 bg-[var(--surface-sheet)] border rounded-2xl overflow-hidden transition-colors duration-150 shadow-[0_14px_34px_-26px_rgba(8,72,45,0.14)] ${
                    isChapterSpotlighted
                      ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20'
                      : 'border-[var(--border-subtle)]'
                  }`}
                >
                  {/* Archival Folio Chapter Header Starting Directly With H2 */}
                  <button
                    type="button"
                    onClick={() => toggleChapter(chapter.id)}
                    aria-expanded={isExpanded}
                    className={`w-full text-left px-6 sm:px-8 py-5 bg-[var(--surface-subtle)]/60 flex items-start justify-between gap-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent-primary)] ${
                      isExpanded ? 'border-b border-[var(--border-subtle)]' : ''
                    } ${isSearching ? 'cursor-default' : 'hover:bg-[var(--surface-subtle)]'}`}
                  >
                    <div className="min-w-0">
                      <h2 className="font-gazette font-medium text-[var(--ink-primary)]">
                        <HighlightedText
                          text={chapter.title}
                          regex={highlightRegex}
                          baseOffset={chMeta?.titleOffset ?? 0}
                          activeMatchIndex={activeMatchIndex}
                        />
                      </h2>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 type-sm tabular-nums">
                        <span className="font-semibold text-[var(--accent-ink)]">
                          <HighlightedText
                            text={chapter.code}
                            regex={highlightRegex}
                            baseOffset={chMeta?.codeOffset ?? 0}
                            activeMatchIndex={activeMatchIndex}
                          />
                        </span>
                        {chapter.provisions.length > 1 && (
                          <>
                            <span className="text-[var(--border-strong)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[var(--ink-muted)]">
                              {chapter.provisions.length} sub-regulations
                            </span>
                          </>
                        )}
                        {isSearching && chMeta && chMeta.totalMatches > 0 && (
                          <>
                            <span className="text-[var(--border-strong)]" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[var(--status-warn-ink)] font-semibold">
                              {chMeta.totalMatches}{' '}
                              {chMeta.totalMatches === 1 ? 'match' : 'matches'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {!isSearching && (
                      <span className="mt-0.5 p-1 rounded-md text-[var(--ink-muted)] shrink-0">
                        {isExpanded ? (
                          <ChevronUp className="w-5 h-5" />
                        ) : (
                          <ChevronDown className="w-5 h-5" />
                        )}
                      </span>
                    )}
                  </button>

                  {/* Verbatim Provisions List */}
                  {isExpanded && (
                    <div className="divide-y divide-[var(--border-subtle)]">
                      {chapter.provisions.map((reg) => {
                        const provId = getProvisionElementId(reg.section_number);
                        const isBookmarked = bookmarkedSections.has(reg.section_number);
                        const isCopied = copiedId === reg.id;
                        const isProvSpotlighted = spotlightId === provId;
                        const provMeta = matchLayout.provisionMeta.get(reg.id);
                        const crossRefs = detectCrossReferences(reg, chapter.id);
                        const showSubHeader = chapter.provisions.length > 1;

                        return (
                          <article
                            key={reg.id}
                            id={provId}
                            className={`scroll-mt-28 px-6 sm:px-8 py-6 transition-colors duration-150 ${
                              isProvSpotlighted
                                ? 'bg-[var(--accent-tint)]/60'
                                : ''
                            }`}
                          >
                            {/* Provision Toolbar Row */}
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 type-sm tabular-nums">
                                {showSubHeader ? (
                                  <span className="font-semibold text-[var(--accent-ink)]">
                                    <HighlightedText
                                      text={reg.section_number}
                                      regex={highlightRegex}
                                      baseOffset={provMeta?.sectionOffset ?? 0}
                                      activeMatchIndex={activeMatchIndex}
                                    />
                                  </span>
                                ) : (
                                  <span className="text-[var(--ink-muted)]">
                                    Verbatim statutory text
                                  </span>
                                )}
                                {isBookmarked && (
                                  <>
                                    <span
                                      className="text-[var(--border-strong)]"
                                      aria-hidden="true"
                                    >
                                      ·
                                    </span>
                                    <span className="text-[var(--accent-ink)] font-medium">
                                      Bookmarked
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => toggleBookmark(reg.section_number)}
                                  aria-pressed={isBookmarked}
                                  title={
                                    isBookmarked
                                      ? `Remove bookmark for ${reg.section_number}`
                                      : `Bookmark ${reg.section_number}`
                                  }
                                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full type-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                                    isBookmarked
                                      ? 'text-[var(--accent-ink)] bg-[var(--accent-tint)]'
                                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)]'
                                  }`}
                                >
                                  <Bookmark
                                    className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                                  />
                                  <span className="hidden sm:inline">
                                    {isBookmarked ? 'Pinned' : 'Pin'}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleCopyCitation(reg)}
                                  title={`Copy verbatim citation for ${reg.section_number}`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full type-sm font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-subtle)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                                >
                                  {isCopied ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                                      <span className="text-[var(--accent-ink)]">
                                        Copied
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span className="hidden sm:inline">Copy citation</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Exact Verbatim Gazette Text in Newsreader Serif */}
                            <p
                              className={`font-gazette ${proseSizeClass} text-[var(--ink-primary)] max-w-[65ch] whitespace-pre-line`}
                            >
                              <HighlightedText
                                text={reg.rule_text}
                                regex={highlightRegex}
                                baseOffset={provMeta?.bodyOffset ?? 0}
                                activeMatchIndex={activeMatchIndex}
                              />
                            </p>

                            {/* Statutory Cross-References */}
                            {crossRefs.length > 0 && (
                              <div className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-x-4 gap-y-1.5 type-sm">
                                <span className="text-[var(--ink-muted)]">
                                  Referenced in this provision:
                                </span>
                                {crossRefs.map((ref) => (
                                  <button
                                    key={ref.targetChapterId}
                                    type="button"
                                    onClick={() => jumpToTarget(ref.targetChapterId)}
                                    className="inline-flex items-center gap-1 font-semibold text-[var(--accent-ink)] hover:underline underline-offset-4 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] rounded-xs"
                                  >
                                    <span>{ref.label}</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
          )}

          {/* Bottom Reading Footer & Back to Top */}
          {!loading && filteredChapters.length > 0 && (
            <div className="pt-2 pb-6 flex flex-wrap items-center justify-between gap-4 type-sm text-[var(--ink-muted)]">
              <span>
                Verbatim text of the Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021).
              </span>
              {showBackToTop && (
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--surface-sheet)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  <span>Back to top</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
