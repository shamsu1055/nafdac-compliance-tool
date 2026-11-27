import type { RegulationRecord } from '../../shared/types.ts';

export type GazetteGroup = 'Preamble' | 'Regulations' | 'Schedules' | 'Enactment';

export interface GazetteChapter {
  id: string;
  code: string;
  shortCode: string;
  title: string;
  group: GazetteGroup;
  provisions: RegulationRecord[];
}

export interface CrossReference {
  label: string;
  targetChapterId: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses a search string into deduplicated terms.
 * Supports quoted exact phrases (e.g. `"net content"`) as well as individual keywords.
 */
export function parseSearchTerms(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const terms: string[] = [];
  const tokenRegex = /"([^"]+)"|(\S+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(trimmed)) !== null) {
    const token = (match[1] ?? match[2] ?? '').trim();
    if (token.length > 0) {
      terms.push(token);
    }
  }

  // Deduplicate case-insensitively and sort longest-first so longer phrases match before substrings
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const term of terms) {
    const key = term.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(term);
    }
  }

  return unique.sort((a, b) => b.length - a.length);
}

/**
 * Builds a single global case-insensitive RegExp for highlighting and counting matches.
 */
export function buildHighlightRegex(terms: string[], wholeWord: boolean): RegExp | null {
  if (terms.length === 0) return null;

  const patterns = terms.map((term) => {
    const escaped = escapeRegExp(term);
    if (!wholeWord) return escaped;
    const prefix = /^\w/.test(term) ? '\\b' : '';
    const suffix = /\w$/.test(term) ? '\\b' : '';
    return `${prefix}${escaped}${suffix}`;
  });

  return new RegExp(`(${patterns.join('|')})`, 'gi');
}

/**
 * Builds a single-term matcher to verify AND semantics across multi-term queries.
 */
function buildSingleTermRegex(term: string, wholeWord: boolean): RegExp {
  const escaped = escapeRegExp(term);
  if (!wholeWord) {
    return new RegExp(escaped, 'i');
  }
  const prefix = /^\w/.test(term) ? '\\b' : '';
  const suffix = /\w$/.test(term) ? '\\b' : '';
  return new RegExp(`${prefix}${escaped}${suffix}`, 'i');
}

/**
 * Checks whether a regulation provision matches every search term across its
 * section number, topic, verbatim rule text, or statutory keyword index.
 */
export function matchesRegulation(
  reg: RegulationRecord,
  terms: string[],
  wholeWord: boolean
): boolean {
  if (terms.length === 0) return true;
  const searchable = `${reg.section_number}\n${reg.topic}\n${reg.rule_text}\n${reg.keywords}`;
  return terms.every((term) => buildSingleTermRegex(term, wholeWord).test(searchable));
}

/**
 * Counts non-overlapping regex matches inside a string safely.
 */
export function countTextMatches(text: string, regex: RegExp | null): number {
  if (!regex || !text) return 0;
  const cloned = new RegExp(regex.source, regex.flags);
  let count = 0;
  while (cloned.exec(text) !== null) {
    count += 1;
    if (cloned.lastIndex === 0) break;
  }
  return count;
}

export interface TextSegment {
  text: string;
  isMatch: boolean;
  localMatchIndex: number;
}

/**
 * Splits text into plain and matched segments without mutating original verbatim text.
 */
export function segmentHighlightedText(text: string, regex: RegExp | null): TextSegment[] {
  if (!regex || !text) {
    return [{ text, isMatch: false, localMatchIndex: -1 }];
  }

  const cloned = new RegExp(regex.source, regex.flags);
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let localMatchIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = cloned.exec(text)) !== null) {
    const matchedText = match[0];
    if (!matchedText) {
      cloned.lastIndex += 1;
      continue;
    }
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        isMatch: false,
        localMatchIndex: -1,
      });
    }
    segments.push({
      text: matchedText,
      isMatch: true,
      localMatchIndex,
    });
    localMatchIndex += 1;
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      isMatch: false,
      localMatchIndex: -1,
    });
  }

  return segments.length > 0 ? segments : [{ text, isMatch: false, localMatchIndex: -1 }];
}

/**
 * Maps any section string (e.g. "Regulation 3(6)", "First Schedule") to its canonical chapter ID.
 */
