import { describe, it, expect, beforeEach } from "vitest";

// กติกาบัญชีดีลเลอร์ (โหมดเดโม): รหัสผ่านเปลี่ยนเองได้ไม่จำกัด · แก้อีเมลเอง 2 ครั้ง · ครั้งที่ 3 เป็นคำขอที่ต้องรออนุมัติ
// ทดสอบตรรกะจริงของ accountLocal — ไม่ mock กติกา ไม่งั้นเทสต์ผ่านทั้งที่ของจริงพัง

class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

// ต้องตั้ง window/localStorage ก่อน import โมดูล (โมดูลอ่าน localStorage ตอนเรียกฟังก์ชัน)
const store = new MemStorage();
(globalThis as unknown as { window: unknown }).window = {
  dispatchEvent: () => true,
  addEventListener: () => {},
} as unknown as Window;
(globalThis as unknown as { localStorage: MemStorage }).localStorage = store;

const { accountLocal, SELF_CHANGE_LIMIT, localDealerPassword, localDealerEmail, DEMO_PASSWORD } =
  await import("../../packages/shared/lib/data/local/accountLocal");

const CODE = "TST";
const เดิม = DEMO_PASSWORD;   // รหัสกลางของชุดตัวอย่าง — ต้องตรงกับหน้าเข้าสู่ระบบ (auth.ts)

