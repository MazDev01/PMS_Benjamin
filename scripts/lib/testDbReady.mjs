// ── ฐานทดสอบต้องพร้อมจริงก่อนข้อทดสอบข้อแรก (บอสสั่ง 1 ธ.ค. 69) ─────────────────────────────────────────────────────
//   เหตุ: ข้อไม่นิ่งตอนต้นรอบเกิดแล้ว 3 ครั้ง (ล็อกอิน 8 วิ · Kong reset · deploy43) — รอบเริ่มข้อแรกทั้งที่บริการของฐานยังไม่พร้อม
//   เกณฑ์ "พร้อม" ทุกข้อในครั้งเดียวกัน:
//     ① Kong + ระบบเข้าสู่ระบบ ตอบคำขอได้   GET <ฐาน>/auth/v1/health → 200
//     ② PostgREST ตอบคำขอได้               GET <ฐาน>/rest/v1/ (บัญชีบริการ) → 200 + รายการเส้นทาง (OpenAPI)
//     ③ โครงฐานที่ PostgREST โหลดครบ        ทุกตาราง/มุมมอง และทุกฟังก์ชันใน public ที่บัญชีบริการใช้ได้ (อ่านจากสารบบฐานจริง)
//        ต้องมีในรายการเส้นทางของ PostgREST — ขาด = แคชโครงฐานยังเก่า (หลังล้างฐาน/ลงใบใหม่) → ข้อที่เรียกตาราง/ฟังก์ชันใหม่จะตก
//   ไม่พร้อม = ถามซ้ำ (ห่างขึ้นทีละขั้น 0.25 → 2 วิ) จนพร้อม · เกินเพดานเวลา = หยุดรอบพร้อมบอกสาเหตุของครั้งสุดท้าย
//   ⛔ ห้ามใช้เวลารอคงที่: พร้อมตั้งแต่ครั้งแรก = ไปต่อทันที (ไม่หลับก่อนถาม)
//   อ่านอย่างเดียว: คำขอ GET + psql บัญชี pms_reader (ไม่ต้องถือกุญแจเขียน)
// ข้อทดสอบ: tests/tools/testdb-ready.test.mjs
import { readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export const เพดานวินาทีตั้งต้น = 180;
const พักถัดไป = (ครั้ง) => Math.min(2000, 250 * 2 ** Math.max(0, ครั้ง - 1));

/** ค่าเชื่อมต่อฐานทดสอบ: env ก่อน แล้ว apps/hq/.env.local (แบบเดียวกับ tests/scenario/adminEnv.ts) */
export function ค่าเชื่อมต่อ(ราก = process.cwd()) {
  const ไฟล์ = new Map();
  try {
    for (const l of readFileSync(path.join(ราก, "apps/hq/.env.local"), "utf8").split(/\r?\n/)) {
      const s = l.trim(); const i = s.indexOf("=");
      if (s && !s.startsWith("#") && i > 0) ไฟล์.set(s.slice(0, i).trim(), s.slice(i + 1).trim());
    }
  } catch { /* ไม่มีไฟล์ */ }
  return {
    url: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? ไฟล์.get("NEXT_PUBLIC_SUPABASE_URL") ?? "").replace(/\/+$/, ""),
    key: process.env.SUPABASE_SERVICE_ROLE_KEY ?? ไฟล์.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  };
}

export const sqlสารบบ = `select 'R|' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind in ('r','v','m','p','f') and has_table_privilege('service_role', c.oid, 'select')
union all
select distinct 'F|' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype and has_function_privilege('service_role', p.oid, 'execute');`;

/** อ่านสารบบฐานด้วย psql บัญชีอ่านอย่างเดียว → { ตาราง, ฟังก์ชัน } · ต่อไม่ได้ = โยนข้อผิดพลาด (นับเป็นยังไม่พร้อม) */
export function สารบบจากpsql(argsPsql) {
  const r = spawnSync("docker", [...argsPsql, "-X", "-At", "-v", "ON_ERROR_STOP=1"], { input: sqlสารบบ, encoding: "utf8", timeout: 15_000 });
  if (r.status !== 0) throw new Error(`อ่านสารบบฐานไม่ได้: ${(r.stderr || r.error?.message || `exit ${r.status}`).trim().split("\n")[0]}`);
  return แยกสารบบ(r.stdout);
}
export function แยกสารบบ(ข้อความ) {
  const ตาราง = [], ฟังก์ชัน = [];
  for (const l of String(ข้อความ).trim().split(/\r?\n/)) {
    const [ชนิด, ชื่อ] = l.split("|");
    if (ชนิด === "R" && ชื่อ) ตาราง.push(ชื่อ); else if (ชนิด === "F" && ชื่อ) ฟังก์ชัน.push(ชื่อ);
  }
  return { ตาราง, ฟังก์ชัน };
}

