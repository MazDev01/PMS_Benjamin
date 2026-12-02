// ── ดีลเลอร์แก้อีเมล/รหัสผ่านเข้าระบบของตัวเอง (บอสสั่ง 28 ส.ค. 69) ─────────────────
//
// ทำไม route นี้อยู่ที่แอปสำนักงานใหญ่ ทั้งที่คนใช้คือดีลเลอร์:
//   คีย์ผู้ดูแล (service role) และกุญแจถอดรหัสสำเนารหัสผ่าน (DEALER_SECRET_KEY) อยู่ที่นี่ที่เดียว
//   ถ้าให้แอปดีลเลอร์เปลี่ยนบัญชีเองตรง ๆ สำนักงานใหญ่จะเปิดดูรหัสที่ดีลเลอร์ตั้งไม่ได้เลย
//   (แอปดีลเลอร์ยิงข้ามมาที่นี่พร้อมใบผ่านของตัวเอง — ดู accountRemote.ts)
//
// ด่านป้องกัน:
//   1) ต้องมีใบผ่านที่ใช้ได้ และเป็นบัญชี "ของสาขานั้นจริง" (เทียบ profiles.dealer_code)
//      — ห้ามเชื่อรหัสสาขาที่ส่งมากับคำขอ
//   2) ต้องกรอกรหัสผ่านปัจจุบันถูกต้อง (ยืนยันด้วยการล็อกอินซ้ำ) — กันคนที่มานั่งหน้าจอที่เปิดค้าง
//   3) จำกัดความถี่ · บันทึก audit ทุกครั้ง (สำนักงานใหญ่ต้องรู้ว่าใครเปลี่ยนอะไรเมื่อไหร่)
//   4) เปลี่ยนรหัสผ่านได้ไม่จำกัด · แก้อีเมลเองได้ 2 ครั้งตลอดอายุบัญชี — ครั้งที่ 3 ขึ้นไปกลายเป็น "คำขอ" ที่ยังไม่มีผล
//      (บอสตัดสิน 1 ธ.ค. 69 "รหัสผ่านไม่จำกัด อีเมลคง 2 ครั้ง" · กติกากลาง lib/accountQuota.ts · เดิมนับทุกการเปลี่ยนรวมกัน)
//      รหัสผ่านไม่ผ่านการอนุมัติในทุกกรณี — มีคำขอแก้อีเมลค้างก็เปลี่ยนรหัสผ่านได้ · คำขอเก็บเฉพาะอีเมล (บอสตัดสิน 2 ธ.ค. 69)
//   5) เข้าระบบครั้งแรก (บัญชีที่ HQ สร้างให้) ต้องตั้งรหัสใหม่ก่อน — ครั้งนั้นไม่นับสิทธิ์ข้อ 4 (บอสสั่ง 15 ก.ย. 69)

import { NextResponse, type NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkRateLimit } from "@pms/shared/lib/rateLimit";
import { auditLog, withErrors, อีเมลถูกใช้แล้ว, รหัสผ่านยังเข้าระบบได้ } from "@pms/shared/lib/adminRoute";
import { encryptSecret, dealerSecretReady } from "@pms/shared/lib/dealerSecret";
import { ตรวจรหัสผ่านใหม่ } from "@pms/shared/lib/passwordRule";
import { สถานะอีเมลติดต่อ, ส่งโค้ดยืนยันอีเมล, ยืนยันโค้ดอีเมล, ส่งโค้ดผู้รับแจ้งเตือน, ยืนยันโค้ดผู้รับแจ้งเตือน, ส่งอีเมลทดสอบ } from "@pms/shared/server/contactEmail";
import { ตั้งค่าไม่ครบ } from "@pms/shared/lib/configMissing";
import { อีเมลซ้ำ } from "@pms/shared/lib/emailTaken";
import { SELF_EMAIL_LIMIT, ชนิดที่นับโควตา, ต้องขออนุมัติ, ข้อความเปลี่ยนสำเร็จ, ข้อความเป็นคำขอ, กันระหว่างคำขอค้าง, ข้อความกันคำขอซ้อน, ข้อความรหัสมีผลอีเมลเป็นคำขอ } from "@pms/shared/lib/accountQuota";

