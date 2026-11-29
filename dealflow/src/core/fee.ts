/**
 * Deterministic fee policy. The AI never decides any of this.
 *
 * S = standard fee, M = maximum approved fee, R = creator requested fee.
 */
export type FeeDecision =
  | { action: "CONFIRM_REQUEST"; fee: number } // S <= R <= M : agree to R, await explicit acceptance of R
  | { action: "COUNTER_AT_MAX"; fee: number } // R > M, first time : counter once at M
  | { action: "DECLINE"; reason: string } // R > M after counter already made
  | { action: "HOLD_STANDARD"; fee: number }; // R <= S : keep standard fee on the table

export function decideFee(args: {
  standardFee: number;
  maxFee: number;
  requestedFee: number;
  counterCount: number;
}): FeeDecision {
  const { standardFee: S, maxFee: M, requestedFee: R, counterCount } = args;
  if (!(M >= S)) throw new Error("Invalid fee policy: max < standard");
  if (R <= S) return { action: "HOLD_STANDARD", fee: S };
  if (R <= M) return { action: "CONFIRM_REQUEST", fee: R };
  if (counterCount < 1) return { action: "COUNTER_AT_MAX", fee: M };
  return { action: "DECLINE", reason: "Requested fee is above the approved maximum and a counteroffer was already made." };
}

/**
 * Final guard: a deal may only be confirmed when the creator explicitly accepted
 * exactly the fee currently on the table, and that fee never exceeds M.
 */
export function canConfirm(args: {
  outstandingOffer: number;
  acceptedFee: number | null;
  explicitAcceptance: boolean;
  confidence: number;
  maxFee: number;
  minConfidence: number;
}): { ok: true; fee: number } | { ok: false; reason: string } {
  if (!args.explicitAcceptance) return { ok: false, reason: "No explicit acceptance" };
  if (args.confidence < args.minConfidence) return { ok: false, reason: "Confidence below threshold" };
  const fee = args.acceptedFee ?? args.outstandingOffer;
  if (fee !== args.outstandingOffer) return { ok: false, reason: "Accepted fee differs from the fee on the table" };
  if (fee > args.maxFee) return { ok: false, reason: "Fee exceeds approved maximum" };
  return { ok: true, fee };
}
