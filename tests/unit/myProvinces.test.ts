import { describe, it, expect } from "vitest";
import { จังหวัดให้เลือก } from "../../packages/shared/lib/provinces";
import { provincesOfRegion, ALL_REGIONS } from "../../packages/shared/lib/provinces";

// ตัวเลือกจังหวัดในฟอร์มดีลเลอร์ต้องเป็นชื่อที่ฐานรับเท่านั้น (ใบ 0196 · lead_province_invalid) — พบ 15 ต.ค. 69
const มาตรฐาน = provincesOfRegion(ALL_REGIONS);

describe("จังหวัดให้เลือก (useMyProvinces)", () => {
  it("รายชื่อมาตรฐานมี 77 จังหวัด", () => expect(new Set(มาตรฐาน).size).toBe(77));

  it("ทะเบียนดีลเลอร์ยังโหลดไม่เสร็จ → ยังไม่มีตัวเลือก (ไม่เดารายชื่อสำรอง: เคยมี กรุงเทพฯ/อื่นๆ · จังหวัดของสาขาอื่น)", () => {
    expect(จังหวัดให้เลือก([], "RYG")).toEqual([]);
  });

  it("ตัวเลือกทุกตัวเป็นชื่อมาตรฐาน (ฐานรับ)", () => {
    const l = จังหวัดให้เลือก([{ code: "RYG", region: "ตะวันออก", province: "ระยอง" }], "RYG");
    expect(l.length).toBeGreaterThan(0);
    expect(l.filter(p => !มาตรฐาน.includes(p))).toEqual([]);
  });

  it("สาขาที่ตั้งเขียนเป็นชื่อย่อ → ไม่พ่วงชื่อย่อเข้ารายการ (ชื่อมาตรฐานอยู่ในภาคแล้ว)", () => {
    const l = จังหวัดให้เลือก([{ code: "BKK", region: "กลาง", province: "กรุงเทพฯ" }], "BKK");
    expect(l).not.toContain("กรุงเทพฯ");
    expect(l).toContain("กรุงเทพมหานคร");
  });

  it("สาขาตั้งอยู่นอกภาคที่รับผิดชอบ (ชื่อมาตรฐาน) → ยังพ่วงจังหวัดที่ตั้งไว้หน้าสุด", () => {
    expect(จังหวัดให้เลือก([{ code: "X", region: "ตะวันออก", province: "เชียงใหม่" }], "X")[0]).toBe("เชียงใหม่");
  });

  // รอบที่ 1 ข้อ 3 (30 พ.ย. 69): SKN ฐาน dev เก็บภาค "ตะวันออกเฉียงเหนือ" → เดิมได้รายการว่าง เพิ่มลูกค้าเป้าหมายไม่ได้
  it("ภาคสะกดต่าง (ตะวันออกเฉียงเหนือ · ภาคอีสาน · ภาคใต้) = ภาคเดียวกับชื่อมาตรฐาน → มีจังหวัดให้เลือก", () => {
    const อีสาน = จังหวัดให้เลือก([{ code: "SKN", region: "อีสาน", province: "สกลนคร" }], "SKN");
    expect(อีสาน).toContain("สกลนคร");
    expect(จังหวัดให้เลือก([{ code: "SKN", region: "ตะวันออกเฉียงเหนือ", province: "สกลนคร" }], "SKN")).toEqual(อีสาน);
    expect(จังหวัดให้เลือก([{ code: "SKN", region: "ภาคอีสาน", province: "สกลนคร" }], "SKN")).toEqual(อีสาน);
    expect(provincesOfRegion("ภาคใต้")).toEqual(provincesOfRegion("ใต้"));
    expect(provincesOfRegion("ไม่ระบุ")).toEqual([]);
  });

  // บอสตัดสิน 1 ธ.ค. 69 (ทาง ข): ฐานจริง HQD ภาคว่าง ไม่มีพื้นที่ → เดิมรายการว่าง เลือกจังหวัดไม่ได้
  //   ใหม่ = พื้นที่ของตัวเอง + จังหวัดที่ยังไม่มีดีลเลอร์ดูแล (ตรงกับ leads_territory_guard ใบ 0225)
  const พื้นที่ = [{ province: "ระยอง", dealerCode: "RYG" }, { province: "เชียงใหม่", dealerCode: "CNX" }, { province: "ตราด", dealerCode: "ZZT" }];
  it("สาขาภาคว่าง (HQD) → จังหวัดที่ยังไม่มีดีลเลอร์ดูแล · ไม่มีจังหวัดของดีลเลอร์อื่น", () => {
    const l = จังหวัดให้เลือก([{ code: "HQD", region: "", province: "" }], "HQD", undefined, พื้นที่);
    expect(l).toHaveLength(74);
    expect(l).toContain("กรุงเทพมหานคร");
    expect(l).not.toContain("ระยอง");
    expect(l).not.toContain("เชียงใหม่");
    expect(l.filter(p => !มาตรฐาน.includes(p))).toEqual([]);
  });
  it("สาขาภาคอ่านไม่ออก → พื้นที่ของตัวเองอยู่ในรายการ + จังหวัดที่ยังว่าง", () => {
    const l = จังหวัดให้เลือก([{ code: "ZZT", region: "ไม่ระบุ", province: "ตราด" }], "ZZT", undefined, พื้นที่);
    expect(l).toContain("ตราด");
    expect(l).not.toContain("ระยอง");
    expect(l).toHaveLength(75);
  });
  it("สาขาภาคว่าง · ตารางพื้นที่ยังไม่มา → ไม่เดา (มีแค่ค่าเดิมที่บันทึกไว้)", () => {
    expect(จังหวัดให้เลือก([{ code: "HQD", region: "" }], "HQD")).toEqual([]);
    expect(จังหวัดให้เลือก([{ code: "HQD", region: "" }], "HQD", "ระยอง")).toEqual(["ระยอง"]);
  });
  it("สาขาภาคว่าง · ค่าเดิมเป็นจังหวัดของดีลเลอร์อื่น → ยังอยู่หน้าสุด (เปิดแก้ช่องอื่นแล้วไม่หาย)", () => {
    expect(จังหวัดให้เลือก([{ code: "HQD", region: "" }], "HQD", "ระยอง", พื้นที่)[0]).toBe("ระยอง");
  });

  it("แก้รายการที่ได้ไม่กระทบรายชื่อกลาง", () => {
    provincesOfRegion("ใต้").push("zz");
    expect(provincesOfRegion("ใต้")).not.toContain("zz");
  });

  it("ค่าที่บันทึกไว้เดิม (นอกเขต) ยังอยู่ในรายการ — เปิดแก้ช่องอื่นแล้วจังหวัดไม่หาย", () => {
    expect(จังหวัดให้เลือก([{ code: "RYG", region: "ตะวันออก", province: "ระยอง" }], "RYG", "อื่นๆ")).toContain("อื่นๆ");
  });
});
