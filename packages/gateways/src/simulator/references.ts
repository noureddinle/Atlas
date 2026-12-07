import { createHash } from "node:crypto";

/** The single provider code shared by every simulated partner capability. */
export const SIMULATOR_PROVIDER_CODE = "simulator";

/** Raised when an instruction does not match the facts the simulator issued for it. */
export class SimulatorBindingError extends Error {
  constructor(readonly operation: string) {
    super(`Simulator ${operation} does not match the original instruction.`);
    this.name = "SimulatorBindingError";
  }
}

type ReferencePart = string | number | bigint | null;

/**
 * Stable partner reference derived only from stored instruction facts, so every
 * adapter instance returns the same reference for the same instruction.
 */
export function simulatorReference(kind: string, parts: readonly ReferencePart[]): string {
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        SIMULATOR_PROVIDER_CODE,
        kind,
        ...parts.map((part) => (part === null ? null : String(part))),
      ]),
    )
    .digest("hex");

  return `sim_${kind}_${digest.slice(0, 32)}`;
}

/** A previously stored reference must be the one derived from the same binding. */
export function bindReference(operation: string, stored: string | null, expected: string): string {
  if (stored !== null && stored !== expected) throw new SimulatorBindingError(operation);
  return expected;
}

/** Four stable digits for a simulated partner account identifier. */
export function simulatorRibLast4(reference: string): string {
  const value = BigInt(`0x${createHash("sha256").update(reference).digest("hex").slice(0, 12)}`);
  return (value % 10_000n).toString().padStart(4, "0");
}
