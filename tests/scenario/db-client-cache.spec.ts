import { test, expect } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { skipReason } from "./supabaseEnv";
import { SERVICE_ROLE_READY } from "./adminEnv";
import { db } from "./funcHelpers";
import { adminClient } from "./testDealers";
import { ข้อมูลงานครบชุด } from "./hqQuoteFixture";
import { สร้างสาขาของข้อ } from "./ownDealer";

// ── ตัวช่วย db() ต้องไม่คืนการล็อกอินเก่าที่ใช้ไม่ได้แล้ว (คิวรอบหน้า · คนรวมงาน round:add 27 พ.ย. 69 · บอสสั่ง "ต้องมีข้อพิสูจน์ว่าแบบเดิมตก แบบใหม่ผ่าน") ──
//   เหตุจริง รอบตรวจ deploy39: hq-quote-save-stale ตกครั้งแรก 42501 "permission denied for table leads" (คำขอไปในนาม anon)
//   ยืนยันจากบันทึกล็อกอินของฐานทดสอบ: ZTKFB สร้าง+ล็อกอิน 12:17:33 (calendar-create · worker 3) → ลบ 12:17:53
//   → สร้างใหม่ 12:28:26 (hq-quote-save-stale · worker 3) ไม่มีการล็อกอิน = db() คืน client ของ 12:17 (ใบผ่าน 10 นาทีหมดแล้ว · บัญชีเดิมถูกลบ)
//   จำลองตรงตัวด้วยการลบบัญชีแล้วสร้างใหม่อีเมลเดิม:
//     ก) รหัสผ่านใหม่ (แบบที่สาขาของข้อสร้างจริง) — ไม่ต้องรอเวลา
//     ข) รหัสผ่านเดิม + เวลาผ่านไป 11 นาที (เลื่อนนาฬิกาของตัวรันเฉพาะตอนเรียก db() · คืนทันที) — ทางตรวจอายุการล็อกอิน
//   ตกบนโค้ดเดิม (db() จำตามอีเมลอย่างเดียว ไม่ตรวจอายุ): ทั้ง 2 ข้อได้ client เก่า → เพิ่มลีดไม่ได้
test.skip(() => skipReason() !== "" || !SERVICE_ROLE_READY, skipReason() || "ต้องมีกุญแจฝั่งเซิร์ฟเวอร์");
test.setTimeout(120_000);

const admin = adminClient();
const ฐานเลข = 1_880_000_000 + Math.floor(Math.random() * 400_000) * 100;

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

const เพิ่มลีด = async (sb: SupabaseClient, รหัส: string, เลข: number) => {
  const บริษัท = `ZZTEST db ซ้ำ ${รหัส} ${เลข % 100}`;
  return (await sb.from("leads").insert({ id: `#L-${เลข}`, num_id: เลข, dealer_code: รหัส, company: บริษัท, name: บริษัท, contact: "ผู้ทดสอบ",
    phone: `000-000-${String(820 + (เลข % 100)).padStart(4, "0")}`, province: "ตราด", status: "BULLET", ...ข้อมูลงานครบชุด })).error;
};

test("[db] db(): บัญชีถูกลบแล้วสร้างใหม่อีเมลเดิม รหัสผ่านใหม่ → ล็อกอินใหม่ ไม่ใช้ client เก่า (แบบ ZTKFB รอบ deploy39)", async () => {
  const ส = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  try {
    const เก่า = await db(ส.บัญชี);
    expect(await เพิ่มลีด(เก่า, ส.รหัส, ฐานเลข + 1), "ก่อนลบ: client แรกเพิ่มลีดได้").toBeNull();
    const ใหม่ = { email: ส.บัญชี.email, password: `${ส.บัญชี.password}-ใหม่` };
    await สร้างบัญชีใหม่อีเมลเดิม(ส.รหัส, ใหม่.email, ใหม่.password);
    const sb = await db(ใหม่);
    expect(await เพิ่มลีด(sb, ส.รหัส, ฐานเลข + 2), "หลังสร้างใหม่: เพิ่มลีดได้ (ไม่ใช่ anon / บัญชีที่ลบแล้ว)").toBeNull();
    expect(sb, "บัญชีใหม่ต้องได้ client ใหม่").not.toBe(เก่า);
  } finally { await ส.ลบ(); }
});

test("[db] db(): การล็อกอินที่จำไว้หมดอายุ (11 นาที) + บัญชีเดิมถูกลบ รหัสผ่านเดิม → ล็อกอินใหม่ ไม่ส่งในนาม anon", async () => {
  const ส = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  const จริง = Date.now;
  try {
    const เก่า = await db(ส.บัญชี);
    expect(await เพิ่มลีด(เก่า, ส.รหัส, ฐานเลข + 3), "ก่อนลบ: client แรกเพิ่มลีดได้").toBeNull();
    await สร้างบัญชีใหม่อีเมลเดิม(ส.รหัส, ส.บัญชี.email, ส.บัญชี.password);
    // เวลาผ่านไป 11 นาที (ฐานทดสอบตั้งอายุใบผ่าน 10 นาที · supabase/config.toml jwt_expiry) — เลื่อนเฉพาะตอน db() ตัดสิน แล้วคืนนาฬิกาจริงทันที
    const t0 = จริง();
    Date.now = () => t0 + 11 * 60_000;
    let sb: SupabaseClient;
    try { sb = await db(ส.บัญชี); } finally { Date.now = จริง; }
    expect(await เพิ่มลีด(sb, ส.รหัส, ฐานเลข + 4), "หลังหมดอายุ: เพิ่มลีดได้").toBeNull();
    expect(sb, "ใบผ่านที่จำไว้หมดอายุ = ต้องล็อกอินใหม่").not.toBe(เก่า);
  } finally { Date.now = จริง; await ส.ลบ(); }
});
