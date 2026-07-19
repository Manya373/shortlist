import { NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { store } from "@/lib/store";

export const runtime = "nodejs";

/**
 * Source of truth for payment. Razorpay POSTs here on payment.captured.
 * We verify the signature over the RAW body, then flip the session to paid.
 * Idempotent: marking an already-paid session paid is a no-op.
 *
 * Configure in Razorpay Dashboard > Settings > Webhooks:
 *   URL:    https://your-domain.com/api/webhook
 *   Secret: same value as RAZORPAY_WEBHOOK_SECRET
 *   Events: payment.captured  (payment_link.paid also fine)
 */
export async function POST(req: Request) {
  const raw = await req.text(); // must be the raw body for HMAC
  const signature = req.headers.get("x-razorpay-signature") || "";

  if (!verifyWebhookSignature(raw, signature)) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Bad payload" }, { status: 400 });
  }

  try {
    if (event?.event === "payment.captured" || event?.event === "order.paid") {
      const orderId: string | undefined = event.payload?.payment?.entity?.order_id;
      const notesSession: string | undefined =
        event.payload?.payment?.entity?.notes?.sessionId;

      let sessionId = notesSession || null;
      if (!sessionId && orderId) {
        sessionId = await store.sessionIdForOrder(orderId);
      }
      if (sessionId) await store.markPaid(sessionId);
    }
  } catch (e) {
    console.error("webhook handling error:", e);
    // Still 200 so Razorpay doesn't hammer retries on our internal error;
    // the client fast-path verify will also mark paid.
  }

  return NextResponse.json({ received: true });
}
