export type ProductCategory = 'Cosmetics' | 'Household Products';

export type ComplianceStatus = 'Compliant' | 'Non-Compliant';

export type IssueSeverity = 'Critical' | 'Major' | 'Minor';

export interface ComplianceIssue {
  id: string;
  description: string;
  regulation_cited: string;
  severity: IssueSeverity;
  /** Optional normalized [ymin, xmin, ymax, xmax] bounding box on a 0..1000 scale */
  box_2d?: [number, number, number, number];
  /** Panel index (0-based) for multi-panel uploads */
  panel_index?: number;
}

export interface ResubmissionItemVerdict {
  original_index: number;
  original_issue: string;
  status: 'Resolved' | 'Partially Resolved' | 'Unresolved';
  evidence: string;
}

export interface ResubmissionCheckResult {
  checked_at: string;
  revised_file_name: string;
  overall_verdict: 'Ready for Approval' | 'Requires Further Revision';
  summary: string;
  item_verdicts: ResubmissionItemVerdict[];
  new_issues: Array<{
    description: string;
    regulation_cited: string;
    severity: IssueSeverity;
  }>;
  resolved_correction_indices: number[];
  has_revised_artwork?: boolean;
  revised_artwork_count?: number;
  revised_artwork_mimes?: string[];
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
  latest_resubmission?: ResubmissionCheckResult | null;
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
  critical_count?: number;
  has_resubmission?: boolean;
  has_artwork?: boolean;
  file_mime?: string;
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

export interface CloudSyncStatus {
  enabled: boolean;
  connected: boolean;
  provider: 'google-cloud-firestore' | 'local-only';
  project_id: string | null;
  bucket_name: string | null;
  last_synced_at: string | null;
  synced_count: number;
  error: string | null;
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

