import type { Field, RoleType } from "./validation";

// The full analysis the model returns. Stored server-side only.
export interface ScanResult {
  matchScore: number;
  subScores: { keywords: number; formatting: number; relevance: number };
  verdict: string;
  strengths: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  atsIssues: string[];
  rewrites: { before: string; after: string }[];
  skillPrep: { skill: string; plan: string }[];
  jobRoles: { title: string; whyFit: string; query: string }[];
}

// What the browser is allowed to see before paying.
export interface FreeReport {
  matchScore: number;
  subScores: { keywords: number; formatting: number; relevance: number };
  verdict: string;
  strengths: string[];
  matchedKeywords: string[];
  missingCount: number; // count only — names are paid
  priceRupees: number; // what the unlock costs for THIS session
}

export type SessionStatus = "created" | "paid";

export interface Session {
  id: string;
  createdAt: number;
  status: SessionStatus;
  field: Field; // engineering | non-engineering → decides price
  roleType: RoleType; // job | internship → tunes analysis + links
  free: FreeReport;
  full: ScanResult; // withheld until status === "paid"
  razorpayOrderId?: string;
}

// Single source of truth for pricing (paise). Server-side only.
export function priceForField(field: Field): number {
  const eng = parseInt(process.env.REPORT_PRICE_ENG_PAISE || "4900", 10);
  const nonEng = parseInt(process.env.REPORT_PRICE_NONENG_PAISE || "3900", 10);
  return field === "engineering" ? eng : nonEng;
}

// Derive the free view from the full result. This is the ONLY place
// paid fields are stripped, so the split can't drift.
export function toFreeReport(r: ScanResult, field: Field): FreeReport {
  return {
    matchScore: r.matchScore,
    subScores: r.subScores,
    verdict: r.verdict,
    strengths: r.strengths,
    matchedKeywords: r.matchedKeywords.slice(0, 8),
    missingCount: r.missingKeywords.length,
    priceRupees: Math.round(priceForField(field) / 100),
  };
}