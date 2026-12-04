import { describe, it, expect } from "vitest";
import { buildQuotationHTML, DEFAULT_DOC, type DocProfile } from "../../packages/shared/lib/quotationPrint";
import type { QuotationMock, IssuerProfile } from "../../packages/shared/lib/mock";
import { ยอดรวมบรรทัด } from "../../packages/shared/lib/boq";

// ─── เอกสารใบเสนอราคาที่พิมพ์ออกไปหาลูกค้า ───────────────────────────────────
// นี่คือกระดาษแผ่นเดียวที่หลุดออกไปนอกบริษัท — พิมพ์ผิดคือเสียหายกับลูกค้าจริง
// เดิมไม่มีเทสต์เลยสักข้อ (ช่องว่างที่ผลตรวจภายนอกทักไว้ 24 ส.ค. 69)

const ผู้ออก: IssuerProfile = { company: "เชียงใหม่สตีล", address: "1 ถ.นิมมาน", phone: "053-000-000", taxId: "0505500000" };

function ใบ(o: Partial<QuotationMock> = {}): QuotationMock {
  return {
    id: "Q-CNX-1001", customer: "หจก. ทดสอบ", project: "โกดังเก็บสินค้า",
    total: "฿1,000,000", totalValue: 1_000_000, materialCost: 600_000,
    province: "เชียงใหม่", buildingType: "โกดังสำเร็จรูป", area: 800,
    status: "sent_to_client", date: "2026-06-01", items: 1,
    customerId: 1, projectId: 1, ...o,
  } as QuotationMock;
}

describe("ยอดเงินบนเอกสาร", () => {
  it("แยก ก่อน VAT / ภาษี / รวมสุทธิ ถูกต้องตามอัตราที่ส่งมา", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 });
    expect(html).toContain("1,000,000");   // ก่อน VAT
    expect(html).toContain("70,000");      // ภาษี 7%
    expect(html).toContain("฿1,070,000");  // รวมสุทธิ
  });

  it("ทุกช่องเงินทศนิยม 2 ตำแหน่ง: มูลค่างาน · VAT · รวม · สุทธิ (บอสตอบ 2 ธ.ค. 69 · รอบที่ 2 C2)", () => {
    // ตกบนโค้ดเดิม: มูลค่างาน "100,001" (ไม่มีทศนิยม) แต่ VAT "7,000.07" — อ่านคู่กันแล้วเหมือนคนละรูปแบบ
    const html = buildQuotationHTML(ใบ({ totalValue: 100_001 }), ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 });
    expect(html).toContain("<span>มูลค่างาน</span><span>100,001.00</span>");
    expect(html).toContain("<span>ภาษีมูลค่าเพิ่ม 7%</span><span>7,000.07</span>");
    expect(html).toContain("<span>รวมเป็นเงิน</span><span>107,001.07</span>");
    expect(html).toContain("<span>ยอดชำระสุทธิ</span><span>฿107,001.07</span>");
  });

  it("VAT 0% ต้องพิมพ์ภาษี 0 และรวมสุทธิเท่ายอดก่อน VAT (ห้ามคิด 7% ทับ)", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 0 });
    expect(html).toContain("ภาษีมูลค่าเพิ่ม 0%");
    expect(html).toContain("฿1,000,000");
  });
});

describe("วันยืนราคา — ต้องมาจากข้อมูลจริง ห้ามเขียนตายในเอกสาร", () => {
  it("มีวันหมดอายุบนใบ → ใช้วันนั้น", () => {
    const html = buildQuotationHTML(ใบ({ expiry: "2026-07-15" }), ผู้ออก, undefined, DEFAULT_DOC);
    expect(html).toContain("15 ก.ค. 2569");
  });

  it("ไม่มีวันหมดอายุ → นับจากวันที่ออก + อายุใบที่ดีลเลอร์ตั้งไว้ (ไม่ใช่ 30 วันตายตัว)", () => {
    const doc: DocProfile = { ...DEFAULT_DOC, validityDays: 45 };
    const html = buildQuotationHTML(ใบ({ date: "2026-06-01" }), ผู้ออก, undefined, doc);
    expect(html).toContain("16 ก.ค. 2569");   // 1 มิ.ย. + 45 วัน
    expect(html).not.toContain("1 ก.ค. 2569"); // ไม่ใช่ 30 วัน
  });

  it("ทั้งเอกสารต้องไม่มีข้อความ 'ยืนราคา 30 วัน' เขียนตาย เมื่อดีลเลอร์ตั้งอายุใบเป็น 45", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, validityDays: 45 });
    expect(html).not.toMatch(/ยืนราคา\s*30\s*วัน/);
  });
});

