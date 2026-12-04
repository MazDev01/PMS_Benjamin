// ── ลองซ้ำคำสั่งอ่านเมื่อตัวกลางตัดการเชื่อมต่อ (บอสตัดสิน 3 ธ.ค. 69 · งาน A) ─────────────────────────────
//
// ต้นเหตุ (พิสูจน์ 3 ธ.ค. 69 · .local/handoff/ab-503-20261203/): การเชื่อมต่อตัวกลาง (Kong) → PostgREST ถูกตัดแบบสุ่ม
//   ราว 1 ใน 2 แสนคำขอ · คำขอ GET ตัวกลางลองซ้ำเองแล้ว (ผู้ใช้ไม่เห็น) · แต่ POST /rest/v1/rpc/<คำสั่ง> ไม่ถูกลองซ้ำ
//   → 502 "An invalid response was received from the upstream server" → หน้าจอได้ 503 (เช่น prospect-import ?view=keys)
//
// บอสสั่ง: "ลองซ้ำได้เฉพาะคำสั่งในฐานที่เป็นแบบอ่านอย่างเดียว (กำหนดจากฐานเอง เช่น STABLE/IMMUTABLE ไม่ใช่จดรายชื่อในโค้ด)"
// ทางนี้: ลองซ้ำ 1 ครั้งด้วย GET — PostgREST รันคำขอ GET ในธุรกรรมแบบอ่านอย่างเดียวเสมอ
//   · คำสั่ง STABLE/IMMUTABLE = รันได้ ได้ผลจริง
//   · คำสั่งที่เขียนข้อมูล = ฐานปฏิเสธเอง ("cannot execute INSERT in a read-only transaction" · 405) ไม่มีแถวถูกเขียน
//     → คืน 502 เดิมให้ผู้เรียก (ไม่ใช่ผลของการลองซ้ำ) · ฐานเป็นผู้ตัดสิน ไม่มีรายชื่อในโค้ด
//   ไม่ลองซ้ำ: คำขอที่ไม่ใช่ POST rpc (ตาราง POST/PATCH/DELETE = เขียน · GET ตัวกลางลองให้แล้ว) · 502 ที่ไม่ใช่ข้อความของตัวกลาง
//     · อาร์กิวเมนต์ที่ส่งทาง GET ไม่ได้ตรงตัว (อ็อบเจกต์ · อาร์เรย์ · null) · ไม่รอคงที่ (ลองทันที 1 ครั้ง)
//   ยืนยันพฤติกรรมฐานจริง: tests/scenario/read-retry-fetch.spec.ts (ฐานทดสอบ) · ตัวตรรกะ: tests/unit/readRetryFetch.test.ts

const ข้อความตัวกลาง = /invalid response was received from the upstream server/i;
const ทางคำสั่ง = /\/rest\/v1\/rpc\/[A-Za-z0-9_]+$/;
/** ความยาวที่อยู่สูงสุดของการลองซ้ำแบบ GET (ต่ำกว่าเพดานของตัวกลาง/เบราว์เซอร์ทั่วไปมาก) */
export const ยาวสุดของที่อยู่ = 2000;

type Fetch = typeof fetch;

/** อาร์กิวเมนต์ JSON → query string ของ GET · คืน null ถ้ามีค่าที่ส่งทาง GET ไม่ได้ตรงตัว */
function เป็นพารามิเตอร์(body: unknown): URLSearchParams | null {
  if (body == null || body === "") return new URLSearchParams();
  if (typeof body !== "string") return null;
  let ค่า: unknown;
  try { ค่า = JSON.parse(body); } catch { return null; }
  if (ค่า === null || typeof ค่า !== "object" || Array.isArray(ค่า)) return null;
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(ค่า as Record<string, unknown>)) {
    if (v === null || typeof v === "object") return null;
    p.set(k, String(v));
  }
  return p;
}

/** หัวคำขอสำหรับ GET — ตัด Content-* · โปรไฟล์ฐานย้ายจาก Content-Profile เป็น Accept-Profile */
function หัวGET(h: HeadersInit | undefined): Headers {
  const ใหม่ = new Headers(h);
  const โปรไฟล์ = ใหม่.get("Content-Profile");
  ใหม่.delete("Content-Type"); ใหม่.delete("Content-Profile"); ใหม่.delete("Content-Length");
  if (โปรไฟล์ && !ใหม่.has("Accept-Profile")) ใหม่.set("Accept-Profile", โปรไฟล์);
  return ใหม่;
}

/** ห่อ fetch ของตัวเชื่อม Supabase — base ส่งได้ (ข้อทดสอบจำลองตัวกลางตัดครั้งแรก) */
export function สร้างfetchลองซ้ำอ่าน(base: Fetch = (...a) => fetch(...a)): Fetch {
  return async (input, init) => {
    const res = await base(input, init);
    if (res.status !== 502) return res;
    const req = input instanceof Request ? input : null;
    const method = String(init?.method ?? req?.method ?? "GET").toUpperCase();
    const url = new URL(req ? req.url : String(input));
    if (method !== "POST" || !ทางคำสั่ง.test(url.pathname)) return res;
    let ตัว = "";
    try { ตัว = await res.clone().text(); } catch { return res; }
    if (!ข้อความตัวกลาง.test(ตัว)) return res;
    const p = เป็นพารามิเตอร์(init?.body ?? null);
    if (!p) return res;
    p.forEach((v, k) => url.searchParams.set(k, v));
    // ที่อยู่ยาวเกิน (ข้อความยาวในอาร์กิวเมนต์) = ไม่ลองซ้ำ — ตัวกลาง/เซิร์ฟเวอร์อาจตัดที่อยู่ยาว ได้ผลไม่ตรง (คนรวมงานกำหนด 4 ธ.ค. 69)
    if (url.toString().length > ยาวสุดของที่อยู่) return res;
    const ซ้ำ = await base(url.toString(), { method: "GET", headers: หัวGET(init?.headers), signal: init?.signal });
    // 405 = ฐานไม่ยอมให้รันแบบอ่านอย่างเดียว (คำสั่งที่เขียนข้อมูล) → ไม่มีอะไรถูกเขียน · คืนผลเดิม
    return ซ้ำ.status === 405 ? res : ซ้ำ;
  };
}

/** ตัวที่ใช้จริง (global.fetch ของ createClient) */
export const fetchลองซ้ำอ่าน: Fetch = สร้างfetchลองซ้ำอ่าน();
