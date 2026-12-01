import { Page, Locator, expect } from "@playwright/test";
import { createClient, type Session } from "@supabase/supabase-js";
import { RYG, CNX, ADMIN, SUPABASE_URL, SUPABASE_ANON, REAL_BACKEND, type Account, appEnv } from "./supabaseEnv";
import { ที่อยู่เว็บ } from "./sessionPorts";

// สลับ role ก่อนโหลดหน้า (RoleProvider อ่านจาก localStorage ตอน mount) — ใช้ได้เฉพาะโหมด local mock data
export async function loginAs(page: Page, role: "hq" | "dealer") {
  await page.addInitScript((r) => {
    localStorage.setItem("pms_session_key", r as string);
    localStorage.setItem("pms_logged_in", "true");
  }, role);
}

// ── โหมด supabase: ยัด session จริงลง localStorage ตรงๆ แทนล็อกอินผ่านหน้าจอทุกเทสต์ ──
// เร็วกว่ามาก (ไม่ต้องรอ UI) และไม่ชน rate limit ของ Supabase Auth (เข้าสู่ระบบครั้งเดียวต่อบัญชี
// แล้ว cache ไว้ใช้ซ้ำได้ตลอดการรัน — เทียบกับเดิมที่ล็อกอินผ่านหน้าจอทุกเทสต์)
// ⚠️ ต้องเป็น localStorage ให้ตรงกับ client.ts (11 ส.ค. 69 ย้ายกลับจาก sessionStorage
//    เพราะ sessionStorage ทำให้เปิดแท็บใหม่แล้วต้องล็อกอินซ้ำ) — ยัดผิดที่ = แอปไม่เห็น session เลย
// (กัน session สลับข้ามแท็บ, ดู packages/shared/lib/data/supabase/client.ts) คีย์ต้องตรงกับที่แอปใช้จริง
export const SESSION_KEY = `sb-${new URL(SUPABASE_URL || "https://x.supabase.co").hostname.split(".")[0]}-auth-token`;

const sessionCache = new Map<string, Promise<Session>>();
/** ใบผ่านที่จำไว้ยัง "ใช้ได้อีกนานพอ" ไหม — เหลือไม่ถึง 60 วินาทีถือว่าใช้ไม่ได้แล้ว */
const ยังใช้ได้ = (s: Session) => (s.expires_at ?? 0) * 1000 - Date.now() > 60_000;
export async function getSession(who: Account): Promise<Session> {
  // ⚠️ ต้องเช็กอายุก่อนคืนใบผ่านที่จำไว้ (พบ 13 ต.ค. 69)
  //    ฐานทดสอบในเครื่องตั้งอายุใบผ่านไว้ 10 นาที (supabase/config.toml · jwt_expiry) แต่ตัวรันหนึ่งตัวทำงานนานกว่านั้น
  //    เดิมจำใบแรกไว้ตลอด → ข้อทดสอบที่ใช้ใบนี้ยิงฐานข้อมูลตรง ๆ หลังนาทีที่ 10 ได้ "JWT expired"
  //    แล้วตกแบบสุ่มตามลำดับการรัน (ผ่านเมื่อรันซ้ำเพราะตัวรันใหม่เข้าระบบใหม่) — เข้าระบบใหม่เมื่อใบใกล้หมดอายุ
  //    + จำตามอีเมล + รหัสผ่าน (30 พ.ย. 69 · แบบเดียวกับ เข้าระบบด้วยคุกกี้ / db()) — บัญชีที่ลบแล้วสร้างใหม่อีเมลเดิมได้รหัสผ่านใหม่ = ล็อกอินใหม่
  const คีย์ = `${who.email}\n${who.password}`;
  const cached = sessionCache.get(คีย์);
  if (cached) {
    const s = await cached.catch(() => null);
    if (s && ยังใช้ได้(s)) return s;
    sessionCache.delete(คีย์);
  }
  const p = (async () => {
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await sb.auth.signInWithPassword(who);
    if (error || !data.session) throw new Error(`[helpers] ล็อกอิน ${who.email} ไม่ผ่าน: ${error?.message}`);
    return data.session;
  })();
  sessionCache.set(คีย์, p);
  return p;
}

// โมโนเรโป: แอปดีลเลอร์ (dealer) กับแอปสำนักงานใหญ่ (hq) คนละพอร์ต — พอร์ตของโฟลเดอร์นี้มาจาก sessionPorts.ts
//   (โฟลเดอร์หลัก = scripts/lib/ports.json · เซสชันลูก = .pms-session.json) · ตั้งทับด้วย PMS_HQ_ORIGIN / PMS_DEALER_ORIGIN ได้
const APP_ORIGIN = ที่อยู่เว็บ;
// โหมด api เก็บใบผ่านใน cookie httpOnly (ระยะ 4) — เทสต์ต้องล็อกอินผ่าน backend ไม่ใช่ยัด localStorage
const COOKIE_AUTH = appEnv("NEXT_PUBLIC_DATA_SOURCE") === "api";
// role ทั่วไปแมปกับบัญชีจริงบัญชีเดียว (RYG/ADMIN) — เทสต์ที่ต้องเจาะจงบัญชีอื่น (เช่น CNX สำหรับ
// branch-isolation.spec.ts) ใช้ openAs() แทน
const ROLE_ACCOUNT: Record<"hq" | "dealer", Account> = { hq: ADMIN, dealer: RYG };


