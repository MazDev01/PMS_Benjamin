// ── ดีลเลอร์แก้บัญชีเอง → ครบโควตาอีเมลเป็นคำขอ → สำนักงานใหญ่อนุมัติ/ปฏิเสธ (ครบวงที่เซิร์ฟเวอร์) ──
//
// เดิมไม่มีเทสต์ไหนแตะ /api/admin/dealers/account-requests เลย (ตรวจ 15 ก.ย. 69)
// กติกา (บอสตัดสิน 1 ธ.ค. 69 "รหัสผ่านไม่จำกัด อีเมลคง 2 ครั้ง" · lib/accountQuota.ts):
//   เปลี่ยนรหัสผ่านเองได้ไม่จำกัด ไม่นับโควตา · แก้อีเมลเข้าระบบเองได้ 2 ครั้ง · อีเมลครั้งที่ 3 = คำขอรอ HQ อนุมัติ
// สิ่งที่ต้องพิสูจน์:
//   1) กติกาเดียวทั้งระบบ: รหัสมีช่องว่าง/สั้น ถูกปฏิเสธ · อีเมลใหม่ = อีเมลเดิม ถูกปฏิเสธ (ไม่กินโควตา)
//   2) แก้อีเมลครบ 2 ครั้งแล้ว เปลี่ยนรหัสผ่านครั้งที่ 3 และ 4 ยังมีผลทันที ไม่ต้องขอ HQ · ไม่กินโควตา
//      (ตกบนโค้ดเดิม: รหัสผ่านครั้งที่ 3 กลายเป็นคำขอ applied = false)
//   3) แก้อีเมลครั้งที่ 3 = คำขอ ยังไม่แตะบัญชี · อนุมัติแล้วเข้าด้วยอีเมลใหม่ได้จริง · ประวัติไม่นับโควตา · อนุมัติซ้ำได้ 409
//   4) ปฏิเสธแล้วดีลเลอร์เห็นผล (lastRejected) · บัญชีไม่เปลี่ยน
//   5) HQ คืนสิทธิ์ → นับอีเมลใหม่ · ประวัติเดิมยังอยู่ · ดีลเลอร์คืนเองไม่ได้ · คืนแล้วแก้อีเมลมีผลทันที
import { test, expect, type APIRequestContext, type APIResponse } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ADMIN, SUPABASE_URL, SUPABASE_ANON, skipReason } from "./supabaseEnv";
import { ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY } from "./adminEnv";
import { HQ_ORIGIN, db, ลูกค้าเป้าหมายรองรับสาขา } from "./funcHelpers";

test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.setTimeout(180_000);
test.describe.configure({ mode: "serial" });

