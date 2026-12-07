// ── เว็บโหมดพัฒนาตอนรันข้อทดสอบ: เก็บหน้าที่สร้างแล้วไว้ตลอดการรัน (บอสเลือก ก) อุ่นหน้าก่อนเริ่ม · 7 ธ.ค. 69 · ข้อ 3) ─────────────
//
// ต้นเหตุ (วัดจริง 7 ธ.ค. 69): next dev ทิ้งหน้าที่สร้างแล้วเมื่อไม่มีคนเปิดเกิน 60 วิ และเก็บได้แค่ 5 หน้าล่าสุด
//   (ค่าตั้งต้น onDemandEntries.maxInactiveAge 60_000 · pagesBufferLength 5 ของ Next 15)
//   ตัวอุ่นเครื่องใน tests/scenario/global-setup.ts เปิด 17 หน้าก่อนเริ่มทดสอบ แต่หน้าส่วนใหญ่ถูกทิ้งก่อนข้อทดสอบมาเปิด
//   → ข้อที่เปิดหน้านั้นต้องรอสร้างใหม่ (หน้าแรกของแต่ละเว็บราว 18.9 วิ ชิดเพดาน navigationTimeout 20 วิ) = ไม่นิ่งตามภาระเครื่อง
// ทางแก้: playwright.config.ts ตั้ง PMS_DEV_KEEP_PAGES=1 → next.config ของทั้งสองแอปเก็บหน้าไว้ทั้งวัน ไม่จำกัดจำนวนหน้า
//   ไม่ตั้ง (npm run dev ปกติ · build · เว็บจริง) = ค่าตั้งต้นของ Next เหมือนเดิม · onDemandEntries มีผลเฉพาะ next dev อยู่แล้ว
// ข้อทดสอบ: tests/unit/devKeepPages.test.ts
export const ตัวแปรเก็บหน้า = "PMS_DEV_KEEP_PAGES";

export const เก็บหน้าตอนทดสอบ = { maxInactiveAge: 24 * 60 * 60 * 1000, pagesBufferLength: 1000 };

/** ค่าที่ next.config กระจายใส่ (...) — ตั้ง PMS_DEV_KEEP_PAGES=1 = เก็บหน้า · ไม่ตั้ง = {} (ค่าตั้งต้นของ Next) */
export function onDemandEntriesโหมดทดสอบ(env = process.env) {
  return env[ตัวแปรเก็บหน้า] === "1" ? { onDemandEntries: { ...เก็บหน้าตอนทดสอบ } } : {};
}