describe("เงื่อนไข — ไม่กรอกต้องไม่ยัดข้อความให้", () => {
  it("เงื่อนไขว่าง → มีแต่บรรทัดวันยืนราคา ไม่มีข้อความที่ระบบแต่งเอง", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, termsAndConditions: "" });
    const ส่วนเงื่อนไข = html.split('<div class="terms">')[1] ?? "";
    expect(ส่วนเงื่อนไข.split("<br/>").filter(l => l.includes("•")).length).toBeLessThanOrEqual(1);
  });

  it("ดีลเลอร์พิมพ์เงื่อนไขเอง → ต้องขึ้นครบทุกบรรทัด", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, termsAndConditions: "มัดจำ 30%\nส่งมอบใน 60 วัน" });
    expect(html).toContain("มัดจำ 30%");
    expect(html).toContain("ส่งมอบใน 60 วัน");
  });
});

describe("รายการสินค้า", () => {
  it("มีรายการจริง (BOQ) → พิมพ์ทุกแถวพร้อมยอดต่อแถว", () => {
    const html = buildQuotationHTML(
      ใบ({ lineItems: [
        { name: "เสาเหล็ก H-Beam", qty: 10, unit: "ต้น", unitPrice: 25_000 },
        { name: "แผ่นหลังคาเมทัลชีท", qty: 500, unit: "ตร.ม.", unitPrice: 350 },
      ] as QuotationMock["lineItems"] }),
      ผู้ออก, undefined, DEFAULT_DOC,
    );
    expect(html).toContain("เสาเหล็ก H-Beam");
    expect(html).toContain("250,000");   // 10 × 25,000
    expect(html).toContain("175,000");   // 500 × 350
  });

  it("ใบเก่าที่ไม่มีรายการ → ต้องยังพิมพ์ได้ ไม่ใช่ตารางว่าง", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, DEFAULT_DOC);
    expect(html).toContain("โกดังเก็บสินค้า");
    expect(html).toContain("800");
  });
});

describe("ความปลอดภัยของเอกสาร", () => {
  it("ชื่อลูกค้าที่มีอักขระพิเศษ ต้องถูกแปลงก่อนใส่ลงเอกสาร (กันสคริปต์แฝง)", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, { company: '<script>alert(1)</script>' }, DEFAULT_DOC);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("หัวเอกสารต้องเป็นชื่อบริษัทดีลเลอร์ ไม่มีชื่อ Benjamin (ตามข้อบังคับเรื่องแบรนด์)", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, DEFAULT_DOC);
    expect(html).toContain("เชียงใหม่สตีล");
    expect(html.toLowerCase()).not.toContain("benjamin");
  });
});