export const runtime = "nodejs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
/** จำนวนครั้งที่ดีลเลอร์แก้อีเมลเองได้ตลอดอายุบัญชี — กติกากลางตัวเดียวกับหน้าจอ/โหมดตัวอย่าง (accountQuota.ts) */
const SELF_LIMIT = SELF_EMAIL_LIMIT;

/** แอปดีลเลอร์อยู่คนละที่อยู่กับแอปนี้ → ต้องอนุญาตข้ามต้นทางให้เฉพาะที่อยู่ที่เราตั้งไว้เท่านั้น */
function corsHeaders(req: NextRequest): Record<string, string> {
  const allow = (process.env.DEALER_APP_ORIGIN ?? "").split(",").map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get("origin") ?? "";
  const ok = allow.includes(origin);
  return {
    ...(ok ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "authorization,content-type",
  };
}
const json = (req: NextRequest, body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: corsHeaders(req) });

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

type ผู้เรียก = {
  admin: SupabaseClient; userId: string; email: string; dealerCode: string; name: string;
  /** app_metadata ของบัญชี (ผู้ใช้แก้เองไม่ได้) — ต้องพกของเดิมไปด้วยตอนอัปเดต ไม่งั้นค่าอื่นหาย */
  appMeta: Record<string, unknown>;
  /** บัญชีที่ HQ สร้างให้และยังไม่เคยตั้งรหัสของตัวเอง */
  mustChangePassword: boolean;
  /** บัญชีที่ HQ สร้างให้และยังไม่ได้ยืนยันอีเมลติดต่อ (ด่าน 1) — หน้าจอพาไปยืนยันหลังตั้งรหัส */
  mustVerifyEmail: boolean;
};

/** ตรวจใบผ่าน → คืนบัญชี "ของสาขา" ที่เรียกมา · ไม่ใช่ดีลเลอร์ = ปฏิเสธ */
async function ดีลเลอร์ที่เรียก(req: NextRequest): Promise<{ ok: true; who: ผู้เรียก } | { ok: false; res: NextResponse }> {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return { ok: false, res: json(req, { error: ตั้งค่าไม่ครบ("NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY", "account") }, 501) };
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { ok: false, res: json(req, { error: "unauthorized" }, 401) };

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  // getUser ถามระบบยืนยันตัวตนสด ๆ — app_metadata ที่ได้เป็นค่าปัจจุบัน ไม่ใช่ค่าที่ฝังในใบผ่านตอนออก
  const { data: caller, error } = await admin.auth.getUser(token);
  if (error || !caller.user) return { ok: false, res: json(req, { error: "unauthorized" }, 401) };

  const { data: prof, error: profErr } = await admin
    .from("profiles").select("dealer_code, name, status").eq("id", caller.user.id).maybeSingle();
  if (profErr) {
    console.error("[account] อ่านโปรไฟล์ผู้เรียกไม่สำเร็จ", profErr);
    return { ok: false, res: json(req, { error: "ตรวจสอบสิทธิ์ไม่สำเร็จชั่วคราว — ลองใหม่อีกครั้ง" }, 503) };
  }
  if (!prof || String(prof.status ?? "active") !== "active") {
    return { ok: false, res: json(req, { error: "บัญชีนี้ปิดใช้งานแล้ว — ติดต่อสำนักงานใหญ่" }, 403) };
  }
  const dealerCode = String(prof.dealer_code ?? "").trim().toUpperCase();
  if (!dealerCode) {
    return { ok: false, res: json(req, { error: "บัญชีนี้ไม่ได้สังกัดสาขา — เปลี่ยนจากหน้านี้ไม่ได้" }, 403) };
  }
  const appMeta = (caller.user.app_metadata ?? {}) as Record<string, unknown>;
  return { ok: true, who: {
    admin, userId: caller.user.id, email: caller.user.email ?? "", dealerCode, name: String(prof.name ?? ""),
    appMeta, mustChangePassword: appMeta.must_change_password === true, mustVerifyEmail: appMeta.must_verify_email === true,
  } };
}

