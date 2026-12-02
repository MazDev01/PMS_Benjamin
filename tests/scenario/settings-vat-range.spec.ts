import { test, expect } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI, db, watchErrors, assertNoErrors } from "./funcHelpers";
import { settle } from "./helpers";
import { adminClient } from "./testDealers";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";

// ── ตั้งค่าใบเสนอราคา: VAT / หัก ณ ที่จ่าย ต้องอยู่ 0–100 — หน้าเว็บเตือน ไม่แก้ค่าเงียบ ๆ · ฐานกันทุกทาง (รอบที่ 1 ข้อ 1 · บอสสั่ง 30 พ.ย. 69) ──
//   บอส: "VAT: กันที่ฐาน (ค่าตั้งดีลเลอร์ 0–100) + หน้าเว็บต้องเตือน ห้ามแก้ค่าเองเงียบ ๆ"
//   ผลทดลองใช้ (ux/shots/settings-vat-neg.png): พิมพ์ -5 → ช่องกลายเป็น 0 เงียบ ๆ แล้วบันทึกได้ · ฐานไม่ตรวจ (JSON)
//   ตกบนโค้ดเดิม: ช่องเป็น 0 (ไม่ใช่ -5) · ไม่มีข้อความเตือน · บันทึกตรงด้วย -5 ผ่าน (ไม่มีใบ 0306)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.describe.configure({ mode: "serial" });
let สาขา: สาขาของข้อ;
test.beforeAll(async () => { สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด", ภาค: "ตะวันออก" }); });
test.afterAll(async () => { await สาขา?.ลบ(); });

const vatในฐาน = async (รหัส: string) =>
  ((await adminClient().from("dealer_settings").select("document").eq("dealer_code", รหัส).maybeSingle()).data?.document as { vatPercent?: unknown } | undefined)?.vatPercent;

test("[D·dealer] VAT -5 → ช่องคง -5 · เตือนใต้ช่อง · กดบันทึกแล้วไม่บันทึก · แก้เป็น 8 บันทึกได้", async ({ page }) => {
  const errs = watchErrors(page);
  await loginUI(page, DEALER_ORIGIN, "/settings", สาขา.บัญชี);
  await settle(page);
  await page.getByRole("button", { name: "ตั้งค่าใบเสนอราคา", exact: true }).click();
  const vat = page.locator("#doc-vat");
  await expect(vat).toBeVisible({ timeout: 20_000 });
  const ก่อน = await vatในฐาน(สาขา.รหัส);

  await vat.fill("-5");
  await vat.blur();
  await expect(vat, "ค่าที่พิมพ์คงตามจริง (ไม่บีบเป็น 0 เงียบ ๆ)").toHaveValue("-5");
  await expect(vat).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#doc-vat-err"), "เตือนใต้ช่อง").toHaveText("VAT ต้องอยู่ระหว่าง 0–100%");
  await page.getByRole("button", { name: "บันทึก", exact: true }).first().click();
  await expect(vat, "กดบันทึกแล้วโฟกัสกลับช่องที่ผิด").toBeFocused();
  // ฐานต้องไม่เปลี่ยน (รอให้เวลาคำขอที่อาจหลุดไปถึงฐาน แล้วอ่านซ้ำ)
  await expect.poll(() => vatในฐาน(สาขา.รหัส), { timeout: 5_000, message: "ค่าในฐานไม่เปลี่ยน" }).toEqual(ก่อน);
  await expect(page.getByText("บันทึกการตั้งค่าแล้ว", { exact: true }), "ไม่ขึ้นบันทึกการตั้งค่าแล้ว").toHaveCount(0);

  // หัก ณ ที่จ่าย 101 = เตือนเหมือนกัน
  const wht = page.locator("#doc-wht");
  await wht.fill("101"); await wht.blur();
  await expect(wht).toHaveValue("101");
  await expect(page.locator("#doc-wht-err")).toHaveText("ภาษีหัก ณ ที่จ่าย ต้องอยู่ระหว่าง 0–100%");

  // แก้เป็นค่าถูก → บันทึกได้ ลงฐานตามที่พิมพ์ · ใช้ 8 / 2 (ต่างจากค่าตั้งต้น 7 / 3 — ค่าเท่าเดิม = ไม่มีอะไรเปลี่ยน ปุ่มบันทึกปิด)
  await vat.fill("8"); await wht.fill("2"); await wht.blur();
  await expect(page.locator("#doc-vat-err")).toHaveCount(0);
  await page.getByRole("button", { name: "บันทึก", exact: true }).first().click();
  await expect(page.getByText("บันทึกการตั้งค่าแล้ว", { exact: true }), "บันทึกค่าถูกแล้วขึ้นข้อความสำเร็จ (ข้อความที่ข้อบนตรวจว่าไม่ขึ้น)").toBeVisible({ timeout: 15_000 });
  await expect.poll(() => vatในฐาน(สาขา.รหัส), { timeout: 15_000, message: "VAT 8 ลงฐาน" }).toBe(8);
  assertNoErrors(errs, "ตั้งค่า VAT");
});

test("[api·dealer] บันทึกค่าตั้งสาขาตรง (ไม่ผ่านหน้าเว็บ) VAT -5 / 150 / ข้อความ = ฐานปฏิเสธ tax_rate_range · 0–100 ผ่าน", async () => {
  const sb = await db(สาขา.บัญชี);
  const เดิม = (await sb.from("dealer_settings").select("document").eq("dealer_code", สาขา.รหัส).single()).data?.document as Record<string, unknown>;
  for (const v of [-5, 150, "abc"]) {
    const r = await sb.from("dealer_settings").update({ document: { ...เดิม, vatPercent: v } }).eq("dealer_code", สาขา.รหัส).select("dealer_code");
    expect(r.error?.message ?? "บันทึกผ่าน", `VAT ${v} ต้องถูกปฏิเสธ`).toContain("tax_rate_range");
  }
  const ผ่าน = await sb.from("dealer_settings").update({ document: { ...เดิม, vatPercent: 0 } }).eq("dealer_code", สาขา.รหัส).select("dealer_code");
  expect(ผ่าน.error, "VAT 0 บันทึกได้").toBeNull();
  expect(ผ่าน.data, "ลงจริง 1 แถว (ไม่ใช่ RLS ปฏิเสธเงียบ)").toHaveLength(1);
});