describe("บัญชีดีลเลอร์แก้เอง", () => {
  beforeEach(() => store.clear());

  it("รหัสผ่านปัจจุบันผิด = เปลี่ยนไม่ได้", async () => {
    await expect(accountLocal.change({ dealerCode: CODE, currentPassword: "ผิด", password: "newpass123" }))
      .rejects.toThrow(/รหัสผ่านปัจจุบัน/);
  });

  it("รหัสใหม่สั้นเกินไป = ไม่ผ่าน", async () => {
    await expect(accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, password: "1234" }))
      .rejects.toThrow(/8 ตัวอักษร/);
  });

  // กติกา (บอสตัดสิน 1 ธ.ค. 69): "รหัสผ่านไม่จำกัด อีเมลคง 2 ครั้ง" — เปลี่ยนรหัสผ่านอย่างเดียวไม่นับโควตา มีผลทันทีเสมอ
  //   แก้อีเมล (หรืออีเมล+รหัสพร้อมกัน) นับโควตา · ครั้งที่ 3 เป็นคำขอรออนุมัติ
  it(`แก้เองได้ ${SELF_CHANGE_LIMIT} ครั้ง แล้วครั้งถัดไปกลายเป็นคำขอ`, async () => {
    const อีเมล1 = await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "a@b.example" });
    expect(อีเมล1.applied).toBe(true);
    const อีเมล2 = await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "c@d.example" });
    expect(อีเมล2.applied).toBe(true);
    expect(localDealerEmail(CODE, "เดิม@x.example")).toBe("c@d.example");
    expect((await accountLocal.state(CODE)).selfChangesUsed).toBe(SELF_CHANGE_LIMIT);

    // รหัสผ่านครั้งที่ 1–4 หลังใช้โควตาอีเมลครบ → มีผลทันทีทุกครั้ง ไม่นับโควตา
    let รหัส = เดิม;
    for (const ใหม่ of ["passone123", "passtwo123", "passthree123", "passfour123"]) {
      const r = await accountLocal.change({ dealerCode: CODE, currentPassword: รหัส, password: ใหม่ });
      expect(r.applied, `เปลี่ยนรหัสผ่านเป็น ${ใหม่} ต้องมีผลทันที`).toBe(true);
      expect(localDealerPassword(CODE)).toBe(ใหม่);
      รหัส = ใหม่;
    }
    expect((await accountLocal.state(CODE)).selfChangesUsed, "เปลี่ยนรหัสผ่านไม่กินโควตา").toBe(SELF_CHANGE_LIMIT);

    const อีเมล3 = await accountLocal.change({ dealerCode: CODE, currentPassword: รหัส, email: "e@f.example" });
    expect(อีเมล3.applied, "แก้อีเมลครั้งที่ 3 ต้องยังไม่มีผล").toBe(false);
    expect(อีเมล3.pending).toBe(true);
    expect(localDealerEmail(CODE, "เดิม@x.example"), "ยังต้องเป็นอีเมลเดิมจนกว่าจะอนุมัติ").toBe("c@d.example");

    const state = await accountLocal.state(CODE);
    expect(state.selfChangesUsed).toBe(SELF_CHANGE_LIMIT);
    expect(state.pending?.status).toBe("pending");
  });

  // บอสตัดสิน 2 ธ.ค. 69 "ไม่ต้องขออนุมัติให้เปลี่ยนรหัสผ่านได้เลย" — เดิม (1 ธ.ค.) รหัสในคำขอรออนุมัติไปพร้อมอีเมล
  it("แก้อีเมล+รหัสผ่านพร้อมกัน นับโควตาอีเมล · ครั้งที่ 3 อีเมลเป็นคำขอ รหัสผ่านมีผลทันที (คำขอไม่เก็บรหัส)", async () => {
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "a@b.example", password: "passone123" });
    await accountLocal.change({ dealerCode: CODE, currentPassword: "passone123", email: "c@d.example" });
    const ครั้งที่3 = await accountLocal.change({ dealerCode: CODE, currentPassword: "passone123", email: "e@f.example", password: "passtwo123" });
    expect(ครั้งที่3.pending).toBe(true);
    expect(ครั้งที่3.applied, "รหัสผ่านมีผลแล้ว").toBe(true);
    expect(localDealerPassword(CODE)).toBe("passtwo123");
    expect(localDealerEmail(CODE, "เดิม@x.example"), "อีเมลยังรออนุมัติ").toBe("c@d.example");
    const state = await accountLocal.state(CODE);
    expect(state.pending?.kind, "คำขอเก็บเฉพาะอีเมล").toBe("email");
    expect(state.selfChangesUsed).toBe(SELF_CHANGE_LIMIT);
  });

  it("มีคำขอค้างแล้ว ส่งซ้ำไม่ได้", async () => {
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "a@b.example" });
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "c@d.example" });
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "e@f.example" });
    await expect(accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "g@h.example" }))
      .rejects.toThrow(/รอสำนักงานใหญ่อนุมัติ/);
    await expect(accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "g@h.example", password: "passnine123" }))
      .rejects.toThrow(/รอสำนักงานใหญ่อนุมัติ/);
    expect(localDealerPassword(CODE), "ถูกกันทั้งคำขอ รหัสไม่เปลี่ยน").toBe(เดิม);
  });

  it("มีคำขอแก้อีเมลค้าง = เปลี่ยนรหัสผ่านได้ทันที (บอสตัดสิน 2 ธ.ค. 69)", async () => {
    for (const e of ["a@b.example", "c@d.example", "e@f.example"]) await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: e });
    expect((await accountLocal.state(CODE)).pending?.status).toBe("pending");
    const r = await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, password: "passnew123" });
    expect(r.applied).toBe(true);
    expect(localDealerPassword(CODE)).toBe("passnew123");
    // ยังต้องใส่รหัสเดิมถูก
    await expect(accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, password: "passnew456" })).rejects.toThrow(/รหัสผ่านปัจจุบัน/);
    expect((await accountLocal.state(CODE)).pending?.status, "คำขออีเมลยังค้างเหมือนเดิม").toBe("pending");
  });

  it("คำขอเก่าแบบอีเมล+รหัส: ดีลเลอร์เปลี่ยนรหัสระหว่างรอ → HQ อนุมัติแล้วมีผลเฉพาะอีเมล ไม่ทับรหัสใหม่", async () => {
    // คำขอรุ่นก่อน 2 ธ.ค. เก็บรหัสในคำขอ — จำลองแถวเดิมตรง ๆ
    store.setItem("dealer_account_requests_v1", JSON.stringify([
      { id: "REQ-OLD", dealerCode: CODE, kind: "both", newEmail: "old@req.example", status: "pending", requestedAt: "2026-12-01T00:00:00Z" },
    ]));
    store.setItem("dealer_account_secrets_v1:pending", JSON.stringify({ "REQ-OLD": "oldreqpass123" }));
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, password: "passnew123" });
    await accountLocal.decide("REQ-OLD", "approve");
    expect(localDealerPassword(CODE), "รหัสที่ดีลเลอร์เปลี่ยนเองต้องคงอยู่").toBe("passnew123");
    expect(localDealerEmail(CODE, "เดิม@x.example")).toBe("old@req.example");
    expect(JSON.parse(store.getItem("dealer_account_secrets_v1:pending") ?? "{}")["REQ-OLD"], "ล้างรหัสในคำขอหลังตัดสิน").toBeUndefined();
  });

  it("HQ อนุมัติ = มีผลทันที · ปฏิเสธ = ไม่แตะบัญชี", async () => {
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "a@b.example" });
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "c@d.example" });
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "e@f.example" });

    const [คำขอ] = await accountLocal.listRequests();
    await accountLocal.decide(คำขอ.id, "approve");
    expect(localDealerEmail(CODE, "เดิม@x.example")).toBe("e@f.example");
    expect((await accountLocal.state(CODE)).pending).toBeNull();
    // อนุมัติแล้วไม่กินโควตาแก้เอง (ยังเป็น 2 เท่าเดิม)
    expect((await accountLocal.state(CODE)).selfChangesUsed).toBe(SELF_CHANGE_LIMIT);

    // ปฏิเสธคำขอถัดไป — อีเมลต้องไม่เปลี่ยน
    await accountLocal.change({ dealerCode: CODE, currentPassword: เดิม, email: "g@h.example" });
    const [ใหม่] = await accountLocal.listRequests();
    await accountLocal.decide(ใหม่.id, "reject", "ยังไม่อนุญาต");
    expect(localDealerEmail(CODE, "เดิม@x.example")).toBe("e@f.example");
    expect((await accountLocal.listRequests()).find(r => r.id === ใหม่.id)?.status).toBe("rejected");
  });
});
