#!/usr/bin/env node
// ── เครื่องกันงานหนักซ้อนรอบตรวจเต็ม (บอสสั่ง 30 พ.ย. 69 · "ให้เครื่องกันงานหนักซ้อนรอบตรวจ ไม่พึ่งคำสั่ง") ─────────────────────────
//   เหตุ: ระหว่างรอบ deploy40 เซสชันรัน vitest เต็ม/typecheck ซ้อน → เครื่องหน่วงทั้งคู่ ข้อทดสอบของเซสชันหมดเวลา และรอบตรวจเสี่ยงตกเพราะเครื่องช้า
//   ทำงานเป็น pre-script ของคำสั่งหนักใน package.json (npm รันให้เองก่อนทุกครั้ง): typecheck · checks · test:unit · build · test (playwright)
//     · test:prodbuild · gate:fast — ไม่ใช่ไฟล์ตัวกันของบอส (hook)
//   ตัดสิน: ไฟล์ล็อกฐานทดสอบ (~/.pms-testdb.lock · PMS_TESTDB_LOCK) มีป้าย "รอบตรวจเต็ม (…)" และโปรเซสเจ้าของยังทำงาน = รอบเต็มกำลังรัน
//     → ปฏิเสธ (exit 1) พร้อมบอกรอบไหน (ป้าย · เซสชัน · เริ่มเมื่อ · โปรเซส) · ไม่มีล็อก / ล็อกของงานอื่น (ทดสอบบางไฟล์ · prod-live) / ล็อกค้าง = รันได้
//   รอบตรวจเองต้องรันได้ (ไม่ปฏิเสธตัวเอง): คำสั่งในต้นไม้ของรอบมีกุญแจล็อก (PMS_TESTDB_LOCK_HELD = token ของล็อก)
//     หรือรหัสรอบ PMS_RUN_ID (test-prodbuild ตั้งให้ทุกตัวลูก · ข้อ dev-build-separate ตัดกุญแจล็อกออกแต่ยังมีรหัสรอบ)
//   ไม่มีตัวเลือกข้าม · ข้อทดสอบ: tests/tools/heavy-guard.test.mjs
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const ไฟล์ล็อก = process.env.PMS_TESTDB_LOCK || path.join(os.homedir(), ".pms-testdb.lock");
const คำสั่ง = process.argv[2] || process.env.npm_lifecycle_event?.replace(/^pre/, "") || "คำสั่งหนัก";

const ยังทำงานอยู่ = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
};
const เวลาไทย = (iso) => { const t = Date.parse(iso ?? ""); return Number.isFinite(t) ? new Date(t + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "ไม่ทราบ"; };

/** รอบตรวจเต็มที่กำลังรัน (ข้อมูลล็อก) · null = ไม่มี */
function รอบเต็มที่กำลังรัน() {
  if (!existsSync(ไฟล์ล็อก)) return null;
  let ล็อก;
  try { ล็อก = JSON.parse(readFileSync(ไฟล์ล็อก, "utf8")); } catch { return null; }   // ไฟล์กำลังถูกเขียน/เสีย = ไม่ตัดสินว่ารอบรัน
  if (!/^รอบตรวจเต็ม/.test(String(ล็อก?.งาน ?? ""))) return null;
  if (!ยังทำงานอยู่(Number(ล็อก.pid))) return null;   // ล็อกค้างของโปรเซสที่ตายแล้ว — ตัวขอล็อกครั้งถัดไปเก็บกวาดเอง
  return ล็อก;
}

const รอบ = รอบเต็มที่กำลังรัน();
if (รอบ) {
  const ในรอบ = (process.env.PMS_TESTDB_LOCK_HELD && process.env.PMS_TESTDB_LOCK_HELD === รอบ.token) || !!process.env.PMS_RUN_ID;
  if (!ในรอบ) {
    console.error(`⛔ ${คำสั่ง} ถูกปฏิเสธ — รอบตรวจเต็มกำลังรันอยู่: "${รอบ.งาน}"${รอบ.เซสชัน ? ` ของเซสชัน ${รอบ.เซสชัน}` : ""} · เริ่ม ${เวลาไทย(รอบ.เริ่ม)} · โปรเซส ${รอบ.pid}`);
    console.error("   งานหนัก (vitest เต็ม · typecheck · build · playwright · checks) ซ้อนรอบตรวจทำให้เครื่องหน่วง รอบตรวจตกเพราะเครื่องช้าได้ — รอรอบจบแล้วสั่งใหม่ (ไม่มีตัวเลือกข้าม)");
    process.exit(1);
  }
}
