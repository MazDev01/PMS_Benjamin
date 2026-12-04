// BOQ — รายการสินค้าของใบเสนอราคา (แหล่งเดียว)
// ใบที่สร้างจากฟอร์มใหม่มี lineItems ครบ · ใบเก่า/ใบที่ย้ายข้อมูลมามีแต่ยอดรวม
// จึง "สังเคราะห์" เป็นรายการเดียวจากข้อมูลจริงที่มีอยู่ (แม่แบบ + พื้นที่ + ราคารวม) ไม่ได้กุตัวเลขใหม่
// เดิมตรรกะนี้ก๊อปกันอยู่ 5 ที่ (หน้าใบเสนอราคา 2 · หน้าลูกค้า 1 · แผงใบเสนอราคาของลูกค้าเป้าหมาย 2) แก้ที่เดียวไม่ครบ
import type { QuoteLineItem } from "./mock";

/** ข้อมูลขั้นต่ำที่ใช้ปั้น BOQ — รับได้ทั้ง QuotationMock และฟอร์มระหว่างแก้ */
export type BoqSource = {
  lineItems?: QuoteLineItem[];
  materialCost: number;
  buildingType: string;
  area: number;
};

/** รายการ BOQ ที่ใช้แสดง/แก้ — ไม่มีข้อมูลให้ปั้นเลยคืนว่าง (หน้าจอขึ้นสถานะว่าง ไม่ใช่เลข 0 หลอก ๆ) */
export function boqLineItems(q: BoqSource): QuoteLineItem[] {
  if (q.lineItems) return q.lineItems;
  if (q.materialCost <= 0) return [];
  return [{
    name: q.buildingType || "รายการ",
    qty: q.area || 1,
    unit: q.area ? "ตร.ม." : "รายการ",
    unitPrice: q.area ? Math.round(q.materialCost / q.area) : q.materialCost,
  }];
}

// ── ยอดบรรทัดแบบทศนิยมจริง (บอสตัดสิน 4 ธ.ค. 69 "ปัดแต่ละบรรทัดเป็น 2 ตำแหน่งก่อน แล้ว 'มูลค่างาน' = ผลรวมของบรรทัดที่ปัดแล้ว") ──
//   ฐานคิดแบบนี้อยู่แล้ว (ใบ 0291 quotations_hq_apply_markup: total_value = Σ round(จำนวน × ราคา, 2) · numeric ทศนิยมจริง)
//   หน้าจอ/หน้าพิมพ์ต้องได้เลขเดียวกับฐานเป๊ะ — คูณด้วยเลขทศนิยมของ JavaScript ไม่ได้: 2.5 × 4.01 = 10.024999999999999 → 10.02 แต่ฐาน = 10.03
//   ทางนี้: แปลงตัวเลขเป็นจำนวนเต็มตามรูปตัวเลขที่สั้นที่สุด (รูปเดียวกับที่เก็บใน JSON ของฐาน) คูณแบบ BigInt แล้วปัดครึ่งขึ้น (ห่างจากศูนย์) 2 ตำแหน่ง แบบ round ของ Postgres
const สเกล = (v: number): { n: bigint; s: number } => {
  const x = Number(v);
  if (!Number.isFinite(x) || x === 0) return { n: 0n, s: 0 };
  let t = String(x);
  if (/e/i.test(t)) t = x.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");   // เลขเล็ก/ใหญ่มาก (ไม่เกิดกับเงินจริง)
  const ลบ = t.startsWith("-");
  const [เต็ม, เศษ = ""] = (ลบ ? t.slice(1) : t).split(".");
  return { n: (ลบ ? -1n : 1n) * BigInt(เต็ม + เศษ), s: เศษ.length };
};
/** ยอดบรรทัดเป็นสตางค์ (จำนวนเต็ม) = round(จำนวน × ราคา, 2) แบบฐาน */
function สตางค์บรรทัด(qty: number, unitPrice: number): bigint {
  const a = สเกล(qty), b = สเกล(unitPrice);
  const p = a.n * b.n, s = a.s + b.s;
  if (s <= 2) return p * 10n ** BigInt(2 - s);
  const d = 10n ** BigInt(s - 2), ลบ = p < 0n, ค่า = ลบ ? -p : p;
  let c = ค่า / d;
  if ((ค่า % d) * 2n >= d) c += 1n;
  return ลบ ? -c : c;
}
/** ยอดบรรทัด = round(จำนวน × ราคา/หน่วย, 2) — เท่าฐานทุกกรณี (ตัวคิดกลาง · ห้ามคูณเองที่อื่น) */
export function ยอดบรรทัด(qty: number, unitPrice: number): number {
  return Number(สตางค์บรรทัด(qty, unitPrice)) / 100;
}
/** มูลค่างาน = ผลรวมของยอดบรรทัดที่ปัดแล้ว (รวมเป็นสตางค์ ไม่มีเศษลอย) */
export function ยอดรวมบรรทัด(items: Pick<QuoteLineItem, "qty" | "unitPrice">[]): number {
  return Number(items.reduce((s, li) => s + สตางค์บรรทัด(li.qty, li.unitPrice), 0n)) / 100;
}