/** ยืนยันรหัสผ่านปัจจุบันด้วยการล็อกอินซ้ำ (ไม่เก็บ session) */
async function รหัสปัจจุบันถูกไหม(email: string, password: string): Promise<boolean> {
  if (!ANON_KEY) return false;
  const sb = createClient(SUPABASE_URL, ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  return !error && !!data.session;
}

/** ยังไม่ได้ติดตั้งตาราง = ตอบให้รู้ว่าต้องรัน migration ไม่ใช่ปล่อยให้เห็น error ดิบของฐานข้อมูล */
// (ไม่ export — ไฟล์ route ของ Next อนุญาตให้ export เฉพาะ handler/ค่าตั้งค่าเท่านั้น)
class ยังไม่ได้ติดตั้ง extends Error {}

async function สรุปสถานะ(admin: SupabaseClient, dealerCode: string, email: string) {
  const [changes, pendingRes, rejectedRes, lastChangeRes] = await Promise.all([
    admin.from("dealer_account_changes")
      // สำนักงานใหญ่คืนสิทธิ์แล้ว (quota_reset_at · 0177) = ไม่นับ แต่ประวัติยังอยู่ · นับเฉพาะการเปลี่ยนอีเมล (รหัสผ่านไม่จำกัด · 1 ธ.ค. 69)
      .select("id", { count: "exact", head: true }).eq("dealer_code", dealerCode).eq("by_self", true).is("quota_reset_at", null)
      .in("kind", [...ชนิดที่นับโควตา]),
    admin.from("dealer_account_requests")
      .select("id, dealer_code, kind, new_email, status, requested_at")
      .eq("dealer_code", dealerCode).eq("status", "pending").maybeSingle(),
    // คำขอล่าสุดที่ถูกปฏิเสธ — หน้าอนุมัติบอก HQ ว่า "ดีลเลอร์จะเห็นว่าถูกปฏิเสธ" จึงต้องส่งให้ดีลเลอร์เห็นจริง
    admin.from("dealer_account_requests")
      .select("kind, new_email, requested_at, decided_at, reason")
      .eq("dealer_code", dealerCode).eq("status", "rejected")
      .order("decided_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("dealer_account_changes")
      .select("changed_at").eq("dealer_code", dealerCode)
      .order("changed_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  // มีการเปลี่ยนบัญชีหลังถูกปฏิเสธแล้ว = เรื่องนั้นจบไปแล้ว ไม่ต้องขึ้นเตือนค้างไว้
  const ปฏิเสธ = rejectedRes.data;
  const เปลี่ยนล่าสุด = lastChangeRes.data?.changed_at ? String(lastChangeRes.data.changed_at) : "";
  const lastRejected = ปฏิเสธ?.decided_at && (!เปลี่ยนล่าสุด || String(ปฏิเสธ.decided_at) > เปลี่ยนล่าสุด) ? {
    kind: ปฏิเสธ.kind, newEmail: ปฏิเสธ.new_email ?? undefined,
    requestedAt: String(ปฏิเสธ.requested_at), decidedAt: String(ปฏิเสธ.decided_at), reason: ปฏิเสธ.reason ?? undefined,
  } : null;
  // ⚠️ ต้อง "ล้มแบบปิดประตู" เมื่อยืนยันโควตาไม่ได้ — ไม่ใช่ปล่อยผ่านเป็น 0 ครั้ง
  //    ยังไม่ได้ติดตั้งตาราง PostgREST คืน count = null โดยไม่มี error (ไม่ใช่ 42P01 เสมอไป)
  //    ถ้าถือว่า "ใช้ไป 0 ครั้ง" ดีลเลอร์จะแก้บัญชีได้ไม่จำกัด และไม่มีบันทึกให้สำนักงานใหญ่เห็นเลย
  const ขาดตาราง = changes.count === null
    || [changes.error, pendingRes.error].some(e => e && (e.code === "42P01" || /does not exist|schema cache/i.test(e.message ?? "")));
  if (ขาดตาราง) throw new ยังไม่ได้ติดตั้ง("ระบบบัญชีดีลเลอร์ยังไม่พร้อมใช้งาน — ติดต่อสำนักงานใหญ่");
  const { count } = changes;
  const pending = pendingRes.data;
  return {
    email,
    selfChangesUsed: count ?? 0,
    selfChangesLimit: SELF_LIMIT,
    pending: pending ? {
      id: String(pending.id), dealerCode, kind: pending.kind,
      newEmail: pending.new_email ?? undefined, status: "pending" as const,
      requestedAt: String(pending.requested_at),
    } : null,
    lastRejected,
  };
}

// ── สถานะบัญชีของสาขาที่ล็อกอินอยู่ (อีเมล · โควตาที่เหลือ · คำขอที่ค้าง · ต้องตั้งรหัสครั้งแรกไหม) ──
export const GET = withErrors("dealer-account-state", async (req: NextRequest) => {
  const who = await ดีลเลอร์ที่เรียก(req);
  if (!who.ok) return who.res;
  const { admin, dealerCode, email, mustChangePassword, mustVerifyEmail, userId } = who.who;
  // อีเมลติดต่อ (ด่าน 1): อ่านพลาดไม่ทำให้สถานะบัญชีทั้งก้อนล้ม — ถือว่ายังไม่ยืนยัน แถบเตือนขึ้นแทน
  //   เริ่มอ่านพร้อมกับสรุปสถานะ ไม่ต่อคิว — ทุกหน้าของดีลเลอร์รอคำตอบนี้ก่อนแสดงเนื้อหา (ด่านตั้งรหัสครั้งแรก)
  const ติดต่อP = สถานะอีเมลติดต่อ(admin, userId).catch(e => { console.error("[account] อ่านอีเมลติดต่อไม่สำเร็จ", e); return { contactEmail: "", contactEmailVerified: false }; });

  // เส้นทางนี้คืนแค่สถานะ (อีเมล · โควตา · คำขอค้าง · คำขอล่าสุดที่ถูกปฏิเสธ) ไม่คืนรหัสผ่าน
  //   ดีลเลอร์ดูรหัสของตัวเองได้ที่ /api/account/reveal (ต้องยืนยันเลขทางอีเมล · บอสสั่ง 1 ก.ย. 69)
  //   mustChangePassword ต้องมาก่อนเสมอ แม้ตารางโควตายังไม่ได้ติดตั้ง — หน้าตั้งรหัสครั้งแรกอ่านค่านี้
  try {
    const [สรุป, ติดต่อ] = await Promise.all([สรุปสถานะ(admin, dealerCode, email), ติดต่อP]);
    return json(req, { ...สรุป, mustChangePassword, mustVerifyEmail, ...ติดต่อ });
  } catch (e) {
    if (e instanceof ยังไม่ได้ติดตั้ง) return json(req, { error: e.message, mustChangePassword, mustVerifyEmail, ...(await ติดต่อP) }, 501);
    throw e;
  }
});

// ── ขอเปลี่ยนอีเมล/รหัสผ่านของตัวเอง ──
export const POST = withErrors("dealer-account-change", async (req: NextRequest) => {
  const who = await ดีลเลอร์ที่เรียก(req);
  if (!who.ok) return who.res;
  const { admin, userId, email: อีเมลเดิม, dealerCode, name } = who.who;

  const body = (await req.json().catch(() => null)) as null | { op?: string; email?: string; password?: string; currentPassword?: string; code?: string; id?: number };
  // อีเมลติดต่อใช้โควตาแยก (พบ 14 ต.ค. 69 บนเส้นทางเว็บจริง): เดิมนับรวมกับการเปลี่ยนบัญชี 5 ครั้ง/5 นาที
  //   เข้าครั้งแรก = ตั้งรหัส (+ครั้งที่ไม่ผ่านกฎ) + ส่งโค้ด + ส่งใหม่ + กรอกผิด + ยืนยัน → ติด 429 ที่ขั้นสุดท้าย ต้องรอ 5 นาที
  //   ขั้นนี้มีตัวกันของตัวเองอยู่แล้ว (ส่งซ้ำได้ทุก 60 วินาที · กรอกโค้ดผิดได้จำกัดครั้งต่อโค้ด) — เพดานนี้กันยิงรัวเท่านั้น
  //   อีเมลผู้รับแจ้งเตือน (ใบ 0274) ใช้โควตาเดียวกับอีเมลติดต่อ — มีตัวกันของตัวเองเหมือนกัน (ส่งซ้ำทุก 60 วินาที · กรอกผิดจำกัดครั้ง)
  const อีเมลติดต่อ = ["contact-email-send", "contact-email-verify", "notify-recipient-send", "notify-recipient-verify", "notify-test"].includes(String(body?.op ?? ""));
  if (!(await checkRateLimit(admin, อีเมลติดต่อ ? `dealer-contact-email:${userId}` : `dealer-account-change:${userId}`, อีเมลติดต่อ ? 15 : 5, 300))) {
    return json(req, { error: อีเมลติดต่อ ? "ส่งคำขอถี่เกินไป — รอสักครู่แล้วลองใหม่" : "เปลี่ยนบัญชีถี่เกินไป — รอสักครู่แล้วลองใหม่" }, 429);
  }

  // ตั้งรหัสครั้งแรก (ไม่ต้องใส่รหัสเดิม · ไม่นับโควตา) ยกเลิกแล้ว — ไม่มีขั้นบังคับตั้งรหัส (บอสตัดสิน 19 ต.ค. 69)
  //   เปลี่ยนรหัสผ่านทางเดียว = ข้างล่าง (ต้องใส่รหัสเดิม · นับโควตา) · ข้อทดสอบ: tests/scenario/flow-a-safety.spec.ts
  if (body?.op === "first-password") return json(req, { error: "ยกเลิกแล้ว — เปลี่ยนรหัสผ่านได้ที่ ตั้งค่า › บัญชีเข้าระบบ (ต้องใส่รหัสผ่านปัจจุบัน)" }, 410);
  // ── อีเมลติดต่อ (ด่าน 1 · ใบ 0194): ส่งโค้ด / ยืนยันโค้ด — ไม่ต้องกรอกรหัสผ่านปัจจุบัน (ไม่ใช่อีเมลเข้าระบบ) ──
  if (body?.op === "contact-email-send") {
    const r = await ส่งโค้ดยืนยันอีเมล(admin, who.who, String(body.email ?? ""));
    if (!r.ok) return json(req, { error: r.error }, r.status);
    await auditLog(admin, { name, role: "DEALER" }, "ดีลเลอร์ขอโค้ดยืนยันอีเมลติดต่อ", `${dealerCode} · ${r.sentTo}`);
    return json(req, { sentTo: r.sentTo });
  }
  if (body?.op === "contact-email-verify") {
    const r = await ยืนยันโค้ดอีเมล(admin, who.who, String(body.code ?? ""));
    if (!r.ok) return json(req, { error: r.error }, r.status);
    await auditLog(admin, { name, role: "DEALER" }, "ดีลเลอร์ยืนยันอีเมลติดต่อ", dealerCode);
    return json(req, { verified: true });
  }
  // ── อีเมลผู้รับแจ้งเตือนของสาขา (ใบ 0274 · ตั้งค่า › การแจ้งเตือน): ส่งโค้ด / ยืนยันโค้ด / ส่งอีเมลทดสอบ ──
  //   เพิ่ม/ลบรายชื่อทำที่ฐานในนามผู้ใช้ (dealer_notify_recipient_add/remove) — ที่นี่เฉพาะงานที่ต้องส่งอีเมลหรือตั้ง "ยืนยันแล้ว"
  if (body?.op === "notify-recipient-send") {
    const r = await ส่งโค้ดผู้รับแจ้งเตือน(admin, who.who, Number(body.id));
    if (!r.ok) return json(req, { error: r.error }, r.status);
    return json(req, { sentTo: r.sentTo });
  }
  if (body?.op === "notify-recipient-verify") {
    const r = await ยืนยันโค้ดผู้รับแจ้งเตือน(admin, who.who, Number(body.id), String(body.code ?? ""));
    if (!r.ok) return json(req, { error: r.error }, r.status);
    await auditLog(admin, { name, role: "DEALER" }, "ดีลเลอร์ยืนยันอีเมลรับแจ้งเตือน", `${dealerCode} · ${r.email}`);
    return json(req, { verified: true });
  }
  if (body?.op === "notify-test") {
    // ส่งเฉพาะอีเมลที่ยืนยันแล้ว (อีเมลที่ระบบใช้ส่งแจ้งเตือนจริง)
    const { data, error } = await admin.from("dealer_notify_recipients").select("email").eq("dealer_code", dealerCode).not("verified_at", "is", null);
    if (error) return json(req, { error: "อ่านรายชื่อผู้รับไม่สำเร็จชั่วคราว — ลองใหม่อีกครั้ง" }, 503);
    return json(req, { results: await ส่งอีเมลทดสอบ(admin, (data ?? []).map(r => String(r.email)), `ดีลเลอร์ ${dealerCode}`) });
  }

  const อีเมลที่ส่ง = String(body?.email ?? "").trim().toLowerCase();
  const รหัสใหม่ = String(body?.password ?? "");
  const รหัสเดิม = String(body?.currentPassword ?? "");
  // อีเมลใหม่ = อีเมลเดิม ไม่ใช่การเปลี่ยน — เดิมหน้าจอกันไว้อย่างเดียว ยิงตรงแล้วกินโควตาไป 1 ครั้งฟรี ๆ
  const อีเมลเดิมเป๊ะ = !!อีเมลที่ส่ง && อีเมลที่ส่ง === อีเมลเดิม.trim().toLowerCase();
  if (อีเมลเดิมเป๊ะ && !รหัสใหม่) return json(req, { error: "อีเมลนี้เป็นอีเมลเข้าระบบเดิมอยู่แล้ว" }, 400);
  const อีเมลใหม่ = อีเมลเดิมเป๊ะ ? "" : อีเมลที่ส่ง;
  if (!อีเมลใหม่ && !รหัสใหม่) return json(req, { error: "ยังไม่ได้กรอกอีเมลหรือรหัสผ่านใหม่" }, 400);
  if (อีเมลใหม่ && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(อีเมลใหม่)) return json(req, { error: "รูปแบบอีเมลไม่ถูกต้อง เช่น name@example.com" }, 400);
  // กติการหัสผ่านชุดเดียวทั้งระบบ (ยาว ≥ 8 · ห้ามช่องว่าง) — ใช้ทั้งตอนมีผลทันทีและตอนเก็บเป็นคำขอ
  const ผิดกติกา = รหัสใหม่ ? ตรวจรหัสผ่านใหม่(รหัสใหม่) : null;
  if (ผิดกติกา) return json(req, { error: ผิดกติกา }, 400);
  if (!รหัสเดิม) return json(req, { error: "ต้องกรอกรหัสผ่านปัจจุบันเพื่อยืนยันตัวตน" }, 400);
  if (!(await รหัสปัจจุบันถูกไหม(อีเมลเดิม, รหัสเดิม))) {
    return json(req, { error: "รหัสผ่านปัจจุบันไม่ถูกต้อง" }, 400);
  }

  const kind = อีเมลใหม่ && รหัสใหม่ ? "both" : (อีเมลใหม่ ? "email" : "password");
  let สถานะ;
  try {
    สถานะ = await สรุปสถานะ(admin, dealerCode, อีเมลเดิม);
  } catch (e) {
    if (e instanceof ยังไม่ได้ติดตั้ง) return json(req, { error: e.message }, 501);
    throw e;
  }
  // มีคำขอค้าง = กันเฉพาะการแก้อีเมลซ้อน · เปลี่ยนรหัสผ่านอย่างเดียวได้ตามปกติ (บอสตัดสิน 2 ธ.ค. 69 · เดิม 409 กันทุกชนิด)
  if (สถานะ.pending && กันระหว่างคำขอค้าง(kind)) {
    return json(req, { error: ข้อความกันคำขอซ้อน }, 409);
  }

  // ถามก่อนว่าอีเมลใหม่มีคนใช้อยู่ไหม — ทั้งตอนมีผลทันทีและตอนจะเก็บเป็นคำขอ
  //   เดิมตรวจเฉพาะตอนมีผลทันที: คำขอที่ใช้อีเมลซ้ำจึงรอสำนักงานใหญ่อนุมัติไปเปล่า ๆ แล้วค่อยพังตอนกดอนุมัติ
  //   ระบบยืนยันตัวตนตอบกรณีซ้ำเป็น 500 เนื้อความว่าง ถ้าไม่ถามก่อนผู้ใช้จะได้ "ลองใหม่อีกครั้ง" ที่ลองกี่ครั้งก็ไม่สำเร็จ
  if (อีเมลใหม่ && (await อีเมลถูกใช้แล้ว(SUPABASE_URL, SERVICE_KEY, อีเมลใหม่, userId)) === true) {
    return json(req, { error: อีเมลซ้ำ }, 400);
  }

  // ── เปลี่ยนให้ทันที + บันทึกประวัติ/บันทึกการใช้งาน (อีเมลซ้ำตรวจไปแล้วด้านบน) · คืน null = สำเร็จ ──
  async function ใช้ทันที(k: "email" | "password" | "both", อีเมล: string, รหัส: string): Promise<NextResponse | null> {
    const { error: upErr } = await admin.auth.admin.updateUserById(userId, {
      ...(รหัส ? { password: รหัส } : {}),
      ...(อีเมล ? { email: อีเมล, email_confirm: true } : {}),
    });
    if (upErr) {
      if (/already|registered|exists/i.test(upErr.message ?? "")) return json(req, { error: อีเมลซ้ำ }, 400);
      console.error(`[account] เปลี่ยนบัญชีของสาขา ${dealerCode} ไม่สำเร็จ`, upErr);
      return json(req, { error: "เปลี่ยนบัญชีไม่สำเร็จชั่วคราว — ลองใหม่อีกครั้ง" }, 503);
    }
    // เก็บสำเนารหัสให้สำนักงานใหญ่เปิดดูได้ (ที่เดียวกับรหัสที่ HQ ตั้งให้)
    if (รหัส && dealerSecretReady()) {
      const secret = encryptSecret(รหัส);
      if (secret) {
        const { error } = await admin.from("dealer_login_secrets")
          .upsert({ dealer_code: dealerCode, secret, updated_at: new Date().toISOString(), updated_by: `${name} (ดีลเลอร์ตั้งเอง)` });
        if (error) console.error(`[account] เก็บสำเนารหัสของ ${dealerCode} ไม่สำเร็จ`, error);
      }
    }
    const { error: logErr } = await admin.from("dealer_account_changes").insert({
      dealer_code: dealerCode, kind: k, old_email: อีเมลเดิม, new_email: อีเมล || null, by_self: true,
    });
    if (logErr) console.error(`[account] บันทึกการเปลี่ยนของ ${dealerCode} ไม่สำเร็จ`, logErr);
    await auditLog(admin, { name, role: "DEALER" },
      k === "email" ? "ดีลเลอร์เปลี่ยนอีเมลเข้าระบบเอง" : k === "password" ? "ดีลเลอร์เปลี่ยนรหัสผ่านเอง" : "ดีลเลอร์เปลี่ยนอีเมลและรหัสผ่านเอง",
      `${dealerCode}${อีเมล ? ` · ${อีเมล}` : ""}`);
    return null;
  }

  // ── แก้อีเมลเกินโควตา → อีเมลเก็บเป็นคำขอ ยังไม่แตะอีเมลจริง ──
  //   รหัสผ่านไม่ผ่านการอนุมัติในทุกกรณี (บอสตัดสิน 2 ธ.ค. 69): ส่งมาพร้อมกัน = รหัสผ่านมีผลทันทีก่อน · คำขอเก็บเฉพาะอีเมล (ไม่เก็บรหัส)
  if (ต้องขออนุมัติ(kind, สถานะ.selfChangesUsed)) {
    if (รหัสใหม่) {
      const ติด = await ใช้ทันที("password", "", รหัสใหม่);
      if (ติด) return ติด;
    }
    const { error } = await admin.from("dealer_account_requests").insert({
      dealer_code: dealerCode, kind: "email", new_email: อีเมลใหม่, secret: null,
    });
    if (error) {
      console.error(`[account] เปิดคำขอของสาขา ${dealerCode} ไม่สำเร็จ`, error);
      return json(req, { error: รหัสใหม่ ? "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว แต่ส่งคำขอเปลี่ยนอีเมลไม่สำเร็จชั่วคราว — ลองส่งอีเมลใหม่อีกครั้ง" : "ส่งคำขอไม่สำเร็จชั่วคราว — ลองใหม่อีกครั้ง" }, 503);
    }
    await auditLog(admin, { name, role: "DEALER" }, "ดีลเลอร์ขอเปลี่ยนบัญชีเข้าระบบ", `${dealerCode} · ${อีเมลใหม่}`);
    return json(req, {
      applied: !!รหัสใหม่, pending: true,
      message: รหัสใหม่ ? ข้อความรหัสมีผลอีเมลเป็นคำขอ : ข้อความเป็นคำขอ,
    });
  }

  // ── ยังมีโควตา (หรือเปลี่ยนรหัสผ่านอย่างเดียว) → เปลี่ยนให้ทันที ──
  const ติด = await ใช้ทันที(kind, อีเมลใหม่, รหัสใหม่);
  if (ติด) return ติด;
  return json(req, { applied: true, pending: false, message: ข้อความเปลี่ยนสำเร็จ(kind, สถานะ.selfChangesUsed) });
});
