/**
 * Credits System Utilities for Trigger.dev Tasks
 * 
 * Conversion rate: 1,000,000 credits = $1.00 provider cost
 * 
 * This module runs in Trigger.dev workers and uses the trigger db client.
 */

import { logger } from "@trigger.dev/sdk";
import { db } from "./db";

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
 * Get user's current credit balance.
 * Returns 0 if no account exists.
 */
export async function getCreditBalance(userId: string): Promise<number> {
  try {
    const account = await db.creditAccount.findUnique({
      where: { userId },
      select: { balance: true },
    });
    return account?.balance ?? 0;
  } catch (error) {
    logger.error("Failed to get credit balance", { 
      userId, 
      error: error instanceof Error ? error.message : String(error) 
    });
    return 0;
  }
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
 * Called after workflow execution completes with actual cost.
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
    logger.warn("Skipping credit deduction: amount is zero or negative", { userId, amount });
    return { success: true, newBalance: await getCreditBalance(userId) };
  }

  try {
    // Use transaction to ensure atomicity
    const result = await db.$transaction(async (tx) => {
      // Get current account
      let account = await tx.creditAccount.findUnique({
        where: { userId },
      });

      if (!account) {
        // Create account with zero balance (will go negative if no credits)
        account = await tx.creditAccount.create({
          data: { userId, balance: 0 },
        });
        logger.info("Created new credit account", { userId });
      }

      // Calculate new balance (can go negative - business decision to allow or block)
      const newBalance = account.balance - amount;
      
      // Log if going negative (but don't block - settlement happens after execution)
      if (newBalance < 0) {
        logger.warn("Credit balance going negative after deduction", {
          userId,
          previousBalance: account.balance,
          deduction: amount,
          newBalance,
        });
      }

      // Update balance
      await tx.creditAccount.update({
        where: { id: account.id },
        data: { balance: newBalance },
      });

      // Record in ledger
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

      logger.info("Credits deducted", {
        userId,
        amount,
        newBalance,
        reason,
        workflowRunId,
      });

      return newBalance;
    });

    return { success: true, newBalance: result };
  } catch (error) {
    logger.error("Failed to deduct credits", {
      userId,
      amount,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to deduct credits",
    };
  }
}

/**
 * Record credit usage for a workflow run.
 * Called at the end of workflow execution with total actual credits used.
 */
export async function settleWorkflowCredits(params: {
  userId: string;
  workflowRunId: string;
  actualCredits: number;
  estimatedCredits?: number;
}): Promise<void> {
  const { userId, workflowRunId, actualCredits, estimatedCredits } = params;

  if (actualCredits <= 0) {
    logger.info("No credits to settle for workflow run", { workflowRunId, actualCredits });
    return;
  }

  const result = await deductCredits({
    userId,
    amount: actualCredits,
    reason: "workflow_run",
    description: `Workflow execution`,
    workflowRunId,
    estimatedAmount: estimatedCredits,
  });

  if (!result.success) {
    logger.error("Failed to settle workflow credits", {
      workflowRunId,
      actualCredits,
      error: result.error,
    });
  }
}
