import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { scanInput } from "@/lib/validation";
import { analyzeResume } from "@/lib/claude";
import { store } from "@/lib/store";
import { toFreeReport, type Session } from "@/lib/types";
import { rateLimit, clientIp } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  // 5 scans / 10 min / IP — scans cost real money (Claude tokens).
  if (!rateLimit(`scan:${clientIp(req)}`, 5, 10 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Too many scans. Try again in a few minutes." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = scanInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  let full;
  try {
    full = await analyzeResume(parsed.data); // now includes field + roleType
  } catch (e) {
    console.error("scan failed:", e);
    return NextResponse.json(
      { error: "Analysis failed. Check your resume and JD, then retry." },
      { status: 502 }
    );
  }

  const session: Session = {
    id: randomUUID(),
    createdAt: Date.now(),
    status: "created",
    field: parsed.data.field,       // engineering | non-engineering → price
    roleType: parsed.data.roleType, // job | internship → links + analysis
    free: toFreeReport(full, parsed.data.field), // free view includes priceRupees
    full, // stored server-side, never sent until paid
  };
  await store.put(session);

  return NextResponse.json({
    sessionId: session.id,
    free: session.free,
    field: session.field,
    roleType: session.roleType,
  });
}