export function getChapterIdForSection(sectionNumber: string): string {
  const regMatch = sectionNumber.match(/^Regulation\s+(\d+)/i);
  if (regMatch) {
    return `chapter-reg-${regMatch[1]}`;
  }
  if (/first\s+schedule/i.test(sectionNumber)) return 'chapter-first-schedule';
  if (/second\s+schedule/i.test(sectionNumber)) return 'chapter-second-schedule';
  if (/preamble/i.test(sectionNumber)) return 'chapter-preamble';
  if (/enactment/i.test(sectionNumber)) return 'chapter-enactment';
  return `chapter-${sectionNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

export function getProvisionElementId(sectionNumber: string): string {
  return `provision-${sectionNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/**
 * Groups flat verbatim RegulationRecords into logical parent chapters while preserving
 * exact statutory order and every individual sub-regulation verbatim.
 */
export function groupRegulationsIntoChapters(regulations: RegulationRecord[]): GazetteChapter[] {
  const chapters: GazetteChapter[] = [];
  const chapterById = new Map<string, GazetteChapter>();

  for (const reg of regulations) {
    const chapterId = getChapterIdForSection(reg.section_number);
    const existing = chapterById.get(chapterId);

    if (existing) {
      existing.provisions.push(reg);
      continue;
    }

    const regMatch = reg.section_number.match(/^Regulation\s+(\d+)/i);
    let code = reg.section_number;
    let shortCode = reg.section_number;
    let group: GazetteGroup = 'Regulations';

    if (regMatch) {
      code = `Regulation ${regMatch[1]}`;
      shortCode = `Reg. ${regMatch[1]}`;
      group = 'Regulations';
    } else if (/first\s+schedule/i.test(reg.section_number)) {
      code = 'First Schedule';
      shortCode = '1st Sched.';
      group = 'Schedules';
    } else if (/second\s+schedule/i.test(reg.section_number)) {
      code = 'Second Schedule';
      shortCode = '2nd Sched.';
      group = 'Schedules';
    } else if (/preamble/i.test(reg.section_number)) {
      code = 'Preamble & Arrangement';
      shortCode = 'Preamble';
      group = 'Preamble';
    } else if (/enactment/i.test(reg.section_number)) {
      code = 'Enactment & Signatory';
      shortCode = 'Enactment';
      group = 'Enactment';
    }

    const chapter: GazetteChapter = {
      id: chapterId,
      code,
      shortCode,
      title: reg.topic,
      group,
      provisions: [reg],
    };

    chapterById.set(chapterId, chapter);
    chapters.push(chapter);
  }

  return chapters;
}

/**
 * Detects explicit statutory cross-references inside a provision's verbatim text
 * so officers can jump directly to referenced schedules or regulations.
 */
export function detectCrossReferences(
  reg: RegulationRecord,
  currentChapterId: string
): CrossReference[] {
  const refs: CrossReference[] = [];
  const seen = new Set<string>();
  const text = reg.rule_text;

  if (/\bFirst\s+Schedule\b/i.test(text) && currentChapterId !== 'chapter-first-schedule') {
    seen.add('chapter-first-schedule');
    refs.push({ label: 'First Schedule', targetChapterId: 'chapter-first-schedule' });
  }

  if (/\bSecond\s+Schedule\b/i.test(text) && currentChapterId !== 'chapter-second-schedule') {
    seen.add('chapter-second-schedule');
    refs.push({ label: 'Second Schedule', targetChapterId: 'chapter-second-schedule' });
  }

  const regRefRegex = /\bRegulation\s+(\d{1,2})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regRefRegex.exec(text)) !== null) {
    const num = Number(match[1]);
    if (num >= 1 && num <= 22) {
      const targetId = `chapter-reg-${num}`;
      if (targetId !== currentChapterId && !seen.has(targetId)) {
        seen.add(targetId);
        refs.push({ label: `Regulation ${num}`, targetChapterId: targetId });
      }
    }
  }

  return refs;
}

/**
 * Formats a clean legal citation with exact verbatim wording for clipboard copy.
 */
export function formatVerbatimCitation(reg: RegulationRecord): string {
  return [
    `Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021)`,
    `${reg.section_number} — ${reg.topic}`,
    '',
    reg.rule_text,
  ].join('\n');
}
