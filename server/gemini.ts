import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { IssueSeverity, ProductCategory } from '../shared/types.ts';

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
      ? `\n6. Multi-Panel Cross-Check: ${params.files.length} packaging panels (e.g., front, back, side, or outer carton) were submitted together. Read across ALL panels as one unified product label, and verify consistency between inner and outer container declarations where visible (Regulation 2(2) and Regulation 7(1)).`
      : '';

  const systemInstruction = `You are a senior NAFDAC (National Agency for Food and Drug Administration and Control, Nigeria) regulatory compliance officer.
Your task is to carefully audit an uploaded ${params.category} product label (one or more packaging artwork images or PDFs) strictly against the verbatim Cosmetics Products Labelling Regulations, 2021 provided below.

STEP-BY-STEP AUDIT PROTOCOL:
1. Extract Core Data: Identify the Brand Name, Product Name / statement of identity, complete Manufacturer Name & Full Location Address (including house/plot number, street, town/city, state, country per Regulation 21), Net Content (metric), Batch/Lot Number, Manufacturing & Expiry Dates, NAFDAC Registration Number (or blank placeholder), Storage Conditions, Directions for Use, Warnings/Cautions, Claims, and full Ingredients List.
2. Cross-Reference Geographical Origin (CRITICAL): Compare any city, country, or geographical references in the Brand or Product Name (e.g., "London", "Paris", "Swiss", "USA", "Korean") against the actual Manufacturer Address. If they conflict, flag this as a Critical misleading-origin issue under Regulation 3(4) or Regulation 11(1).
3. Eagle-Eye Quality & Special Product Checks: Flag spelling errors (e.g., "Inflamable" instead of "Flammable"), missing unit/degree symbols (°C), non-metric units, contradictory text, illegible low-contrast text, unsubstantiated claims (Regulation 3(11)), pre-printed batch/date markings (Regulation 9(2)), hypersensitivity allergens (Regulation 5(9)), pharmaceutically active ingredients (Regulation 5(8)), and Second Schedule mandatory warnings for hair dyes (para-phenylenediamines), genital use products, pressurized metal containers/aerosols, or foaming detergent bath products, as well as Regulation 15 rules for soap.
4. Pre-Registration Artwork Grace Rule: Do NOT flag a missing NAFDAC Reg No, Batch No, or Manufacturing/Expiry Dates IF a clearly designated blank placeholder box or line (e.g., "NAFDAC Reg. No.: ______", "Batch No.:", "EXP:") is visibly reserved on the artwork for new product registration.
5. Exact Verbatim Citations: For each issue, select the SINGLE most directly applicable section from the allowed enum in regulation_cited. Use Regulation 7(1) for missing or incomplete manufacturer/packer name or location address (including omitted country like Nigeria); use Regulation 7(3) ONLY when a product undergoes further processing in a second country. Keep issue descriptions clean and specific without repeating section numbers inside the description text.${multiPanelNote}

OFFICIAL VERBATIM REGULATIONS TEXT:
${params.regulationsContext}`;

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

export async function explainIngredient(
  ingredient: string,
  onUsage?: (report: GeminiUsageReport) => void
): Promise<string> {
  const ai = getAiClient();

  const response = await withRetry(async () => {
    const res = await ai.models.generateContent({
      model: INGREDIENT_MODEL,
      contents: `Briefly explain in 2 concise sentences what the ingredient "${ingredient}" does in cosmetics, household, or food products, and note any standard regulatory or safety precaution (e.g. NAFDAC limits, allergen, or skin sensitivity) if applicable.`,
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
