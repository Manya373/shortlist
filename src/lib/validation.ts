import { z } from "zod";

// ~8 MB PDF cap (base64 is ~1.37x raw bytes).
const MAX_PDF_B64 = 8 * 1024 * 1024 * 1.4;

// Candidate track drives pricing + analysis focus.
export const fieldEnum = z.enum(["engineering", "non-engineering"]);
export const roleTypeEnum = z.enum(["job", "internship"]);

export const scanInput = z
  .object({
    jd: z.string().trim().min(20, "Job description is too short").max(20000),
    resumeText: z.string().trim().max(50000).optional(),
    resumePdfBase64: z.string().max(MAX_PDF_B64).optional(),
    field: fieldEnum.default("engineering"),
    roleType: roleTypeEnum.default("job"),
  })
  .refine((v) => !!v.resumeText || !!v.resumePdfBase64, {
    message: "Provide a resume PDF or resume text",
  });

export type ScanInput = z.infer<typeof scanInput>;
export type Field = z.infer<typeof fieldEnum>;
export type RoleType = z.infer<typeof roleTypeEnum>;

export const payInput = z.object({
  sessionId: z.string().uuid(),
});

export const reportInput = z.object({
  sessionId: z.string().uuid(),
  razorpay_order_id: z.string().optional(),
  razorpay_payment_id: z.string().optional(),
  razorpay_signature: z.string().optional(),
});

// The model must return exactly this shape. We clamp/validate defensively.
const pct = z.coerce.number().int().min(0).max(100).catch(0);
export const scanResultSchema = z.object({
  matchScore: pct,
  subScores: z.object({ keywords: pct, formatting: pct, relevance: pct }),
  verdict: z.string().max(240).catch(""),
  strengths: z.array(z.string().max(80)).max(3).catch([]),
  matchedKeywords: z.array(z.string().max(60)).max(12).catch([]),
  missingKeywords: z.array(z.string().max(60)).max(12).catch([]),
  atsIssues: z.array(z.string().max(200)).max(6).catch([]),
  rewrites: z
    .array(z.object({ before: z.string().max(300), after: z.string().max(300) }))
    .max(4)
    .catch([]),
  skillPrep: z
    .array(z.object({ skill: z.string().max(60), plan: z.string().max(200) }))
    .max(6)
    .catch([]),
  jobRoles: z
    .array(
      z.object({
        title: z.string().max(80),
        whyFit: z.string().max(120),
        query: z.string().max(120),
      })
    )
    .max(4)
    .catch([]),
});