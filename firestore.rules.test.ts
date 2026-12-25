/**
 * Phase 0 Security Specification Test Suite (Dirty Dozen Adversarial Payloads)
 *
 * Documents and verifies all 12 adversarial payloads against `firestore.rules`
 * when executed against the Firebase Firestore Rules Emulator (`@firebase/rules-unit-testing`).
 */

export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on User Create',
    operation: 'create',
    path: '/users/uid-A',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      ownerId: 'uid-B',
      displayName: 'Spoofer',
      email: 'a@example.com',
      createdAt: '__SERVER_TIME__',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/uid-A',
    auth: { uid: 'uid-A', email_verified: false },
    payload: {
      ownerId: 'uid-A',
      displayName: 'Unverified',
      email: 'a@example.com',
      createdAt: '__SERVER_TIME__',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow / Ghost Field Injection (UserProfile)',
    operation: 'create',
    path: '/users/uid-A',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      ownerId: 'uid-A',
      displayName: 'Officer',
      email: 'a@example.com',
      isAdmin: true,
      createdAt: '__SERVER_TIME__',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User PII Read & List',
    operation: 'get',
    path: '/users/uid-A',
    auth: { uid: 'uid-B', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned Analysis Creation (Master Gate Bypass)',
    operation: 'create',
    path: '/users/uid-orphan/analyses/an-1',
    auth: { uid: 'uid-orphan', email_verified: true },
    payload: {
      id: 'an-1',
      ownerId: 'uid-orphan',
      product_name: 'Orphan Cream',
      brand_name: 'Test',
      product_category: 'Cosmetics',
      manufacturer_address_detected: 'Lagos',
      compliance_status: 'Compliant',
      analysis_reasoning: 'Valid',
      issues: [],
      suggested_corrections: [],
      ingredients_list: [],
      key_ingredient_uses: [],
      compliance_directive: [],
      file_name: 'a.png',
      file_mime: 'image/png',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      createdAt: '__SERVER_TIME__',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning Attack',
    operation: 'create',
    path: '/users/uid-A/analyses/bad$id with spaces',
    auth: { uid: 'uid-A', email_verified: true },
    payload: { id: 'bad$id with spaces', ownerId: 'uid-A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Analysis Update',
    operation: 'update',
    path: '/users/uid-A/analyses/an-1',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      officer_notes: 'Reviewed',
      isVerified: true,
      updated_at: '2026-01-02T00:00:00Z',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immortal Field Tampering (ownerId / createdAt)',
    operation: 'update',
    path: '/users/uid-A/analyses/an-1',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      ownerId: 'uid-B',
      updated_at: '2026-01-02T00:00:00Z',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/uid-A/analyses/an-2',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      id: 'an-2',
      ownerId: 'uid-A',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning on Whitelisted Key',
    operation: 'update',
    path: '/users/uid-A/analyses/an-1',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      officer_notes: true,
      updated_at: '2026-01-02T00:00:00Z',
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Array Type / Bound Poisoning',
    operation: 'update',
    path: '/users/uid-A',
    auth: { uid: 'uid-A', email_verified: true },
    payload: {
      gazetteBookmarks: [12345],
      updatedAt: '__SERVER_TIME__',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User Analysis List / Scrape',
    operation: 'list',
    path: '/users/uid-A/analyses',
    auth: { uid: 'uid-B', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
