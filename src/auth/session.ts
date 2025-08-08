/**
 * Multi-Tenant Session Configuration
 * Production-ready session management with company context
 */

import express from "express";
import session from "express-session";
import MemoryStore from "memorystore";

// Multi-tenant session data structure
declare module "express-session" {
  interface SessionData {
    user?: {
      id: number;
      companyId: number;
      companySlug: string;
      email: string;
      displayName: string;
      role: UserRole;
      isActive: boolean;
      permissions?: string[];
    };
  }
}

export type UserRole = 'super_admin' | 'admin' | 'manager' | 'user' | 'viewer';

export interface SessionUser {
  id: number;
  companyId: number;
  companySlug: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  permissions?: string[];
}

/**
 * Configure session middleware with production settings
 */
export function createSessionMiddleware() {
  const isProduction = process.env.NODE_ENV === 'production';
  const sessionTTL = parseInt(process.env.SESSION_TTL || '28800000'); // 8 hours default
  
  let store;
  if (isProduction && process.env.REDIS_URL) {
    // Use Redis for production session storage
    const redis = require('redis');
    const RedisStore = require('connect-redis')(session);
    const redisClient = redis.createClient(process.env.REDIS_URL);
    
    store = new RedisStore({ client: redisClient });
  } else if (isProduction) {
    // Fallback to MemoryStore for production without Redis
    const MemoryStoreSession = MemoryStore(session);
    store = new MemoryStoreSession({
      checkPeriod: 86400000, // Clean up expired sessions every 24 hours
    });
  }
  // Development uses default memory store
  
  return session({
    secret: process.env.SESSION_SECRET || 'your-super-secure-session-secret',
    store,
    resave: false,
    saveUninitialized: false,
    name: 'saas_session',
    cookie: {
      secure: isProduction, // HTTPS in production
      httpOnly: true,
      maxAge: sessionTTL,
      sameSite: isProduction ? 'strict' : 'lax',
    },
  });
}

/**
 * Session utility functions
 */
export class SessionManager {
  /**
   * Create user session with company context
   */
  static async createUserSession(
    req: express.Request,
    user: {
      id: number;
      companyId: number;
      companySlug: string;
      email: string;
      displayName: string;
      role: UserRole;
      isActive: boolean;
    }
  ): Promise<void> {
    req.session.user = {
      id: user.id,
      companyId: user.companyId,
      companySlug: user.companySlug,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      isActive: user.isActive,
    };
  }

  /**
   * Get current user from session
   */
  static getCurrentUser(req: express.Request): SessionUser | null {
    return req.session.user || null;
  }

  /**
   * Get current company ID from session
   */
  static getCurrentCompanyId(req: express.Request): number | null {
    return req.session.user?.companyId || null;
  }

  /**
   * Check if user has specific role
   */
  static hasRole(req: express.Request, role: UserRole): boolean {
    return req.session.user?.role === role;
  }

  /**
   * Check if user has any of the specified roles
   */
  static hasAnyRole(req: express.Request, roles: UserRole[]): boolean {
    const userRole = req.session.user?.role;
    return userRole ? roles.includes(userRole) : false;
  }

  /**
   * Check if user has permission (for granular access control)
   */
  static hasPermission(req: express.Request, permission: string): boolean {
    const permissions = req.session.user?.permissions || [];
    return permissions.includes(permission);
  }

  /**
   * Destroy user session (logout)
   */
  static destroySession(req: express.Request): Promise<void> {
    return new Promise((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /**
   * Refresh session TTL (extend expiry)
   */
  static refreshSession(req: express.Request): void {
    req.session.touch();
  }
}