describe("ภาษีหัก ณ ที่จ่ายบนเอกสาร (บอสสั่ง 28 ส.ค. 69)", () => {
  it("ใบที่ตั้งหัก ณ ที่จ่าย 3% → เอกสารต้องมีบรรทัดหักและยอดชำระสุทธิที่ถูกต้อง", () => {
    const html = buildQuotationHTML(ใบ({ totalValue: 1_000_000, vatPercent: 7, whtRate: 3 }), ผู้ออก, undefined, DEFAULT_DOC);
    expect(html).toContain("ภาษีมูลค่าเพิ่ม 7%");
    expect(html).toContain("รวมเป็นเงิน");
    expect(html).toContain("หัก ณ ที่จ่าย 3%");
    expect(html).toContain("ยอดชำระสุทธิ");
    expect(html).toContain("1,070,000");   // รวมเป็นเงิน
    expect(html).toContain("30,000");      // หัก ณ ที่จ่าย (คิดจากยอดก่อน VAT)
    expect(html).toContain("1,040,000");   // ยอดชำระสุทธิ
  });

  it("ใบที่ไม่ได้ตั้งหัก ณ ที่จ่าย → ต้องไม่มีบรรทัดหัก และยอดชำระสุทธิเท่ายอดรวม", () => {
    const html = buildQuotationHTML(ใบ({ totalValue: 500_000, vatPercent: 7 }), ผู้ออก, undefined, DEFAULT_DOC);
    expect(html).not.toContain("หัก ณ ที่จ่าย");
    expect(html).toContain("535,000");
  });

  it("อัตราที่ตรึงไว้กับใบต้องชนะค่าที่ส่งมาจากหน้าจอ (ใบเก่าพิมพ์ซ้ำแล้วต้องได้ตัวเลขเดิม)", () => {
    const html = buildQuotationHTML(ใบ({ totalValue: 100_000, vatPercent: 0, whtRate: 5 }), ผู้ออก, undefined,
      { ...DEFAULT_DOC, vatPercent: 7 });
    expect(html).toContain("ภาษีมูลค่าเพิ่ม 0%");
    expect(html).toContain("หัก ณ ที่จ่าย 5%");
    expect(html).toContain("95,000");      // 100,000 − 5,000
  });
});

// ── หัว/ท้ายเอกสาร (ตั้งค่าดีลเลอร์ › เอกสาร · 19 พ.ย. 69 เดิมบันทึกแล้วไม่พิมพ์) · ว่าง = ไม่พิมพ์ ──
//   ตกบนโค้ดเดิม (97a8ab9e): ไม่มี data-doc-header/data-doc-footer ในเอกสาร
describe("หัว/ท้ายเอกสารจากตั้งค่าดีลเลอร์", () => {
  it("กรอกหัว/ท้าย → พิมพ์ หัวใต้ข้อมูลบริษัท · ท้ายก่อนลายเซ็น", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, header: "ตัวแทนจำหน่ายอาคารเหล็กสำเร็จรูป", footer: "ขอบคุณที่ไว้วางใจ" } as DocProfile);
    expect(html).toContain('<div class="doc-header" data-doc-header>ตัวแทนจำหน่ายอาคารเหล็กสำเร็จรูป</div>');
    expect(html).toContain('<div class="doc-footer" data-doc-footer>ขอบคุณที่ไว้วางใจ</div>');
    expect(html.indexOf("data-doc-header")).toBeGreaterThan(html.indexOf('class="issuer-meta"'));
    expect(html.indexOf("data-doc-header")).toBeLessThan(html.indexOf('class="parties"'));
    expect(html.indexOf("data-doc-footer")).toBeLessThan(html.indexOf('<div class="signs">'));
  });
  it("หัว/ท้ายว่าง (หรือมีแต่ช่องว่าง) → ไม่พิมพ์กล่อง", () => {
    for (const doc of [DEFAULT_DOC, { ...DEFAULT_DOC, header: "  ", footer: "" } as DocProfile]) {
      const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, doc);
      expect(html).not.toContain("data-doc-header");
      expect(html).not.toContain("data-doc-footer");
    }
  });
  it("อักขระพิเศษในหัว/ท้ายถูกแปลงก่อนใส่เอกสาร", () => {
    const html = buildQuotationHTML(ใบ(), ผู้ออก, undefined, { ...DEFAULT_DOC, header: "<script>x</script>" } as DocProfile);
    expect(html).not.toContain("<script>x</script>");
  });
});

