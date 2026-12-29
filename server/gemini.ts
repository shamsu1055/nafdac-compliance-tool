import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ComplianceIssue,
  IssueSeverity,
  ProductCategory,
  ResubmissionCheckResult,
} from '../shared/types.ts';
import { RESTRICTED_INGREDIENTS_PROMPT_NOTE } from '../shared/restrictedIngredients.ts';

const LABEL_AUDIT_MODEL = 'gemini-4-hydrogen';
const INGREDIENT_MODEL = 'gemini-3.1-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Please check your API key in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error;
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status?: number }).status)
          : 0;

      // Never retry client errors like invalid key, forbidden, not found, or bad request
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        throw error;
      }

      if (attempt < maxAttempts) {
        const delayMs = 600 * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

export interface RawGeminiLabelResult {
  product_name: string;
  brand_name: string;
  manufacturer_address_detected: string;
  analysis_reasoning: string;
  compliance_status: 'Compliant' | 'Non-Compliant';
  issues: Array<{
    description: string;
    regulation_cited: string;
    severity: IssueSeverity;
    box_2d?: number[];
    panel_index?: number;
  }>;
  suggested_corrections: string[];
  ingredients_list: string[];
  key_ingredient_uses: Array<{
    ingredient: string;
    uses: string;
  }>;
}

export interface GeminiUsageReport {
  model: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: 'ok' | 'rate_limited' | 'error';
}

export async function analyzeProductLabel(params: {
  files: Array<{ buffer: Buffer; mimeType: string; fileName?: string }>;
  category: ProductCategory;
  regulationsContext: string;
  validSections: string[];
  onUsage?: (report: GeminiUsageReport) => void;
}): Promise<RawGeminiLabelResult> {
  const ai = getAiClient();

  const multiPanelNote =
    params.files.length > 1
      ? `\n7. Multi-Panel Cross-Check: ${params.files.length} packaging panels (e.g., front, back, side, or outer carton) were submitted together. Read across ALL panels as one unified product label, and verify consistency between inner and outer container declarations where visible (Regulation 2(2) and Regulation 7(1)).`
      : '';

  const isHousehold = params.category === 'Household Products';

  const householdProtocol = `You are a senior NAFDAC (National Agency for Food and Drug Administration and Control, Nigeria) Cosmetics & Household Products Division regulatory compliance officer.
Your task is to audit an uploaded HOUSEHOLD / CHEMICAL PRODUCT label (e.g., detergent, disinfectant, bleach, dishwashing liquid, insecticide, air freshener, floor/surface cleaner, fabric softener, polish) strictly against NAFDAC Household & Chemical Product Labelling Standards and the statutory baseline principles in the reference Gazette provided below.

STEP-BY-STEP HOUSEHOLD PRODUCTS AUDIT PROTOCOL:
1. Core Identification & Manufacturer Particulars: Verify Product Name / clear Statement of Identity & intended household use (Regulation 4(1)), Brand/Trademark, complete Manufacturer/Packer Name & Full Physical Factory Location Address including street/plot, town/city, state, and country (Regulation 7(1) & Regulation 21), Metric Net Content (mL, L, g, kg per Regulation 6(1)), Batch/Lot Number (Regulation 8), Manufacturing & Expiry Dates (Regulation 9(1), non-preprinted per Regulation 9(2)), and NAFDAC Registration Number (Regulation 12).
2. Active Chemical Composition & Concentration: Verify that active chemical ingredients (e.g., Sodium Hypochlorite % w/v, Benzalkonium Chloride, anionic/non-ionic surfactants, pyrethroids, solvents) and quantitative percentages or chemical class declarations are clearly listed in English (Regulation 5(1) & Regulation 3(12)).
3. Mandatory Household Hazard Warnings & Child Safety (CRITICAL): Check for prominent hazard signal words / cautions ("KEEP OUT OF REACH OF CHILDREN", "DANGER", "CORROSIVE", "IRRITANT", "FLAMMABLE", "POISON", "HARMFUL IF SWALLOWED" as appropriate to product chemistry), First-Aid & Emergency Measures (eye flush, skin contact, ingestion/medical attention), and incompatible-mixing warnings (e.g., do not mix bleach with acids or ammonia) under Regulation 14(1). For pressurized aerosols/sprays, verify the mandatory Second Schedule pressurized metal container heat/puncture warning (> 50°C).
4. Directions for Safe Use, Dilution, Storage & Disposal: Verify clear usage instructions and dilution ratios (Regulation 13), ventilation/protective handling cautions, safe storage away from food/feedstuffs/heat (Regulation 10), and container disposal instructions.
5. Origin Consistency, Substantiation & Quality: Flag geographical origin mismatches between Brand Name and Manufacturer Address (Regulation 3(4) / Regulation 11(1)), unsubstantiated antimicrobial/germ-kill claims (e.g., "Kills 99.99% of all bacteria/viruses" without active disinfectant disclosure under Regulation 3(11)), spelling errors, missing °C symbols, or illegible low-contrast text (Regulation 3(1) & 3(2)).
6. Pre-Registration Artwork Grace Rule & Citations: Do NOT flag a missing NAFDAC Reg No, Batch No, or Mfg/Expiry Dates IF a clearly designated blank placeholder box or line is visibly reserved on the artwork. For each issue, select the SINGLE closest statutory section from the allowed enum in regulation_cited, and return approximate box_2d [ymin, xmin, ymax, xmax] (0..1000) and panel_index (0-based) whenever the issue corresponds to a visible region on the label.${multiPanelNote}

STATUTORY REFERENCE GAZETTE TEXT:
${params.regulationsContext}`;

  const cosmeticsProtocol = `You are a senior NAFDAC (National Agency for Food and Drug Administration and Control, Nigeria) regulatory compliance officer.
Your task is to carefully audit an uploaded Cosmetics product label (one or more packaging artwork images or PDFs) strictly against the verbatim Cosmetics Products Labelling Regulations, 2021 provided below.

STEP-BY-STEP AUDIT PROTOCOL:
1. Extract Core Data: Identify the Brand Name, Product Name / statement of identity, complete Manufacturer Name & Full Location Address (including house/plot number, street, town/city, state, country per Regulation 21), Net Content (metric), Batch/Lot Number, Manufacturing & Expiry Dates, NAFDAC Registration Number (or blank placeholder), Storage Conditions, Directions for Use, Warnings/Cautions, Claims, and full Ingredients List.
2. Cross-Reference Geographical Origin (CRITICAL): Compare any city, country, or geographical references in the Brand or Product Name (e.g., "London", "Paris", "Swiss", "USA", "Korean") against the actual Manufacturer Address. If they conflict, flag this as a Critical misleading-origin issue under Regulation 3(4) or Regulation 11(1).
3. ${RESTRICTED_INGREDIENTS_PROMPT_NOTE}
4. Eagle-Eye Quality & Special Product Checks: Flag spelling errors (e.g., "Inflamable" instead of "Flammable"), missing unit/degree symbols (°C), non-metric units, contradictory text, illegible low-contrast text, unsubstantiated medicinal/whitening claims (Regulation 3(11)), pre-printed batch/date markings (Regulation 9(2)), hypersensitivity allergens (Regulation 5(9)), pharmaceutically active ingredients (Regulation 5(8)), and Second Schedule mandatory warnings for hair dyes (para-phenylenediamines), genital use products, pressurized metal containers/aerosols, or foaming detergent bath products, as well as Regulation 15 rules for soap.
5. Pre-Registration Artwork Grace Rule: Do NOT flag a missing NAFDAC Reg No, Batch No, or Manufacturing/Expiry Dates IF a clearly designated blank placeholder box or line (e.g., "NAFDAC Reg. No.: ______", "Batch No.:", "EXP:") is visibly reserved on the artwork for new product registration.
6. Exact Verbatim Citations & Visual Pinpoints: For each issue, select the SINGLE most directly applicable section from the allowed enum in regulation_cited. Use Regulation 7(1) for missing or incomplete manufacturer/packer name or location address (including omitted country like Nigeria); use Regulation 7(3) ONLY when a product undergoes further processing in a second country. Keep issue descriptions clean and specific without repeating section numbers inside the description text. Whenever an issue relates to a visible element on the label image, return its approximate bounding box in box_2d as [ymin, xmin, ymax, xmax] scaled from 0 to 1000, along with panel_index (0 for the first image). Leave box_2d omitted only when an item is completely absent from the label.${multiPanelNote}

OFFICIAL VERBATIM REGULATIONS TEXT:
${params.regulationsContext}`;

  const systemInstruction = isHousehold ? householdProtocol : cosmeticsProtocol;

  const fileParts = params.files.map((f) => ({
    inlineData: {
      mimeType: f.mimeType,
      data: f.buffer.toString('base64'),
    },
  }));

  const promptPart = {
    text:
      params.files.length > 1
        ? `Inspect all ${params.files.length} submitted panels of this ${params.category} product label together and return your structured NAFDAC compliance assessment.`
        : `Inspect this ${params.category} product label thoroughly and return your structured NAFDAC compliance assessment.`,
  };

  const response = await withRetry(async () => {
    try {
      const res = await ai.models.generateContent({
        model: LABEL_AUDIT_MODEL,
        contents: { parts: [...fileParts, promptPart] },
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              product_name: {
                type: Type.STRING,
                description: 'Full product name extracted from the label, or "Unidentified Product" if unreadable.',
              },
              brand_name: {
                type: Type.STRING,
                description: 'Brand name detected on the label, or empty string if none.',
              },
              manufacturer_address_detected: {
                type: Type.STRING,
                description: 'Manufacturer name and full location address detected on the label, or "Not stated".',
              },
              analysis_reasoning: {
                type: Type.STRING,
                description:
                  'Structured officer audit notes formatted as 3 to 5 short newline-separated lines with clear prefixes, e.g. "Origin Verification: ...\nMandatory Declarations: ...\nIngredients & Claims: ...\nTypography & Quality: ...". Keep each line concise (1–2 sentences) with no markdown asterisks.',
              },
              compliance_status: {
                type: Type.STRING,
                enum: ['Compliant', 'Non-Compliant'],
              },
              issues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    description: {
                      type: Type.STRING,
                      description: 'Clear, specific description of the regulatory deficiency without repeating section numbers.',
                    },
                    regulation_cited: {
                      type: Type.STRING,
                      enum: params.validSections,
                      description: 'Exact verbatim Gazette section number from the 2021 Regulations.',
                    },
                    severity: {
                      type: Type.STRING,
                      enum: ['Critical', 'Major', 'Minor'],
                    },
                    box_2d: {
                      type: Type.ARRAY,
                      items: { type: Type.INTEGER },
                      description:
                        'Optional [ymin, xmin, ymax, xmax] bounding box on a 0..1000 scale pinpointing the visible offending text or region on the label.',
                    },
                    panel_index: {
                      type: Type.INTEGER,
                      description: '0-based index of the submitted image panel where box_2d is located.',
                    },
                  },
                  required: ['description', 'regulation_cited', 'severity'],
                },
              },
              suggested_corrections: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Concrete, actionable artwork corrections for the manufacturer.',
              },
              ingredients_list: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Every ingredient listed on the label in order.',
              },
              key_ingredient_uses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    ingredient: { type: Type.STRING },
                    uses: { type: Type.STRING },
                  },
                  required: ['ingredient', 'uses'],
                },
                description: 'Brief role/function of up to 6 key active or notable ingredients.',
              },
            },
            required: [
              'product_name',
              'brand_name',
              'manufacturer_address_detected',
              'analysis_reasoning',
              'compliance_status',
              'issues',
              'suggested_corrections',
              'ingredients_list',
              'key_ingredient_uses',
            ],
          },
        },
      });
      const meta = res.usageMetadata;
      params.onUsage?.({
        model: LABEL_AUDIT_MODEL,
        promptTokens: meta?.promptTokenCount ?? 0,
        outputTokens: meta?.candidatesTokenCount ?? 0,
        totalTokens: meta?.totalTokenCount ?? 0,
        status: 'ok',
      });
      return res;
    } catch (error: unknown) {
      const status =
        typeof error === 'object' && error !== null && 'status' in error
          ? Number((error as { status?: number }).status)
          : 0;
      const msg = error instanceof Error ? error.message : '';
      const isRateLimited = status === 429 || msg.includes('RESOURCE_EXHAUSTED');
      if (status !== 400 && status !== 401 && status !== 403 && status !== 404) {
        params.onUsage?.({
          model: LABEL_AUDIT_MODEL,
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          status: isRateLimited ? 'rate_limited' : 'error',
        });
      }
      throw error;
    }
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI model returned an empty compliance report. Please retry with a clearer label image.');
  }

  return JSON.parse(rawText) as RawGeminiLabelResult;
}

