import { NextResponse } from "next/server";
import { payInput } from "@/lib/validation";
import { store } from "@/lib/store";
import { priceForField } from "@/lib/types";
import { createOrder, RAZORPAY_KEY_ID_PUBLIC } from "@/lib/razorpay";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = payInput.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid session." }, { status: 400 });
  }

  const session = await store.get(parsed.data.sessionId);
  if (!session) {
    return NextResponse.json(
      { error: "Session expired. Please scan again." },
      { status: 404 }
    );
  }
  if (session.status === "paid") {
    return NextResponse.json({ alreadyPaid: true });
  }

  // Price decided SERVER-SIDE from the session's field — tamper-proof.
  const amount = priceForField(session.field);

  try {
    const order = await createOrder(amount, session.id);
    await store.linkOrder(order.id, session.id);
    return NextResponse.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: RAZORPAY_KEY_ID_PUBLIC,
    });
  } catch (e) {
    console.error("order create failed:", e);
    return NextResponse.json(
      { error: "Could not start payment. Try again." },
      { status: 502 }
    );
  }
}