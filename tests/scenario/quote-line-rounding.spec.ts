import { test, expect } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, db, loginUI } from "./funcHelpers";
import { settle } from "./helpers";
import { รันSQLในฐาน } from "./localDb";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";
import { เตรียมใบHQ, ทำใบลูกค้าจากใบHQ, ล้างใบHQทดสอบ } from "./hqQuoteFixture";
import { กรอกข้อมูลบริษัททดสอบ } from "./testDealers";

// ── ทศนิยม 2 ตำแหน่ง ตัดตามเวลาบันทึก (บอสตัดสิน 4 ธ.ค. 69 · ใบ 0309 content_saved_at · lib/boq.ts) ──
//   บอส: "ปัดแต่ละบรรทัดเป็น 2 ตำแหน่งก่อน แล้ว 'มูลค่างาน' = ผลรวมของบรรทัดที่ปัดแล้ว … ใช้กับใบใหม่เท่านั้น ·
//   ใบที่ส่งลูกค้าแล้วห้ามเปลี่ยนตัวเลข" · "ใบร่างเดิม: เปิดแก้แล้วบันทึกใหม่ = คิดตามวิธีใหม่ได้ · ถ้าเปิดดูเฉย ๆ ไม่กดบันทึก ห้ามเปลี่ยนตัวเลข"
//   ใบใหม่: ฐานตั้ง content_saved_at + total = Σ round(จำนวน × ราคา, 2) (2.5 × 4.01 = 10.03 · 0.5 × 2.01 = 1.01 → 11.04)
//   (ก) ใบร่างเดิม (บันทึกก่อนใบ 0309 · total ผลรวมดิบ) เปิดหน้าใบ ไม่กดบันทึก → ฐานไม่เปลี่ยนสักช่อง
//   (ข) ใบร่างเดิม แก้แล้วบันทึกผ่าน API ของแอป → content_saved_at มีค่า · total = Σ บรรทัดที่ปัด
//   (ค) ใบส่งแล้ว (บันทึกก่อนใบ 0309) แอปเปลี่ยนสถานะ → content_saved_at ยังว่าง · total เดิม
//   "ใบเดิม" จำลองด้วยการล้าง content_saved_at + ใส่ total ดิบที่ฐานตรง (ปิดตัวดักในธุรกรรมเดียว) — แบบที่ใบก่อนใบ 0309 เป็นจริง
//   ตกบนโค้ดเดิม: ไม่มีคอลัมน์ content_saved_at (ใบ 0309)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.setTimeout(240_000);

let สาขา: สาขาของข้อ;
const เลขลีด: number[] = [];
const รายการ = [{ name: "เหล็กแผ่น", qty: 2.5, unit: "ตัน", unitCost: 4.01 }, { name: "สลัก", qty: 0.5, unit: "กล่อง", unitCost: 2.01 }];

test.beforeAll(async () => {
  สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  await กรอกข้อมูลบริษัททดสอบ(สาขา.รหัส);   // ส่งใบให้ลูกค้าได้ต้องมีข้อมูลบริษัทผู้ออกใบครบ (issuer_incomplete)
});
test.afterAll(async () => { ล้างใบHQทดสอบ(สาขา.รหัส, เลขลีด); await สาขา.ลบ(); });

type แถว = { id: string; status: string; total_value: number; content_saved_at: string | null; updated_at: string; line_items: { qty: number; unitPrice: number }[] };
const อ่านใบ = async (id: string): Promise<แถว> => {
  const sb = await db(สาขา.บัญชี);
  const r = await sb.from("quotations").select("id, status, total_value, content_saved_at, updated_at, line_items").eq("dealer_code", สาขา.รหัส).eq("id", id).single();
  expect(r.error, "อ่านใบได้").toBeNull();
  return r.data as แถว;
};
const ใบใหม่ = async (ชื่อ: string, status: "draft" | "sent_to_client" = "draft") => {
  const hq = await เตรียมใบHQ(สาขา.บัญชี, { dealerCode: สาขา.รหัส, company: `ZZTEST-ปัด-${ชื่อ}-${สาขา.รหัส}`, province: "ตราด", lines: รายการ });
  เลขลีด.push(hq.leadNum);
  return ทำใบลูกค้าจากใบHQ(สาขา.บัญชี, hq, { customer: `ZZTEST-ปัด-${ชื่อ}-${สาขา.รหัส}`, markupPercent: 0, status });
};
/** ทำให้เป็น "ใบที่บันทึกก่อนใบ 0309": content_saved_at ว่าง (+ ใบร่างแบบเก่า: total ผลรวมดิบ 11.035) — ปิดตัวดักเฉพาะธุรกรรมนี้
 *  ใบส่งแล้วจริงสร้างผ่านตัวดัก 0291 (total = Σ ปัดอยู่แล้ว) → ล้างแค่เวลาบันทึก ไม่แตะยอด */
const ทำเป็นใบเดิม = (id: string, ยอดดิบ: boolean) => รันSQLในฐาน(`set local session_replication_role = replica;
  update public.quotations set content_saved_at = null${ยอดดิบ ? ", total_value = 11.035" : ""} where dealer_code = '${สาขา.รหัส}' and id = '${id}';`);

