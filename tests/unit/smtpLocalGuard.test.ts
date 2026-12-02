import { describe, it, expect, vi } from "vitest";
import { เหตุปฏิเสธSMTP, ตัวส่งSMTP, ส่งอีเมลค้างส่ง, type คลังกล่องขาออก } from "../../packages/shared/server/mail/outbox";

// ── ตัวกันส่งอีเมลออกนอกเครื่อง (บอสสั่ง 30 พ.ย. 69 "ถ้าไม่ใช่เว็บจริง ต้องส่งได้เฉพาะ SMTP 127.0.0.1 เท่านั้น ตั้งค่าอื่น = ปฏิเสธ") ──
//   ตกบนโค้ดเดิม: ไม่มี เหตุปฏิเสธSMTP · ตัวส่งSMTP คืนตัวส่งจริงเมื่อ SMTP_HOST เป็นเครื่องภายนอก (จดหมายจะออกไปถึงคนจริง)
const ภายนอก = { SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "587", SMTP_FROM: "pms@example.test", SMTP_USER: "u", SMTP_PASS: "p" };

describe("ไม่ใช่เว็บจริง: ส่งได้เฉพาะ SMTP ในเครื่อง", () => {
  it.each(["127.0.0.1", "localhost", "LOCALHOST", "::1"])("SMTP_HOST=%s (เครื่องนี้) = ส่งได้", host => {
    expect(เหตุปฏิเสธSMTP({ SMTP_HOST: host })).toBeNull();
  });
  it.each(["smtp.gmail.com", "smtp.office365.com", "10.0.0.5", "127.0.0.2", "mail.benjamin.co.th"])("SMTP_HOST=%s (นอกเครื่อง) = ปฏิเสธ", host => {
    expect(เหตุปฏิเสธSMTP({ SMTP_HOST: host })).toMatch(/ไม่ใช่เว็บจริง — ส่งอีเมลได้เฉพาะ SMTP ในเครื่อง/);
  });
  it("Vercel preview (ไม่ใช่ production) ก็ถูกกัน · NODE_ENV=production ไม่นับเป็นเว็บจริง (localhost ใช้ next start)", () => {
    expect(เหตุปฏิเสธSMTP({ ...ภายนอก, VERCEL_ENV: "preview" })).not.toBeNull();
    expect(เหตุปฏิเสธSMTP({ ...ภายนอก, NODE_ENV: "production" })).not.toBeNull();
  });
  it("เว็บจริง (VERCEL_ENV=production) ส่งผ่าน SMTP ภายนอกได้", () => {
    expect(เหตุปฏิเสธSMTP({ ...ภายนอก, VERCEL_ENV: "production" })).toBeNull();
  });
  it("ตัวส่งSMTP: นอกเครื่อง + ไม่ใช่เว็บจริง = ไม่มีตัวส่ง (null) · ในเครื่อง = มีตัวส่ง", async () => {
    const เดิม = console.error; console.error = vi.fn();
    try {
      expect(await ตัวส่งSMTP({ ...ภายนอก })).toBeNull();
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("SMTP_HOST=smtp.gmail.com ถูกปฏิเสธ"));
    } finally { console.error = เดิม; }
    expect(await ตัวส่งSMTP({ SMTP_HOST: "127.0.0.1", SMTP_PORT: "55325", SMTP_FROM: "pms@example.test" })).not.toBeNull();
  });
  it("ค่าแวดล้อมเปลี่ยนเป็นเครื่องภายนอกหลังสร้างตัวส่ง → ตอนส่งปฏิเสธ (โยนข้อผิดพลาด) จดหมายไม่ออก", async () => {
    const env: Record<string, string> = { SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_FROM: "pms@example.test" };
    const ตัวส่ง = await ตัวส่งSMTP(env);
    env.SMTP_HOST = "smtp.gmail.com";
    await expect(ตัวส่ง!.ส่ง({ to: "zz@example.test", subject: "ZZ", text: "ZZ" })).rejects.toThrow(/ถูกปฏิเสธ/);
  });
  it("ถูกปฏิเสธ = จดหมายค้างในกล่อง ไม่จอง ไม่นับครั้งที่พยายาม", async () => {
    const จอง = vi.fn(async () => [{ id: 1, to_email: "zz@example.test", subject: "ZZ", body: "ZZ", attempts: 0 }]);
    const คลัง: คลังกล่องขาออก = { สแกนเกินกำหนด: async () => 0, จองที่ถึงเวลา: จอง, บันทึกส่งแล้ว: vi.fn(), บันทึกส่งไม่สำเร็จ: vi.fn() };
    const เดิม = console.error; console.error = vi.fn();
    try {
      const ผล = await ส่งอีเมลค้างส่ง(คลัง, await ตัวส่งSMTP({ ...ภายนอก }));
      expect(ผล.ส่งแล้ว).toBe(0);
      expect(จอง, "ไม่จองจดหมาย (ไม่เพิ่มครั้งที่พยายาม)").not.toHaveBeenCalled();
    } finally { console.error = เดิม; }
  });
});
