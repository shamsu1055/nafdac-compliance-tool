import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface VerbatimRegulationEntry {
  section_number: string;
  topic: string;
  product_type: string;
  rule_text: string;
  keywords: string;
}

const REGULATIONS_FILE_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/cosmeticsLabelling2021_e7e1455e.txt'
);

const KEYWORD_HINTS: Record<string, string> = {
  'Regulation 1': 'scope, application, cosmetic products, manufactured, imported, exported, advertised, sold, distributed, nigeria',
  'Regulation 2(1)': 'prohibition, registered, registration, cosmetic products',
  'Regulation 2(2)': 'prohibition, affixed, label, first schedule, inner container, outer container',
  'Regulation 3(1)': 'informative, accurate, prominent, legible, distinct, spelling, typo',
  'Regulation 3(2)': 'font size, style type, legible, clarity, contrasting background, obscuring, designs, vignettes, crowding',
  'Regulation 3(3)': 'letters, name, net content, size, predominant character',
  'Regulation 3(4)': 'false, misleading, deceptive, erroneous impression, character, quality, quantity, origin, geographical',
  'Regulation 3(5)': 'label space, graphics, prominent placing, insufficient space',
  'Regulation 3(6)': 'brand name, statement of identity, lot, batch number, net content, expiry date, manufacturer, location address, country of origin, registration number, storage conditions',
  'Regulation 3(7)': 'wrapper, readily legible, outer wrapper, obscured',
  'Regulation 3(8)': 'wrapper, affixed, not removable, container',
  'Regulation 3(9)': 'pictorial, refers to any other product, falsely suggests, connected',
  'Regulation 3(10)': 'panel, customary conditions of purchase, displayed',
  'Regulation 3(11)': 'claims, substantiated, substantiation, efficacy, therapeutic, medicinal',
  'Regulation 3(12)': 'english language, languages, translation, foreign language',
  'Regulation 4(1)': 'product identity, outer and inner labels, name of the cosmetic product, accurate nature',
  'Regulation 4(2)': 'common name, statement of identity, brand name',
  'Regulation 4(3)': 'descriptive name, statement of identity',
  'Regulation 4(4)': 'coined, fanciful name, misleading, descriptive term',
  'Regulation 5(1)': 'complete list of ingredients, decreasing order of predominance, fragrance, colour, flavour, internationally identified name, code',
  'Regulation 5(2)': 'no outer packaging, inner label, list of ingredients',
  'Regulation 5(3)': 'concentrations, less than 1%, order',
  'Regulation 5(4)': 'decorative cosmetic, colour shades, colouring agents, may contain',
  'Regulation 5(5)': 'more than one component, components, list of ingredients',
  'Regulation 5(6)': 'declaration of ingredients, prominent, readable, understood',
  'Regulation 5(7)': 'grade designation, misleading, deceptive',
  'Regulation 5(8)': 'pharmaceutically active ingredient, active drug ingredients, drug labelling',
  'Regulation 5(9)': 'hypersensitivity, allergen, allergy, declared',
  'Regulation 5(10)': 'multi-packs, leaflet, tag, tape, card, transparent package',
  'Regulation 5(11)': 'impurities, subsidiary technical materials, solvents, carriers, perfumes',
  'Regulation 6(1)': 'net content, average net content, metric system, inner and outer label',
  'Regulation 6(2)': 'only inner label, outer label, net content',
  'Regulation 6(3)': 'liquid cosmetic, volume, solid cosmetic, weight, count, semi-solid, viscous',
  'Regulation 6(4)': 'under pressure, propellant, kit, applications, moisture, good distribution practice, good manufacturing practice',
  'Regulation 7(1)': 'name, full location address, manufacturer, packer, inner and outer label, readable',
  'Regulation 7(2)': 'holder of certificate of registration, readable',
  'Regulation 7(3)': 'processing, another country, country of manufacture, country of origin',
  'Regulation 7(4)': '10cm, small container, brand name, statement of identity, batch number, net content, expiry date, manufacturer, registration number',
  'Regulation 8': 'batch number, lot number, inner and outer labels, inner packaging',
  'Regulation 9(1)': 'date marking, expiry date, manufacturing date, inner and outer labels',
  'Regulation 9(2)': 'pre-printed, batch number, date markings',
  'Regulation 10': 'storage condition, storage conditions, temperature, inner and outer labels',
  'Regulation 11(1)': 'brand name, trademark, wrong impression, nature, quality, substance',
  'Regulation 11(2)': 'trademark registration, conflict, supersede, prevail',
  'Regulation 12': 'nafdac registration number, nafdac reg. no., certificate of registration',
  'Regulation 13': 'directions for use, reconstitution, correct utilisation',
  'Regulation 14(1)': 'warnings, cautions, clear and adequate warning, danger',
  'Regulation 14(2)': 'second schedule, specific requirements, classes of cosmetic products',
  'Regulation 15(1)': 'soap, container, wrapper, labelling requirements',
  'Regulation 15(2)': 'soap, not supplied in a container, batch number, manufacturing and expiry dates',
  'Regulation 15(3)': 'soap, leaflet, warning statements, product function, ingredient listing',
  'Regulation 16(1)': 'displayed information, misleads, deceives, consumer, offence',
  'Regulation 16(2)': 'remove, add to, alter, deface, render illegible',
  'Regulation 17(1)': 'offences, penalties, conviction, imprisonment, fine, N800,000, N5,000,000',
  'Regulation 17(2)': 'body corporate, director, manager, secretary, partner, trustee',
  'Regulation 18': 'forfeiture, conviction, federal government, proceeds, property',
  'Regulation 19(1)': 'revocation, 2005',
  'Regulation 19(2)': 'revocation, sub-regulation',
  'Regulation 20': 'enforcement, agency',
  'Regulation 21': 'interpretation, address, agency, foaming detergent bath, container, cosmetic product, decorative cosmetics, ingredient, label, inner label, outer label, principal display panel, pdp, lot or batch number',
  'Regulation 22': 'citation, cosmetics product labelling regulations 2021',
  'First Schedule': 'first schedule, inner container, outer container, principal display panel, information panels, front panel',
  'Second Schedule': 'second schedule, hair dyes, para-phenylenediamines, coal tar, genital use, pressurized metal containers, aerosol, explosive symbol, caution, container may explode, 50 degrees celsius, foaming detergent bath, bubble bath',
};

