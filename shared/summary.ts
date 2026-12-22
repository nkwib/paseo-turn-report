import type { ProofReport, TurnReport, Verdict, VerifyState } from "./report";

// Pure status rollup shared by the client board and the server footer RPC; nothing here may import client/ or server/.

export type Tone = "success" | "danger" | "warning" | "muted";

export function verifyTone(state: VerifyState): Tone {
  switch (state) {
    case "passed":
      return "success";
    case "failed":
    case "gave_up":
      return "danger";
    case "retrying":
    case "busy":
    case "running":
      return "warning";
    case "skipped":
    case "needs_approval":
      return "muted";
  }
}

export const VERDICTS: Record<Verdict, { rank: number; label: string; summary: string; tone: Tone }> = {
  contradicted: { rank: 0, label: "contradicted", summary: "Claim contradicted", tone: "danger" },
  mismatch: { rank: 1, label: "agent and check disagree", summary: "Agent and check disagree", tone: "warning" },
  check_failed: { rank: 2, label: "check failed after claim", summary: "Check failed after claim", tone: "warning" },
  unsupported: { rank: 3, label: "unverified", summary: "Claim unverified", tone: "warning" },
  verified: { rank: 4, label: "verified", summary: "Claims hold", tone: "success" },
  checked: { rank: 5, label: "checked by the agent", summary: "Checked by the agent", tone: "muted" },
  unchecked: { rank: 6, label: "not checked", summary: "Claims not checked", tone: "muted" },
};

export function worstVerdict(proof: ProofReport): Verdict | null {
  return proof.claims.reduce<Verdict | null>((worst, c) => (worst === null || VERDICTS[c.verdict].rank < VERDICTS[worst].rank ? c.verdict : worst), null);
}

export function proofTone(proof: ProofReport): Tone {
  const worst = worstVerdict(proof);
  return worst ? VERDICTS[worst].tone : "muted";
}

/**
 * One status per report for the board, the worst of check, collisions and proof: red = check failed or a claim
 * contradicted, amber = conflicts or a claim to look at, green = check passed, muted = no check or still running.
 * A claim waits for the check (its verdict can still change), except a contradiction, which the check cannot undo.
 */
export function overallTone(report: TurnReport): Tone {
  const v = verifyTone(report.verify.state);
  const proof = report.proof ? proofTone(report.proof) : "muted";
  if (v === "danger" || report.verify.state === "busy" || report.verify.state === "retrying" || proof === "danger") return "danger";
  if (report.collisions.items.length > 0) return "warning";
  if (report.verify.state === "running" || report.collisions.state === "pending") return "muted";
  if (proof === "warning") return "warning";
  return v === "success" ? "success" : "muted";
}

/** Latest report per agent, newest first (input is newest first). */
export function latestPerAgent(reports: readonly TurnReport[]): TurnReport[] {
  const seen = new Set<string>();
  return reports.filter((r) => (seen.has(r.agentId) ? false : (seen.add(r.agentId), true)));
}

/** Each agent's latest report counts once, under its overall tone. */
export function boardSummary(reports: readonly TurnReport[]): { green: number; amber: number; red: number; other: number; text: string } {
  const tones = latestPerAgent(reports).map(overallTone);
  const count = (tone: Tone) => tones.filter((t) => t === tone).length;
  const [green, amber, red, other] = [count("success"), count("warning"), count("danger"), count("muted")];
  const parts = [green ? `${green} green` : "", amber ? `${amber} amber` : "", red ? `${red} red` : "", other ? `${other} unchecked` : ""].filter(Boolean);
  return { green, amber, red, other, text: parts.length ? parts.join(", ") : "no reports" };
}

/** Sidebar footer: the most urgent non-empty count (red, amber, unchecked, green), or nothing when there are no reports. */
export function footerSummary(reports: readonly TurnReport[]): { text: string; tone: Tone } | null {
  const { red, amber, other, green } = boardSummary(reports);
  if (red) return { text: `${red} red`, tone: "danger" };
  if (amber) return { text: `${amber} amber`, tone: "warning" };
  if (other) return { text: `${other} unchecked`, tone: "muted" };
  if (green) return { text: `${green} green`, tone: "success" };
  return null;
}