// ── ล็อกอินครั้งเดียวต่อบัญชี แล้วเอา cookie ไปใช้ซ้ำทุกเทสต์ (โหมด api) ────────
//
// ปัญหาที่แก้ (วัดจริง 27 ส.ค. 69): โหมด api เดิมล็อกอินใหม่ "ทุกเทสต์"
//   ชุดเต็มมีจุดเรียกกว่า 200 ครั้ง × 3 ช่องทางพร้อมกัน — ทั้งระบบยืนยันตัวตนของ Supabase
//   และด่านจำกัดคำขอของเราเองถูกถล่มจนตอบช้า/ปฏิเสธ (เห็น 429 จริงในบันทึกการรัน)
//   อาการที่โผล่คือ "ล็อกอินไม่เสร็จใน 8 วินาที" กระจายทั่วชุด ดูเหมือนบั๊กสุ่ม
// โหมด supabase ไม่เจอปัญหานี้เพราะ getSession() แคชไว้อยู่แล้ว — โหมด api ต้องมีของเทียบเท่า
//
// เก็บ cookie ที่ได้จากการล็อกอินไว้ในหน่วยความจำของ worker แล้วยัดใส่ context ถัดไปแทน
//   cookie หมดอายุ/ถูกปฏิเสธ = ล็อกอินใหม่ให้อัตโนมัติ (ตรวจจากการถูกเด้งไปหน้าเข้าสู่ระบบ)
type คุกกี้ = Awaited<ReturnType<import("@playwright/test").BrowserContext["cookies"]>>;
const คุกกี้ที่เก็บไว้ = new Map<string, คุกกี้>();
// ⚠️ จำตาม origin + อีเมล + รหัสผ่าน (แบบ db() ใน funcHelpers.ts · c8ee54cf) — ห้ามคืนคุกกี้ของบัญชีที่ถูกลบ/สร้างใหม่แล้ว
//    รอบตรวจ deploy41 (30 พ.ย. 69 · notify-settings ไม่นิ่ง · ยืนยันจากบันทึกล็อกอินของฐานทดสอบ): สาขาของข้อสุ่มรหัสได้ ZTIIY ซ้ำกับข้อก่อนหน้า
//    ที่ worker เดียวกันใช้แล้วลบไป 3 นาทีก่อน (อีเมลเดียวมี user id 2 ตัว) · เดิมจำตาม origin + อีเมล → ได้คุกกี้ของบัญชีที่ลบแล้ว
//    (ใบผ่านยังไม่ใกล้หมด จึงไม่ต่ออายุ) → หน้าแรกได้ 401 ที่ /api/v1/auth 2 ครั้งก่อน loginUI ล็อกอินใหม่ → ตัวเฝ้า error นับ 401 → ตก
//    บัญชีสร้างใหม่ได้รหัสผ่านใหม่ทุกครั้ง (ownDealer.ts) = คีย์ใหม่ = ล็อกอินใหม่ · ต่ออายุไม่ได้ = ทิ้งคุกกี้แล้วล็อกอินใหม่ทันที (ไม่ส่งคุกกี้ที่ใช้ไม่ได้ให้เทสต์)
// ข้อพิสูจน์: tests/scenario/cookie-login-cache.spec.ts
const คีย์คุกกี้ = (origin: string, who: Account) => `${origin}|${who.email}\n${who.password}`;
const เฉพาะใบผ่าน = (c: คุกกี้) => c.filter(x => x.name.startsWith("pms_at") || x.name.startsWith("pms_rt"));

export async function เข้าระบบด้วยคุกกี้(page: Page, origin: string, who: Account): Promise<void> {
  const key = คีย์คุกกี้(origin, who);
  const เก่า = คุกกี้ที่เก็บไว้.get(key);
  if (เก่า?.length) {
    await page.context().addCookies(เก่า);
    // ใบผ่าน (pms_at) ใกล้หมด/หมดแล้ว = ต่ออายุก่อนส่งให้เทสต์ (ไม่นิ่ง 3 ครั้ง 28 ต.ค. 69 · quote-request-flow)
    //   รอบตรวจเต็มยาวกว่าอายุใบผ่าน · คุกกี้ที่ใช้ซ้ำหมดอายุกลางรอบ → หน้าแรกของข้อถัดไปได้ 401 ที่ /api/v1/auth
    //   ก่อนแอปต่ออายุเอง (ทางปกติ) แล้วตัวเฝ้า error นับ 401 นั้น · ต่ออายุตรงนี้ = หน้าเว็บไม่เจอใบผ่านหมดอายุเลย
    const at = เก่า.find(c => c.name.startsWith("pms_at"));
    if (at && !(at.expires > 0 && at.expires * 1000 < Date.now() + 120_000)) return;
    const r = await page.context().request.post(`${origin}/api/v1/auth?op=refresh`);
    if (r.ok()) {
      คุกกี้ที่เก็บไว้.set(key, เฉพาะใบผ่าน(await page.context().cookies()));
      return;
    }
    // ต่ออายุไม่ได้ (บัญชีถูกลบ/ปิด · ใบต่ออายุหมด) = ทิ้งคุกกี้เดิม แล้วล็อกอินใหม่ด้านล่าง
    คุกกี้ที่เก็บไว้.delete(key);
    await page.context().clearCookies();
  }
  const res = await page.context().request.post(`${origin}/api/v1/auth?op=login`, {
    data: { email: who.email, password: who.password },
  });
  if (!res.ok()) throw new Error(`ล็อกอิน ${who.email} ผ่าน backend ไม่ผ่าน: ${res.status()} ${await res.text()}`);
  คุกกี้ที่เก็บไว้.set(key, เฉพาะใบผ่าน(await page.context().cookies()));
}

/** cookie ที่เก็บไว้ใช้ไม่ได้แล้ว (ถูกเด้งออก) — ทิ้งแล้วล็อกอินใหม่ */
export async function ล็อกอินใหม่(page: Page, origin: string, who: Account): Promise<void> {
  คุกกี้ที่เก็บไว้.delete(คีย์คุกกี้(origin, who));
  await page.context().clearCookies();
  await เข้าระบบด้วยคุกกี้(page, origin, who);
}

/** เปิดหน้าแบบล็อกอินจริง (โหมด supabase) หรือจำลอง role (โหมด local) ตามที่แอปตั้งค่าไว้ */
export async function open(page: Page, role: "hq" | "dealer", path: string) {
  if (REAL_BACKEND) return openAs(page, ROLE_ACCOUNT[role], role, path);
  await loginAs(page, role);
  await page.goto(APP_ORIGIN[role] + path, { waitUntil: "domcontentloaded" });
}

/** เปิดหน้าด้วยบัญชีจริงที่ระบุเจาะจง (เช่น CNX สำหรับเทสต์ตรวจการกันข้ามสาขา) */
export async function openAs(page: Page, who: Account, appRole: "hq" | "dealer", path: string) {
  if (COOKIE_AUTH) {
    // ระยะ 4: ใบผ่านอยู่ใน cookie httpOnly แล้ว — ยัด session ลง localStorage ไม่มีผลอีกต่อไป
    // ต้องล็อกอินผ่าน backend จริงเพื่อให้ได้ cookie มาอยู่ในเบราว์เซอร์ของเทสต์
    // (ใช้ cookie เดิมซ้ำถ้ามี — ดูเหตุผลที่ เข้าระบบด้วยคุกกี้)
    await เข้าระบบด้วยคุกกี้(page, APP_ORIGIN[appRole], who);
  } else {
    const session = await getSession(who);
    await page.addInitScript(({ key, session }) => {
      localStorage.setItem(key, JSON.stringify(session));
    }, { key: SESSION_KEY, session });
  }
  await page.goto(APP_ORIGIN[appRole] + path, { waitUntil: "domcontentloaded" });
  await settle(page);
  // cookie ที่ใช้ซ้ำหมดอายุ/ถูกปฏิเสธ → เด้งไปหน้าเข้าสู่ระบบ · ล็อกอินใหม่แล้วเปิดซ้ำครั้งเดียว
  if (COOKIE_AUTH && page.url().includes("/login")) {
    await ล็อกอินใหม่(page, APP_ORIGIN[appRole], who);
    await page.goto(APP_ORIGIN[appRole] + path, { waitUntil: "domcontentloaded" });
    await settle(page);
  }
}