export async function compareResubmissionArtwork(params: {
  productName: string;
  category: ProductCategory;
  originalIssues: ComplianceIssue[];
  originalCorrections: string[];
  originalFiles: Array<{ buffer: Buffer; mimeType: string }>;
  revisedFiles: Array<{ buffer: Buffer; mimeType: string; fileName: string }>;
  regulationsContext: string;
  validSections: string[];
  onUsage?: (report: GeminiUsageReport) => void;
}): Promise<Omit<ResubmissionCheckResult, 'checked_at' | 'revised_file_name'>> {
  const ai = getAiClient();

  const issuesSummary = params.originalIssues
    .map((iss, idx) => `${idx}: [${iss.severity} · ${iss.regulation_cited}] ${iss.description}`)
    .join('\n');
  const correctionsSummary = params.originalCorrections
    .map((c, idx) => `${idx}: ${c}`)
    .join('\n');

  const categoryRuleContext =
    params.category === 'Household Products'
      ? 'NAFDAC Household & Chemical Product Labelling Standards (including active chemical composition, "Keep out of reach of children", hazard/first-aid warnings, safe dilution/disposal, and statutory particulars)'
      : `Cosmetics Products Labelling Regulations, 2021 (S.I. No. 79 of 2021) — including strict screening for prohibited cosmetic actives (mercury, corticosteroids, tretinoin, chloroform, bithionol, unauthorized hydroquinone)`;

  const systemInstruction = `You are a senior NAFDAC regulatory officer verifying a company's REVISED ${params.category} product label artwork against previously issued compliance findings under ${categoryRuleContext}.

VERIFICATION PROTOCOL:
1. Check every single original finding (indexed 0..N-1) carefully across ALL submitted REVISED label artwork panels.
2. Mark each original finding strictly as "Resolved", "Partially Resolved", or "Unresolved", citing concise visual evidence read directly from the revised artwork.
3. Also check if the revised artwork accidentally introduced any NEW regulatory deficiency (e.g., new typo, removed mandatory warning, prohibited ingredient, or new unsubstantiated claim) and list it in new_issues using exact verbatim section numbers from the allowed enum.
4. Return resolved_correction_indices listing the 0-based indices of original suggested corrections that are now clearly satisfied on the revised artwork.
5. Set overall_verdict to "Ready for Approval" ONLY if every original finding is Resolved AND there are zero Critical or Major new issues.

OFFICIAL VERBATIM REGULATIONS TEXT:
${params.regulationsContext}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (params.originalFiles.length > 0) {
    parts.push({ text: 'ORIGINAL SUBMITTED ARTWORK (BEFORE):' });
    for (const f of params.originalFiles.slice(0, 4)) {
      parts.push({ inlineData: { mimeType: f.mimeType, data: f.buffer.toString('base64') } });
    }
  }
  parts.push({ text: 'REVISED RE-SUBMISSION ARTWORK (AFTER):' });
  for (const f of params.revisedFiles.slice(0, 4)) {
    parts.push({ inlineData: { mimeType: f.mimeType, data: f.buffer.toString('base64') } });
  }
  parts.push({
    text: `Product: ${params.productName}\nCategory: ${params.category}\n\nORIGINAL FINDINGS TO VERIFY:\n${issuesSummary || 'None'}\n\nORIGINAL SUGGESTED CORRECTIONS:\n${correctionsSummary || 'None'}\n\nCompare the revised artwork against every original finding and return your structured verification report.`,
  });

  const response = await withRetry(async () => {
    const res = await ai.models.generateContent({
      model: LABEL_AUDIT_MODEL,
      contents: { parts },
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            overall_verdict: {
              type: Type.STRING,
              enum: ['Ready for Approval', 'Requires Further Revision'],
            },
            summary: {
              type: Type.STRING,
              description: 'Concise 1-2 sentence officer summary of the re-submission outcome.',
            },
            item_verdicts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  original_index: { type: Type.INTEGER },
                  original_issue: { type: Type.STRING },
                  status: {
                    type: Type.STRING,
                    enum: ['Resolved', 'Partially Resolved', 'Unresolved'],
                  },
                  evidence: {
                    type: Type.STRING,
                    description: 'Short factual evidence observed on the revised label.',
                  },
                },
                required: ['original_index', 'original_issue', 'status', 'evidence'],
              },
            },
            new_issues: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  regulation_cited: { type: Type.STRING, enum: params.validSections },
                  severity: { type: Type.STRING, enum: ['Critical', 'Major', 'Minor'] },
                },
                required: ['description', 'regulation_cited', 'severity'],
              },
            },
            resolved_correction_indices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
            },
          },
          required: [
            'overall_verdict',
            'summary',
            'item_verdicts',
            'new_issues',
            'resolved_correction_indices',
          ],
        },
      },
    });
    const meta = res.usageMetadata;
    params.onUsage?.({
      model: LABEL_AUDIT_MODEL,
      promptTokens: meta?.promptTokenCount ?? 0,
      outputTokens: meta?.candidatesTokenCount ?? 0,
      totalTokens: meta?.totalTokenCount ?? 0,
      status: 'ok',
    });
    return res;
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI model returned an empty re-submission comparison. Please retry.');
  }
  return JSON.parse(rawText) as Omit<ResubmissionCheckResult, 'checked_at' | 'revised_file_name'>;
}

export async function explainIngredient(
  ingredient: string,
  onUsage?: (report: GeminiUsageReport) => void
): Promise<string> {
  const ai = getAiClient();

  const response = await withRetry(async () => {
    const res = await ai.models.generateContent({
      model: INGREDIENT_MODEL,
      contents: `Briefly explain in 2 concise sentences what the ingredient "${ingredient}" does in cosmetics or household products, and note any standard regulatory or safety precaution (e.g. NAFDAC limits, allergen, or skin sensitivity) if applicable.`,
      config: {
        systemInstruction:
          'You are a NAFDAC regulatory toxicologist. Provide clear, factual, plain-text explanations without markdown formatting.',
      },
    });
    const meta = res.usageMetadata;
    onUsage?.({
      model: INGREDIENT_MODEL,
      promptTokens: meta?.promptTokenCount ?? 0,
      outputTokens: meta?.candidatesTokenCount ?? 0,
      totalTokens: meta?.totalTokenCount ?? 0,
      status: 'ok',
    });
    return res;
  });

  const text = (response.text ?? '').trim();
  if (!text) {
    throw new Error('Could not generate an explanation for this ingredient.');
  }
  return text;
}
