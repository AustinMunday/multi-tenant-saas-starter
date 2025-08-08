/**
 * Multi-Tenant Database Schema
 * Complete data isolation with strategic indexing
 */

import { pgTable, text, serial, integer, timestamp, varchar, jsonb, boolean, index, decimal } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

/**
 * Companies table - Root of multi-tenant architecture
 */
export const companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(), // URL-friendly identifier
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  
  // Branding & customization
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color").default("#4F46E5"),
  customDomain: text("custom_domain"), // Optional custom domain
  
  // Subscription & billing
  plan: text("plan").default("starter"), // starter, professional, enterprise
  status: text("status").default("active"), // active, suspended, cancelled
  trialEndsAt: timestamp("trial_ends_at"),
  subscriptionId: text("subscription_id"), // External billing system ID
  
  // Settings
  settings: jsonb("settings").$type<CompanySettings>().default({}),
  
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * Company Users - Multi-tenant user management
 */
export const companyUsers = pgTable("company_users", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  
  // User identity
  email: text("email").notNull(),
  password: text("password").notNull(), // bcrypt hashed
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  
  // Authorization
  role: text("role").notNull().default("user"), // super_admin, admin, manager, user, viewer
  permissions: jsonb("permissions").$type<string[]>().default([]),
  
  // Account status
  isActive: boolean("is_active").default(true),
  emailVerified: boolean("email_verified").default(false),
  lastLoginAt: timestamp("last_login_at"),
  
  // Security
  emailVerificationToken: text("email_verification_token"),
  emailVerificationExpires: timestamp("email_verification_expires"),
  passwordResetToken: text("password_reset_token"),
  passwordResetExpires: timestamp("password_reset_expires"),
  
  // Audit
  createdBy: integer("created_by"), // ID of user who created this account
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Strategic indexes for multi-tenant queries
  companyIdIdx: index("company_users_company_id_idx").on(table.companyId),
  companyEmailIdx: index("company_users_company_email_idx").on(table.companyId, table.email),
  emailIdx: index("company_users_email_idx").on(table.email), // For login lookups
}));

/**
 * Example business entity - Customers
 * Template for company-scoped data
 */
export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  
  // Customer data
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  address: text("address"),
  
  // Business fields (customize for your domain)
  status: text("status").default("active"), // active, inactive, suspended
  type: text("type"), // individual, business, etc.
  notes: text("notes"),
  
  // Metadata
  metadata: jsonb("metadata").$type<CustomerMetadata>().default({}),
  
  // Audit & lifecycle
  isActive: boolean("is_active").default(true),
  createdBy: integer("created_by").references(() => companyUsers.id),
  updatedBy: integer("updated_by").references(() => companyUsers.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Multi-tenant optimized indexes
  companyIdIdx: index("customers_company_id_idx").on(table.companyId),
  companyNameIdx: index("customers_company_name_idx").on(table.companyId, table.name),
  companyStatusIdx: index("customers_company_status_idx").on(table.companyId, table.status),
}));

/**
 * Example transactional entity - Orders
 * Shows relationships in multi-tenant context
 */
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  
  // Order data
  orderNumber: text("order_number").notNull(),
  description: text("description"),
  amount: decimal("amount", { precision: 10, scale: 2 }),
  currency: text("currency").default("USD"),
  status: text("status").default("pending"), // pending, confirmed, completed, cancelled
  
  // Dates
  orderDate: timestamp("order_date").defaultNow(),
  dueDate: timestamp("due_date"),
  completedDate: timestamp("completed_date"),
  
  // Audit
  createdBy: integer("created_by").notNull().references(() => companyUsers.id),
  updatedBy: integer("updated_by").references(() => companyUsers.id),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => ({
  // Performance indexes for common queries
  companyIdIdx: index("orders_company_id_idx").on(table.companyId),
  companyCustomerIdx: index("orders_company_customer_idx").on(table.companyId, table.customerId),
  companyStatusIdx: index("orders_company_status_idx").on(table.companyId, table.status),
  companyDateIdx: index("orders_company_date_idx").on(table.companyId, table.orderDate),
}));

/**
 * Audit Log - Track all actions with tenant context
 */
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => companyUsers.id, { onDelete: "set null" }),
  
  // Action details
  action: text("action").notNull(), // create, update, delete, login, etc.
  resource: text("resource").notNull(), // table or resource name
  resourceId: integer("resource_id"), // ID of affected record
  
  // Change tracking
  oldValues: jsonb("old_values"),
  newValues: jsonb("new_values"),
  
  // Request context
  userAgent: text("user_agent"),
  ipAddress: text("ip_address"),
  
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => ({
  // Indexes for audit queries
  companyIdIdx: index("audit_log_company_id_idx").on(table.companyId),
  companyUserIdx: index("audit_log_company_user_idx").on(table.companyId, table.userId),
  companyResourceIdx: index("audit_log_company_resource_idx").on(table.companyId, table.resource),
  createdAtIdx: index("audit_log_created_at_idx").on(table.createdAt),
}));

