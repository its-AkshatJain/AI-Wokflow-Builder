/**
 * Credits System Utilities
 * 
 * Conversion rate: 1,000,000 credits = $1.00 provider cost
 * 
 * This module provides functions for:
 * - Getting user credit balance
 * - Estimating workflow costs
 * - Recording credit transactions
 */

import { db } from "@src/lib/db/client";

/**
 * Credit transaction reasons
 */
export type CreditReason = 
  | "workflow_run"   // Deducted for a workflow execution
  | "node_run"       // Deducted for a single node execution
  | "refund"         // Refunded due to error or overcharge
  | "purchase"       // Credits purchased
  | "adjustment"     // Manual adjustment by admin
  | "bonus";         // Promotional credits

/**
 * Get or create a credit account for a user.
 * New accounts start with a default balance (configurable).
 */
export async function getOrCreateCreditAccount(userId: string, defaultBalance = 0) {
  const account = await db.creditAccount.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      balance: defaultBalance,
    },
  });
  return account;
}

/**
 * Get user's current credit balance.
 * Returns 0 if no account exists.
 */
export async function getCreditBalance(userId: string): Promise<number> {
  const account = await db.creditAccount.findUnique({
    where: { userId },
    select: { balance: true },
  });
  return account?.balance ?? 0;
}

/**
 * Check if user has sufficient credits.
 */
export async function hasSufficientCredits(userId: string, requiredCredits: number): Promise<boolean> {
  const balance = await getCreditBalance(userId);
  return balance >= requiredCredits;
}

/**
 * Deduct credits from user's balance and record in ledger.
 * Returns the new balance, or throws if insufficient credits.
 */
export async function deductCredits(params: {
  userId: string;
  amount: number;
  reason: CreditReason;
  description?: string;
  workflowRunId?: string;
  nodeRunId?: string;
  estimatedAmount?: number;
}): Promise<{ success: true; newBalance: number } | { success: false; error: string }> {
  const { userId, amount, reason, description, workflowRunId, nodeRunId, estimatedAmount } = params;

  if (amount <= 0) {
    return { success: false, error: "Amount must be positive" };
  }

  try {
    // Use transaction to ensure atomicity
    const result = await db.$transaction(async (tx) => {
      // Get current account (create if doesn't exist)
      let account = await tx.creditAccount.findUnique({
        where: { userId },
      });

      if (!account) {
        account = await tx.creditAccount.create({
          data: { userId, balance: 0 },
        });
      }

      // Check sufficient balance
      if (account.balance < amount) {
        throw new Error(`Insufficient credits: need ${amount}, have ${account.balance}`);
      }

      // Deduct from balance
      const newBalance = account.balance - amount;
      await tx.creditAccount.update({
        where: { id: account.id },
        data: { balance: newBalance },
      });

      // Record in ledger (negative amount for deduction)
      await tx.creditLedger.create({
        data: {
          accountId: account.id,
          amount: -amount,
          balanceAfter: newBalance,
          reason,
          description,
          workflowRunId,
          nodeRunId,
          estimatedAmount,
        },
      });

      return newBalance;
    });

    return { success: true, newBalance: result };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to deduct credits",
    };
  }
}

/**
 * Add credits to user's balance and record in ledger.
 */
export async function addCredits(params: {
  userId: string;
  amount: number;
  reason: CreditReason;
  description?: string;
}): Promise<{ success: true; newBalance: number } | { success: false; error: string }> {
  const { userId, amount, reason, description } = params;

  if (amount <= 0) {
    return { success: false, error: "Amount must be positive" };
  }

  try {
    const result = await db.$transaction(async (tx) => {
      // Get or create account
      let account = await tx.creditAccount.findUnique({
        where: { userId },
      });

      if (!account) {
        account = await tx.creditAccount.create({
          data: { userId, balance: 0 },
        });
      }

      // Add to balance
      const newBalance = account.balance + amount;
      await tx.creditAccount.update({
        where: { id: account.id },
        data: { balance: newBalance },
      });

      // Record in ledger (positive amount for credit)
      await tx.creditLedger.create({
        data: {
          accountId: account.id,
          amount: amount,
          balanceAfter: newBalance,
          reason,
          description,
        },
      });

      return newBalance;
    });

    return { success: true, newBalance: result };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to add credits",
    };
  }
}

/**
 * Get credit ledger entries for a user.
 */
export async function getCreditLedger(userId: string, limit = 50) {
  const account = await db.creditAccount.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!account) {
    return [];
  }

  return db.creditLedger.findMany({
    where: { accountId: account.id },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

/**
 * Format credits for display (e.g., "1,234,567 credits")
 */
export function formatCredits(credits: number): string {
  return `${credits.toLocaleString()} credits`;
}

/**
 * Convert credits to dollar amount for display
 * 1,000,000 credits = $1.00
 */
export function creditsToDollars(credits: number): string {
  const dollars = credits / 1_000_000;
  return `$${dollars.toFixed(2)}`;
}
