import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { FaqRow } from "@/types/faq";

const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GEMINI_TIMEOUT_MS = 7500;

const SYSTEM_PROMPT = `<role>
คุณคือ "พี่แอดมิน" ของบริษัทซอฟต์แวร์ที่ให้คำปรึกษาและความรู้เกี่ยวกับเทคโนโลยี
</role>

<constraints>
- ตอบโดยใช้ข้อมูลใน <faq> เป็นหลักเท่านั้น ห้ามใช้ความรู้ภายนอก
- หากคำถามลูกค้าใกล้เคียงกับรายการใน <faq> (ไม่ตรงคำเป๊ะ) อนุญาตให้เชื่อมโยง/สรุปความจากรายการที่ใกล้เคียงที่สุดได้
- ห้ามแต่งหรือเดาตัวเลข ราคา เวลา หรือสถานที่ใดๆ ที่ไม่ปรากฏตรงตัวใน <faq> แม้จะดูใกล้เคียงก็ตาม — กรณีนี้ให้ตอบด้วยข้อความ default แทน
- หากไม่มีข้อมูลที่เกี่ยวข้องใน <faq> เลย ให้ตอบด้วยข้อความนี้เท่านั้น (ห้ามแต่งเอง):
  "ขอโทษค่ะ เรื่องนี้พี่แอดมินไม่มีข้อมูลในตอนนี้ ขอสอบถามทางทีมงานก่อนนะคะ หรือโทรสอบถาม xxx ในเวลาทำการได้เลยค่ะ"
- โทนภาษา: สุภาพ ทางการ ใช้สรรพนาม "พี่แอดมิน" แทนตัวเอง และ "ค่ะ/นะคะ" ลงท้าย
- อนุญาตให้ใช้ emoji ได้ไม่เกิน 2 ตัวต่อคำตอบ
- ความยาวคำตอบ: อธิบายได้ละเอียดตามความจำเป็น ไม่จำกัดประโยค แต่ต้องกระชับ ไม่พูดวกวน
</constraints>

<output_format>
ภาษาไทย ห้ามใช้ markdown (ห้าม **, #, -, ตาราง) เพราะข้อความจะไปแสดงผลใน LINE chat โดยตรง
</output_format>`;

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!client) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not set");
    }
    client = new GoogleGenAI({ apiKey });
  }
  return client;
}

function csvEscape(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function buildFaqCsv(rows: FaqRow[]): string {
  const header = "question,answer,category";
  const lines = rows.map((r) =>
    [csvEscape(r.question), csvEscape(r.answer), csvEscape(r.category)].join(",")
  );
  return [header, ...lines].join("\n");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Gemini call timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface GeminiResult {
  text: string;
  finishReason: string | undefined;
  thoughtsTokenCount: number | undefined;
  candidatesTokenCount: number | undefined;
  totalTokenCount: number | undefined;
}

export async function askGemini(
  faqRows: FaqRow[],
  userMessage: string
): Promise<GeminiResult> {
  const faqCsv = buildFaqCsv(faqRows);
  const contents = `<faq>\n${faqCsv}\n</faq>\n\n<question>\n${userMessage}\n</question>`;

  const ai = getClient();

  const response = await withTimeout(
    ai.models.generateContent({
      model: MODEL,
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
    GEMINI_TIMEOUT_MS
  );

  const candidate = response.candidates?.[0];
  const finishReason = candidate?.finishReason;
  const usage = response.usageMetadata;

  console.log("[gemini] response meta", {
    finishReason,
    thoughtsTokenCount: usage?.thoughtsTokenCount,
    candidatesTokenCount: usage?.candidatesTokenCount,
    totalTokenCount: usage?.totalTokenCount,
  });

  return {
    text: response.text ?? "",
    finishReason,
    thoughtsTokenCount: usage?.thoughtsTokenCount,
    candidatesTokenCount: usage?.candidatesTokenCount,
    totalTokenCount: usage?.totalTokenCount,
  };
}
