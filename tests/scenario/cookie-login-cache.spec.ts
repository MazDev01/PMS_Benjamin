import { test, expect, type Browser } from "@playwright/test";
import { skipReason, appEnv, type Account } from "./supabaseEnv";
import { SERVICE_ROLE_READY } from "./adminEnv";
import { adminClient } from "./testDealers";
import { สร้างสาขาของข้อ } from "./ownDealer";
import { ที่อยู่เว็บ } from "./sessionPorts";
import { เข้าระบบด้วยคุกกี้, getSession } from "./helpers";

// ── ตัวช่วย เข้าระบบด้วยคุกกี้ ต้องไม่คืนคุกกี้ของบัญชีที่ถูกลบ/สร้างใหม่แล้ว (บอสสั่ง 30 พ.ย. 69 · "แบบเดิมตก แบบใหม่ผ่าน") ──
//   เหตุจริง รอบตรวจ deploy41 (2026-11-30-13-37-30): notify-settings ตกครั้งแรก — หน้าแรกได้ 401 ที่ /api/v1/auth 2 ครั้ง (ตัวเฝ้า error นับ)
//   ยืนยันจากบันทึกล็อกอินของฐานทดสอบ: อีเมล ZTIIY มี user id 2 ตัว — สร้าง 07:16:32 · ลบ 07:16:48 · สร้างใหม่ 07:19:52 (worker เดียวกัน)
//   เดิมจำคุกกี้ตาม origin + อีเมล → ข้อหลังได้คุกกี้ของบัญชีแรกที่ลบไปแล้ว (ใบผ่านยังไม่ใกล้หมด จึงไม่ต่ออายุ)
//   จำลองตรงตัวด้วยการลบบัญชีแล้วสร้างใหม่อีเมลเดิม แล้วถามเซิร์ฟเวอร์ว่าคุกกี้ที่ได้ใช้ได้ไหม (GET /api/v1/auth = 200):
//     ก) รหัสผ่านใหม่ (แบบที่สาขาของข้อสร้างจริง · ZTIIY) — ไม่ต้องรอเวลา
//     ข) รหัสผ่านเดิม + เวลาผ่านไป 11 นาที (เลื่อนนาฬิกาตัวรันเฉพาะตอนเรียกตัวช่วย · คืนทันที) — ทางต่ออายุไม่ได้ ต้องล็อกอินใหม่
//   ตกบนโค้ดเดิม: ทั้ง 2 ข้อได้คุกกี้ของบัญชีที่ลบแล้ว → 401
//   + getSession (ใบผ่านของโหมด supabase · บั๊กแบบเดียวกัน · คนรวมงานให้คงไว้พร้อมข้อพิสูจน์ 30 พ.ย. 69): ข้อ ค
const COOKIE_AUTH = appEnv("NEXT_PUBLIC_DATA_SOURCE") === "api";
test.skip(() => skipReason() !== "" || !SERVICE_ROLE_READY, skipReason() || "ต้องมีกุญแจฝั่งเซิร์ฟเวอร์");
test.setTimeout(120_000);

const admin = adminClient();
const origin = ที่อยู่เว็บ.dealer;

/** ลบบัญชีของสาขาแล้วสร้างใหม่อีเมลเดิม (แบบที่สาขาของข้อสร้าง · ownDealer.ts) */
async function สร้างบัญชีใหม่อีเมลเดิม(รหัส: string, email: string, password: string) {
  const { data: เดิม } = await admin.from("profiles").select("id").eq("dealer_code", รหัส);
  for (const p of เดิม ?? []) { const { error } = await admin.auth.admin.deleteUser(String(p.id)); expect(error, "ลบบัญชีเดิม").toBeNull(); }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  expect(error, "สร้างบัญชีใหม่อีเมลเดิม").toBeNull();
  const p = await admin.from("profiles").upsert({ id: data.user!.id, role: "DEALER_ADMIN", dealer_code: รหัส, name: `ZZTEST ${รหัส}`,
    status: "active", contact_email_verified_at: new Date().toISOString() }, { onConflict: "id" });
  expect(p.error, "โปรไฟล์ของบัญชีใหม่").toBeNull();
}