/** รอจน "ไม่มีคำขอข้อมูลค้างแล้ว" — เวอร์ชันที่ไม่นับสายอัปเดตสด
 *
 * ⚠️ ห้ามใช้ waitForLoadState("networkidle") กับแอปนี้:
 *    โหมด api เปิดสายอัปเดตสด (SSE) ค้างไว้ตลอดโดยตั้งใจ — เป็นคำขอ HTTP ที่ไม่มีวันจบ
 *    เงื่อนไข "ไม่มีคำขอค้างเลย" จึงไม่มีวันเป็นจริง → รอจนหมดเวลา 20 วินาทีทุกครั้งที่เปิดหน้า
 *    (วัดจริง 18 ส.ค. 69: ชุดเต็มโหมด api 31 นาที เทียบโหมดปกติ 9 นาที · ทุกหน้าเสียคงที่ ~20 วินาที)
 *    โหมดปกติไม่เจอเพราะใช้ WebSocket ซึ่งตัวนับ networkidle ไม่นับ — ไม่ได้แปลว่าแอปเร็วกว่าจริง
 *
 * ⚠️ และห้ามเปลี่ยนไปหน่วงเวลาตายดีลเลอร์ — เคยลองแล้วพัง:
 *    รอ 600 มิลลิวินาทีเฉย ๆ ทำให้เทสต์อ่านหน้าก่อนข้อมูลมาถึง ล้มเพิ่ม 7 ข้อ "ทั้งสองโหมด"
 *    ต้องรอ "จนคำขอข้อมูลหยุดจริง" เหมือน networkidle เดิม แค่ไม่นับสายอัปเดตสดเข้าไปด้วย
 */
// ── ติดตามคำขอที่ยังวิ่งอยู่ของแต่ละหน้า ตลอดอายุหน้า (ด่าน 5 · 15 ต.ค. 69) ────────────────────────────────────────
//   เดิม settle เริ่มนับตอนถูกเรียก → คำขอที่เริ่มก่อนหน้านั้นนิดเดียวไม่ถูกนับ แล้ว settle ปล่อยผ่านหลังเงียบ 500 ms
//   ทั้งที่คำขอยังวิ่งอยู่ — ข้อทดสอบเปลี่ยนหน้าทับ คำขอถูกตัด ("Failed to fetch")
//   หลักฐาน (trace รอบปิดด่าน 5 · ชุดโหลด ZZLB): บันทึกลูกค้าเป้าหมายเริ่ม 30.81 วิ · เปลี่ยนหน้า 31.37 วิ (≈ settle + 500 ms)
//   ตอนนี้: ติดตามตั้งแต่ครั้งแรกที่หน้าผ่านตัวช่วย (ล็อกอิน/settle) แล้วนับคำขอที่วิ่งอยู่จริงทั้งหมด
const คำขอค้างของหน้า = new WeakMap<Page, Set<unknown>>();
export function ติดตามคำขอ(page: Page): Set<unknown> {
  let ค้าง = คำขอค้างของหน้า.get(page);
  if (ค้าง) return ค้าง;
  const ชุด = new Set<unknown>();
  const isStream = (u: string) => u.includes("/api/v1/events");
  page.on("request", r => { if (!isStream(r.url())) ชุด.add(r); });
  page.on("requestfinished", r => ชุด.delete(r));
  page.on("requestfailed", r => ชุด.delete(r));
  คำขอค้างของหน้า.set(page, ชุด);
  return ชุด;
}

export async function settle(page: Page, quietMs = 500, timeoutMs = 15_000) {
  const ค้าง = ติดตามคำขอ(page);
  await page.waitForLoadState("load").catch(() => {});
  const deadline = Date.now() + timeoutMs;
  let quietSince = Date.now();
  try {
    while (Date.now() < deadline) {
      if (ค้าง.size > 0) quietSince = Date.now();
      else if (Date.now() - quietSince >= quietMs) return;
      await page.waitForTimeout(50);
    }
  } catch { /* หน้าถูกปิดระหว่างรอ — ไม่ใช่ความผิดพลาด */ }
}

export { RYG, CNX, ADMIN };

// สร้างลูกค้าเป้าหมายของสาขา RYG ที่ "ยังไม่มีใบเสนอราคา" ไว้ให้เทสต์ออกใบใหม่ได้แน่นอน
//   ใช้เมื่อไล่หาในตารางแล้วไม่เจอ (ฐานทดสอบมีของสะสมจากรอบก่อน ๆ จนทุกรายมีใบครบ)
const ชื่อลูกค้าเป้าหมายว่าง = "ZZTEST-NEWQ";
async function สร้างลูกค้าเป้าหมายว่างสำหรับออกใบ(): Promise<string> {
  const session = await getSession(RYG);
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
  // เก็บกวาดของรอบก่อนก่อนเสมอ — ไม่งั้นฐานทดสอบพอกขึ้นทุกครั้งที่รัน
  await sb.from("leads").delete().like("company", `${ชื่อลูกค้าเป้าหมายว่าง}%`);
  const numId = 993_000 + (Date.now() % 900);
  const ชื่อ = `${ชื่อลูกค้าเป้าหมายว่าง}-${numId}`;
  const { error } = await sb.from("leads").insert({
    id: `#L-${numId}`, dealer_code: "RYG", num_id: numId, name: ชื่อ, company: ชื่อ,
    contact: "คุณทดสอบออกใบ", phone: "000-000-9072", province: "ระยอง", product: "โรงงาน",
    status: "QUOTED", value: "500000", area: "100", assigned: "ทดสอบระบบ",
  });
  if (error) throw new Error(`[helpers] สร้างลูกค้าเป้าหมายสำหรับออกใบใหม่ไม่ได้: ${error.message}`);
  return ชื่อ;
}

// เปิดฟอร์ม "สร้างใบเสนอราคาใหม่" — ตอนนี้อยู่ในแผงรายละเอียดลูกค้าเป้าหมาย (แท็บใบเสนอราคา)
// wizard เดิมบนหน้า /quotations ถูกลบทั้งฟีเจอร์ → ดีลเลอร์ออกใบจากลูกค้าเป้าหมายเท่านั้น
/** ชื่อบริษัทของลูกค้าเป้าหมายที่ตัวช่วยเตรียมใบ HQ ให้ — global teardown กวาดด้วยคำนำหน้านี้ */
export const คำนำหน้าลูกค้าเป้าหมายใบHQ = "ZZTEST-BASE-ใบHQ";