/** ตรวจหนึ่งครั้ง → { พร้อม: true } | { พร้อม: false, เหตุ } */
export async function ตรวจครั้งเดียว({ url, key, อ่านสารบบ, fetchImpl = fetch, หมดเวลาคำขอ = 5000 }) {
  if (!url || !key) return { พร้อม: false, เหตุ: "ไม่มีที่อยู่ฐานทดสอบหรือกุญแจบัญชีบริการ (NEXT_PUBLIC_SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY)" };
  const หัว = { apikey: key, Authorization: `Bearer ${key}` };
  const ขอ = async (ชื่อ, ทาง, เพิ่ม = {}) => {
    try { return await fetchImpl(`${url}${ทาง}`, { headers: { ...หัว, ...เพิ่ม }, signal: AbortSignal.timeout(หมดเวลาคำขอ) }); }
    catch (e) { throw new Error(`${ชื่อ} ไม่ตอบ (${e?.cause?.code ?? e?.name ?? "error"}: ${String(e?.cause?.message ?? e?.message ?? e).split("\n")[0]})`); }
  };
  try {
    const auth = await ขอ("Kong/ระบบเข้าสู่ระบบ", "/auth/v1/health");
    if (auth.status !== 200) return { พร้อม: false, เหตุ: `Kong/ระบบเข้าสู่ระบบ ตอบ ${auth.status} (/auth/v1/health)` };
    const rest = await ขอ("PostgREST", "/rest/v1/", { Accept: "application/openapi+json" });
    if (rest.status !== 200) {
      const เนื้อ = (await rest.text().catch(() => "")).slice(0, 160).replace(/\s+/g, " ");
      return { พร้อม: false, เหตุ: `PostgREST ตอบ ${rest.status} (/rest/v1/)${เนื้อ ? ` ${เนื้อ}` : ""}` };
    }
    let j;
    try { j = await rest.json(); } catch { return { พร้อม: false, เหตุ: "PostgREST ตอบ 200 แต่ไม่ใช่รายการเส้นทาง (OpenAPI)" }; }
    const ทาง = Object.keys(j?.paths ?? {});
    const ตารางที่โหลด = new Set(ทาง.filter(p => p !== "/" && !p.startsWith("/rpc/")).map(p => p.slice(1)));
    const ฟังก์ชันที่โหลด = new Set(ทาง.filter(p => p.startsWith("/rpc/")).map(p => p.slice(5)));
    let สารบบ;
    try { สารบบ = await อ่านสารบบ(); } catch (e) { return { พร้อม: false, เหตุ: String(e?.message ?? e) }; }
    if (!สารบบ.ตาราง.length) return { พร้อม: false, เหตุ: "สารบบฐานไม่มีตารางใน public (ฐานยังลงใบไม่เสร็จ)" };
    const ขาดตาราง = สารบบ.ตาราง.filter(t => !ตารางที่โหลด.has(t));
    const ขาดฟังก์ชัน = สารบบ.ฟังก์ชัน.filter(f => !ฟังก์ชันที่โหลด.has(f));
    if (ขาดตาราง.length || ขาดฟังก์ชัน.length) {
      const ย่อ = (a) => a.slice(0, 5).join(", ") + (a.length > 5 ? ` … อีก ${a.length - 5}` : "");
      return { พร้อม: false, เหตุ: `PostgREST โหลดโครงฐานไม่ครบ — ขาดตาราง ${ขาดตาราง.length}${ขาดตาราง.length ? ` (${ย่อ(ขาดตาราง)})` : ""} · ขาดฟังก์ชัน ${ขาดฟังก์ชัน.length}${ขาดฟังก์ชัน.length ? ` (${ย่อ(ขาดฟังก์ชัน)})` : ""}` };
    }
    return { พร้อม: true, ตาราง: สารบบ.ตาราง.length, ฟังก์ชัน: สารบบ.ฟังก์ชัน.length };
  } catch (e) {
    return { พร้อม: false, เหตุ: String(e?.message ?? e) };
  }
}

/** ถามซ้ำจนพร้อม หรือเกินเพดาน → { พร้อม, ครั้ง, วินาที, เหตุ?, ตาราง?, ฟังก์ชัน? } */
export async function รอฐานทดสอบพร้อม({ url, key, อ่านสารบบ, เพดานวินาที = เพดานวินาทีตั้งต้น, fetchImpl = fetch,
  บันทึก = (s) => console.log(s), เวลา = Date.now, หลับ = (ms) => new Promise(r => setTimeout(r, ms)) }) {
  const เริ่ม = เวลา(), สิ้นสุด = เริ่ม + เพดานวินาที * 1000;
  let ครั้ง = 0, ล่าสุด = "";
  for (;;) {
    ครั้ง++;
    const เหลือ = สิ้นสุด - เวลา();
    const ผล = await ตรวจครั้งเดียว({ url, key, อ่านสารบบ, fetchImpl, หมดเวลาคำขอ: Math.max(500, Math.min(5000, เหลือ)) });
    const วินาที = Math.round((เวลา() - เริ่ม) / 100) / 10;
    if (ผล.พร้อม) return { ...ผล, ครั้ง, วินาที };
    if (ผล.เหตุ !== ล่าสุด) บันทึก(`   ฐานทดสอบยังไม่พร้อม (ครั้งที่ ${ครั้ง} · ${วินาที} วิ): ${ผล.เหตุ}`);
    ล่าสุด = ผล.เหตุ;
    const พัก = Math.min(พักถัดไป(ครั้ง), สิ้นสุด - เวลา());
    if (พัก <= 0) return { พร้อม: false, ครั้ง, วินาที, เหตุ: ผล.เหตุ };
    await หลับ(พัก);
  }
}
