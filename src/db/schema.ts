import { relations } from 'drizzle-orm';
import {
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  ComplianceIssue,
  IngredientUse,
  ResubmissionCheckResult,
} from '../../shared/types.ts';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const analyses = pgTable(
  'analyses',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    productName: text('product_name').notNull(),
    brandName: text('brand_name').notNull().default(''),
    productCategory: text('product_category').notNull().default('Cosmetics'),
    manufacturerAddressDetected: text('manufacturer_address_detected')
      .notNull()
      .default('Not stated'),
    complianceStatus: text('compliance_status').notNull().default('Non-Compliant'),
    analysisReasoning: text('analysis_reasoning').notNull().default(''),
    issuesJson: jsonb('issues_json').$type<ComplianceIssue[]>().notNull().default([]),
    suggestedCorrectionsJson: jsonb('suggested_corrections_json')
      .$type<string[]>()
      .notNull()
      .default([]),
    ingredientsJson: jsonb('ingredients_json').$type<string[]>().notNull().default([]),
    keyIngredientUsesJson: jsonb('key_ingredient_uses_json')
      .$type<IngredientUse[]>()
      .notNull()
      .default([]),
    complianceDirectiveJson: jsonb('compliance_directive_json')
      .$type<string[]>()
      .notNull()
      .default([]),
    fileName: text('file_name').notNull().default(''),
    fileMime: text('file_mime').notNull().default('image/png'),
    artworkCount: integer('artwork_count').notNull().default(0),
    artworkMimesJson: jsonb('artwork_mimes_json').$type<string[]>().notNull().default([]),
    checkedCorrectionsJson: jsonb('checked_corrections_json')
      .$type<number[]>()
      .notNull()
      .default([]),
    officerNotes: text('officer_notes').notNull().default(''),
    resubmissionJson: jsonb('resubmission_json').$type<ResubmissionCheckResult | null>(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('analyses_user_updated_idx').on(table.userId, table.updatedAt)]
);

export const analysisArtworks = pgTable(
  'analysis_artworks',
  {
    id: serial('id').primaryKey(),
    analysisId: text('analysis_id')
      .references(() => analyses.id, { onDelete: 'cascade' })
      .notNull(),
    panelIndex: integer('panel_index').notNull(),
    fileName: text('file_name').notNull().default(''),
    mimeType: text('mime_type').notNull(),
    data: bytea('data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('analysis_artworks_analysis_panel_idx').on(table.analysisId, table.panelIndex),
  ]
);

export const resubmissionArtworks = pgTable('resubmission_artworks', {
  analysisId: text('analysis_id')
    .primaryKey()
    .references(() => analyses.id, { onDelete: 'cascade' }),
  fileName: text('file_name').notNull().default(''),
  mimeType: text('mime_type').notNull(),
  data: bytea('data').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const resubmissionArtworkItems = pgTable(
  'resubmission_artwork_items',
  {
    id: serial('id').primaryKey(),
    analysisId: text('analysis_id')
      .references(() => analyses.id, { onDelete: 'cascade' })
      .notNull(),
    panelIndex: integer('panel_index').notNull(),
    fileName: text('file_name').notNull().default(''),
    mimeType: text('mime_type').notNull(),
    data: bytea('data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('resubmission_artwork_items_analysis_panel_idx').on(
      table.analysisId,
      table.panelIndex
    ),
  ]
);

export const apiUsageLog = pgTable(
  'api_usage_log',
  {
    id: serial('id').primaryKey(),
    model: text('model').notNull(),
    endpoint: text('endpoint').notNull(),
    pacificDate: text('pacific_date').notNull(),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    status: text('status').notNull().default('ok'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('api_usage_date_model_idx').on(table.pacificDate, table.model),
    index('api_usage_created_idx').on(table.createdAt),
  ]
);

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  analyses: many(analyses),
}));

export const analysesRelations = relations(analyses, ({ one, many }) => ({
  owner: one(users, {
    fields: [analyses.userId],
    references: [users.id],
  }),
  artworks: many(analysisArtworks),
  resubmissionArtwork: one(resubmissionArtworks, {
    fields: [analyses.id],
    references: [resubmissionArtworks.analysisId],
  }),
  resubmissionArtworkItems: many(resubmissionArtworkItems),
}));

export const analysisArtworksRelations = relations(analysisArtworks, ({ one }) => ({
  analysis: one(analyses, {
    fields: [analysisArtworks.analysisId],
    references: [analyses.id],
  }),
}));

export const resubmissionArtworksRelations = relations(resubmissionArtworks, ({ one }) => ({
  analysis: one(analyses, {
    fields: [resubmissionArtworks.analysisId],
    references: [analyses.id],
  }),
}));

export const resubmissionArtworkItemsRelations = relations(
  resubmissionArtworkItems,
  ({ one }) => ({
    analysis: one(analyses, {
      fields: [resubmissionArtworkItems.analysisId],
      references: [analyses.id],
    }),
  })
);