const CODE = "ZTR";
const EMAIL = "zztest-dealer-request@example.test";
const EMAIL_อนุมัติ = "zztest-dealer-request-2@example.test";
const EMAIL_ปฏิเสธ = "zztest-dealer-request-3@example.test";
const EMAIL_หลังคืน = "zztest-dealer-request-4@example.test";
const อีเมลทั้งหมด = [EMAIL, EMAIL_อนุมัติ, EMAIL_ปฏิเสธ, EMAIL_หลังคืน];
const PASSWORD = "ZZtest-Req-2569";
const admin = createClient(ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function purge() {
  const { data: profs } = await admin.from("profiles").select("id").eq("dealer_code", CODE);
  for (const p of profs ?? []) await admin.auth.admin.deleteUser(String(p.id)).catch(() => {});
  for (const t of ["dealer_login_secrets", "dealer_settings", "dealer_account_changes", "dealer_account_requests"]) {
    await admin.from(t).delete().eq("dealer_code", CODE).then(() => {}, () => {});
  }
  await admin.from("dealers").delete().eq("code", CODE);
  const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  for (const u of users?.users ?? []) if (อีเมลทั้งหมด.includes(u.email ?? "")) await admin.auth.admin.deleteUser(u.id).catch(() => {});
  await admin.from("dealer_prospects").delete().like("name", `%ผู้สนใจ-${CODE}`);
}
test.beforeAll(purge);
test.afterAll(purge);

const hqToken = async () => (await (await db(ADMIN)).auth.getSession()).data.session?.access_token ?? "";
async function dealerToken(password: string, email = EMAIL) {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return { token: data.session?.access_token ?? "", error };
}
const ยิงบัญชี = (request: APIRequestContext, token: string, data: Record<string, unknown>) =>
  request.post(`${HQ_ORIGIN}/api/account`, { headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, data });
const สถานะ = async (request: APIRequestContext, token: string) =>
  (await request.get(`${HQ_ORIGIN}/api/account`, { headers: { authorization: `Bearer ${token}` } })).json() as Promise<{
    selfChangesUsed: number; selfChangesLimit: number; pending: { id: string; kind: string } | null; lastRejected?: { reason?: string } | null;
  }>;
const ตัดสิน = (request: APIRequestContext, token: string, id: string, action: "approve" | "reject", reason?: string) =>
  request.patch(`${HQ_ORIGIN}/api/admin/dealers/account-requests`, {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, data: { id, action, reason },
  });
// เพดานความถี่ของเส้นทางเปลี่ยนบัญชี 5 ครั้ง/5 นาทีต่อบัญชี (เท่าเว็บจริง · ห้ามเพิ่ม) — ข้อนี้ยิง 7 ครั้งตามขั้น จึงล้างตัวนับของบัญชีนี้
//   ระหว่างขั้น (แบบเดียวกับ impersonate.spec / admin-route-hardening.spec) ไม่ได้เปลี่ยนเพดาน
async function ล้างเพดาน() {
  const { data } = await admin.from("profiles").select("id").eq("dealer_code", CODE);
  for (const p of data ?? []) expect((await admin.from("rate_limits").delete().eq("key", `dealer-account-change:${p.id}`)).error).toBeNull();
}
const ผล = async (r: APIResponse) => { expect(r.status(), await r.text()).toBe(200); return r.json() as Promise<{ applied: boolean; message: string }>; };

// ชื่อข้อคงเดิม (อยู่ใน scripts/shared-baseline-allowlist.json · รายการลดได้อย่างเดียว) — เนื้อข้อตามกติกา 1 ธ.ค. 69: รหัสผ่านไม่จำกัด · อีเมลครบ 2 ครั้งเป็นคำขอ
test("[api] แก้เองตามกติกา → ครบโควตาเป็นคำขอ → อนุมัติมีผลจริง → ปฏิเสธแล้วดีลเลอร์เห็นผล", async ({ request }) => {
  const hq = await hqToken();
  const สร้าง = await request.post(`${HQ_ORIGIN}/api/admin/dealers`, {
    headers: { authorization: `Bearer ${hq}`, "content-type": "application/json" },
    data: { code: CODE, name: "ZZTEST สาขาคำขอบัญชี", province: "ระยอง", region: "ตะวันออก", revenueTarget: 0,
            email: EMAIL, password: PASSWORD, prospectId: await ลูกค้าเป้าหมายรองรับสาขา(CODE) },
  });
  test.skip(สร้าง.status() === 501, "เครื่องนี้ยังไม่ได้ตั้ง service_role");
  expect(สร้าง.status(), await สร้าง.text()).toBe(200);

  const { token, error } = await dealerToken(PASSWORD);
  expect(error, "ดีลเลอร์ต้องเข้าด้วยรหัสที่ตั้งตอนสร้างได้").toBeNull();
  const ก่อน = await สถานะ(request, token);
  // ใบ 0165 ลงทุกฐานแล้ว — ไม่มีช่องนี้ = ตก ไม่ใช่ข้าม (บอสสั่ง 11 พ.ย. 69)
  expect("selfChangesUsed" in ก่อน, "ฐานข้อมูลนี้ไม่มีตารางบัญชีดีลเลอร์ (ใบ 0165)").toBe(true);
  expect(ก่อน.selfChangesLimit, "แก้อีเมลเองได้ 2 ครั้ง").toBe(2);

  // ── 1) กติกาเดียวทั้งระบบ — ถูกปฏิเสธต้องไม่กินโควตา ──
  const เว้นวรรค = await ยิงบัญชี(request, token, { currentPassword: PASSWORD, password: "มี ช่องว่าง 12345" });
  expect(เว้นวรรค.status(), "รหัสมีช่องว่างต้องถูกปฏิเสธ").toBe(400);
  const อีเมลเดิม = await ยิงบัญชี(request, token, { currentPassword: PASSWORD, email: EMAIL.toUpperCase() });
  expect(อีเมลเดิม.status(), "อีเมลใหม่ = อีเมลเดิม ต้องถูกปฏิเสธ").toBe(400);
  expect((await สถานะ(request, token)).selfChangesUsed, "คำขอที่ถูกปฏิเสธต้องไม่กินโควตา").toBe(0);

  // ── 2) แก้อีเมลเองครบ 2 ครั้ง (บันทึกตรงให้เร็ว) → เปลี่ยนรหัสผ่านครั้งที่ 3 และ 4 ยังมีผลทันที ──
  expect((await admin.from("dealer_account_changes").insert([
    { dealer_code: CODE, kind: "email", by_self: true }, { dealer_code: CODE, kind: "email", by_self: true },
  ])).error).toBeNull();
  await ล้างเพดาน();
  expect((await สถานะ(request, token)).selfChangesUsed, "แก้อีเมลไปแล้ว 2 ครั้ง").toBe(2);
  const รหัส3 = "ZZtest-Pw3-2569", รหัส4 = "ZZtest-Pw4-2569";
  const ครั้ง3 = await ผล(await ยิงบัญชี(request, token, { currentPassword: PASSWORD, password: รหัส3 }));
  expect(ครั้ง3.applied, `เปลี่ยนรหัสผ่านครั้งที่ 3 ต้องมีผลทันที ไม่ต้องขอ HQ (${ครั้ง3.message})`).toBe(true);
  expect(ครั้ง3.message).toContain("ไม่จำกัด");
  const เข้า3 = await dealerToken(รหัส3);
  expect(เข้า3.error, "เข้าด้วยรหัสผ่านครั้งที่ 3 ได้ทันที").toBeNull();
  const ครั้ง4 = await ผล(await ยิงบัญชี(request, เข้า3.token, { currentPassword: รหัส3, password: รหัส4 }));
  expect(ครั้ง4.applied, "เปลี่ยนรหัสผ่านครั้งที่ 4 ต้องมีผลทันที").toBe(true);
  const เข้า4 = await dealerToken(รหัส4);
  expect(เข้า4.error, "เข้าด้วยรหัสผ่านครั้งที่ 4 ได้ทันที").toBeNull();
  const หลังรหัส = await สถานะ(request, เข้า4.token);
  expect(หลังรหัส.selfChangesUsed, "เปลี่ยนรหัสผ่านไม่กินโควตาอีเมล").toBe(2);
  expect(หลังรหัส.pending, "เปลี่ยนรหัสผ่านไม่สร้างคำขอ").toBeNull();
  const { count: รหัสแก้เอง } = await admin.from("dealer_account_changes").select("id", { count: "exact", head: true })
    .eq("dealer_code", CODE).eq("by_self", true).eq("kind", "password");
  expect(รหัสแก้เอง, "HQ ยังเห็นประวัติการเปลี่ยนรหัสผ่านทั้ง 2 ครั้ง").toBe(2);

  // ── 3) แก้อีเมลครั้งที่ 3 = คำขอ ยังไม่มีผล → อนุมัติ → มีผลจริง · ประวัติไม่นับโควตา · อนุมัติซ้ำได้ 409 ──
  const ขอ = await ผล(await ยิงบัญชี(request, เข้า4.token, { currentPassword: รหัส4, email: EMAIL_อนุมัติ }));
  expect(ขอ.applied, "แก้อีเมลครั้งที่ 3 ต้องเป็นคำขอ ยังไม่มีผล").toBe(false);
  expect((await dealerToken(รหัส4, EMAIL_อนุมัติ)).error, "ก่อนอนุมัติ อีเมลใหม่ต้องยังเข้าไม่ได้").not.toBeNull();
  const ค้าง = (await สถานะ(request, เข้า4.token)).pending;
  expect(ค้าง?.kind, "ต้องมีคำขอเปลี่ยนอีเมลค้าง").toBe("email");
  const อนุมัติ = await ตัดสิน(request, hq, ค้าง!.id, "approve");
  expect(อนุมัติ.status(), await อนุมัติ.text()).toBe(200);
  const หลังอนุมัติ = await dealerToken(รหัส4, EMAIL_อนุมัติ);
  expect(หลังอนุมัติ.error, "อนุมัติแล้วต้องเข้าด้วยอีเมลใหม่ได้").toBeNull();
  const { data: ใบ } = await admin.from("dealer_account_requests").select("status, secret").eq("id", ค้าง!.id).single();
  expect(ใบ?.status).toBe("approved");
  expect(ใบ?.secret ?? null, "คำขอเปลี่ยนอีเมลไม่เก็บรหัสผ่าน").toBeNull();
  const { count: ไม่นับ } = await admin.from("dealer_account_changes").select("id", { count: "exact", head: true })
    .eq("dealer_code", CODE).eq("by_self", false);
  expect(ไม่นับ, "การเปลี่ยนจากการอนุมัติต้องมีประวัติแบบไม่นับโควตา").toBe(1);
  expect((await ตัดสิน(request, hq, ค้าง!.id, "approve")).status(), "ตัดสินซ้ำต้องได้ 409").toBe(409);

  // ── 4) ขอเปลี่ยนอีเมลอีกใบแล้วปฏิเสธ → ดีลเลอร์เห็นผล · บัญชีไม่เปลี่ยน ──
  await ล้างเพดาน();
  const ขอรอบสอง = await ผล(await ยิงบัญชี(request, หลังอนุมัติ.token, { currentPassword: รหัส4, email: EMAIL_ปฏิเสธ }));
  expect(ขอรอบสอง.applied).toBe(false);
  const ค้างสอง = (await สถานะ(request, หลังอนุมัติ.token)).pending;
  expect(ค้างสอง).not.toBeNull();
  expect((await ตัดสิน(request, hq, ค้างสอง!.id, "reject", "ZZTEST ขอยืนยันตัวตนทางโทรศัพท์ก่อน")).status()).toBe(200);
  const เห็นผล = await สถานะ(request, หลังอนุมัติ.token);
  expect(เห็นผล.pending, "ปฏิเสธแล้วต้องไม่มีคำขอค้าง").toBeNull();
  expect(เห็นผล.lastRejected?.reason, "ดีลเลอร์ต้องเห็นว่าคำขอถูกปฏิเสธพร้อมเหตุผล").toBe("ZZTEST ขอยืนยันตัวตนทางโทรศัพท์ก่อน");
  expect((await dealerToken(รหัส4, EMAIL_อนุมัติ)).error, "ปฏิเสธแล้วบัญชีเดิมต้องยังใช้ได้").toBeNull();

  // ── 5) คืนสิทธิ์แก้อีเมลเอง (บอสสั่ง 15 ก.ย. 69) → เริ่มนับใหม่ · ประวัติเดิมยังอยู่ · ดีลเลอร์คืนเองไม่ได้ ──
  const ดูสิทธิ์ = async () => (await request.get(`${HQ_ORIGIN}/api/admin/dealers/self-quota?code=${CODE}`,
    { headers: { authorization: `Bearer ${hq}` } })).json() as Promise<{ used: number; limit: number }>;
  expect(await ดูสิทธิ์(), "HQ ต้องเห็นว่าแก้อีเมลครบแล้ว (รหัสผ่านไม่นับ)").toEqual({ used: 2, limit: 2 });
  const ดีลเลอร์คืนเอง = await request.post(`${HQ_ORIGIN}/api/admin/dealers/self-quota?code=${CODE}`,
    { headers: { authorization: `Bearer ${หลังอนุมัติ.token}` } });
  expect(ดีลเลอร์คืนเอง.status(), "ดีลเลอร์ต้องคืนสิทธิ์ให้ตัวเองไม่ได้").toBe(403);

  const คืน = await request.post(`${HQ_ORIGIN}/api/admin/dealers/self-quota?code=${CODE}`, { headers: { authorization: `Bearer ${hq}` } });
  expect(คืน.status(), await คืน.text()).toBe(200);
  expect((await ดูสิทธิ์()).used, "คืนแล้วต้องเริ่มนับใหม่").toBe(0);
  expect((await สถานะ(request, หลังอนุมัติ.token)).selfChangesUsed, "ฝั่งดีลเลอร์ต้องเห็นสิทธิ์กลับมาด้วย").toBe(0);
  const { count: ประวัติแก้เอง } = await admin.from("dealer_account_changes").select("id", { count: "exact", head: true })
    .eq("dealer_code", CODE).eq("by_self", true);
  expect(ประวัติแก้เอง, "ประวัติการแก้เองเดิมต้องยังอยู่ (อีเมล 2 + รหัสผ่าน 2)").toBe(4);
  const { data: บันทึก } = await admin.from("audit_log").select("action, target").eq("action", "คืนสิทธิ์แก้บัญชีเองให้ดีลเลอร์")
    .like("target", `${CODE}%`).limit(1);
  expect(บันทึก ?? [], "ต้องบันทึกว่าใครคืนสิทธิ์ให้สาขาไหน").toHaveLength(1);
  expect((await request.post(`${HQ_ORIGIN}/api/admin/dealers/self-quota?code=${CODE}`, { headers: { authorization: `Bearer ${hq}` } })).status(),
    "ไม่มีสิทธิ์ที่ใช้ไป คืนซ้ำได้ 409").toBe(409);

  // คืนแล้วแก้อีเมลเองมีผลทันที ไม่กลายเป็นคำขอ
  const แก้หลังคืน = await ผล(await ยิงบัญชี(request, หลังอนุมัติ.token, { currentPassword: รหัส4, email: EMAIL_หลังคืน }));
  expect(แก้หลังคืน.applied, "คืนสิทธิ์แล้วต้องแก้อีเมลเองได้ทันที").toBe(true);
  expect((await dealerToken(รหัส4, EMAIL_หลังคืน)).error, "เข้าด้วยอีเมลที่แก้หลังคืนสิทธิ์ได้").toBeNull();
});
