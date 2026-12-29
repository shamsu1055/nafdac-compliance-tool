export type RestrictionLevel = 'Prohibited' | 'Controlled';

export interface RestrictedIngredientEntry {
  id: string;
  canonicalName: string;
  level: RestrictionLevel;
  category: string;
  regulationRef: string;
  summary: string;
  aliases: string[];
}

export interface RestrictedIngredientMatch {
  declaredIngredient: string;
  entry: RestrictedIngredientEntry;
}

/**
 * Curated NAFDAC Prohibited & Strictly Controlled Cosmetic Ingredients Watchlist
 * aligned with Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021)
 * and NAFDAC Cosmetic Safety Directives.
 */
export const RESTRICTED_COSMETIC_INGREDIENTS: RestrictedIngredientEntry[] = [
  {
    id: 'mercury',
    canonicalName: 'Mercury & Mercury Compounds',
    level: 'Prohibited',
    category: 'Heavy Metal / Banned Skin Bleaching Agent',
    regulationRef: 'Regulation 5(8)',
    summary:
      'Strictly prohibited in cosmetics due to nephrotoxicity and neurotoxicity (except trace ophthalmic preservatives under strict limits). Immediate rejection required.',
    aliases: [
      'mercury',
      'ammoniated mercury',
      'mercurous chloride',
      'mercuric chloride',
      'mercuric oxide',
      'mercuric iodide',
      'calomel',
      'hydrargyrum',
      'quicksilver',
      'phenylmercuric',
      'thimerosal',
      'thiomersal',
    ],
  },
  {
    id: 'corticosteroids',
    canonicalName: 'Topical Corticosteroids (Clobetasol / Betamethasone / Steroids)',
    level: 'Prohibited',
    category: 'Prescription Pharmaceutical Active',
    regulationRef: 'Regulation 5(8)',
    summary:
      'Potent prescription steroids are prohibited in cosmetic formulations. Products containing corticosteroids must be rejected as unregistered drugs.',
    aliases: [
      'clobetasol',
      'clobetasol propionate',
      'betamethasone',
      'betamethasone dipropionate',
      'betamethasone valerate',
      'fluocinonide',
      'fluocinolone',
      'fluocinolone acetonide',
      'triamcinolone',
      'triamcinolone acetonide',
      'mometasone',
      'mometasone furoate',
      'halobetasol',
      'fluticasone',
      'dexamethasone',
      'hydrocortisone',
      'hydrocortisone acetate',
      'prednisolone',
    ],
  },
  {
    id: 'tretinoin',
    canonicalName: 'Tretinoin / Retinoic Acid',
    level: 'Prohibited',
    category: 'Prescription Retinoid',
    regulationRef: 'Regulation 5(8)',
    summary:
      'All-trans retinoic acid (Tretinoin) and Isotretinoin are prescription pharmaceuticals prohibited in cosmetic products.',
    aliases: ['tretinoin', 'retinoic acid', 'all-trans retinoic acid', 'isotretinoin', 'adapalene'],
  },
  {
    id: 'chloroform',
    canonicalName: 'Chloroform',
    level: 'Prohibited',
    category: 'Banned Toxic Solvent',
    regulationRef: 'Regulation 5(8)',
    summary: 'Chloroform (trichloromethane) is banned in cosmetic formulations due to carcinogenicity and hepatic toxicity.',
    aliases: ['chloroform', 'trichloromethane'],
  },
  {
    id: 'bithionol',
    canonicalName: 'Bithionol',
    level: 'Prohibited',
    category: 'Banned Antimicrobial / Photosensitizer',
    regulationRef: 'Regulation 5(8)',
    summary: 'Prohibited in cosmetics due to severe photocontact sensitization and persistent skin reactions.',
    aliases: ['bithionol', 'thiobis(dichlorophenol)'],
  },
  {
    id: 'halogenated-salicylanilides',
    canonicalName: 'Halogenated Salicylanilides',
    level: 'Prohibited',
    category: 'Banned Photosensitizer',
    regulationRef: 'Regulation 5(8)',
    summary: 'Prohibited in cosmetic products due to severe photoallergic dermatitis risks.',
    aliases: [
      'tribromsalan',
      'tetrachlorosalicylanilide',
      'dibromsalan',
      'metabromsalan',
      'bromochlorosalicylanilide',
    ],
  },
  {
    id: 'methylene-chloride',
    canonicalName: 'Methylene Chloride (Dichloromethane)',
    level: 'Prohibited',
    category: 'Banned Aerosol / Solvent',
    regulationRef: 'Regulation 5(8)',
    summary: 'Prohibited in cosmetic products including aerosol sprays due to inhalation carcinogenicity.',
    aliases: ['methylene chloride', 'dichloromethane'],
  },
  {
    id: 'vinyl-chloride',
    canonicalName: 'Vinyl Chloride',
    level: 'Prohibited',
    category: 'Banned Propellant',
    regulationRef: 'Regulation 5(8)',
    summary: 'Strictly prohibited as an aerosol propellant or cosmetic ingredient.',
    aliases: ['vinyl chloride', 'chloroethene'],
  },
  {
    id: 'lead-acetate',
    canonicalName: 'Lead Acetate / Lead Salts',
    level: 'Prohibited',
    category: 'Heavy Metal Toxicant',
    regulationRef: 'Regulation 5(8)',
    summary: 'Prohibited in hair dyes and cosmetics due to cumulative lead toxicity.',
    aliases: ['lead acetate', 'plumbous acetate', 'lead subacetate'],
  },
  {
    id: 'hexachlorophene',
    canonicalName: 'Hexachlorophene',
    level: 'Prohibited',
    category: 'Banned Neurotoxic Antimicrobial',
    regulationRef: 'Regulation 5(8)',
    summary: 'Prohibited in cosmetics due to dermal absorption and central nervous system toxicity.',
    aliases: ['hexachlorophene', 'nabac'],
  },
  {
    id: 'hydroquinone',
    canonicalName: 'Hydroquinone',
    level: 'Controlled',
    category: 'Restricted Skin-Lightening Active',
    regulationRef: 'Regulation 5(8)',
    summary:
      'Strictly restricted/prohibited in over-the-counter skin-bleaching cosmetics in Nigeria. Verify regulatory authorization, concentration limits, and absence of unsubstantiated bleaching claims.',
    aliases: [
      'hydroquinone',
      '1,4-dihydroxybenzene',
      'p-dihydroxybenzene',
      'quinol',
      'monobenzone',
      'monobenzyl ether of hydroquinone',
    ],
  },
  {
    id: 'ppd',
    canonicalName: 'Para-Phenylenediamine (PPD)',
    level: 'Controlled',
    category: 'Hair Dye Sensitizer (Second Schedule)',
    regulationRef: 'Second Schedule',
    summary:
      'Mandatory Second Schedule hair dye caution required (preliminary patch test & prohibition for eyelashes/eyebrows) plus hypersensitivity disclosure under Regulation 5(9).',
    aliases: [
      'p-phenylenediamine',
      'para-phenylenediamine',
      'paraphenylenediamine',
      '1,4-benzenediamine',
      'ppd',
    ],
  },
  {
    id: 'formaldehyde',
    canonicalName: 'Formaldehyde / Methylene Glycol',
    level: 'Controlled',
    category: 'Restricted Preservative / Straightener',
    regulationRef: 'Regulation 14(1)',
    summary:
      'Strictly restricted concentration (hair straighteners & nail hardeners require mandatory warning & concentration verification; free formaldehyde above limits is prohibited).',
    aliases: ['formaldehyde', 'formalin', 'methylene glycol', 'methanal'],
  },
  {
    id: 'hydrogen-peroxide',
    canonicalName: 'Hydrogen Peroxide',
    level: 'Controlled',
    category: 'Restricted Oxidizing Agent',
    regulationRef: 'Regulation 14(1)',
    summary:
      'Concentration-restricted oxidant. Label must state percentage/volume where applicable, wear-gloves instruction, and avoid-eye-contact warning.',
    aliases: ['hydrogen peroxide', 'h2o2'],
  },
  {
    id: 'salicylic-acid',
    canonicalName: 'Salicylic Acid',
    level: 'Controlled',
    category: 'Restricted Keratolytic / Preservative',
    regulationRef: 'Regulation 14(1)',
    summary:
      'Subject to strict leave-on/rinse-off concentration caps and mandatory warning against use in children under 3 years (except shampoos).',
    aliases: ['salicylic acid', '2-hydroxybenzoic acid'],
  },
  {
    id: 'kojic-acid',
    canonicalName: 'Kojic Acid',
    level: 'Controlled',
    category: 'Controlled Depigmenting Active',
    regulationRef: 'Regulation 3(11)',
    summary:
      'Verify compliance with safe cosmetic concentration limits (≤1%) and ensure no unsubstantiated medicinal or permanent skin-whitening claims.',
    aliases: ['kojic acid', 'kojic dipalmitate'],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Deterministically scans a product's declared ingredients list against the
 * NAFDAC Prohibited & Controlled Cosmetic Ingredients Watchlist.
 * Returns matches sorted with Prohibited substances first.
 */
export function detectRestrictedIngredients(
  ingredientsList: string[]
): RestrictedIngredientMatch[] {
  if (!Array.isArray(ingredientsList) || ingredientsList.length === 0) return [];

  const matches: RestrictedIngredientMatch[] = [];
  const seenKeys = new Set<string>();

  for (const rawIng of ingredientsList) {
    const cleaned = String(rawIng || '').trim();
    if (!cleaned) continue;
    const normalized = cleaned.toLowerCase();

    for (const entry of RESTRICTED_COSMETIC_INGREDIENTS) {
      const matchedAlias = entry.aliases.some((alias) => {
        if (alias.length <= 4) {
          const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(alias)}(?:$|[^a-z0-9])`, 'i');
          return rx.test(normalized);
        }
        return normalized.includes(alias);
      });

      if (matchedAlias) {
        const dedupeKey = `${entry.id}::${normalized}`;
        if (!seenKeys.has(dedupeKey)) {
          seenKeys.add(dedupeKey);
          matches.push({ declaredIngredient: cleaned, entry });
        }
        break;
      }
    }
  }

  return matches.sort((a, b) => {
    if (a.entry.level === b.entry.level) return 0;
    return a.entry.level === 'Prohibited' ? -1 : 1;
  });
}

/**
 * Concise watchlist text embedded in Gemini's cosmetics audit system prompt.
 */
export const RESTRICTED_INGREDIENTS_PROMPT_NOTE =
  'PROHIBITED & CONTROLLED COSMETIC INGREDIENTS WATCHLIST (CRITICAL): Actively scan the Ingredients List and active declarations for banned or strictly restricted substances in Nigeria: Mercury / Ammoniated Mercury / Calomel, Topical Corticosteroids (Clobetasol propionate, Betamethasone, Fluocinonide, Triamcinolone, Hydrocortisone), Tretinoin / Retinoic Acid, Chloroform, Bithionol, Halogenated Salicylanilides, Methylene Chloride, Vinyl Chloride, Lead Acetate, Hexachlorophene, Hydroquinone, Formaldehyde / Methylene Glycol, and Para-phenylenediamine (PPD). Any detected PROHIBITED substance (or unauthorized Hydroquinone in skin-lightening cosmetics) MUST be flagged immediately as a Critical finding under Regulation 5(8) (or Second Schedule / Regulation 5(9) for PPD hair dyes missing mandatory warnings).';