export async function openLeadQuotationForm(page: Page, opts?: { ใบใหม่เท่านั้น?: boolean }) {
  // ── ด่าน 3 (ใบ 0201): ใบลูกค้าใหม่ต้องทำจากใบ HQ — ทางออกใบแบบเดิมปิดแล้ว ─────────────────────────────
  //   ระบบจริง: เตรียมลูกค้าเป้าหมายใหม่ของข้อทดสอบที่ได้ใบ HQ แล้ว (ขอราคา → HQ ส่งใบ ผ่านคำสั่งของฐาน)
  //   แล้วเข้าฟอร์มด้วยปุ่ม "ทำใบเสนอราคาจากใบ HQ" แบบผู้ใช้ — ได้ใบใหม่เสมอ (opts เดิมไม่จำเป็นแล้ว)
  if (REAL_BACKEND) {
    const { เตรียมใบHQ } = await import("./hqQuoteFixture");
    const ชื่อ = `${คำนำหน้าลูกค้าเป้าหมายใบHQ}-${Date.now() % 1_000_000}`;
    await เตรียมใบHQ(RYG, { dealerCode: "RYG", company: ชื่อ, province: "ระยอง",
      lines: [{ name: "โกดังสำเร็จรูป", qty: 100, unit: "ตร.ม.", unitCost: 4500 }] });
    await open(page, "dealer", "/leads");
    await page.getByRole("button", { name: "ตาราง", exact: true }).click();
    await page.getByPlaceholder("ค้นหาบริษัท ผู้ติดต่อ...").fill(ชื่อ);
    const แถว = page.locator("tbody tr").filter({ hasText: ชื่อ }).first();
    await expect(แถว).toBeVisible({ timeout: 20_000 });
    await แถว.getByRole("button", { name: "ดูรายละเอียด" }).first().click();
    await page.getByRole("button", { name: "ใบเสนอราคา", exact: true }).first().click();
    await page.getByRole("button", { name: /ทำใบให้ลูกค้า/ }).click({ timeout: 20_000 });
    await expect(page.getByText("สร้างใบเสนอราคาใหม่")).toBeVisible();
    await expect(page.locator("[data-editor='hq-markup']")).toBeVisible({ timeout: 20_000 });
    return ชื่อ;
  }
  // โหมดข้อมูลตัวอย่าง (ไม่มีฐาน) ไม่มี Flow ใบ HQ — ทางออกใบแบบเดิมลบแล้ว 16 ต.ค. 69 · ชุดทดสอบรันกับฐานจริงเสมอ
  void opts;
  throw new Error("openLeadQuotationForm: ต้องรันกับฐานจริง (โหมดข้อมูลตัวอย่างออกใบไม่ได้)");
}

// ตรวจหน้าโหลดสมบูรณ์: มีหัวข้อ h2 + ไม่มี uncaught error + ไม่มี body เลื่อนแนวนอน
export async function assertHealthyPage(page: Page, label: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${label}: ${e.message}`));
  await expect(page.locator("h1, h2, h3").first(), `${label} ควรมีหัวข้อหน้า`).toBeVisible({ timeout: 12_000 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${label} ไม่ควรมี horizontal scroll (เกิน ${overflow}px)`).toBeLessThanOrEqual(3);
  expect(errors, `${label} ไม่ควรมี JS error`).toEqual([]);
}

// ── กล่องยืนยันของระบบ (sonner) — แทน confirm() ของเบราว์เซอร์ (บอสสั่ง 28 ส.ค. 69) ──
//
// ⚠️ เดิมเทสต์ดักด้วย page.on("dialog") ซึ่งเป็นกลไกของ "กล่องเบราว์เซอร์" เท่านั้น
//    ตอนนี้กล่องยืนยันเป็น HTML ในหน้าเว็บ — ตัวดักนั้นจะไม่ทำงานอีกต่อไป
//    และร้ายกว่านั้นคือมัน "ไม่ล้ม" แค่ไม่มีอะไรเกิดขึ้น เทสต์จึงเขียวแบบหลอกได้
//    ทุกจุดที่เคยดัก dialog ต้องเปลี่ยนมาใช้สองตัวนี้แทน
const กล่องยืนยัน = (page: Page) => page.locator(".pms-confirm[role='alertdialog']");

/** รอกล่องยืนยันแล้วกด "ตกลง" — คืนข้อความในกล่อง (ไว้ตรวจว่าถามถูกเรื่อง) */
export async function กดตกลงในกล่องยืนยัน(page: Page): Promise<string> {
  const box = กล่องยืนยัน(page);
  await expect(box, "ต้องมีกล่องยืนยันขึ้นมาก่อน").toBeVisible({ timeout: 15_000 });
  const ข้อความ = (await box.innerText()).trim();
  await box.locator(".pms-confirm-actions button").last().click();
  await expect(box).toBeHidden({ timeout: 10_000 });
  return ข้อความ;
}

/** รอกล่องยืนยันแล้วกด "ยกเลิก" — คืนข้อความในกล่อง */
export async function กดยกเลิกในกล่องยืนยัน(page: Page): Promise<string> {
  const box = กล่องยืนยัน(page);
  await expect(box, "ต้องมีกล่องยืนยันขึ้นมาก่อน").toBeVisible({ timeout: 15_000 });
  const ข้อความ = (await box.innerText()).trim();
  await box.locator(".pms-confirm-actions button").first().click();
  await expect(box).toBeHidden({ timeout: 10_000 });
  return ข้อความ;
}

/** มีกล่องยืนยันค้างอยู่ไหม (ไม่รอ) — ใช้ตรวจว่า "ต้องไม่ถาม" */
export async function มีกล่องยืนยัน(page: Page): Promise<boolean> {
  return (await กล่องยืนยัน(page).count()) > 0;
}

/** กด "ตกลง" ถ้ามีกล่องยืนยันขึ้นมา — ไม่ขึ้นก็ผ่านไป
 *
 *  ⚠️ ใช้เฉพาะจุดที่ "อาจถามหรือไม่ถามก็ได้" เท่านั้น เช่น ปิดการขายที่อาจถูกด่านกันไว้
 *     ตั้งแต่ก่อนถาม (ยังไม่มีใบที่ส่งให้ลูกค้า) — เทียบเท่ากับ page.once("dialog", accept) เดิม
 *     จุดที่ "ต้องถามแน่ ๆ" ให้ใช้ กดตกลงในกล่องยืนยัน เพื่อไม่ให้เทสต์เขียวแบบหลอก */
