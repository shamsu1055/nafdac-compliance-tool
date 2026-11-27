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
  onClearInitialFocus?: () => void;
  onNotify?: (message: string) => void;
}

type SectionFilter = 'All' | 'Regulations 1–22' | 'Schedules' | 'Bookmarked';
type TextScale = 'standard' | 'large';

const QUICK_TOPICS = [
  'Ingredients',
  'Expiry Date',
  'Batch Number',
  'Origin',
  'Small Container',
  'Claims',
  'Hair Dyes',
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
                ? 'bg-amber-400 dark:bg-amber-300 text-stone-950 rounded-[3px] px-0.5 font-semibold ring-2 ring-amber-700/60 dark:ring-amber-200/90 transition-colors'
                : 'bg-amber-200/85 dark:bg-amber-400/25 text-stone-950 dark:text-amber-100 rounded-[3px] px-0.5 font-medium transition-colors'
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

  // Group all verbatim records into chapters
  const allChapters = useMemo(() => groupRegulationsIntoChapters(regulations), [regulations]);

  // Filter chapters & provisions according to active group, bookmarks, and search query
  const filteredChapters = useMemo(() => {
    return allChapters
      .map((chapter) => {
        if (sectionGroup === 'Regulations 1–22' && chapter.group !== 'Regulations') {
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

  // Purely precompute exact highlight match offsets in render order (StrictMode-safe)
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
      const codeOffset = runningOffset;
      const codeCount = countTextMatches(chapter.code, highlightRegex);
      runningOffset += codeCount;

      const titleOffset = runningOffset;
      const titleCount = countTextMatches(chapter.title, highlightRegex);
      runningOffset += titleCount;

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

  // Reset active match index whenever query or total matches change
  useEffect(() => {
    setActiveMatchIndex(0);
  }, [search, wholeWord, sectionGroup]);

  // Scroll the active highlighted match smoothly into view when stepping through matches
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

  // Keyboard shortcut: "/" focuses search input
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

  // Scroll spy for sticky Table of Contents + Back-to-Top visibility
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

  // Trigger a temporary visual spotlight on a jumped-to chapter or provision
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
      // Ensure the chapter is visible and expanded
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

      // If chapter is currently filtered out, reset filter so the jump always succeeds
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

  // Handle deep-linking from RegulationModal ("Read in Gazette")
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
    if (isSearching) return; // keep matched chapters expanded while actively searching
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
      try {
        localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // ignore storage errors
      }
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
    { id: 'All', label: 'All Sections', count: regulations.length },
    {
      id: 'Regulations 1–22',
      label: 'Regulations 1–22',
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
      ? 'text-[17.5px] leading-[1.82]'
      : 'text-[15.5px] leading-[1.78]';

  return (
    <div className="space-y-7">
      {/* Masthead & Search Studio */}
      <header className="pb-6 border-b border-stone-300/80 dark:border-stone-800 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-mono text-[#0B4533] dark:text-emerald-400 font-medium tabular-nums">
              Official Gazette · S.I. No. 79 of 2021 · {regulations.length} Verbatim Provisions · 22 Regulations &amp; 2 Schedules
            </p>
            <h1 className="mt-1.5 text-3xl sm:text-[34px] font-semibold tracking-tight text-stone-950 dark:text-stone-50">
              Cosmetics Products Labelling Regulations, 2021
            </h1>
          </div>

          {/* Reading Controls: Expand/Collapse & Text Scale */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isSearching && filteredChapters.length > 0 && (
              <button
                type="button"
                onClick={handleToggleExpandAll}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] text-[13px] font-medium text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-white hover:border-stone-400 dark:hover:border-stone-600 transition-colors whitespace-nowrap shrink-0"
              >
                {allCollapsed ? (
                  <>
                    <ChevronsUpDown className="w-3.5 h-3.5" />
                    <span>Expand All</span>
                  </>
                ) : (
                  <>
                    <ChevronsDownUp className="w-3.5 h-3.5" />
                    <span>Collapse All</span>
                  </>
                )}
              </button>
            )}

            <div
              className="inline-flex items-center p-1 rounded-xl bg-stone-200/70 dark:bg-stone-800/80 border border-stone-300/70 dark:border-stone-700/80"
              role="group"
              aria-label="Reading text size"
            >
              <button
                type="button"
                onClick={() => handleChangeTextScale('standard')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  textScale === 'standard'
                    ? 'bg-white dark:bg-[#1B1A18] text-stone-950 dark:text-stone-50 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>Standard</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeTextScale('large')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12.5px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  textScale === 'large'
                    ? 'bg-white dark:bg-[#1B1A18] text-stone-950 dark:text-stone-50 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                }`}
              >
                <Type className="w-4 h-4" />
                <span>Large</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search Input + Match Navigator + Section Filter Bar */}
        <div className="space-y-3.5">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                className="w-full pl-10 pr-28 py-2.5 text-[14.5px] rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] text-stone-950 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
              />

              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {search ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="p-1.5 rounded-lg text-stone-400 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[11px] font-mono text-stone-400 dark:text-stone-500 border border-stone-200 dark:border-stone-700 rounded">
                    /
                  </kbd>
                )}

                <button
                  type="button"
                  onClick={() => setWholeWord((w) => !w)}
                  aria-pressed={wholeWord}
                  title="Match whole words only"
                  className={`px-2 py-1 rounded-lg text-[12px] font-mono font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    wholeWord
                      ? 'bg-[#0B4533] text-[#FBF9F5] border-[#0B4533] dark:bg-emerald-500 dark:text-stone-950 dark:border-emerald-500'
                      : 'bg-stone-50 dark:bg-[#141311] text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:text-stone-950 dark:hover:text-stone-100'
                  }`}
                >
                  Exact
                </button>
              </div>
            </div>

            {/* Active Match Stepper when searching */}
            {isSearching && (
              <div className="flex items-center justify-between md:justify-start gap-2.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1B1A18] border border-stone-300 dark:border-stone-700 shrink-0">
                <span className="text-[13.5px] font-mono tabular-nums text-stone-700 dark:text-stone-200 whitespace-nowrap">
                  {matchLayout.totalMatches > 0 ? (
                    <>
                      <strong className="text-[#0B4533] dark:text-emerald-400">
                        {activeMatchIndex + 1}
                      </strong>
                      <span className="text-stone-400 dark:text-stone-500"> / </span>
                      {matchLayout.totalMatches}{' '}
                      {matchLayout.totalMatches === 1 ? 'match' : 'matches'}
                    </>
                  ) : (
                    '0 matches'
                  )}
                </span>

                <div className="flex items-center gap-1 border-l border-stone-200 dark:border-stone-700 pl-2">
                  <button
                    type="button"
                    disabled={matchLayout.totalMatches === 0}
                    onClick={() => handleStepMatch(-1)}
                    aria-label="Previous match"
                    title="Previous match (Shift+Enter)"
                    className="p-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={matchLayout.totalMatches === 0}
                    onClick={() => handleStepMatch(1)}
                    aria-label="Next match"
                    title="Next match (Enter)"
                    className="p-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Section Filter Tabs & Quick-Search Topic Triggers */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              className="inline-flex flex-wrap p-1 rounded-xl bg-stone-200/70 dark:bg-stone-800/80 border border-stone-300/70 dark:border-stone-700/80 self-start"
              role="group"
              aria-label="Filter regulations by section group"
            >
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSectionGroup(tab.id)}
                  className={`px-3.5 py-1.5 text-[13.5px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    sectionGroup === tab.id
                      ? 'bg-white dark:bg-[#1B1A18] text-stone-950 dark:text-stone-50 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-950 dark:hover:text-stone-100'
                  }`}
                >
                  {tab.label}
                  {typeof tab.count === 'number' && (
                    <span className="ml-1.5 text-[12px] font-mono text-stone-400 dark:text-stone-500">
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Quiet status summary or Quick Search Topics */}
            {isSearching ? (
              <p className="text-[13.5px] text-stone-600 dark:text-stone-400 tabular-nums">
                Showing <strong className="text-stone-900 dark:text-stone-100">{visibleProvisionCount}</strong>{' '}
                {visibleProvisionCount === 1 ? 'provision' : 'provisions'} across{' '}
                <strong className="text-stone-900 dark:text-stone-100">{filteredChapters.length}</strong>{' '}
                {filteredChapters.length === 1 ? 'section' : 'sections'}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="text-stone-500 dark:text-stone-400 mr-1">Quick lookup:</span>
                {QUICK_TOPICS.map((topic) => (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => {
                      setSearch(topic);
                      if (sectionGroup === 'Bookmarked') setSectionGroup('All');
                    }}
                    className="px-2.5 py-1 rounded-lg border border-stone-300/80 dark:border-stone-700/80 bg-[#FBF9F5] dark:bg-[#1B1A18] text-stone-700 dark:text-stone-300 hover:border-[#0B4533] dark:hover:border-emerald-400 hover:text-[#0B4533] dark:hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0"
                  >
                    {topic}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Section Jumper (< lg) */}
      {!loading && filteredChapters.length > 0 && (
        <div className="lg:hidden flex items-center gap-2.5">
          <List className="w-4 h-4 text-stone-500 shrink-0" />
          <label htmlFor="mobile-gazette-jump" className="sr-only">
            Jump to Gazette section
          </label>
          <select
            id="mobile-gazette-jump"
            value={activeChapterId || filteredChapters[0]?.id || ''}
            onChange={(e) => jumpToTarget(e.target.value)}
            className="flex-1 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] px-3.5 py-2.5 text-[14px] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#0B4533] dark:focus:ring-emerald-400"
          >
            {filteredChapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.shortCode} — {ch.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Main Two-Column Archival Reading Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sticky Gazette Contents Rail (Desktop) */}
        <aside
          aria-label="Gazette Table of Contents"
          className="hidden lg:block lg:col-span-4 xl:col-span-3 sticky top-24"
        >
          <div className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-stone-200/90 dark:border-stone-800 bg-[#FBF9F5] dark:bg-[#161513] flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-stone-900 dark:text-stone-100">
                Gazette Contents
              </h2>
              <span className="text-[12px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                {filteredChapters.length} {filteredChapters.length === 1 ? 'part' : 'parts'}
              </span>
            </div>

            {loading ? (
              <div className="p-4 space-y-2.5 animate-pulse">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="h-7 rounded-lg bg-stone-100 dark:bg-stone-800" />
                ))}
              </div>
            ) : filteredChapters.length === 0 ? (
              <p className="p-4 text-[13.5px] text-stone-500 dark:text-stone-400">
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
                      className={`w-full text-left px-3 py-2 rounded-xl transition-colors flex items-baseline justify-between gap-2 ${
                        isActive
                          ? 'bg-[#0B4533]/10 dark:bg-emerald-500/15 text-[#0B4533] dark:text-emerald-300 font-semibold'
                          : 'text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800/70'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-[12px] block opacity-85">
                          {ch.shortCode}
                        </span>
                        <span className="block text-[13.5px] leading-snug truncate">
                          {ch.title}
                        </span>
                      </div>

                      {isSearching && chMatches > 0 ? (
                        <span className="font-mono text-[12px] tabular-nums text-amber-800 dark:text-amber-300 font-semibold shrink-0">
                          {chMatches}
                        </span>
                      ) : ch.provisions.length > 1 ? (
                        <span className="font-mono text-[11.5px] tabular-nums text-stone-400 dark:text-stone-500 shrink-0">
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
            <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl p-8 space-y-6 animate-pulse">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="h-5 bg-stone-200 dark:bg-stone-800 rounded w-1/3" />
                  <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-full" />
                  <div className="h-4 bg-stone-200 dark:bg-stone-800 rounded w-5/6" />
                </div>
              ))}
            </section>
          ) : filteredChapters.length === 0 ? (
            <section className="bg-white dark:bg-[#1B1A18] border border-stone-200/90 dark:border-stone-800 rounded-2xl py-16 px-6 text-center">
              <BookOpen className="w-9 h-9 text-stone-400 mx-auto mb-3.5" />
              <p className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                {sectionGroup === 'Bookmarked' && bookmarkedSections.size === 0
                  ? 'No bookmarked provisions yet'
                  : 'No matching provisions found'}
              </p>
              <p className="text-[14.5px] text-stone-600 dark:text-stone-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                {sectionGroup === 'Bookmarked' && bookmarkedSections.size === 0
                  ? 'Use the bookmark icon on any regulation clause to pin frequently referenced sections for rapid vetting.'
                  : 'Try another keyword, turn off Exact word matching, or switch back to All Sections.'}
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="px-4 py-2 rounded-xl text-[13.5px] font-semibold bg-[#0B4533] hover:bg-[#0E5840] text-[#FBF9F5] transition-colors"
                  >
                    Clear Search
                  </button>
                )}
                {sectionGroup !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSectionGroup('All')}
                    className="px-4 py-2 rounded-xl text-[13.5px] font-medium border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
                  >
                    View All Sections
                  </button>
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
                  className={`scroll-mt-24 bg-white dark:bg-[#1B1A18] border rounded-2xl overflow-hidden transition-colors ${
                    isChapterSpotlighted
                      ? 'border-[#0B4533] dark:border-emerald-400 ring-2 ring-[#0B4533]/20 dark:ring-emerald-400/25'
                      : 'border-stone-200/90 dark:border-stone-800'
                  }`}
                >
                  {/* Chapter Header */}
                  <button
                    type="button"
                    onClick={() => toggleChapter(chapter.id)}
                    aria-expanded={isExpanded}
                    className={`w-full text-left px-6 sm:px-8 py-5 bg-[#FBF9F5] dark:bg-[#161513] flex items-start justify-between gap-4 transition-colors ${
                      isExpanded ? 'border-b border-stone-200/90 dark:border-stone-800' : ''
                    } ${isSearching ? 'cursor-default' : 'hover:bg-stone-100/80 dark:hover:bg-[#1E1D1A]'}`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] font-mono">
                        <span className="font-semibold text-[#0B4533] dark:text-emerald-400">
                          <HighlightedText
                            text={chapter.code}
                            regex={highlightRegex}
                            baseOffset={chMeta?.codeOffset ?? 0}
                            activeMatchIndex={activeMatchIndex}
                          />
                        </span>
                        {chapter.provisions.length > 1 && (
                          <>
                            <span className="text-stone-300 dark:text-stone-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-stone-500 dark:text-stone-400 tabular-nums">
                              {chapter.provisions.length} sub-regulations
                            </span>
                          </>
                        )}
                        {isSearching && chMeta && chMeta.totalMatches > 0 && (
                          <>
                            <span className="text-stone-300 dark:text-stone-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-amber-800 dark:text-amber-300 font-semibold tabular-nums">
                              {chMeta.totalMatches}{' '}
                              {chMeta.totalMatches === 1 ? 'match' : 'matches'}
                            </span>
                          </>
                        )}
                      </div>

                      <h2 className="text-xl font-semibold text-stone-950 dark:text-stone-50 tracking-tight leading-snug">
                        <HighlightedText
                          text={chapter.title}
                          regex={highlightRegex}
                          baseOffset={chMeta?.titleOffset ?? 0}
                          activeMatchIndex={activeMatchIndex}
                        />
                      </h2>
                    </div>

                    {!isSearching && (
                      <span className="mt-1 p-1 rounded-lg text-stone-400 dark:text-stone-500 shrink-0">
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
                    <div className="divide-y divide-stone-200/80 dark:divide-stone-800/90">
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
                            className={`scroll-mt-28 px-6 sm:px-8 py-6 transition-colors ${
                              isProvSpotlighted
                                ? 'bg-amber-50/70 dark:bg-emerald-950/25'
                                : ''
                            }`}
                          >
                            {/* Provision Toolbar Row */}
                            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] font-mono">
                                {showSubHeader ? (
                                  <span className="font-semibold text-[#0B4533] dark:text-emerald-400">
                                    <HighlightedText
                                      text={reg.section_number}
                                      regex={highlightRegex}
                                      baseOffset={provMeta?.sectionOffset ?? 0}
                                      activeMatchIndex={activeMatchIndex}
                                    />
                                  </span>
                                ) : (
                                  <span className="text-stone-500 dark:text-stone-400">
                                    Verbatim statutory text
                                  </span>
                                )}
                                {isBookmarked && (
                                  <>
                                    <span
                                      className="text-stone-300 dark:text-stone-700"
                                      aria-hidden="true"
                                    >
                                      ·
                                    </span>
                                    <span className="text-[#0B4533] dark:text-emerald-400 font-medium">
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
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                    isBookmarked
                                      ? 'text-[#0B4533] dark:text-emerald-300 bg-[#0B4533]/10 dark:bg-emerald-500/15'
                                      : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800'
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
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
                                >
                                  {isCopied ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-[#0B4533] dark:text-emerald-400" />
                                      <span className="text-[#0B4533] dark:text-emerald-400">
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

                            {/* Exact Verbatim Gazette Text */}
                            <p
                              className={`${proseSizeClass} text-stone-800 dark:text-stone-200 max-w-[70ch] whitespace-pre-line`}
                            >
                              <HighlightedText
                                text={reg.rule_text}
                                regex={highlightRegex}
                                baseOffset={provMeta?.bodyOffset ?? 0}
                                activeMatchIndex={activeMatchIndex}
                              />
                            </p>

                            {/* Statutory Cross-References detected in text */}
                            {crossRefs.length > 0 && (
                              <div className="mt-4 pt-3.5 border-t border-stone-100 dark:border-stone-800/70 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
                                <span className="text-stone-500 dark:text-stone-400">
                                  Referenced in this provision:
                                </span>
                                {crossRefs.map((ref) => (
                                  <button
                                    key={ref.targetChapterId}
                                    type="button"
                                    onClick={() => jumpToTarget(ref.targetChapterId)}
                                    className="inline-flex items-center gap-1 font-medium text-[#0B4533] dark:text-emerald-400 hover:underline underline-offset-2 whitespace-nowrap shrink-0"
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
            <div className="pt-2 pb-6 flex flex-wrap items-center justify-between gap-4 text-[13px] text-stone-500 dark:text-stone-400">
              <span>
                Verbatim text of the Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021).
              </span>
              {showBackToTop && (
                <button
                  type="button"
                  onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1B1A18] text-stone-700 dark:text-stone-300 hover:text-stone-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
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