/**
 * Type definitions
 */
export interface CompanySettings {
  timezone?: string;
  dateFormat?: string;
  currency?: string;
  notifications?: {
    email?: boolean;
    browser?: boolean;
  };
  features?: {
    [key: string]: boolean;
  };
}

export interface CustomerMetadata {
  source?: string;
  tags?: string[];
  customFields?: Record<string, any>;
}

/**
 * Database Relations
 */
export const companiesRelations = relations(companies, ({ many }) => ({
  users: many(companyUsers),
  customers: many(customers),
  orders: many(orders),
  auditLogs: many(auditLog),
}));

export const companyUsersRelations = relations(companyUsers, ({ one, many }) => ({
  company: one(companies, {
    fields: [companyUsers.companyId],
    references: [companies.id],
  }),
  createdCustomers: many(customers, { relationName: "CustomerCreator" }),
  createdOrders: many(orders, { relationName: "OrderCreator" }),
  auditLogs: many(auditLog),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  company: one(companies, {
    fields: [customers.companyId],
    references: [companies.id],
  }),
  createdBy: one(companyUsers, {
    fields: [customers.createdBy],
    references: [companyUsers.id],
    relationName: "CustomerCreator",
  }),
  orders: many(orders),
}));

export const ordersRelations = relations(orders, ({ one }) => ({
  company: one(companies, {
    fields: [orders.companyId],
    references: [companies.id],
  }),
  customer: one(customers, {
    fields: [orders.customerId],
    references: [customers.id],
  }),
  createdBy: one(companyUsers, {
    fields: [orders.createdBy],
    references: [companyUsers.id],
    relationName: "OrderCreator",
  }),
}));

/**
 * Validation Schemas
 */
export const insertCompanySchema = createInsertSchema(companies).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCompanyUserSchema = createInsertSchema(companyUsers).omit({
  id: true,
  companyId: true, // Injected by middleware
  createdAt: true,
  updatedAt: true,
  createdBy: true, // Injected by middleware
}).extend({
  email: z.string().email("Invalid email address"),
  displayName: z.string().min(1, "Display name is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const insertCustomerSchema = createInsertSchema(customers).omit({
  id: true,
  companyId: true,
  createdBy: true,
  updatedBy: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  name: z.string().min(1, "Customer name is required"),
  email: z.string().email().optional().or(z.literal("")),
});

export const insertOrderSchema = createInsertSchema(orders).omit({
  id: true,
  companyId: true,
  orderNumber: true, // Auto-generated
  createdBy: true,
  updatedBy: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  customerId: z.number().positive("Customer is required"),
  description: z.string().min(1, "Description is required"),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid amount format"),
});

/**
 * TypeScript Types
 */
export type Company = typeof companies.$inferSelect;
export type CompanyUser = typeof companyUsers.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type AuditLog = typeof auditLog.$inferSelect;

export type InsertCompany = z.infer<typeof insertCompanySchema>;
export type InsertCompanyUser = z.infer<typeof insertCompanyUserSchema>;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type InsertOrder = z.infer<typeof insertOrderSchema>;

/**
 * Query Examples
 */
export const queryExamples = {
  // Get all customers for a company (tenant-scoped)
  getCompanyCustomers: `
    SELECT * FROM customers 
    WHERE company_id = $1 AND is_active = true
    ORDER BY name ASC
  `,
  
  // Get company analytics with tenant isolation
  getCompanyAnalytics: `
    SELECT 
      COUNT(DISTINCT customers.id) as total_customers,
      COUNT(orders.id) as total_orders,
      SUM(orders.amount::decimal) as total_revenue,
      COUNT(DISTINCT DATE(orders.created_at)) as active_days
    FROM companies
    LEFT JOIN customers ON companies.id = customers.company_id
    LEFT JOIN orders ON customers.id = orders.customer_id
    WHERE companies.id = $1
    GROUP BY companies.id
  `,
  
  // Audit log query with tenant context
  getAuditTrail: `
    SELECT 
      al.*,
      cu.display_name as user_name,
      cu.email as user_email
    FROM audit_log al
    LEFT JOIN company_users cu ON al.user_id = cu.id
    WHERE al.company_id = $1
    ORDER BY al.created_at DESC
    LIMIT 100
  `,
};