export async function ถ้ามีกล่องยืนยันให้กดตกลง(page: Page): Promise<boolean> {
  const box = กล่องยืนยัน(page);
  try {
    await box.waitFor({ state: "visible", timeout: 5_000 });
  } catch {
    return false;   // ไม่ถาม = ถูกกันไว้ก่อนแล้ว หรือไม่ต้องยืนยัน
  }
  await box.locator(".pms-confirm-actions button").last().click();
  await expect(box).toBeHidden({ timeout: 10_000 });
  return true;
}

// ── ข้อความแจ้งเตือนของระบบ (sonner) — แทน alert() ของเบราว์เซอร์ (บอสสั่ง 2 ก.ย. 69) ──
//
// ⚠️ เหตุผลเดียวกับกล่องยืนยัน: page.on("dialog") ใช้ไม่ได้อีกแล้ว เพราะไม่ใช่กล่องเบราว์เซอร์
//    และมันจะไม่ล้ม แค่ไม่มีอะไรถูกดัก → เทสต์เขียวแบบหลอก
//    ตัวนี้เก็บข้อความแจ้งเตือน "ทุกใบที่เคยขึ้น" ระหว่างเทสต์ (ใบเก่าหายไปเองตามเวลา)
export function ดักข้อความแจ้งเตือน(page: Page): () => string[] {
  const เก็บ: string[] = [];
  const อ่าน = async () => {
    for (const t of await page.locator(".pms-confirm[role='status']").allInnerTexts().catch(() => [])) {
      const ข้อความ = t.replace(/\s+/g, " ").trim();
      if (ข้อความ && !เก็บ.includes(ข้อความ)) เก็บ.push(ข้อความ);
    }
  };
  const จับเวลา = setInterval(() => { void อ่าน(); }, 250);
  page.once("close", () => clearInterval(จับเวลา));
  return () => เก็บ;
}

/** รอข้อความแจ้งเตือนที่ตรงกับที่คาด แล้วคืนข้อความนั้น (ว่าง = ไม่ขึ้นเลยจนหมดเวลา) */
export async function รอข้อความแจ้งเตือน(page: Page, ตรงกับ: RegExp, timeout = 15_000): Promise<string> {
  const ใบ = page.locator(".pms-confirm[role='status']").filter({ hasText: ตรงกับ }).first();
  try {
    await ใบ.waitFor({ state: "visible", timeout });
    return (await ใบ.innerText()).replace(/\s+/g, " ").trim();
  } catch { return ""; }
}

/** เข้าระบบด้วยอีเมล+รหัสผ่านผ่านหน้าเข้าสู่ระบบจริงทุกครั้ง — ตัวช่วยกลางสำหรับบัญชีที่ "รหัสผ่านเปลี่ยนระหว่างข้อทดสอบ"
 *
 *  ใช้ได้ทั้งสองโหมดโดยไม่ต้องรู้ว่าใบผ่านเก็บที่ไหน: โหมด api ได้คุกกี้ httpOnly จากเซิร์ฟเวอร์ · โหมดปกติได้ใบผ่านในเครื่อง
 *  ⚠️ ห้ามยัดใบผ่านลง localStorage เอง (พบ 14 ต.ค. 69 ตอนปิดด่าน 1): โหมด api ไม่อ่านใบผ่านจาก localStorage เลย
 *     ข้อทดสอบหน้าตั้งรหัสครั้งแรก/เปลี่ยนรหัส จึงเด้งไปหน้าเข้าสู่ระบบ และไม่เคยได้วัดบนเส้นทางเว็บจริง
 *  ไม่จำใบผ่านไว้ใช้ซ้ำ (ต่างจาก เข้าระบบด้วยคุกกี้) — รหัสเปลี่ยนแล้วใบเดิมต้องใช้ไม่ได้ จำไว้ = วัดผิด */
export async function เข้าระบบผ่านหน้าจอ(page: Page, origin: string, email: string, password: string) {
  await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
  await settle(page);
  // หน้าเข้าสู่ระบบเด้งออกเอง = ยังมีใบผ่านเดิมค้างอยู่ — ถ้าเดินต่อจะได้ "เข้าระบบแล้ว" ด้วยใบเก่า ไม่ใช่รหัสที่ส่งมา
  if (!page.url().includes("/login")) throw new Error(`เปิดหน้าเข้าสู่ระบบไม่ได้ เพราะยังมีใบผ่านเดิมค้างอยู่ (ถูกพาไป ${page.url()})`);
  const ช่องอีเมล = page.locator("#login-email"), ช่องรหัส = page.getByLabel(/รหัสผ่าน/i).first();
  // หน้าเข้าสู่ระบบเพิ่งโหลด อาจล้างช่องทิ้งตอนพร้อมใช้งาน — กรอกซ้ำจนค่าอยู่นิ่ง (วิธีเดียวกับ loginUI)
  for (let i = 0; i < 6; i++) {
    await ช่องอีเมล.fill(email); await ช่องรหัส.fill(password);
    await page.waitForTimeout(300);
    if (await ช่องอีเมล.inputValue() === email && await ช่องรหัส.inputValue() === password) break;
  }
  await page.getByRole("button", { name: "เข้าระบบ", exact: true }).first().click();
  await page.waitForFunction(() => !location.pathname.includes("/login"), null, { timeout: 30_000 });
}

/** กล่องจดหมายทดสอบ (mailpit ของฐานในเครื่อง: พอร์ต API ของฐาน + 3) */
export const MAIL_URL = process.env.PMS_MAIL_URL ?? SUPABASE_URL.replace(/:(\d+)\/?$/, (_m, p) => `:${Number(p) + 3}`);
export const มีกล่องจดหมายทดสอบ = () => fetch(`${MAIL_URL}/api/v1/messages?limit=1`).then(r => r.ok, () => false);
/** โค้ดยืนยันอีเมลติดต่อ 6 หลักที่ส่งถึงที่อยู่นี้ (อ่านจากหัวเรื่องจดหมาย)
 *  ตั้งแต่ = รับเฉพาะจดหมายที่มาถึงหลังเวลานี้ — กล่องทดสอบเก็บจดหมายของรอบก่อนไว้ ไม่กรอง = ได้โค้ดเก่าที่ใช้ไม่ได้ (14 ต.ค. 69) */
