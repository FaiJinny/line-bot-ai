import { messagingApi, validateSignature, webhook } from "@line/bot-sdk";

let client: messagingApi.MessagingApiClient | null = null;

function getClient(): messagingApi.MessagingApiClient {
  if (!client) {
    const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!channelAccessToken) {
      throw new Error("LINE_CHANNEL_ACCESS_TOKEN is not set");
    }
    client = new messagingApi.MessagingApiClient({ channelAccessToken });
  }
  return client;
}

export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const channelSecret = process.env.LINE_CHANNEL_SECRET;
  if (!channelSecret || !signature) return false;
  return validateSignature(rawBody, channelSecret, signature);
}

export function isTextMessageEvent(
  event: webhook.Event
): event is webhook.MessageEvent & { message: webhook.TextMessageContent } {
  return event.type === "message" && event.message.type === "text";
}

export async function replyText(replyToken: string, text: string): Promise<void> {
  try {
    await getClient().replyMessage({
      replyToken,
      messages: [{ type: "text", text } as messagingApi.TextMessage],
    });
  } catch (err) {
    console.error("[line] replyMessage failed", err);
  }
}
