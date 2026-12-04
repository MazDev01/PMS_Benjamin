import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { ADMIN, SUPABASE_URL, SUPABASE_ANON, skipReason } from "./supabaseEnv";
import { db } from "./funcHelpers";
import { ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY } from "./adminEnv";
import { รันSQLในฐาน } from "./localDb";
import { สร้างfetchลองซ้ำอ่าน } from "../../packages/shared/lib/readRetryFetch";

// ── ลองซ้ำคำสั่งอ่านเมื่อตัวกลางตัดการเชื่อมต่อ — ยืนยันกับฐานทดสอบจริง (บอสตัดสิน 3 ธ.ค. 69 · lib/readRetryFetch.ts) ──
//   ตัวกลางจำลอง: คำขอแรกส่งถึงฐานจริงแล้วทิ้งคำตอบ ตอบผู้เรียกเป็น 502 "An invalid response was received from the upstream server"
//   (ข้อความจริงของ Kong ที่พบ 2 ธ.ค. 69) · คำขอถัดไปส่งถึงฐานทดสอบจริงตามปกติ
//   บอสสั่ง: "ลองซ้ำได้เฉพาะคำสั่งในฐานที่เป็นแบบอ่านอย่างเดียว (กำหนดจากฐานเอง เช่น STABLE/IMMUTABLE ไม่ใช่จดรายชื่อในโค้ด)
//             · ข้อทดสอบ: คำสั่งที่เขียนข้อมูลถูกตัดกลางทาง ต้องไม่ถูกลองซ้ำ"
//   1) คำสั่ง STABLE (hq_prospect_import_keys · ตัวผู้ใช้ HQ แบบ asCaller) → ได้ผลเท่ากับเรียกตรง
//   2) คำสั่งที่เขียนข้อมูล (check_rate_limit · VOLATILE · เขียน rate_limits · เรียกด้วยกุญแจ service แบบ admin ใน adminRoute
//      — ผู้ใช้ทั่วไปไม่มีสิทธิ์เรียก) → ฐานเขียนไปแล้ว 1 ครั้ง · ลองซ้ำแบบ GET ฐานปฏิเสธ (อ่านอย่างเดียว)
//      ผู้เรียกได้ 502 เดิม · นับที่ฐาน = 1 ไม่ใช่ 2 (คนรวมงานกำหนด 4 ธ.ค. 69: พิสูจน์ที่ฐาน)
//   ตกบนโค้ดเดิม: ไม่มี lib/readRetryFetch.ts (ไฟล์โหลดไม่ได้)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");

/** ตัวกลางจำลอง "ตัดกลางทาง": คำขอแรกส่งถึงฐานจริง (ฐานทำงานจริง · เขียนจริงถ้าเป็นคำสั่งเขียน) แต่ทิ้งคำตอบ
 *  แล้วตอบผู้เรียกเป็น 502 ของตัวกลาง — แบบเดียวกับที่ Kong ตัดหลังส่งคำขอไปแล้ว (คนรวมงานกำหนด 4 ธ.ค. 69: พิสูจน์ที่ฐาน) */
const ตัวกลางตัดครั้งแรก = () => {
  let ครั้ง = 0;
  const บันทึก: string[] = [];
  const base: typeof fetch = async (input, init) => {
    ครั้ง++;
    บันทึก.push(String(init?.method ?? "GET").toUpperCase());
    const จริง = await fetch(input, init);
    if (ครั้ง === 1) { await จริง.arrayBuffer(); return new Response(JSON.stringify({ message: "An invalid response was received from the upstream server" }), { status: 502 }); }
    return จริง;
  };
  return { base, บันทึก };
};

async function ตัวเชื่อมของADMIN(base: typeof fetch) {
  const sb = await db(ADMIN);
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token ?? "";
  expect(token, "ล็อกอิน ADMIN ทดสอบได้").not.toBe("");
  return createClient(SUPABASE_URL, SUPABASE_ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: สร้างfetchลองซ้ำอ่าน(base) },
  });
}

test("[api·retry] คำสั่งอ่าน (STABLE) ถูกตัดครั้งแรก → ลองซ้ำแบบ GET ได้ผลเท่ากับเรียกตรง", async () => {
  const ตรง = await db(ADMIN);
  const คาด = await ตรง.rpc("hq_prospect_import_keys");
  expect(คาด.error, "เรียกตรงได้").toBeNull();
  const { base, บันทึก } = ตัวกลางตัดครั้งแรก();
  const sb = await ตัวเชื่อมของADMIN(base);
  const ได้ = await sb.rpc("hq_prospect_import_keys");
  expect(ได้.error, "ไม่ใช่ invalid response from upstream").toBeNull();
  expect(ได้.data).toEqual(คาด.data);
  expect(บันทึก, "POST ถูกตัด → GET ครั้งเดียว").toEqual(["POST", "GET"]);
});

test("[api·retry] คำสั่งที่เขียนข้อมูลถูกตัดกลางทาง (ฐานเขียนไปแล้ว) → ไม่ถูกลองซ้ำ · ที่ฐานนับได้ 1 ครั้ง ไม่ใช่ 2 · ผู้เรียกได้ 502 เดิม", async () => {
  const กุญแจ = `zztest-retry-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const { base, บันทึก } = ตัวกลางตัดครั้งแรก();
  expect(ADMIN_SERVICE_ROLE_KEY, "ไม่มีกุญแจ service ของฐานทดสอบ (apps/hq/.env.local)").not.toBe("");
  const sb = createClient(ADMIN_SUPABASE_URL, ADMIN_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: สร้างfetchลองซ้ำอ่าน(base) } });
  const ได้ = await sb.rpc("check_rate_limit", { p_key: กุญแจ, p_max: 5, p_window_seconds: 60 });
  expect(String(ได้.error?.message ?? ""), "ผู้เรียกได้ข้อผิดพลาดเดิมของตัวกลาง").toMatch(/invalid response was received from the upstream server/i);
  expect(บันทึก.filter(m => m === "POST"), "POST ส่งครั้งเดียว (ถูกตัด)").toHaveLength(1);
  // check_rate_limit เขียน rate_limits: เรียก 1 ครั้ง = 1 แถว count 1 · ถ้าถูกลองซ้ำแบบเขียน = count 2
  const นับ = รันSQLในฐาน(`select count(*) || '|' || coalesce(sum(count), 0) from public.rate_limits where key = '${กุญแจ}';`);
  expect(นับ, "ไม่พบฐานทดสอบในเครื่อง").not.toBeNull();
  expect(String(นับ).trim().split(/\r?\n/).pop(), "ฐานบันทึกการเรียก 1 ครั้ง (แถว 1 · นับ 1) ไม่ใช่ 2").toBe("1|1");
  รันSQLในฐาน(`delete from public.rate_limits where key = '${กุญแจ}';`);
});