export async function โค้ดยืนยันในกล่อง(ถึง: string, ตั้งแต่ = 0): Promise<string> {
  let โค้ด = "";
  await expect.poll(async () => {
    const j = await (await fetch(`${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${ถึง}`)}`)).json() as { messages?: { Subject: string; Created: string }[] };
    โค้ด = (j.messages ?? []).filter(m => Date.parse(m.Created) >= ตั้งแต่ - 5_000)
      .map(m => /(\d{6})\s*$/.exec(m.Subject)?.[1] ?? "").find(Boolean) ?? "";
    return โค้ด;
  }, { timeout: 20_000, message: `ต้องมีอีเมลโค้ดยืนยันถึง ${ถึง}` }).not.toBe("");
  return โค้ด;
}

/** ปุ่มกลุ่มของกล่องงานคำขอราคา HQ (บอสสั่ง 30 ต.ค. 69): todo = ต้องตีราคา · quoted = ส่งแล้ว รอดีลเลอร์ · done = ปิด/ยกเลิก (รวมสั่งผลิต) */
// ── หน้าคำขอใบเสนอราคา HQ แบบตาราง (บอสสั่ง 6 พ.ย. 69 · แทนรายการซ้าย + แท็บกลุ่ม) ─────────────────────────────────
//   ตัวกรองสถานะ = ช่องเลือก "กรองตามสถานะคำขอ" (ตัวเลือกมีจำนวนใน data-count) · แถว = tbody ของ "ตารางคำขอใบเสนอราคา"
//   กดแถว = หน้าต่าง "ใบ HQ" (role dialog)
//   9 พ.ย. 69 (บอสสั่ง): 2 มุมมอง — แท็บ "ต้องตีราคา" (ตารางหลัก · ปุ่ม "เฉพาะเกินกำหนด") / "ประวัติคำขอ" (ตัวกรองสถานะอยู่ที่นี่)
//     todo = ตารางหลัก (ปิดปุ่มเกินกำหนด) · overdue = ตารางหลัก + ปุ่มเกินกำหนด · all/quoted/done/cancelled = ประวัติ + ตัวกรองสถานะ
//     (all = ทุกสถานะในประวัติ · ไม่รวมต้องตีราคา)
export type สถานะคำขอบนจอ = "all" | "todo" | "overdue" | "quoted" | "done" | "cancelled";
export const แท็บมุมมองคำขอ = (page: Page, k: "main" | "history") => page.locator(`[data-view-tab="${k}"]`);
export const ปุ่มเฉพาะเกินกำหนด = (page: Page) => page.locator('[data-act="only-overdue"]');
export async function เลือกกลุ่มคำขอ(page: Page, k: สถานะคำขอบนจอ) {
  if (k === "todo" || k === "overdue") {
    await แท็บมุมมองคำขอ(page, "main").click();
    await expect(แท็บมุมมองคำขอ(page, "main")).toHaveAttribute("aria-selected", "true");
    const กด = (await ปุ่มเฉพาะเกินกำหนด(page).getAttribute("aria-pressed")) === "true";
    if (กด !== (k === "overdue")) await ปุ่มเฉพาะเกินกำหนด(page).click();
    await expect(ปุ่มเฉพาะเกินกำหนด(page)).toHaveAttribute("aria-pressed", String(k === "overdue"));
    return;
  }
  await แท็บมุมมองคำขอ(page, "history").click();
  await expect(แท็บมุมมองคำขอ(page, "history")).toHaveAttribute("aria-selected", "true");
  await เลือกตัวกรอง(page, "กรองตามสถานะคำขอ", { ค่า: k });
  await expect(ช่องตัวกรอง(page, "กรองตามสถานะคำขอ")).toHaveAttribute("data-filter-value", k);
}
/** จำนวนของตัวกรอง (ชุดเดียวกับตาราง · data-count): todo = แท็บต้องตีราคา · overdue = ปุ่มเกินกำหนด · อื่น = ตัวเลือกในประวัติ (ต้องอยู่แท็บประวัติ) */
export const จำนวนสถานะคำขอ = (page: Page, k: สถานะคำขอบนจอ) => k === "todo" ? แท็บมุมมองคำขอ(page, "main")
  : k === "overdue" ? ปุ่มเฉพาะเกินกำหนด(page) : page.locator(`[data-filter-counts="กรองตามสถานะคำขอ"] [data-option-value="${k}"]`);   // สำเนาจำนวนของช่องตัวกรอง (FilterSelect)
export const ตารางคำขอ = (page: Page) => page.getByRole("table", { name: "ตารางคำขอใบเสนอราคา" });
/** แถวคำขอในตาราง (ข้อความในแถว เช่น ชื่อลูกค้า · เลขคำขอ) */
export const แถวคำขอ = (page: Page, ข้อความ?: string) => {
  const ทุก = ตารางคำขอ(page).locator("tbody tr.clickable");
  return ข้อความ ? ทุก.filter({ hasText: ข้อความ }) : ทุก;
};
/** กางแผงกระดิ่งให้เห็นครบทุกเรื่อง (เรียกหลังเปิดแผง) — 26 พ.ย. 69 แทน if (await ดูทั้งหมด.count()) คลิก 6 จุด (ข้อผ่านหลอก)
 *  แผงแสดง 8 เรื่องแรก · เกิน 8 = มีปุ่ม "ดูทั้งหมด (n)" (NotificationBell.tsx แสดงก่อน = 8)
 *  รอรายการโหลดก่อน (มีเรื่อง หรือ "ไม่มีการแจ้งเตือน") แล้วตรวจว่าปุ่มตรงกับจำนวนจริงทั้งสองทาง:
 *    ไม่มีปุ่ม = ต้องเห็นไม่เกิน 8 เรื่อง · มีปุ่ม = ตัวเลขบนปุ่มเกิน 8 และกดแล้วเห็นครบตามตัวเลข */
export async function กางกระดิ่งทั้งหมด(page: Page) {
  const เรื่อง = page.locator("[data-notif-kind]");
  await expect(เรื่อง.first().or(page.getByText("ไม่มีการแจ้งเตือน", { exact: true })), "แผงกระดิ่งโหลดรายการแล้ว").toBeVisible({ timeout: 20_000 });
  const ปุ่ม = page.locator("[data-notif-more]");
  const ข้อความปุ่ม = await ปุ่ม.evaluateAll(es => es.map(e => e.textContent ?? ""));
  if (ข้อความปุ่ม.length === 0) {   // ไม่ใช่การข้าม: เรื่องไม่เกิน 8 แผงไม่มีปุ่ม — ตรวจจำนวนแทน
    expect(await เรื่อง.evaluateAll(es => es.length), "ไม่มีปุ่มดูทั้งหมด = เรื่องในแผงไม่เกิน 8").toBeLessThanOrEqual(8);
    return;
  }
  const รวม = Number(/\((\d+)\)/.exec(ข้อความปุ่ม[0])?.[1] ?? NaN);
  expect(รวม, `มีปุ่มดูทั้งหมด = เรื่องเกิน 8 (ปุ่ม "${ข้อความปุ่ม[0]}")`).toBeGreaterThan(8);
  await ปุ่ม.click();
  await expect(ปุ่ม, "กดแล้วปุ่มเปลี่ยนเป็นแสดงน้อยลง").toHaveText("แสดงน้อยลง");
  await expect.poll(() => เรื่อง.evaluateAll(es => es.length), { message: "กดดูทั้งหมดแล้วเห็นครบตามตัวเลขบนปุ่ม" }).toBeGreaterThanOrEqual(รวม);
}
/** หน้าต่างใบ HQ ที่เปิดอยู่ */
export const หน้าต่างใบHQ = (page: Page) => page.getByRole("dialog", { name: "ใบ HQ" });

// ── หน้า 5: กล่องงานคำขอราคาของ HQ (19 ต.ค. 69) — หาแถวด้วยคำค้น แล้วเปิดใบ HQ ที่ฝังอยู่ฝั่งขวา ─────────────────
//   ตาราง 6 พ.ย. 69: แถวในตาราง "ตารางคำขอใบเสนอราคา" · กดแถว = หน้าต่าง "ใบ HQ"
//   กลุ่ม: คำขอที่ส่งใบแล้วอยู่กลุ่ม "ส่งแล้ว รอดีลเลอร์" — ส่งชื่อกลุ่มเข้ามาถ้าไม่ใช่ "ต้องตีราคา"
export async function เปิดใบHQในกล่องงาน(page: Page, คำค้น: string, กลุ่ม?: "ต้องตีราคา" | "ส่งแล้ว รอดีลเลอร์" | "สั่งผลิต" | "ปิด/ยกเลิก") {
  // 9 พ.ย. 69: ค่าเริ่มต้น = ตารางหลัก (ต้องตีราคา) · กลุ่มอื่น = แท็บประวัติ + ตัวกรองสถานะ · (เดิม 6 พ.ย. 69: ค่าเริ่มต้น "ทุกสถานะ") · ส่งกลุ่มมา = กรองสถานะนั้นก่อน (ตรวจว่าคำขออยู่กลุ่มที่คาด) · "สั่งผลิต" อยู่ใน "ปิด"
  if (กลุ่ม) await เลือกกลุ่มคำขอ(page, กลุ่ม === "ต้องตีราคา" ? "todo" : กลุ่ม === "ส่งแล้ว รอดีลเลอร์" ? "quoted" : "done");
  await page.getByLabel("ค้นหาคำขอ").fill(คำค้น);
  const แถว = แถวคำขอ(page, คำค้น).first();
  await expect(แถว, `ต้องเจอคำขอ "${คำค้น}" ในตารางคำขอ`).toBeVisible({ timeout: 25_000 });
  // กดช่องเลขคำขอ (ช่องแรก · ไม่ใช่ลิงก์) — ชื่อดีลเลอร์/ลูกค้าเป้าหมายในแถวเป็นลิงก์ไปเรื่องนั้น (ลิงก์กลาง 11 พ.ย. 69)
  //   บอสเลือก 11 พ.ย. 69 "กติกาเดียวกันทุกตาราง: กดชื่อ = ไปตามลิงก์ · กดที่ว่างของแถว = เปิดใบ/แผงของแถว ทั้งจอใหญ่และมือถือ"
  //   (ตกรอบ deploy19: บนมือถือกดกลางแถว = โดนลิงก์ชื่อลูกค้า ไปหน้าลูกค้าเป้าหมาย)
  await แถว.locator("td").first().click();
  const ใบ = หน้าต่างใบHQ(page);
  await expect(ใบ, "กดแถว = หน้าต่างใบ HQ ของคำขอนั้น").toBeVisible({ timeout: 20_000 });
  return { ใบ, แถว };
}

/** วันที่ (ISO) ย้อนหลัง n เดือน — วันไม่มีในเดือนปลายทาง = วันสุดท้ายของเดือน (กติกาเดียวกับ ย้อนเดือน ของ FilterContext)
 *  ค่าตั้งต้นของตัวกรองช่วงเวลา = "1 ปี" = ย้อนเดือนISO(วันนี้, 12) ถึงวันนี้ (บอสสั่ง 3 พ.ย. 69) */
export function ย้อนเดือนISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const เป้า = new Date(Date.UTC(y, m - 1 - n, 1));
  const วันสุดท้าย = new Date(Date.UTC(เป้า.getUTCFullYear(), เป้า.getUTCMonth() + 1, 0)).getUTCDate();
  return `${เป้า.getUTCFullYear()}-${String(เป้า.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, วันสุดท้าย)).padStart(2, "0")}`;
}
/** ปุ่มช่วงเวลาบนแถบกรอง (ป้ายตัวเลือก หรือวันที่จริง พ.ศ.) */
export const ปุ่มช่วงเวลา = (page: Page) => page.locator("button").filter({ hasText: /25\d\d|^1 เดือน|^3 เดือน|^1 ปี|กำหนดเอง/ }).first();
/** ตั้งช่วงที่กำหนดเองบนแถบกรอง */
export async function ตั้งช่วงเอง(page: Page, ต้น: string, ท้าย: string) {
  await ปุ่มช่วงเวลา(page).click();
  await page.getByRole("button", { name: "กำหนดช่วงเอง" }).click();
  await page.getByLabel("วันเริ่มต้นของช่วงที่กำหนดเอง").fill(ต้น);
  await page.getByLabel("วันสิ้นสุดของช่วงที่กำหนดเอง").fill(ท้าย);
  await page.getByRole("button", { name: "ใช้ช่วงเวลานี้" }).click();
}

/** แถวของข้อมูลที่รู้ชื่อ — ไม่หยิบ "แถวแรก" ของข้อมูลที่ใช้ร่วมกัน (บอสสั่ง 12 พ.ย. 69 · ข้อไม่นิ่ง deploy20 window-width)
 *  รายการเรียงใหม่สุดก่อน → แถวแรกเป็นของข้ออื่นที่รันพร้อมกันได้ (ยังไม่มีงาน/ถูกลบระหว่างเปิด)
 *  ค้นหา = พิมพ์ในช่องค้นหาของหน้าก่อน (หน้าแบ่งหน้า/รายการยาว) · รอจนแถวที่ป้าย (aria-label ของแถว) ตรงตัวขึ้นจริง แล้วคืนแถวนั้น
 *  ตัวตรวจ scripts/check-test-first-row.mjs นับจุดหยิบแถวแรกห้ามเพิ่ม */
export async function แถวตามชื่อ(page: Page, ป้าย: string, ค้นหา?: string, ช่องค้นหา: RegExp = /ค้นหา/) {
  if (ค้นหา !== undefined) await page.locator(".content").getByPlaceholder(ช่องค้นหา).first().fill(ค้นหา);
  const แถว = page.getByRole("row", { name: ป้าย, exact: true });
  await expect(แถว, `แถว "${ป้าย}" ขึ้นจริง`).toBeVisible({ timeout: 25_000 });
  return แถว;
}
/** แถวของข้อมูลตั้งต้น (global-setup · ไม่มีข้อไหนลบ/เปลี่ยนระหว่างรอบ) สำหรับข้อที่เปิดดูอย่างเดียว — ข้อที่เขียนข้อมูลใช้สาขาของข้อ (ownDealer) */
export const ตั้งต้น = {
  ลูกค้าRYG: "ZZTEST-BASE-บจ. อาร์วายจีแปด",       // ลูกค้าที่มีงานปิดการขาย (ใบ ZZTEST-BASE-Q-RYG-1 ตอบรับ)
  ลีดRYG: "ZZTEST-BASE-บจ. อาร์วายจีหนึ่ง",         // ลูกค้าเป้าหมายขั้นติดต่อแล้ว (WAITING)
  ใบRYG: "ZZTEST-BASE-Q-RYG-1",
} as const;
/** HQ ใบเสนอราคาทั้งเครือ: เปิดใบตั้งต้น ZZTEST-BASE-Q-RYG-1 ด้วยเลขที่ (ไม่หยิบแถวแรกของใบทั้งเครือ · 12 พ.ย. 69) — คืนปุ่ม "ดูรายละเอียด" ของแถวนั้น */
export async function ปุ่มดูใบตั้งต้นHQ(page: Page) {
  await page.locator(".content").getByPlaceholder(/ค้นหาเลขที่/).first().fill(ตั้งต้น.ใบRYG);
  const แถว = page.getByRole("table", { name: "รายการใบเสนอราคา" }).locator("tbody tr").filter({ hasText: ตั้งต้น.ลูกค้าRYG });
  await expect(แถว, `ใบตั้งต้น ${ตั้งต้น.ใบRYG} ขึ้นในตาราง`).toHaveCount(1, { timeout: 25_000 });
  return แถว.getByRole("button", { name: "ดูรายละเอียด", exact: true });
}

// ── ช่องเลือกในแถบตัวกรอง = ตัวกลางทำเอง (components/filters/FilterSelect.tsx · บอสสั่ง 11 พ.ย. 69 แทน <select>) ──
//   ปุ่ม role="combobox" (ชื่อ = label/caption · data-filter-value = ค่าที่เลือก) → รายการ role="listbox" ใต้ช่อง · ตัวเลือก role="option" (data-option-value)
//   ใช้แทน selectOption / toHaveValue / อ่าน <option> ของช่องตัวกรองเดิม
//   ใน = ขอบเขตที่หาช่อง (เช่น page.locator("[data-drill-scope]")) — ไม่ใส่ = ทั้งหน้า · รายการที่กางอยู่ใน body เสมอ
export const ช่องตัวกรอง = (page: Page, ชื่อช่อง: string | RegExp, ใน?: Locator) =>
  (ใน ?? page).getByRole("combobox", { name: ชื่อช่อง, exact: typeof ชื่อช่อง === "string" }).first();
/** เลือกค่าในช่องตัวกรองตามข้อความที่เห็น (หรือ { ค่า } = ค่าภายใน) */
export async function เลือกตัวกรอง(page: Page, ชื่อช่อง: string | RegExp, เลือก: string | RegExp | { ค่า: string }, ใน?: Locator) {
  await ช่องตัวกรอง(page, ชื่อช่อง, ใน).click();
  const รายการ = page.locator("[data-filter-select-list]");
  await expect(รายการ, `รายการของช่อง ${ชื่อช่อง} กางลง`).toBeVisible();
  const ตัว = typeof เลือก === "object" && !(เลือก instanceof RegExp)
    ? รายการ.locator(`[role="option"][data-option-value="${เลือก.ค่า}"]`)
    : รายการ.getByRole("option", { name: เลือก, exact: typeof เลือก === "string" });
  await ตัว.first().click();
  await expect(รายการ, "เลือกแล้วรายการปิด").toHaveCount(0);
}
/** ตัวเลือกทั้งหมดของช่องตัวกรอง [{ ค่า, ข้อความ }] — เปิดดูแล้วปิดด้วย Esc */
export async function ตัวเลือกของตัวกรอง(page: Page, ชื่อช่อง: string | RegExp, ใน?: Locator): Promise<{ ค่า: string; ข้อความ: string }[]> {
  await ช่องตัวกรอง(page, ชื่อช่อง, ใน).click();
  const รายการ = page.locator("[data-filter-select-list]");
  await expect(รายการ).toBeVisible();
  const ออก = await รายการ.locator('[role="option"]').evaluateAll(els => els.map(e => ({ ค่า: e.getAttribute("data-option-value") ?? "", ข้อความ: (e.textContent ?? "").trim() })));
  await page.keyboard.press("Escape");
  await expect(รายการ).toHaveCount(0);
  return ออก;
}

/** ดีลเลอร์เปิดหน้าต่างงานของลูกค้า (หน้าลูกค้า › ประวัติการซื้อ › กดใบ) — ที่ของปุ่มย้อนการตอบรับ (ใบ 0288 · RevertWonButton)
 *  page ต้องเข้าระบบดีลเลอร์แล้ว · origin = ที่อยู่เว็บดีลเลอร์ · ลูกค้า = ชื่อบริษัทของลูกค้า (มีป้ายของข้อ) */
export async function เปิดหน้าต่างงานของลูกค้า(page: Page, origin: string, ลูกค้า: string, เลขใบ: string): Promise<Locator> {
  await page.goto(`${origin}/customers`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await (await แถวตามชื่อ(page, `เปิดรายละเอียดลูกค้า ${ลูกค้า}`, ลูกค้า, /ค้นหาลูกค้า,/)).getByRole("button", { name: "ดูรายละเอียด", exact: true }).click();
  const แผง = page.locator("[data-row-panel]").last();
  await expect(แผง, `แผงลูกค้า ${ลูกค้า}`).toBeVisible({ timeout: 20_000 });
  await แผง.getByRole("button", { name: /^ประวัติการซื้อ/ }).click();
  await แผง.locator(`[data-purchase-row="${เลขใบ}"]`).click({ timeout: 25_000 });
  const หน้าต่าง = page.locator("[data-doc-window='customer-job']");
  await expect(หน้าต่าง, `หน้าต่างงานของใบ ${เลขใบ}`).toBeVisible({ timeout: 20_000 });
  return หน้าต่าง;
}
