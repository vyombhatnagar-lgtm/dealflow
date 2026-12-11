import { InternalStatus } from "./types";

/** Permitted state transitions. Anything else throws. Terminal states have no outgoing edges. */
const T: Record<InternalStatus, InternalStatus[]> = {
  READY: ["AWAITING_REPLY", "DECLINED"],
  AWAITING_REPLY: ["NEGOTIATING", "CLARIFICATION_SENT", "REMINDER_SENT", "CONFIRMED", "DECLINED", "ESCALATED", "NO_RESPONSE"],
  NEGOTIATING: ["NEGOTIATING", "CLARIFICATION_SENT", "REMINDER_SENT", "CONFIRMED", "DECLINED", "ESCALATED"],
  CLARIFICATION_SENT: ["NEGOTIATING", "REMINDER_SENT", "CONFIRMED", "DECLINED", "ESCALATED"],
  REMINDER_SENT: ["NEGOTIATING", "CLARIFICATION_SENT", "CONFIRMED", "DECLINED", "ESCALATED", "NO_RESPONSE"],
  CONFIRMED: [],
  DECLINED: [],
  NO_RESPONSE: [],
  ESCALATED: ["CONFIRMED", "DECLINED"], // only via the manager taking over (managerClose)
};

export function canTransition(from: InternalStatus, to: InternalStatus) {
  return T[from].includes(to);
}

export function assertTransition(from: InternalStatus, to: InternalStatus) {
  if (!canTransition(from, to)) throw new Error(`Forbidden transition ${from} -> ${to}`);
}
