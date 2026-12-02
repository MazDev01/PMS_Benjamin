// ── รหัสผ่านไม่ผ่านการอนุมัติของ HQ ในทุกกรณี (บอสตัดสิน 2 ธ.ค. 69 "ไม่ต้องขออนุมัติให้เปลี่ยนรหัสผ่านได้เลย") ──
//
// เดิม (ถึง 70221f76): มีคำขอแก้อีเมลค้าง = /api/account ตอบ 409 กันทุกชนิด รวมเปลี่ยนรหัสผ่าน
//   และคำขอแบบอีเมล+รหัสผ่าน ตอน HQ อนุมัติ เอารหัสในคำขอไปทับรหัสที่ดีลเลอร์ใช้อยู่
// สิ่งที่ต้องพิสูจน์ (ครบวงที่เซิร์ฟเวอร์ · ล็อกอินจริง):
//   1) คำขอค้าง → แก้อีเมล / อีเมล+รหัส ยัง 409 · รหัสไม่เปลี่ยน
//   2) คำขอค้าง → เปลี่ยนรหัสผ่านอย่างเดียวมีผลทันที (ยังต้องใส่รหัสเดิม · บันทึกประวัติ)
//   3) คำขอเก่าแบบอีเมล+รหัส (รหัสเก่าในคำขอ) → HQ อนุมัติ = มีผลเฉพาะอีเมล ไม่ทับรหัสที่ดีลเลอร์เพิ่งเปลี่ยน
//   4) คำขอใหม่: อีเมล+รหัสพร้อมกันเมื่อโควตาอีเมลครบ = รหัสมีผลทันที · คำขอเก็บเฉพาะอีเมล (ไม่มีรหัส)
import { test, expect, type APIRequestContext, type APIResponse } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ADMIN, SUPABASE_URL, SUPABASE_ANON, skipReason } from "./supabaseEnv";
import { ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY } from "./adminEnv";
import { HQ_ORIGIN, db, ลูกค้าเป้าหมายรองรับสาขา } from "./funcHelpers";

test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.setTimeout(180_000);

