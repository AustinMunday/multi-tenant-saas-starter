/**
 * Tenant Context Middleware
 * Automatically inject company context into all requests
 */

import type { Request, Response, NextFunction } from "express";
import { SessionManager } from "../auth/session";

// Extend Request interface to include tenant context
declare global {
  namespace Express {
    interface Request {
      tenant?: {
        companyId: number;
        companySlug: string;
      };
    }
  }
}

/**
 * Inject tenant context into request
 * Must be used after authentication middleware
 */
export const injectTenantContext = (
  req: Request, 
  res: Response, 
  next: NextFunction
) => {
  const user = SessionManager.getCurrentUser(req);
  
  if (!user) {
    return res.status(401).json({ 
      error: "Authentication required",
      code: "AUTH_REQUIRED" 
    });
  }

  if (!user.companyId) {
    return res.status(400).json({ 
      error: "Invalid user session - missing company context",
      code: "INVALID_SESSION" 
    });
  }

  // Inject tenant context
  req.tenant = {
    companyId: user.companyId,
    companySlug: user.companySlug,
  };

  next();
};

/**
 * Ensure tenant context exists (for protected routes)
 */
export const requireTenantContext = (
  req: Request, 
  res: Response, 
  next: NextFunction
) => {
  if (!req.tenant) {
    return res.status(400).json({ 
      error: "Tenant context required",
      code: "TENANT_CONTEXT_REQUIRED" 
    });
  }

  next();
};

/**
 * Validate tenant access (ensure user belongs to the tenant)
 * Useful for API routes that accept companyId as parameter
 */
export const validateTenantAccess = (
  req: Request, 
  res: Response, 
  next: NextFunction
) => {
  const { companyId: requestedCompanyId } = req.params;
  const userCompanyId = req.tenant?.companyId;

  if (!userCompanyId) {
    return res.status(401).json({ 
      error: "No tenant context available",
      code: "NO_TENANT_CONTEXT" 
    });
  }

  // If companyId is provided in request, ensure it matches user's company
  if (requestedCompanyId) {
    const requestedId = parseInt(requestedCompanyId, 10);
    
    if (isNaN(requestedId) || requestedId !== userCompanyId) {
      return res.status(403).json({ 
        error: "Access denied to requested tenant",
        code: "TENANT_ACCESS_DENIED" 
      });
    }
  }

  next();
};

/**
 * Tenant-aware error handler
 * Logs errors with tenant context for debugging
 */
export const tenantErrorHandler = (
  error: Error,
  req: Request, 
  res: Response, 
  next: NextFunction
) => {
  const tenantId = req.tenant?.companyId || 'unknown';
  const userId = SessionManager.getCurrentUser(req)?.id || 'unknown';
  
  console.error(`[Tenant:${tenantId}] [User:${userId}] Error:`, {
    message: error.message,
    stack: error.stack,
    url: req.url,
    method: req.method,
    timestamp: new Date().toISOString(),
  });

  // Don't expose internal errors in production
  const isProduction = process.env.NODE_ENV === 'production';
  
  res.status(500).json({
    error: isProduction ? 'Internal server error' : error.message,
    code: 'INTERNAL_ERROR',
    ...(isProduction ? {} : { stack: error.stack }),
  });
};

/**
 * Request logging with tenant context
 */
export const tenantRequestLogger = (
  req: Request, 
  res: Response, 
  next: NextFunction
) => {
  const startTime = Date.now();
  const tenantId = req.tenant?.companyId || 'no-tenant';
  const userId = SessionManager.getCurrentUser(req)?.id || 'no-user';

  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const logLevel = res.statusCode >= 400 ? 'error' : 'info';
    
    console[logLevel](`[${tenantId}:${userId}] ${req.method} ${req.path} - ${res.statusCode} (${duration}ms)`);
  });

  next();
};

/**
 * Utility functions for tenant context
 */
export const TenantUtils = {
  /**
   * Get tenant ID from request
   */
  getTenantId(req: Request): number | null {
    return req.tenant?.companyId || null;
  },

  /**
   * Get tenant slug from request  
   */
  getTenantSlug(req: Request): string | null {
    return req.tenant?.companySlug || null;
  },

  /**
   * Create tenant-scoped cache key
   */
  createCacheKey(req: Request, key: string): string {
    const tenantId = this.getTenantId(req);
    return tenantId ? `tenant:${tenantId}:${key}` : key;
  },

  /**
   * Validate that data belongs to current tenant
   */
  validateDataOwnership(req: Request, dataCompanyId: number): boolean {
    const tenantId = this.getTenantId(req);
    return tenantId === dataCompanyId;
  },
};