/** เปิดหน้าต่างใหม่ (แบบข้อทดสอบถัดไปของ worker เดียวกัน) เข้าระบบด้วยตัวช่วย แล้วถามเซิร์ฟเวอร์ว่าคุกกี้ใช้ได้ไหม */
async function สถานะหลังเข้าระบบ(browser: Browser, who: Account, เลื่อนนาที = 0): Promise<number> {
  const ctx = await browser.newContext();
  const จริง = Date.now;
  try {
    const page = await ctx.newPage();
    const t0 = จริง();
    if (เลื่อนนาที) Date.now = () => t0 + เลื่อนนาที * 60_000;
    try { await เข้าระบบด้วยคุกกี้(page, origin, who); } finally { Date.now = จริง; }
    return (await ctx.request.get(`${origin}/api/v1/auth`)).status();
  } finally { Date.now = จริง; await ctx.close(); }
}

test("[auth] getSession: บัญชีถูกลบแล้วสร้างใหม่อีเมลเดิม รหัสผ่านใหม่ → ใบผ่านของบัญชีใหม่ ไม่คืนใบของบัญชีที่ลบแล้ว", async () => {
  const ส = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  try {
    const เก่า = await getSession(ส.บัญชี);
    expect((await admin.auth.getUser(เก่า.access_token)).error, "ก่อนลบ: ใบผ่านใช้ได้").toBeNull();
    const ใหม่ = { email: ส.บัญชี.email, password: `${ส.บัญชี.password}-ใหม่` };
    await สร้างบัญชีใหม่อีเมลเดิม(ส.รหัส, ใหม่.email, ใหม่.password);
    const s = await getSession(ใหม่);
    const u = await admin.auth.getUser(s.access_token);
    expect(u.error?.message ?? null, "หลังสร้างใหม่: ใบผ่านต้องใช้ได้ (ไม่ใช่ของบัญชีที่ลบแล้ว)").toBeNull();
    expect(u.data.user?.id, "ใบผ่านเป็นของบัญชีใหม่").not.toBe(เก่า.user.id);
  } finally { await ส.ลบ(); }
});

test("[auth] เข้าระบบด้วยคุกกี้: บัญชีถูกลบแล้วสร้างใหม่อีเมลเดิม รหัสผ่านใหม่ → ล็อกอินใหม่ ไม่คืนคุกกี้เก่า (แบบ ZTIIY รอบ deploy41)", async ({ browser }) => {
  expect(COOKIE_AUTH, "ข้อนี้ต้องรันโหมด api (ห้ามข้าม · บอสสั่ง 30 พ.ย. 69)").toBe(true);
  const ส = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  try {
    expect(await สถานะหลังเข้าระบบ(browser, ส.บัญชี), "ก่อนลบ: คุกกี้ใช้ได้").toBe(200);
    const ใหม่ = { email: ส.บัญชี.email, password: `${ส.บัญชี.password}-ใหม่` };
    await สร้างบัญชีใหม่อีเมลเดิม(ส.รหัส, ใหม่.email, ใหม่.password);
    expect(await สถานะหลังเข้าระบบ(browser, ใหม่), "หลังสร้างใหม่: คุกกี้ต้องเป็นของบัญชีใหม่ (ไม่ใช่ 401 ของบัญชีที่ลบแล้ว)").toBe(200);
  } finally { await ส.ลบ(); }
});

test("[auth] เข้าระบบด้วยคุกกี้: ใบผ่านที่จำไว้ใกล้หมด (11 นาที) + บัญชีเดิมถูกลบ รหัสผ่านเดิม → ต่ออายุไม่ได้ ล็อกอินใหม่ ไม่ส่งคุกกี้ที่ใช้ไม่ได้", async ({ browser }) => {
  expect(COOKIE_AUTH, "ข้อนี้ต้องรันโหมด api (ห้ามข้าม · บอสสั่ง 30 พ.ย. 69)").toBe(true);
  const ส = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  try {
    expect(await สถานะหลังเข้าระบบ(browser, ส.บัญชี), "ก่อนลบ: คุกกี้ใช้ได้").toBe(200);
    await สร้างบัญชีใหม่อีเมลเดิม(ส.รหัส, ส.บัญชี.email, ส.บัญชี.password);
    expect(await สถานะหลังเข้าระบบ(browser, ส.บัญชี, 11), "หลังหมดอายุ + บัญชีใหม่: คุกกี้ใช้ได้").toBe(200);
  } finally { await ส.ลบ(); }
});