// รหัสสาขาของไฟล์นี้ต้องไม่ซ้ำไฟล์อื่น — ไฟล์รันพร้อมกัน ขั้นล้าง (purge) ของอีกไฟล์จะลบบัญชีกลางข้อ
//   (ครั้งแรกใช้ ZTP ชน dealer-password-change-relogin.spec → ตกทั้งคู่ "รหัสผ่านปัจจุบันไม่ถูกต้อง" / "Invalid login credentials")
const CODE = "ZPW";
const EMAIL = "zztest-pw-pending@example.test";
const EMAIL_คำขอเก่า = "zztest-pw-pending-2@example.test";
const EMAIL_คำขอใหม่ = "zztest-pw-pending-3@example.test";
const อีเมลทั้งหมด = [EMAIL, EMAIL_คำขอเก่า, EMAIL_คำขอใหม่];
const PASSWORD = "ZZtest-PwPend-2569";
const admin = createClient(ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function purge() {
  const { data: profs } = await admin.from("profiles").select("id").eq("dealer_code", CODE);
  for (const p of profs ?? []) expect((await admin.auth.admin.deleteUser(String(p.id))).error).toBeNull();
  for (const t of ["dealer_login_secrets", "dealer_settings", "dealer_account_changes", "dealer_account_requests"]) {
    expect((await admin.from(t).delete().eq("dealer_code", CODE)).error, `ล้าง ${t}`).toBeNull();
  }
  expect((await admin.from("dealers").delete().eq("code", CODE)).error).toBeNull();
  const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  for (const u of users?.users ?? []) if (อีเมลทั้งหมด.includes(u.email ?? "")) expect((await admin.auth.admin.deleteUser(u.id)).error).toBeNull();
  expect((await admin.from("dealer_prospects").delete().like("name", `%ผู้สนใจ-${CODE}`)).error).toBeNull();
}
test.beforeAll(purge);
test.afterAll(purge);

const hqToken = async () => (await (await db(ADMIN)).auth.getSession()).data.session?.access_token ?? "";
async function เข้า(password: string, email = EMAIL) {
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return { token: data.session?.access_token ?? "", error };
}
const ยิงบัญชี = (request: APIRequestContext, token: string, data: Record<string, unknown>) =>
  request.post(`${HQ_ORIGIN}/api/account`, { headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, data });
const สถานะ = async (request: APIRequestContext, token: string) =>
  (await request.get(`${HQ_ORIGIN}/api/account`, { headers: { authorization: `Bearer ${token}` } })).json() as Promise<{
    selfChangesUsed: number; pending: { id: string; kind: string } | null;
  }>;
// เพดานความถี่ 5 ครั้ง/5 นาทีต่อบัญชี (เท่าเว็บจริง · ห้ามเพิ่ม) — ล้างตัวนับของบัญชีนี้ระหว่างขั้น (แบบ dealer-account-requests.spec)
async function ล้างเพดาน() {
  const { data } = await admin.from("profiles").select("id").eq("dealer_code", CODE);
  for (const p of data ?? []) expect((await admin.from("rate_limits").delete().eq("key", `dealer-account-change:${p.id}`)).error).toBeNull();
}
const ผล = async (r: APIResponse) => { expect(r.status(), await r.text()).toBe(200); return r.json() as Promise<{ applied: boolean; pending: boolean; message: string }>; };

test("[api] คำขอแก้อีเมลค้าง → เปลี่ยนรหัสผ่านได้ทันที · อนุมัติคำขอเก่าแบบอีเมล+รหัสไม่ทับรหัสใหม่", async ({ request }) => {
  const hq = await hqToken();
  const สร้าง = await request.post(`${HQ_ORIGIN}/api/admin/dealers`, {
    headers: { authorization: `Bearer ${hq}`, "content-type": "application/json" },
    data: { code: CODE, name: "ZZTEST สาขารหัสระหว่างคำขอ", province: "ระยอง", region: "ตะวันออก", revenueTarget: 0,
            email: EMAIL, password: PASSWORD, prospectId: await ลูกค้าเป้าหมายรองรับสาขา(CODE) },
  });
  test.skip(สร้าง.status() === 501, "เครื่องนี้ยังไม่ได้ตั้ง service_role");   // ข้ามตั้งใจ: สภาพแวดล้อม (เครื่องไม่มีกุญแจ)
  expect(สร้าง.status(), await สร้าง.text()).toBe(200);

  // สำเนารหัสที่ HQ ตั้งตอนสร้าง (เข้ารหัสแล้ว) = "รหัสเก่าในคำขอ" ของคำขอรุ่นก่อน 2 ธ.ค. 69
  const { data: สำเนาเดิม } = await admin.from("dealer_login_secrets").select("secret").eq("dealer_code", CODE).single();
  expect(สำเนาเดิม?.secret, "ต้องมีสำเนารหัสตอนสร้าง (DEALER_SECRET_KEY)").toBeTruthy();

  // แก้อีเมลเองครบ 2 ครั้งแล้ว + คำขอเก่าแบบอีเมล+รหัส ค้างอยู่ (รหัสในคำขอ = PASSWORD)
  expect((await admin.from("dealer_account_changes").insert([
    { dealer_code: CODE, kind: "email", by_self: true }, { dealer_code: CODE, kind: "email", by_self: true },
  ])).error).toBeNull();
  const { data: ใบเก่า, error: ใบเก่าErr } = await admin.from("dealer_account_requests")
    .insert({ dealer_code: CODE, kind: "both", new_email: EMAIL_คำขอเก่า, secret: สำเนาเดิม!.secret }).select("id").single();
  expect(ใบเก่าErr).toBeNull();

  const { token } = await เข้า(PASSWORD);
  expect((await สถานะ(request, token)).pending?.kind, "ต้องเห็นคำขอค้าง").toBe("both");

  // ── 1) คำขอค้าง → แก้อีเมลซ้อน / อีเมล+รหัส ยังถูกกัน ──
  await ล้างเพดาน();
  const อีเมลซ้อน = await ยิงบัญชี(request, token, { currentPassword: PASSWORD, email: EMAIL_คำขอใหม่ });
  expect(อีเมลซ้อน.status(), "แก้อีเมลซ้อนระหว่างคำขอค้างต้อง 409").toBe(409);
  const สองอย่างซ้อน = await ยิงบัญชี(request, token, { currentPassword: PASSWORD, email: EMAIL_คำขอใหม่, password: "ZZtest-PwX-2569" });
  expect(สองอย่างซ้อน.status(), "อีเมล+รหัสระหว่างคำขอค้างต้อง 409").toBe(409);
  expect((await เข้า("ZZtest-PwX-2569")).error, "ถูกกันทั้งคำขอ รหัสต้องไม่เปลี่ยน").not.toBeNull();

  // ── 2) คำขอค้าง → เปลี่ยนรหัสผ่านอย่างเดียวมีผลทันที ──
  const ผิดรหัสเดิม = await ยิงบัญชี(request, token, { currentPassword: "ZZtest-ผิด-2569", password: "ZZtest-PwNew-2569" });
  expect(ผิดรหัสเดิม.status(), "ยังต้องใส่รหัสผ่านปัจจุบันถูก").toBe(400);
  const รหัสใหม่ = "ZZtest-PwNew-2569";
  const เปลี่ยน = await ผล(await ยิงบัญชี(request, token, { currentPassword: PASSWORD, password: รหัสใหม่ }));
  expect(เปลี่ยน.applied, `เปลี่ยนรหัสผ่านระหว่างคำขอค้างต้องมีผลทันที (${เปลี่ยน.message})`).toBe(true);
  const หลังเปลี่ยน = await เข้า(รหัสใหม่);
  expect(หลังเปลี่ยน.error, "เข้าด้วยรหัสใหม่ได้ทันที").toBeNull();
  expect((await สถานะ(request, หลังเปลี่ยน.token)).pending?.id, "คำขอเดิมยังค้างอยู่").toBe(String(ใบเก่า!.id));
  // สาขา ZPW สร้าง/ล้างโดยข้อนี้เท่านั้น — อ่านแถวของสาขานี้ตรง ๆ
  const { data: ประวัติรหัส } = await admin.from("dealer_account_changes").select("kind, by_self")
    .eq("dealer_code", CODE).eq("kind", "password");
  expect(ประวัติรหัส, "บันทึกประวัติการเปลี่ยนรหัสผ่าน (แก้เอง)").toEqual([{ kind: "password", by_self: true }]);

  // ── 3) HQ อนุมัติคำขอเก่า → มีผลเฉพาะอีเมล · รหัสใหม่ของดีลเลอร์ไม่ถูกทับ ──
  const อนุมัติ = await request.patch(`${HQ_ORIGIN}/api/admin/dealers/account-requests`, {
    headers: { authorization: `Bearer ${hq}`, "content-type": "application/json" }, data: { id: String(ใบเก่า!.id), action: "approve" },
  });
  expect(อนุมัติ.status(), await อนุมัติ.text()).toBe(200);
  expect((await เข้า(รหัสใหม่, EMAIL_คำขอเก่า)).error, "อีเมลใหม่ + รหัสที่ดีลเลอร์เปลี่ยนเอง ต้องเข้าได้").toBeNull();
  expect((await เข้า(PASSWORD, EMAIL_คำขอเก่า)).error, "รหัสเก่าในคำขอต้องไม่ถูกนำมาใช้").not.toBeNull();
  const { data: สำเนาหลัง } = await admin.from("dealer_login_secrets").select("secret").eq("dealer_code", CODE).single();
  expect(สำเนาหลัง?.secret, "สำเนารหัสที่ HQ เปิดดูต้องเป็นรหัสปัจจุบัน ไม่ใช่รหัสในคำขอ").not.toBe(สำเนาเดิม!.secret);
  const { data: ประวัติอนุมัติ } = await admin.from("dealer_account_changes").select("kind").eq("dealer_code", CODE).eq("by_self", false);
  expect(ประวัติอนุมัติ, "ประวัติการอนุมัติบันทึกเฉพาะอีเมล").toEqual([{ kind: "email" }]);

  // ── 4) คำขอใหม่: อีเมล+รหัสพร้อมกันเมื่อโควตาอีเมลครบ → รหัสมีผลทันที · คำขอเก็บเฉพาะอีเมล ──
  await ล้างเพดาน();
  const { token: t2 } = await เข้า(รหัสใหม่, EMAIL_คำขอเก่า);
  const รหัสใหม่2 = "ZZtest-PwNew2-2569";
  const สองอย่าง = await ผล(await ยิงบัญชี(request, t2, { currentPassword: รหัสใหม่, email: EMAIL_คำขอใหม่, password: รหัสใหม่2 }));
  expect(สองอย่าง.applied, "รหัสผ่านมีผลทันที").toBe(true);
  expect(สองอย่าง.pending, "อีเมลเป็นคำขอ").toBe(true);
  expect((await เข้า(รหัสใหม่2, EMAIL_คำขอเก่า)).error, "เข้าด้วยรหัสใหม่ (อีเมลเดิม) ได้ทันที").toBeNull();
  expect((await เข้า(รหัสใหม่2, EMAIL_คำขอใหม่)).error, "อีเมลยังไม่เปลี่ยนจนกว่าจะอนุมัติ").not.toBeNull();
  const { data: ใบใหม่ } = await admin.from("dealer_account_requests").select("kind, secret").eq("dealer_code", CODE).eq("status", "pending").single();
  expect(ใบใหม่, "คำขอใหม่เป็นอีเมลอย่างเดียว ไม่เก็บรหัสผ่าน").toEqual({ kind: "email", secret: null });
});
