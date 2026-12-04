// ── ตัวกลาง (Kong) ของฐานทดสอบหลังล้างฐาน (บอสตัดสิน 3 ธ.ค. 69 "เริ่มตัวกลางใหม่หลังล้างทุกครั้ง (เฉพาะฐานทดสอบ) + ข้อทดสอบ") ──
//
// ต้นเหตุ (พบ 3 ธ.ค. 69 · .local/handoff/ab-503-20261203/ip-shuffle.jsonl): supabase db reset เริ่ม auth/storage/realtime/db ใหม่
//   ที่อยู่ IP ในเครือข่าย docker สลับกัน (เช่น auth .8 → .2 · storage ได้ .8) แต่ Kong ไม่ได้เริ่มใหม่ จึงยังส่งไป IP เดิม
//   → "connect() failed (111: Connection refused) … upstream http://172.20.0.8:9999" → สร้างบัญชีทดสอบได้ {} · ล็อกอินไม่ได้
// ทางนี้ (ใช้ใน scripts/reset-test-db.mjs หลังขั้นล้าง):
//   1) เริ่ม Kong ของฐานทดสอบใหม่ — เฉพาะ supabase_kong_pms-dbcheck (ฐาน dev pms-dev / ฐานจริง = โยนข้อผิดพลาด ไม่แตะ)
//   2) ถามสุขภาพตัวยืนยันตัวตนผ่าน Kong (GET /auth/v1/health) ซ้ำจนได้ 200 — มีเพดานจำนวนครั้ง ไม่รอเวลาคงที่ก่อนถาม
//   ข้อทดสอบ: tests/tools/testdb-gateway.test.mjs (ไม่แตะฐาน · จำลองคำสั่ง docker/fetch)
import { execFileSync } from "node:child_process";

/** โปรเจกต์ที่ยอมให้เริ่มตัวกลางใหม่ — ฐานทดสอบเท่านั้น (บอสสั่ง "เฉพาะฐานทดสอบ") */
export const โปรเจกต์ฐานทดสอบ = "pms-dbcheck";

/** ชื่อ container ของตัวกลางของโปรเจกต์ — โยนถ้าไม่ใช่ฐานทดสอบ */
export function ตัวกลางของ(projectId) {
  if (projectId !== โปรเจกต์ฐานทดสอบ) throw new Error(`เริ่มตัวกลางใหม่ได้เฉพาะฐานทดสอบ (${โปรเจกต์ฐานทดสอบ}) — ได้ "${projectId}" · หยุด ไม่แตะ`);
  return `supabase_kong_${projectId}`;
}

/** เริ่ม Kong ของฐานทดสอบใหม่ (docker restart) · exec ส่งได้ (ข้อทดสอบ) */
export function เริ่มตัวกลางใหม่(projectId, { exec = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) } = {}) {
  const ชื่อ = ตัวกลางของ(projectId);
  exec("docker", ["restart", ชื่อ]);
  return ชื่อ;
}

/** ถามสุขภาพตัวยืนยันตัวตนผ่านตัวกลางซ้ำจนได้ 200 · ครั้งสูงสุด × เว้น = เพดานเวลา (ค่าตั้งต้น 60 × 500ms = 30 วิ)
 *  คืน { ok, ครั้ง, สุดท้าย } · ไม่โยน — ผู้เรียกตัดสินว่าตก */
export async function รอตัวกลางถึงตัวยืนยันตัวตน({ api, anon, fetchFn = (...a) => fetch(...a), ครั้งสูงสุด = 60, เว้น = 500,
  หน่วง = (ms) => new Promise(r => setTimeout(r, ms)) } = {}) {
  let สุดท้าย = "";
  for (let ครั้ง = 1; ครั้ง <= ครั้งสูงสุด; ครั้ง++) {
    try {
      const r = await fetchFn(`${api}/auth/v1/health`, { headers: { apikey: anon } });
      if (r.status === 200) return { ok: true, ครั้ง, สุดท้าย: "200" };
      สุดท้าย = String(r.status);
    } catch (e) { สุดท้าย = String(e?.message ?? e); }
    if (ครั้ง < ครั้งสูงสุด) await หน่วง(เว้น);
  }
  return { ok: false, ครั้ง: ครั้งสูงสุด, สุดท้าย };
}
