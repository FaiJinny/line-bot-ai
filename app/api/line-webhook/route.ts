import { NextRequest, NextResponse } from "next/server";
import { webhook } from "@line/bot-sdk";
import { isTextMessageEvent, replyText, verifyLineSignature } from "@/lib/line";
import { getFaqRows } from "@/lib/sheet";
import { askGemini } from "@/lib/gemini";

export const runtime = "nodejs";

const DEFAULT_REPLY =
  "ขอโทษค่ะ เรื่องนี้พี่แอดมินไม่มีข้อมูลในตอนนี้ ขอสอบถามทางทีมงานก่อนนะคะ หรือโทรสอบถาม xxx ในเวลาทำการได้เลยค่ะ";

type TextMessageEvent = webhook.MessageEvent & { message: webhook.TextMessageContent };

async function handleTextEvent(event: TextMessageEvent): Promise<void> {
  const replyToken = event.replyToken;
  if (!replyToken) return;

  const userMessage = event.message.text;

  let faqRows;
  try {
    faqRows = await getFaqRows();
  } catch (err) {
    console.error("[webhook] no FAQ data available, skipping Gemini call", err);
    await replyText(replyToken, DEFAULT_REPLY);
    return;
  }

  let replyMessage = DEFAULT_REPLY;
  try {
    const result = await askGemini(faqRows, userMessage);
    if (result.finishReason === "STOP" && result.text.trim() !== "") {
      replyMessage = result.text.trim();
    } else {
      console.warn("[webhook] non-STOP finishReason, using default reply", result.finishReason);
    }
  } catch (err) {
    console.error("[webhook] Gemini call failed, using default reply", err);
  }

  await replyText(replyToken, replyMessage);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const rawBody = await req.text();
  const signature = req.headers.get("x-line-signature");

  if (!verifyLineSignature(rawBody, signature)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  let body: webhook.CallbackRequest;
  try {
    body = JSON.parse(rawBody);
  } catch (err) {
    console.error("[webhook] invalid JSON body", err);
    return NextResponse.json({}, { status: 200 });
  }

  const textEvents = (body.events ?? []).filter(isTextMessageEvent);

  await Promise.all(
    textEvents.map((event) =>
      handleTextEvent(event).catch((err) => {
        console.error("[webhook] unhandled error while processing event", err);
      })
    )
  );

  return NextResponse.json({}, { status: 200 });
}
