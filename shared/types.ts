export type ProductCategory = 'Cosmetics' | 'Household Products' | 'Food & Beverages';

export type ComplianceStatus = 'Compliant' | 'Non-Compliant';

export type IssueSeverity = 'Critical' | 'Major' | 'Minor';

export interface ComplianceIssue {
  id: string;
  description: string;
  regulation_cited: string;
  severity: IssueSeverity;
}

export interface IngredientUse {
  ingredient: string;
  uses: string;
}

export interface ComplianceAnalysis {
  id: string;
  product_name: string;
  brand_name: string;
  product_category: ProductCategory;
  manufacturer_address_detected: string;
  compliance_status: ComplianceStatus;
  analysis_reasoning: string;
  issues: ComplianceIssue[];
  suggested_corrections: string[];
  ingredients_list: string[];
  key_ingredient_uses: IngredientUse[];
  compliance_directive: string[];
  file_name: string;
  file_mime: string;
  has_artwork?: boolean;
  artwork_count?: number;
  artwork_mimes?: string[];
  checked_corrections?: number[];
  officer_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface AnalysisSummary {
  id: string;
  product_name: string;
  brand_name: string;
  product_category: ProductCategory;
  compliance_status: ComplianceStatus;
  issues_count: number;
  file_name: string;
  created_at: string;
  updated_at: string;
}

export interface RegulationRecord {
  id: number;
  section_number: string;
  topic: string;
  product_type: string;
  rule_text: string;
  keywords: string;
}

export interface UsageSnapshot {
  model: string;
  pacific_date: string;
  daily_limit: number;
  rpm_limit: number;
  requests_today: number;
  remaining_today: number;
  requests_last_minute: number;
  tokens_today: number;
  tokens_last_minute: number;
  avg_tokens_per_scan: number;
  ingredient_lookups_today: number;
  reset_at_iso: string;
  last_request_at: string | null;
}

