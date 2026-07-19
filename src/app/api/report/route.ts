import { NextResponse } from "next/server";
import { reportInput } from "@/lib/validation";
import { store } from "@/lib/store";
import { verifyPaymentSignature } from "@/lib/razorpay";

export const runtime = "nodejs";

/**
 * Returns the full paid report — but ONLY if the session is paid.
 * Two ways a session becomes paid:
 *   1. The webhook (/api/webhook) already marked it (source of truth).
 *   2. This request carries a valid checkout signature (fast path, so the
 *      user isn't stuck waiting on webhook latency).
 * If neither holds, we return 402 and the browser never sees paid fields.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = reportInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid session." }, { status: 400 });
  }
  const { sessionId, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    parsed.data;

  const session = await store.get(sessionId);
  if (!session) {
    return NextResponse.json(
      { error: "Session expired. Please scan again." },
      { status: 404 }
    );
  }

  // Fast path: verify the checkout callback signature and mark paid.
  if (
    session.status !== "paid" &&
    razorpay_order_id &&
    razorpay_payment_id &&
    razorpay_signature
  ) {
    const ok = verifyPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );
    if (ok && razorpay_order_id === session.razorpayOrderId) {
      await store.markPaid(sessionId);
    }
  }

  const fresh = await store.get(sessionId);
  if (fresh?.status !== "paid") {
    return NextResponse.json({ error: "Payment required." }, { status: 402 });
  }

  return NextResponse.json({ full: fresh.full });
}
