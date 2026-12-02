import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { ข้อความเบอร์ผิด, ข้อความอีเมลผิด, ตัวเลขเบอร์ } from "../../packages/shared/lib/contactFormat";

// รอบที่ 1 ข้อ 4 (30 พ.ย. 69): ฟอร์มลูกค้าเป้าหมายรับเบอร์ "12" อีเมล "not-an-email" — กติกาหน้าเว็บต้องตรงกับฐาน (ใบ 0308)
// ชุดเดียวกับ supabase/tests/lead_contact_format.sql
const เบอร์ถูก = ["000-000-7601", "0000007602", "00-000-7603", "000-000-760", "+66 00 000 7604", "000 000 7605"];
const เบอร์ผิด = ["12", "000-000-76", "12345678901", "1000007601", "abc", "000-000-76012"];
const อีเมลถูก = ["name@example.com", "a.b+c@example.test", " x@y.test "];
const อีเมลผิด = ["not-an-email", "a@b", "a@b.c", "a b@c.test", "@c.test", "a@@c.test"];

describe("รูปแบบเบอร์/อีเมลของลูกค้าเป้าหมาย (lib/contactFormat.ts)", () => {
  it.each(เบอร์ถูก)("เบอร์ %s = ผ่าน", v => expect(ข้อความเบอร์ผิด(v)).toBeNull());
  it.each(เบอร์ผิด)("เบอร์ %s = เตือน", v => expect(ข้อความเบอร์ผิด(v)).toMatch(/9–10 หลักขึ้นต้นด้วย 0/));
  it.each(อีเมลถูก)("อีเมล %s = ผ่าน", v => expect(ข้อความอีเมลผิด(v)).toBeNull());
  it.each(อีเมลผิด)("อีเมล %s = เตือน", v => expect(ข้อความอีเมลผิด(v)).toMatch(/รูปแบบอีเมลไม่ถูกต้อง/));
  it("ว่าง = ไม่เตือนรูปแบบ (ช่องบังคับเป็นคนเตือน · อีเมลไม่บังคับ)", () => {
    expect(ข้อความเบอร์ผิด("")).toBeNull(); expect(ข้อความเบอร์ผิด("  ")).toBeNull(); expect(ข้อความอีเมลผิด("")).toBeNull();
  });
  it("+66 นำหน้า = 0 (เหมือน _phone_digits ในฐาน)", () => expect(ตัวเลขเบอร์("+66 00 000 7604")).toBe("0000007604"));
  it("ข้อทดสอบที่ฐานใช้ชุดค่าเดียวกัน (กติกาสองฝั่งไม่แยกกัน)", () => {
    const sql = readFileSync("supabase/tests/lead_contact_format.sql", "utf8");
    for (const v of [...เบอร์ถูก, ...เบอร์ผิด, ...อีเมลถูก, ...อีเมลผิด]) expect(sql, v).toContain(`'${v}'`);
  });
});
