import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { 
  getCreditBalance, 
  getCreditLedger, 
  getOrCreateCreditAccount,
  formatCredits,
  creditsToDollars,
} from "@src/lib/credits";

export const dynamic = "force-dynamic";

// Default starting credits for new users (10M credits = $10)
const DEFAULT_STARTING_CREDITS = 10_000_000;

/**
 * GET /api/credits
 * Get current user's credit balance and recent ledger entries
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { status: "error", error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Get or create account with default starting credits
    const account = await getOrCreateCreditAccount(userId, DEFAULT_STARTING_CREDITS);
    const ledger = await getCreditLedger(userId, 20);

    return NextResponse.json({
      status: "success",
      data: {
        balance: account.balance,
        formatted: formatCredits(account.balance),
        dollarValue: creditsToDollars(account.balance),
        ledger: ledger.map((entry) => ({
          id: entry.id,
          amount: entry.amount,
          balanceAfter: entry.balanceAfter,
          reason: entry.reason,
          description: entry.description,
          workflowRunId: entry.workflowRunId,
          createdAt: entry.createdAt.toISOString(),
        })),
      },
    });
  } catch (error) {
    console.error("[GET /api/credits] Error:", error);
    return NextResponse.json(
      { status: "error", error: "Failed to fetch credits" },
      { status: 500 }
    );
  }
}
