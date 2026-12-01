import { test, expect } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI, watchErrors, assertNoErrors } from "./funcHelpers";
import { settle } from "./helpers";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";
import { adminClient } from "./testDealers";
import { provincesOfRegion, ALL_REGIONS } from "../../packages/shared/lib/provinces";

// ── สาขาที่เก็บภาค "ตะวันออกเฉียงเหนือ" (สะกดไม่ตรงรายการมาตรฐาน "อีสาน") ต้องเลือกจังหวัดหน้างานได้ (รอบที่ 1 ข้อ 3 · 30 พ.ย. 69) ──
//   ผลทดลองใช้: SKN (ฐาน dev ภาค "ตะวันออกเฉียงเหนือ") เพิ่มลูกค้าเป้าหมายไม่ได้ — ช่อง "จังหวัดหน้างาน *" มีแค่ "— ยังไม่ระบุ —"
//   ต้นเหตุ: provincesOfRegion เทียบชื่อภาคตรงตัว → ภาคสะกดต่าง = รายการว่าง · แก้: อ่านผ่าน ภาคมาตรฐาน()
//   ตกบนโค้ดเดิม: ตัวเลือกจังหวัดมีแค่ "— ยังไม่ระบุ —"
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
let สาขา: สาขาของข้อ;
test.beforeAll(async () => { สาขา = await สร้างสาขาของข้อ({ จังหวัด: "สกลนคร", ภาค: "ตะวันออกเฉียงเหนือ" }); });
test.afterAll(async () => { await สาขา?.ลบ(); });

test("[D·dealer] ภาค \"ตะวันออกเฉียงเหนือ\" → ฟอร์มเพิ่มลูกค้าเป้าหมายมีจังหวัดภาคอีสานให้เลือก (รวมสกลนคร)", async ({ page }) => {
  const errs = watchErrors(page);
  await loginUI(page, DEALER_ORIGIN, "/leads", สาขา.บัญชี);
  await settle(page);
  await page.getByRole("button", { name: "เพิ่มลูกค้าเป้าหมาย", exact: true }).first().click();
  const จังหวัด = page.getByRole("dialog").locator("#lf-province");
  await expect.poll(async () => (await จังหวัด.locator("option").allTextContents()).filter(t => !t.includes("ยังไม่ระบุ")),
    { timeout: 20_000, message: "มีจังหวัดให้เลือก" }).toContain("สกลนคร");
  const ตัวเลือก = (await จังหวัด.locator("option").allTextContents()).filter(t => !t.includes("ยังไม่ระบุ"));
  expect(ตัวเลือก, "จังหวัดภาคอีสาน 20 จังหวัด").toHaveLength(20);
  expect(ตัวเลือก).toContain("ขอนแก่น");
  expect(ตัวเลือก, "ไม่มีจังหวัดภาคอื่น").not.toContain("ระยอง");
  assertNoErrors(errs, "ภาคสะกดต่าง");
});

// ── สาขาภาคว่าง (แบบ HQD ฐานจริง · บอสตัดสิน 1 ธ.ค. 69 ทาง ข) ─────────────────────────────────────────────
//   ฐานจริง: HQD ภาคว่าง ไม่มีพื้นที่ → ช่องจังหวัดว่าง เพิ่มลูกค้าเป้าหมายไม่ได้
//   ใหม่: พื้นที่ของตัวเอง + จังหวัดที่ยังไม่มีดีลเลอร์ดูแล (ตรงกับ leads_territory_guard) · ตกบนโค้ดเดิม: มีแค่ "— ยังไม่ระบุ —"
test.describe("สาขาภาคว่าง", () => {
  let ว่าง: สาขาของข้อ;
  test.beforeAll(async () => { ว่าง = await สร้างสาขาของข้อ({ จังหวัด: "ตราด", ภาค: "" }); });
  test.afterAll(async () => { await ว่าง?.ลบ(); });

  test("[D·dealer] สาขาภาคว่าง → ฟอร์มเพิ่มลูกค้าเป้าหมายมีจังหวัดของตัวเอง + จังหวัดที่ยังไม่มีดีลเลอร์ดูแล · ไม่มีจังหวัดของดีลเลอร์อื่น · บันทึกได้", async ({ page }) => {
    const errs = watchErrors(page);
    const { data: พื้นที่, error } = await adminClient().from("dealer_territories").select("province, dealer_code");
    expect(error, "อ่านตารางพื้นที่").toBeNull();
    const ของคนอื่น = new Set((พื้นที่ ?? []).filter(t => t.dealer_code !== ว่าง.รหัส).map(t => String(t.province)));
    const คาด = provincesOfRegion(ALL_REGIONS).filter(p => p === "ตราด" || !ของคนอื่น.has(p));
    expect(ของคนอื่น.has("ระยอง"), "ข้อมูลตั้งต้น: ระยองมีดีลเลอร์ดูแล (RYG)").toBe(true);
    await loginUI(page, DEALER_ORIGIN, "/leads", ว่าง.บัญชี);
    await settle(page);
    await page.getByRole("button", { name: "เพิ่มลูกค้าเป้าหมาย", exact: true }).first().click();
    const จังหวัด = page.getByRole("dialog").locator("#lf-province");
    await expect.poll(async () => (await จังหวัด.locator("option").allTextContents()).filter(t => !t.includes("ยังไม่ระบุ")),
      { timeout: 20_000, message: "จังหวัดที่ฐานรับ" }).toEqual(คาด);
    expect(คาด).toContain("ตราด");
    expect(คาด).not.toContain("ระยอง");
    assertNoErrors(errs, "สาขาภาคว่าง");
  });
});
