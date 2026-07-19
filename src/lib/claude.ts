import Anthropic from "@anthropic-ai/sdk";
import type { ScanResult } from "./types";
import { scanResultSchema, type ScanInput } from "./validation";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-4-5";

const SYSTEM =
  "You are a strict, experienced ATS system and recruiter hiring for the Indian job market, evaluating students and freshers for both full-time roles and internships across every field — with the deepest expertise in engineering and tech hiring (software, core engineering, data, IT services, product). Judge the resume honestly against the job description. Reward real, relevant evidence; penalize fluff, missing hard-skill keywords, and weak formatting. Calibrate to the candidate's declared field: for engineering candidates weigh technical keywords, projects, stack depth and quantified impact heavily; for non-engineering candidates (commerce, arts, management, design, marketing, operations, etc.) weigh domain skills, tools, certifications, communication evidence and outcomes instead — do not punish them for lacking a tech stack. Return ONLY a raw JSON object — no markdown fences, no commentary.";

const SCHEMA_INSTRUCTIONS = `Return JSON with EXACTLY these keys:
{"matchScore":0-100 integer,
"subScores":{"keywords":0-100,"formatting":0-100,"relevance":0-100},
"verdict":"one honest sentence, max 18 words",
"strengths":["max 3, each max 6 words"],
"matchedKeywords":["JD skills actually present in resume, max 8"],
"missingKeywords":["important JD skills missing from resume, max 10"],
"atsIssues":["specific formatting/parsing/structure problems, max 5"],
"rewrites":[{"before":"weak resume line","after":"stronger ATS-friendly rewrite"} max 3],
"skillPrep":[{"skill":"skill to build","plan":"how to prepare, max 14 words"} max 5],
"jobRoles":[{"title":"role to apply for","whyFit":"max 10 words","query":"job search keywords"} max 4]}

Rules for jobRoles:
- If APPLYING FOR = internship, every jobRoles entry must be an internship (title like "Frontend Development Intern") and "query" must be internship search keywords.
- If APPLYING FOR = job, suggest fresher/entry-level full-time roles.
- Roles must match the candidate's field and the actual resume evidence, Indian market.`;

export async function analyzeResume(input: ScanInput): Promise<ScanResult> {
  const content: Anthropic.ContentBlockParam[] = [];

  const profile = `CANDIDATE PROFILE:\n- Field: ${input.field}\n- Applying for: ${input.roleType}\n`;

  if (input.resumePdfBase64) {
    content.push({
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: input.resumePdfBase64,
      },
    });
    content.push({
      type: "text",
      text: `${profile}\nRESUME is the attached PDF.\n\nJOB DESCRIPTION:\n${input.jd}\n\n${SCHEMA_INSTRUCTIONS}`,
    });
  } else {
    content.push({
      type: "text",
      text: `${profile}\nRESUME:\n${input.resumeText}\n\nJOB DESCRIPTION:\n${input.jd}\n\n${SCHEMA_INSTRUCTIONS}`,
    });
  }

  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("Model did not return JSON");
  }
  const raw = JSON.parse(text.slice(start, end + 1));
  // Defensive validation/clamping — never trust the shape blindly.
  return scanResultSchema.parse(raw);
}