test("[เงิน] ใบใหม่: ฐานตั้งเวลาบันทึก · มูลค่างาน = Σ บรรทัดที่ปัด (11.04 ไม่ใช่ 11.035)", async () => {
  const q = await ใบใหม่("ใหม่");
  const ร = await อ่านใบ(q.id);
  expect(ร.content_saved_at, "ใบใหม่มีเวลาบันทึกเนื้อหา").not.toBeNull();
  expect(ร.line_items.map(l => l.unitPrice)).toEqual([4.01, 2.01]);
  expect(Number(ร.total_value), "2.5 × 4.01 = 10.03 · 0.5 × 2.01 = 1.01").toBe(11.04);
});

test("[เงิน] (ก) ใบร่างเดิม เปิดหน้าใบ ไม่กดบันทึก → ฐานไม่เปลี่ยน · (ข) แก้แล้วบันทึก → วิธีใหม่", async ({ page }) => {
  const q = await ใบใหม่("ร่างเดิม");
  expect(ทำเป็นใบเดิม(q.id, true), "ไม่พบฐานทดสอบในเครื่อง").not.toBeNull();
  const ก่อน = await อ่านใบ(q.id);
  expect(ก่อน.content_saved_at).toBeNull();
  expect(Number(ก่อน.total_value)).toBe(11.035);

  // (ก) เปิดหน้าใบเสนอราคา + เปิดดูใบ — ไม่กดบันทึก
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/quotations?open=${encodeURIComponent(q.id)}`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await expect(page.getByText(q.id, { exact: true }).first(), "เปิดใบได้").toBeVisible({ timeout: 25_000 });
  const หลังเปิด = await อ่านใบ(q.id);
  expect({ c: หลังเปิด.content_saved_at, t: Number(หลังเปิด.total_value), u: หลังเปิด.updated_at }, "เปิดดูอย่างเดียว ฐานไม่เปลี่ยน")
    .toEqual({ c: null, t: 11.035, u: ก่อน.updated_at });

  // (ข) แก้ % ที่บวกแล้วบันทึก ผ่าน API ของแอป (ทางเดียวกับฟอร์ม: PUT /api/v1/quotations ทั้งใบ)
  const รายการใบ = await page.request.get(`${DEALER_ORIGIN}/api/v1/quotations`);
  expect(รายการใบ.ok(), "อ่านใบผ่าน API ได้").toBe(true);
  const { rows: ทั้งหมด } = (await รายการใบ.json()) as { rows: { id: string; markupPercent?: number | null; contentSavedAt?: string | null; lineItems?: Record<string, unknown>[] }[] };
  const ของเรา = ทั้งหมด.find(x => x.id === q.id);
  expect(ของเรา, "API ส่งใบนี้มา").toBeTruthy();
  expect(ของเรา!.contentSavedAt ?? null, "API ส่งเวลาบันทึกเนื้อหาให้หน้าจอ (ว่าง = ใบเดิม)").toBeNull();
  // % ที่บวกเก็บรายบรรทัด (markupPct · ตัวดัก 0291 ใช้ของบรรทัดก่อน) — ฟอร์มส่งทั้งสองช่อง
  const บันทึก = await page.request.put(`${DEALER_ORIGIN}/api/v1/quotations`, {
    data: { ...ของเรา, markupPercent: 10, lineItems: (ของเรา!.lineItems ?? []).map(l => ({ ...l, markupPct: 10 })) } });
  expect(บันทึก.ok(), `บันทึกผ่าน API: ${บันทึก.status()} ${await บันทึก.text()}`).toBe(true);
  const หลังบันทึก = await อ่านใบ(q.id);
  expect(หลังบันทึก.content_saved_at, "แก้แล้วบันทึก = มีเวลาบันทึก").not.toBeNull();
  // ราคา = round(ต้นทุน × 1.10, 2): 4.411 → 4.41 · 2.211 → 2.21 · บรรทัด 2.5 × 4.41 = 11.025 → 11.03 · 0.5 × 2.21 = 1.105 → 1.11
  expect(หลังบันทึก.line_items.map(l => l.unitPrice)).toEqual([4.41, 2.21]);
  expect(Number(หลังบันทึก.total_value), "มูลค่างาน = 11.03 + 1.11").toBe(12.14);
});

test("[เงิน] (ค) ใบส่งแล้ว (บันทึกก่อนใบ 0309) แอปเปลี่ยนสถานะ → เวลาบันทึกยังว่าง · มูลค่างานเดิม", async ({ page }) => {
  const q = await ใบใหม่("ส่งแล้ว", "sent_to_client");
  expect(ทำเป็นใบเดิม(q.id, false)).not.toBeNull();
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  const ผล = await page.request.put(`${DEALER_ORIGIN}/api/v1/quotations?op=status`, { data: { id: q.id, status: "expired" } });
  expect(ผล.ok(), `เปลี่ยนสถานะผ่าน API: ${ผล.status()} ${await ผล.text()}`).toBe(true);
  const หลัง = await อ่านใบ(q.id);
  expect({ s: หลัง.status, c: หลัง.content_saved_at, t: Number(หลัง.total_value) }).toEqual({ s: "expired", c: null, t: 11.04 });
});
