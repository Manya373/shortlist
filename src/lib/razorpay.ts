import Razorpay from "razorpay";
import crypto from "crypto";

const KEY_ID = process.env.RAZORPAY_KEY_ID!;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET!;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET!;

export const RAZORPAY_KEY_ID_PUBLIC = KEY_ID; // key_id is safe to expose to the browser

const rzp = new Razorpay({ key_id: KEY_ID, key_secret: KEY_SECRET });

export async function createOrder(amountPaise: number, sessionId: string) {
  // notes.sessionId lets the webhook map payment -> session.
  const order = await rzp.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt: `sl_${sessionId.slice(0, 24)}`,
    notes: { sessionId },
  });
  return order as { id: string; amount: number; currency: string };
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

// Fast-path verification from the checkout success callback.
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const expected = crypto
    .createHmac("sha256", KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  return safeEqual(expected, signature);
}

// Source-of-truth verification from the webhook (uses the RAW request body).
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const expected = crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(rawBody)
    .digest("hex");
  return safeEqual(expected, signature);
}