export function loadVerbatimCosmeticsRegulations(): {
  sourceHash: string;
  rawText: string;
  entries: VerbatimRegulationEntry[];
} {
  const rawText = fs.readFileSync(REGULATIONS_FILE_PATH, 'utf8').replace(/\r\n/g, '\n');
  const sourceHash = crypto.createHash('sha256').update(rawText).digest('hex');

  const lines = rawText.split('\n');
  const entries: VerbatimRegulationEntry[] = [];
  const productType = 'Cosmetics';

  // Find key structural markers verbatim
  const reg1Idx = lines.findIndex((l) => l === '1. Scope of application.' && lines.indexOf(l) > 30);
  // Find the second occurrence of "1. Scope of application." (after the Arrangement of Regulations)
  let bodyStartIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === '1. Scope of application.' && i > 30) {
      bodyStartIdx = i;
      break;
    }
  }
  const firstScheduleIdx = lines.findIndex((l) => l.startsWith('FIRST SCHEDULE'));
  const secondScheduleIdx = lines.findIndex((l) => l.startsWith('SECOND SCHEDULE'));
  const madeAtIdx = lines.findIndex((l) => l.startsWith('MADE at Abuja'));

  if (bodyStartIdx === -1 || firstScheduleIdx === -1 || secondScheduleIdx === -1 || madeAtIdx === -1) {
    throw new Error('Could not locate expected structural markers in cosmeticsLabelling2021 file.');
  }

  // 1. Gazette Header, Arrangement of Regulations & Enactment Preamble (verbatim)
  const preambleText = lines.slice(0, bodyStartIdx).join('\n').trim();
  entries.push({
    section_number: 'Preamble & Enactment',
    topic: 'COSMETICS PRODUCTS LABELLING REGULATIONS, 2021 (S.I. No. 79 of 2021)',
    product_type: productType,
    rule_text: preambleText,
    keywords: 'official gazette, s.i. no. 79 of 2021, commencement, arrangement of regulations, governing council, minister of health',
  });

  // 2. Regulations 1 through 22 (verbatim)
  // Exclude trailing separator "---" just before FIRST SCHEDULE
  let regEndIdx = firstScheduleIdx;
  while (regEndIdx > bodyStartIdx && (lines[regEndIdx - 1].trim() === '' || lines[regEndIdx - 1].trim() === '---')) {
    regEndIdx--;
  }

  interface RawRegBlock {
    num: string;
    heading: string;
    bodyLines: string[];
  }

  const regBlocks: RawRegBlock[] = [];
  let currentBlock: RawRegBlock | null = null;

  for (let i = bodyStartIdx; i < regEndIdx; i++) {
    const line = lines[i];
    const headingMatch = line.match(/^(\d+)\.\s+(.+)$/);
    if (headingMatch) {
      if (currentBlock) {
        regBlocks.push(currentBlock);
      }
      currentBlock = {
        num: headingMatch[1],
        heading: headingMatch[2],
        bodyLines: [],
      };
    } else if (currentBlock) {
      currentBlock.bodyLines.push(line);
    }
  }
  if (currentBlock) {
    regBlocks.push(currentBlock);
  }

  for (const block of regBlocks) {
    const trimmedLines = [...block.bodyLines];
    while (trimmedLines.length > 0 && trimmedLines[0] === '') trimmedLines.shift();
    while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1] === '') trimmedLines.pop();

    const hasSubregulations = trimmedLines.length > 0 && /^\(1\)\s/.test(trimmedLines[0]);

    if (!hasSubregulations) {
      const sectionNumber = `Regulation ${block.num}`;
      entries.push({
        section_number: sectionNumber,
        topic: block.heading,
        product_type: productType,
        rule_text: trimmedLines.join('\n'),
        keywords: KEYWORD_HINTS[sectionNumber] || block.heading.toLowerCase(),
      });
    } else {
      let currentSubNum: string | null = null;
      let currentSubLines: string[] = [];

      const flushSub = () => {
        if (!currentSubNum) return;
        const sectionNumber = `Regulation ${block.num}(${currentSubNum})`;
        entries.push({
          section_number: sectionNumber,
          topic: block.heading,
          product_type: productType,
          rule_text: currentSubLines.join('\n').trim(),
          keywords: KEYWORD_HINTS[sectionNumber] || block.heading.toLowerCase(),
        });
      };

      for (const line of trimmedLines) {
        const subMatch = line.match(/^\((\d+)\)\s/);
        if (subMatch) {
          flushSub();
          currentSubNum = subMatch[1];
          currentSubLines = [line];
        } else {
          currentSubLines.push(line);
        }
      }
      flushSub();
    }
  }

  // 3. First Schedule (verbatim)
  let firstSchedEnd = secondScheduleIdx;
  while (
    firstSchedEnd > firstScheduleIdx &&
    (lines[firstSchedEnd - 1].trim() === '' || lines[firstSchedEnd - 1].trim() === '---')
  ) {
    firstSchedEnd--;
  }
  entries.push({
    section_number: 'First Schedule',
    topic: lines[firstScheduleIdx + 1]?.trim() || 'CONTENT OF INNER AND OUTER CONTAINER',
    product_type: productType,
    rule_text: lines.slice(firstScheduleIdx, firstSchedEnd).join('\n').trim(),
    keywords: KEYWORD_HINTS['First Schedule'],
  });

  // 4. Second Schedule (verbatim)
  let secondSchedEnd = madeAtIdx;
  while (secondSchedEnd > secondScheduleIdx && lines[secondSchedEnd - 1].trim() === '') {
    secondSchedEnd--;
  }
  entries.push({
    section_number: 'Second Schedule',
    topic: lines[secondScheduleIdx + 1]?.trim() || 'REQUIREMENT FOR SPECIFIC COSMETIC PRODUCTS',
    product_type: productType,
    rule_text: lines.slice(secondScheduleIdx, secondSchedEnd).join('\n').trim(),
    keywords: KEYWORD_HINTS['Second Schedule'],
  });

  // 5. Enactment Signature (verbatim)
  entries.push({
    section_number: 'Enactment',
    topic: 'Date of Enactment & Signatory',
    product_type: productType,
    rule_text: lines.slice(madeAtIdx).join('\n').trim(),
    keywords: 'made at abuja, 7th day of july 2021, osagie ehanire, minister of health',
  });

  // Suppress unused variable warning cleanly
  void reg1Idx;

  return { sourceHash, rawText, entries };
}
