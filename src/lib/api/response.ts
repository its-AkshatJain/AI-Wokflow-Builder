import { NextResponse } from "next/server";

/**
 * Standardized API response format.
 * Used across all API routes for consistency.
 * 
 * Success: { status: "success", data: T }
 * Error: { status: "error", error: { code: string, message: string } }
 */

export type ApiSuccessResponse<T> = {
  status: "success";
  data: T;
  meta?: {
    /** Pagination info */
    page?: number;
    limit?: number;
    total?: number;
    /** Request timing */
    requestId?: string;
    timestamp?: string;
  };
};

export type ApiErrorResponse = {
  status: "error";
  error: {
    /** Machine-readable error code (e.g., "UNAUTHORIZED", "NOT_FOUND") */
    code: string;
    /** Human-readable error message */
    message: string;
    /** Additional error details (validation errors, etc.) */
    details?: Record<string, unknown>;
  };
};

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/** Helper to check if response is successful */
export function isSuccess<T>(response: ApiResponse<T>): response is ApiSuccessResponse<T> {
  return response.status === "success";
}

/**
 * Standard error codes used across the API.
 */
export const ErrorCode = {
  // Auth errors (401)
  UNAUTHORIZED: "UNAUTHORIZED",
  // Forbidden (403)
  FORBIDDEN: "FORBIDDEN",
  // Not found (404)
  NOT_FOUND: "NOT_FOUND",
  // Validation errors (400)
  BAD_REQUEST: "BAD_REQUEST",
  INVALID_JSON: "INVALID_JSON",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  // Conflict (409)
  CONFLICT: "CONFLICT",
  // Rate limit (429)
  RATE_LIMITED: "RATE_LIMITED",
  // Server errors (500)
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Create a success response.
 */
export function apiSuccess<T>(data: T, httpStatus = 200): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json({ status: "success", data }, { status: httpStatus });
}

/**
 * Create an error response.
 */
export function apiError(
  code: ErrorCodeType,
  message: string,
  httpStatus: number,
  details?: Record<string, unknown>
): NextResponse<ApiErrorResponse> {
  return NextResponse.json(
    {
      status: "error",
      error: { code, message, ...(details ? { details } : {}) },
    },
    { status: httpStatus }
  );
}

// Convenience error helpers

export function unauthorized(message = "Authentication required") {
  return apiError(ErrorCode.UNAUTHORIZED, message, 401);
}

export function forbidden(message = "Access denied") {
  return apiError(ErrorCode.FORBIDDEN, message, 403);
}

export function notFound(message = "Resource not found") {
  return apiError(ErrorCode.NOT_FOUND, message, 404);
}

export function badRequest(message: string, details?: Record<string, unknown>) {
  return apiError(ErrorCode.BAD_REQUEST, message, 400, details);
}

export function invalidJson(message = "Invalid JSON body") {
  return apiError(ErrorCode.INVALID_JSON, message, 400);
}

export function validationError(message: string, details?: Record<string, unknown>) {
  return apiError(ErrorCode.VALIDATION_ERROR, message, 400, details);
}

export function conflict(message: string) {
  return apiError(ErrorCode.CONFLICT, message, 409);
}

export function rateLimited(message = "Too many requests") {
  return apiError(ErrorCode.RATE_LIMITED, message, 429);
}

export function internalError(message = "Internal server error") {
  return apiError(ErrorCode.INTERNAL_ERROR, message, 500);
}
