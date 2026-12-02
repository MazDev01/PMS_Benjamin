// ── รูปแบบเบอร์โทร / อีเมลของลูกค้าเป้าหมาย — กติกาเดียวกับฐาน (ใบ 0308 leads_contact_format · รอบที่ 1 ข้อ 4 · 30 พ.ย. 69) ─────────
//   เดิมฟอร์มรับเบอร์ "12" อีเมล "not-an-email" · ตอนนี้หน้าเว็บเตือนใต้ช่องก่อนบันทึก และฐานปฏิเสธซ้ำทุกทาง
//   ⚠️ แก้กติกาที่นี่ต้องแก้ใบปรับฐานคู่กัน (ข้อทดสอบ tests/unit/contactFormat.test.ts เทียบกับรูปแบบในใบ 0308)

/** ตัวเลขของเบอร์ (ตัดขีด/ช่องว่าง · +66 นำหน้า = 0) — เหมือน _phone_digits ในฐาน (ใบ 0275) */
export const ตัวเลขเบอร์ = (v: string | null | undefined): string => {
  const d = String(v ?? "").replace(/\D/g, "");
  return /^66\d{8,9}$/.test(d) ? `0${d.slice(2)}` : d;
};

/** เบอร์ผิดรูปแบบ → ข้อความเตือน · ว่าง = null (ช่องบังคับเป็นคนเตือนเรื่องว่าง) */
export function ข้อความเบอร์ผิด(v: string | null | undefined): string | null {
  if (!String(v ?? "").trim()) return null;
  return /^0\d{8,9}$/.test(ตัวเลขเบอร์(v)) ? null : "เบอร์โทรศัพท์ต้องเป็นตัวเลข 9–10 หลักขึ้นต้นด้วย 0 เช่น 0XX-XXX-XXXX หรือ 0X-XXX-XXXX";
}

/** อีเมลผิดรูปแบบ → ข้อความเตือน · ว่าง = null (ไม่บังคับ) */
export function ข้อความอีเมลผิด(v: string | null | undefined): string | null {
  const e = String(v ?? "").trim();
  if (!e) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? null : "รูปแบบอีเมลไม่ถูกต้อง เช่น name@example.com";
}