// ── ใบไหนใช้ตัวคิดกลาง (บอสตัดสิน 4 ธ.ค. 69 "ตัดตามเวลาบันทึก") ─────────────────────────────────────────────
//   ใบที่ผู้ใช้บันทึกเนื้อหาหลังขึ้นเว็บ (content_saved_at มีค่า · ใบ 0309) = ตัวคิดกลาง บวกตรงทุกช่อง
//   ใบที่บันทึกก่อน (ใบส่งแล้ว + ใบร่างที่แค่เปิดดู) = แสดง/พิมพ์แบบเดิมทุกตัว (จำนวน × ราคา แบบเลขทศนิยม JS · ผลรวมดิบ)
//   ใช้กติกาเดียวกันทั้งหน้าพิมพ์และหน้าจอ — ห้ามเขียนเงื่อนไขนี้ซ้ำที่อื่น
export type ใบที่มีเวลาบันทึก = { contentSavedAt?: string | null };
export const ใช้ตัวคิดกลาง = (q: ใบที่มีเวลาบันทึก | null | undefined): boolean => !!q?.contentSavedAt;
/** ยอดบรรทัดที่แสดงของใบนี้ — ใบใหม่ = ยอดบรรทัด (ปัดแบบฐาน) · ใบเดิม = จำนวน × ราคา แบบเดิม (ตัวจัดรูปปัดตอนแสดงเหมือนเดิม) */
export function ยอดบรรทัดของใบ(q: ใบที่มีเวลาบันทึก | null | undefined, li: Pick<QuoteLineItem, "qty" | "unitPrice">): number {
  return ใช้ตัวคิดกลาง(q) ? ยอดบรรทัด(li.qty, li.unitPrice) : li.qty * li.unitPrice;
}
/** มูลค่างานจากรายการของใบนี้ — ใบใหม่ = ผลรวมบรรทัดที่ปัดแล้ว · ใบเดิม = ผลรวมดิบแบบเดิม */
export function มูลค่างานจากรายการ(q: ใบที่มีเวลาบันทึก | null | undefined, items: Pick<QuoteLineItem, "qty" | "unitPrice">[]): number {
  return ใช้ตัวคิดกลาง(q) ? ยอดรวมบรรทัด(items) : items.reduce((s, li) => s + li.qty * li.unitPrice, 0);
}

/** ยอดรวมก่อน VAT ของรายการที่กำลังทำ = ผลรวมบรรทัดที่ปัดแล้ว (ตัวคิดกลาง · ห้ามคูณเอง)
 *  แสดงใบที่บันทึกแล้วให้ใช้ มูลค่างานจากรายการ(ใบ, รายการ) — ใบเดิมต้องแสดงแบบเดิม */
export function boqSubtotal(items: QuoteLineItem[]): number {
  return ยอดรวมบรรทัด(items);
}


// ── % บวกตั้งต้นของสาขา — ตั้งที่ ตั้งค่า › ตั้งค่าใบเสนอราคา (ย้ายจากหน้าแม่แบบ 16 ต.ค. 69) ──
//
// ใช้ตั้งต้น % ของทุกบรรทัดตอนทำใบให้ลูกค้าจากใบ HQ · ดีลเลอร์แก้รายบรรทัดได้
// ไม่มีเพดาน ไม่มีขั้นต่ำ (ห้ามใส่ validation เทียบต้นทุน)
// ค่าเดิมที่เคยตั้ง "รายแม่แบบ" (byTemplate) ต้องไม่หายหลังย้าย: ยังไม่เคยตั้ง defaultPct → ใช้ค่าที่พบบ่อยสุดของ byTemplate
//   (ปุ่ม "ใช้กับทุกแม่แบบ" เดิมบันทึกค่าเดียวกันทุกแม่แบบ = ได้ค่านั้นตรงตัว · ค่าเท่ากันหลายค่า → เอาค่ามากสุด)
//   byTemplate เก็บไว้ในฐานตามเดิม ไม่ลบ · บันทึกครั้งแรกจากหน้าตั้งค่าเขียน defaultPct
export type DealerMarkup = { defaultPct?: number; byTemplate?: Record<string, number> };

/** % บวกตั้งต้นของสาขา · ไม่เคยตั้ง = 0 */
export function markupPctOf(pricing: DealerMarkup | undefined): number {
  if (!pricing) return 0;
  if (typeof pricing.defaultPct === "number" && Number.isFinite(pricing.defaultPct)) return pricing.defaultPct;
  const ค่า = Object.values(pricing.byTemplate ?? {}).filter(v => typeof v === "number" && Number.isFinite(v));
  if (!ค่า.length) return 0;
  const นับ = new Map<number, number>();
  for (const v of ค่า) นับ.set(v, (นับ.get(v) ?? 0) + 1);
  return [...นับ.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

// ลบตัวคิดราคาจากราคาแม่แบบของ Flow เก่าแล้ว (16 ต.ค. 69): withMarkup · sellRate · estimateLeadValue · seedLineItems
//   ดีลเลอร์ไม่เห็นราคาแม่แบบ (สวิตช์ซ่อนราคา) · ราคาขาย = ต้นทุนจากใบ HQ × (1 + %) คิดที่ฐาน (quotations_hq_apply_markup)