// ── ตั้งค่าเอกสารว่างทั้งก้อน (ฐานจริง 19 พ.ย. 69: dealer_settings.document ว่าง 156 จาก 156) → ใช้ค่าตั้งต้น พิมพ์ได้ครบ ──
//   ที่อ่านตั้งค่า: { ...DEFAULT_DOC, ...document } (HttpAdapter/SupabaseAdapter) — document = {} ได้ DEFAULT_DOC พอดี
describe("ตั้งค่าเอกสารว่าง = ค่าตั้งต้น", () => {
  it("VAT 7% · ยืนราคา 30 วันจากวันที่ออก · ไม่มีเงื่อนไขแต่งเอง · ไม่มีหัว/ท้าย", () => {
    const ตั้งค่า = { ...DEFAULT_DOC, ...({} as Partial<DocProfile>) };
    const html = buildQuotationHTML(ใบ({ date: "2026-06-01", expiry: undefined }), ผู้ออก, undefined, ตั้งค่า);
    expect(html).toContain("ภาษีมูลค่าเพิ่ม 7%");
    expect(html).toContain("฿1,070,000");
    expect(html).toContain("ราคานี้ยืนยันถึงวันที่ 1 ก.ค. 2569");
    expect(html).not.toContain("data-doc-header");
    expect(html).not.toContain("data-doc-footer");
    expect(DEFAULT_DOC).toMatchObject({ vatPercent: 7, validityDays: 30, quotePrefix: "Q-", runningNumber: 1001 });
  });
});

// ── อีเมล/เว็บไซต์ของบริษัทบนหัวใบ (ใบ 0289 · บอสเลือก ก 19 พ.ย. 69) — ต่อจากโทร · ว่าง = ไม่พิมพ์บรรทัด ──
//   ตกบนโค้ดเดิม: หัวใบไม่มีอีเมล/เว็บไซต์
describe("อีเมล/เว็บไซต์บนหัวใบ", () => {
  it("กรอกแล้ว → พิมพ์ต่อจากบรรทัดโทร ก่อนเลขผู้เสียภาษี", () => {
    const html = buildQuotationHTML(ใบ(), { ...ผู้ออก, email: "cnx@example.test", website: "https://cnx.example.test" }, undefined, DEFAULT_DOC);
    const ส่วน = html.slice(html.indexOf('<div class="issuer-meta">'), html.indexOf("</div>", html.indexOf('<div class="issuer-meta">')));
    expect(ส่วน).toContain("อีเมล cnx@example.test");
    expect(ส่วน).toContain("https://cnx.example.test");
    expect(ส่วน.indexOf("โทร. ")).toBeLessThan(ส่วน.indexOf("อีเมล "));
    expect(ส่วน.indexOf("https://cnx.example.test")).toBeLessThan(ส่วน.indexOf("เลขผู้เสียภาษี"));
  });
  it("ว่าง/ช่องว่างล้วน/ไม่มีช่อง → ไม่มีบรรทัดอีเมล/เว็บไซต์", () => {
    for (const x of [ผู้ออก, { ...ผู้ออก, email: "  ", website: "" }]) {
      const html = buildQuotationHTML(ใบ(), x, undefined, DEFAULT_DOC);
      expect(html).not.toContain("อีเมล ");
    }
  });
});

