import { describe, it, expect, beforeEach, vi } from "vitest";
import { SELF_EMAIL_LIMIT, นับโควตาไหม, ต้องขออนุมัติ, ข้อความสิทธิ์แก้เอง, ข้อความเปลี่ยนสำเร็จ, กันระหว่างคำขอค้าง, ผลเมื่ออนุมัติ, ข้อความอนุมัติ } from "../../packages/shared/lib/accountQuota";

// ── โควตาแก้บัญชีเองของดีลเลอร์ (บอสตัดสิน 1 ธ.ค. 69 "รหัสผ่านไม่จำกัด อีเมลคง 2 ครั้ง") ──
//   ตกบนโค้ดเดิม: ไม่มี accountQuota.ts · โหมดตัวอย่างนับรหัสผ่านรวมกับอีเมล → รหัสผ่านครั้งที่ 3 เป็นคำขอ
describe("กติกาโควตา (accountQuota.ts)", () => {
  it("อีเมลคง 2 ครั้ง · รหัสผ่านไม่นับ", () => {
    expect(SELF_EMAIL_LIMIT).toBe(2);
    expect(นับโควตาไหม("password")).toBe(false);
    expect(นับโควตาไหม("email")).toBe(true);
    expect(นับโควตาไหม("both")).toBe(true);
  });
  it("รหัสผ่านอย่างเดียว ไม่ต้องขออนุมัติแม้ใช้โควตาอีเมลครบ/เกิน", () => {
    for (const ใช้ไป of [0, 2, 3, 10]) expect(ต้องขออนุมัติ("password", ใช้ไป)).toBe(false);
  });
  it("อีเมล (และอีเมล+รหัส) ครั้งที่ 3 ขึ้นไป = คำขอ", () => {
    expect(ต้องขออนุมัติ("email", 0)).toBe(false);
    expect(ต้องขออนุมัติ("email", 1)).toBe(false);
    expect(ต้องขออนุมัติ("email", 2)).toBe(true);
    expect(ต้องขออนุมัติ("both", 2)).toBe(true);
  });
  it("รหัสผ่านไม่ผ่านการอนุมัติ (2 ธ.ค. 69): คำขอค้างกันเฉพาะอีเมล · อนุมัติมีผลเฉพาะอีเมล", () => {
    expect(กันระหว่างคำขอค้าง("password")).toBe(false);
    expect(กันระหว่างคำขอค้าง("email")).toBe(true);
    expect(กันระหว่างคำขอค้าง("both")).toBe(true);
    expect(ผลเมื่ออนุมัติ("both")).toBe("email");
    expect(ผลเมื่ออนุมัติ("email")).toBe("email");
    expect(ผลเมื่ออนุมัติ("password")).toBeNull();
    expect(ข้อความอนุมัติ("both", "x@example.test")).toContain("รหัสผ่านในคำขอนี้ไม่ถูกใช้");
    expect(ข้อความอนุมัติ("password")).toContain("ไม่เปลี่ยนอะไรในบัญชี");
  });
  it("ข้อความบนการ์ดบอกทั้งสองกติกา", () => {
    expect(ข้อความสิทธิ์แก้เอง(2)).toBe("เปลี่ยนรหัสผ่านได้ไม่จำกัด · แก้อีเมลเองได้อีก 2 ครั้ง");
    expect(ข้อความสิทธิ์แก้เอง(0)).toContain("เปลี่ยนรหัสผ่านได้ไม่จำกัด");
    expect(ข้อความสิทธิ์แก้เอง(0)).toContain("ต้องให้สำนักงานใหญ่อนุมัติ");
    expect(ข้อความเปลี่ยนสำเร็จ("password", 5)).toContain("ไม่จำกัด");
    expect(ข้อความเปลี่ยนสำเร็จ("email", 0)).toContain("แก้อีเมลเองได้อีก 1 ครั้ง");
  });
});

// โหมดตัวอย่าง (accountLocal) ใช้กติกาเดียวกัน — localStorage จำลอง
describe("โหมดตัวอย่าง: รหัสผ่านครั้งที่ 3, 4 มีผลทันที · อีเมลครั้งที่ 3 เป็นคำขอ", () => {
  beforeEach(() => {
    const เก็บ = new Map<string, string>();
    vi.stubGlobal("window", { dispatchEvent: () => true });
    vi.stubGlobal("Event", class { constructor(public type: string) {} });
    vi.stubGlobal("localStorage", { getItem: (k: string) => เก็บ.get(k) ?? null, setItem: (k: string, v: string) => void เก็บ.set(k, v) });
    vi.resetModules();
  });
  it("เดินครบ", async () => {
    const { accountLocal, DEMO_PASSWORD } = await import("../../packages/shared/lib/data/local/accountLocal");
    const ส = "ZZQ";
    let รหัส = DEMO_PASSWORD;
    // แก้อีเมลครบ 2 ครั้ง
    for (const i of [1, 2]) expect((await accountLocal.change({ dealerCode: ส, currentPassword: รหัส, email: `zz${i}@example.test` })).applied).toBe(true);
    expect((await accountLocal.state(ส)).selfChangesUsed).toBe(2);
    // รหัสผ่านครั้งที่ 3, 4 (หลังใช้อีเมลครบ) ยังมีผลทันที
    for (const ใหม่ of ["ZZtest-Pw3-2569", "ZZtest-Pw4-2569"]) {
      const r = await accountLocal.change({ dealerCode: ส, currentPassword: รหัส, password: ใหม่ });
      expect(r.applied, `รหัสผ่าน ${ใหม่}: ${r.message}`).toBe(true);
      รหัส = ใหม่;
    }
    expect((await accountLocal.state(ส)).selfChangesUsed, "รหัสผ่านไม่กินโควตา").toBe(2);
    // อีเมลครั้งที่ 3 = คำขอ
    const ขอ = await accountLocal.change({ dealerCode: ส, currentPassword: รหัส, email: "zz3@example.test" });
    expect(ขอ.applied).toBe(false);
    expect((await accountLocal.state(ส)).pending?.kind).toBe("email");
  });
});