// ── ตัวเลขที่พิมพ์บวกกันแล้วตรง (บอสสั่ง 4 ธ.ค. 69 คำต่อคำ: "ทศนิยม 2 ตำแหน่ง (แสดงผลอย่างเดียว ยอดรวมต้องไม่เพี้ยน 0.01)") ──
//   บอสตัดสินวิธีปัด (4 ธ.ค. 69): "ปัดแต่ละบรรทัดเป็น 2 ตำแหน่งก่อน แล้ว 'มูลค่างาน' = ผลรวมของบรรทัดที่ปัดแล้ว · VAT และหัก ณ ที่จ่าย
//   คิดจากมูลค่างานนั้น · ลูกค้าบวกเองต้องได้ตรงทุกช่อง / ใช้กับใบใหม่เท่านั้น · ใบที่ส่งลูกค้าแล้วห้ามเปลี่ยนตัวเลข" + "ตัดตามเวลาบันทึก"
//   ใบใหม่ = content_saved_at มีค่า (ใบ 0309) · total_value ที่ฐานเก็บ = Σ round(จำนวน × ราคา, 2) (ตัวดัก 0291) = ยอดรวมบรรทัด
//   ใบเดิม = content_saved_at ว่าง · พิมพ์ตัวเลขเดิมทุกช่อง (ค่าด้านล่างคัดจากผลพิมพ์ของโค้ดเดิม 2f046b08 · vitest-sum.log 4 ธ.ค. 69)
//   ตรวจจากข้อความที่พิมพ์จริง: Σ ยอดบรรทัดที่แสดง = มูลค่างาน · มูลค่างาน + VAT = รวม · รวม − หัก = สุทธิ (ต่างกัน 0.00)
//   ตกบนโค้ดเดิม: ไม่มี ยอดรวมบรรทัด (lib/boq.ts) · หน้าพิมพ์คูณด้วยเลขทศนิยม JS (2.5 × 4.01 พิมพ์ 10.02 แต่ฐานรวม 10.03)
describe("ตัวเลขที่พิมพ์บวกกันแล้วตรง (ทศนิยม 2 ตำแหน่ง · ตัดตามเวลาบันทึก)", () => {
  const เงิน = (s: string) => Number(s.replace(/[฿,\s-]/g, ""));
  const อ่าน = (html: string) => {
    const tbody = /<table class="items">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";
    const บรรทัด = [...tbody.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m => {
      const ช่อง = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x => x[1].replace(/<[^>]+>/g, "").trim());
      return เงิน(ช่อง[ช่อง.length - 1]);
    });
    const บรรทัดสรุป = (ชื่อ: RegExp) => { const m = new RegExp(`<span>${ชื่อ.source}</span><span>([^<]*)</span>`).exec(html); return m ? เงิน(m[1]) : NaN; };
    return { บรรทัด, มูลค่างาน: บรรทัดสรุป(/มูลค่างาน/), vat: บรรทัดสรุป(/ภาษีมูลค่าเพิ่ม [\d.]+%/), รวม: บรรทัดสรุป(/รวมเป็นเงิน/),
      หัก: บรรทัดสรุป(/หัก ณ ที่จ่าย [\d.]+%/), สุทธิ: บรรทัดสรุป(/ยอดชำระสุทธิ/) };
  };
  const ต่าง = (a: number, b: number) => Math.round((a - b) * 100) / 100 + 0;   // + 0 = แปลง −0 เป็น 0 (toEqual ถือว่า −0 ≠ 0)
  const ชุดเศษ = [
    { name: "โครงเหล็ก ก", qty: 1, unit: "ชุด", unitPrice: 1388.255 },
    { name: "โครงเหล็ก ข", qty: 1, unit: "ชุด", unitPrice: 2501.335 },
    { name: "แผ่นหลังคา", qty: 3, unit: "แผ่น", unitPrice: 133.335 },
  ];
  const บวกตรง = (html: string) => {
    const ต = อ่าน(html);
    for (const v of [ต.มูลค่างาน, ต.vat, ต.รวม, ต.หัก, ต.สุทธิ]) expect(Number.isFinite(v), "อ่านบรรทัดสรุปได้ครบ").toBe(true);
    const รวมบรรทัด = ต.บรรทัด.reduce((s, v) => Math.round((s + v) * 100) / 100, 0);
    expect({
      "Σ ยอดบรรทัดที่แสดง − มูลค่างาน": ต่าง(รวมบรรทัด, ต.มูลค่างาน),
      "มูลค่างาน + VAT − รวมเป็นเงิน": ต่าง(ต.มูลค่างาน + ต.vat, ต.รวม),
      "รวมเป็นเงิน − หัก − ยอดชำระสุทธิ": ต่าง(ต.รวม - ต.หัก, ต.สุทธิ),
    }, `ที่แสดง: บรรทัด ${ต.บรรทัด.join(" + ")} · มูลค่างาน ${ต.มูลค่างาน} · VAT ${ต.vat} · รวม ${ต.รวม} · หัก ${ต.หัก} · สุทธิ ${ต.สุทธิ}`).toEqual({
      "Σ ยอดบรรทัดที่แสดง − มูลค่างาน": 0, "มูลค่างาน + VAT − รวมเป็นเงิน": 0, "รวมเป็นเงิน − หัก − ยอดชำระสุทธิ": 0,
    });
    return ต;
  };

  it("ใบใหม่ เศษสตางค์หลายบรรทัด (1,388.255 · 2,501.335 · 3 × 133.335) + VAT 7% + หัก 3%: ทุกช่องบวกลบตรง 0.00", () => {
    const totalValue = ยอดรวมบรรทัด(ชุดเศษ);   // ค่าที่ฐานเก็บสำหรับใบใหม่ (ตัวดัก 0291)
    const ต = บวกตรง(buildQuotationHTML(ใบ({ lineItems: ชุดเศษ, totalValue, whtRate: 3, contentSavedAt: "2026-12-05T01:00:00Z" } as Partial<QuotationMock>),
      ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 }));
    expect(ต.บรรทัด).toEqual([1388.26, 2501.34, 400.01]);
    expect(ต.มูลค่างาน).toBe(4289.61);
  });

  it("ใบใหม่ จำนวนมีทศนิยม (2.5 × 4.01 · 0.5 × 2.01): ยอดบรรทัดปัดแบบฐาน 10.03 (เดิมพิมพ์ 10.02) · บวกตรง", () => {
    const รายการ = [{ name: "เหล็กแผ่น", qty: 2.5, unit: "ตัน", unitPrice: 4.01 }, { name: "สลัก", qty: 0.5, unit: "กล่อง", unitPrice: 2.01 }];
    const ต = บวกตรง(buildQuotationHTML(ใบ({ lineItems: รายการ, totalValue: ยอดรวมบรรทัด(รายการ), whtRate: 3, contentSavedAt: "2026-12-05T01:00:00Z" } as Partial<QuotationMock>),
      ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 }));
    expect(ต.บรรทัด).toEqual([10.03, 1.01]);
  });

  it("ใบเดิม (บันทึกก่อนวิธีใหม่ · ส่งลูกค้าแล้ว): พิมพ์ตัวเลขเดิมทุกช่อง ไม่เปลี่ยน", () => {
    const totalValue = ชุดเศษ.reduce((s, li) => s + li.qty * li.unitPrice, 0);   // ใบเดิมเก็บผลรวมดิบ
    for (const status of ["sent_to_client", "won", "lost", "expired", "superseded", "draft"] as const) {
      const ต = อ่าน(buildQuotationHTML(ใบ({ lineItems: ชุดเศษ, totalValue, whtRate: 3, status, contentSavedAt: null } as Partial<QuotationMock>),
        ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 }));
      // ผลพิมพ์ของโค้ดเดิม (2f046b08): "บรรทัด 1388.26 + 2501.34 + 400.01 · มูลค่างาน 4289.6 · VAT 300.27 · รวม 4589.87 · หัก 128.69 · สุทธิ 4461.18"
      expect({ ...ต }, status).toEqual({ บรรทัด: [1388.26, 2501.34, 400.01], มูลค่างาน: 4289.6, vat: 300.27, รวม: 4589.87, หัก: 128.69, สุทธิ: 4461.18 });
    }
    // จำนวนมีทศนิยม: ใบเดิมพิมพ์ 10.02 แบบเดิม (ไม่เปลี่ยนเป็น 10.03)
    const เดิม = อ่าน(buildQuotationHTML(ใบ({ lineItems: [{ name: "เหล็กแผ่น", qty: 2.5, unit: "ตัน", unitPrice: 4.01 }], totalValue: 10.025, contentSavedAt: null } as Partial<QuotationMock>),
      ผู้ออก, undefined, { ...DEFAULT_DOC, vatPercent: 7 }));
    expect(เดิม.บรรทัด).toEqual([10.02]);
  });
});
