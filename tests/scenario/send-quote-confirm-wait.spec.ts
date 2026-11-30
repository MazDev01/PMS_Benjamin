import { test, expect, type Route } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI, watchErrors, assertNoErrors } from "./funcHelpers";
import { settle } from "./helpers";
import { เตรียมใบHQ, ล้างใบHQทดสอบ, type ใบHQพร้อมใช้ } from "./hqQuoteFixture";
import { กรอกข้อมูลบริษัททดสอบ } from "./testDealers";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";

// ── ส่งใบให้ลูกค้า: ปุ่ม "บันทึกผลจากลูกค้า" กดไม่ได้จนกว่าส่งเสร็จจริง · กล่องยืนยันปิดเมื่อส่งเสร็จ (บอสสั่ง 30 พ.ย. 69 · งานแรกรอบหน้า) ──
//   เหตุจริง รอบตรวจ deploy40 (quote-form-fold:79 · trace): แผงขั้นต่อไปขึ้น "ส่งใบให้ลูกค้าแล้ว" + ปุ่ม "บันทึกผลจากลูกค้า" ตั้งแต่กด
//     ขณะคำขอส่ง (PUT /api/v1/quotations?op=send · 376 ms) ยังไม่จบ กล่อง "ส่งใบ … ?" ยังขึ้น "กำลังส่ง…" — ผู้ใช้กดขั้นถัดไปได้ก่อนส่งเสร็จ
//     ต่อมากล่องเหตุผล "ลูกค้าปฏิเสธ" เปิดซ้อนตอนกล่องส่งกำลังปิด → กล่องส่งค้างในหน้า (getByRole alertdialog เจอ 2) · กล่องเหตุผลหัวหลุดขอบบนจอ
//   วิธีพิสูจน์: กั้นคำขอส่งไว้ (ไม่ใช้เวลารอคงที่) → ระหว่างกั้น: กล่องขึ้น "กำลังส่ง…" · ใบยังไม่เป็น "ส่งแล้ว" · ไม่มีปุ่มบันทึกผลจากลูกค้า
//     → ปล่อย → ปุ่มขึ้น · กล่องส่งหายจากหน้า → กดบันทึกผลทันที → ลูกค้าปฏิเสธ → กล่องยืนยันมีใบเดียว (กล่องเหตุผล) อยู่ในจอทั้งใบ
//   ตกบนโค้ดเดิม: ระหว่างกั้น แผงขึ้น "ส่งใบให้ลูกค้าแล้ว" และมีปุ่ม "บันทึกผลจากลูกค้า" ให้กด (SalesContext.sendQuotation เปลี่ยนสถานะบนจอก่อนฐานตอบ)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.describe.configure({ mode: "serial" });
test.setTimeout(150_000);
const แท็ก = Date.now() % 100_000;
const บริษัท = `ZZTEST-รอส่งใบ-${แท็ก}`;
let สาขา: สาขาของข้อ, ใบ: ใบHQพร้อมใช้ | null = null;

test.beforeAll(async () => {
  สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  await กรอกข้อมูลบริษัททดสอบ(สาขา.รหัส);
  ใบ = await เตรียมใบHQ(สาขา.บัญชี, { dealerCode: สาขา.รหัส, company: บริษัท, province: "ตราด",
    lines: [{ name: "ZZ รายการโครงเหล็ก 1", qty: 1, unit: "ชุด", unitCost: 10_000 }] });
});
test.afterAll(async () => {
  if (สาขา) ล้างใบHQทดสอบ(สาขา.รหัส, ใบ ? [ใบ.leadNum] : []);
  await สาขา?.ลบ();
});

test("[D·dealer] ส่งใบให้ลูกค้า: ระหว่างส่งยังไม่มีปุ่มบันทึกผล · ส่งเสร็จกล่องยืนยันปิด · ลูกค้าปฏิเสธต่อทันที = กล่องเหตุผลใบเดียวอยู่ในจอ", async ({ page }) => {
  const errs = watchErrors(page);
  await page.setViewportSize({ width: 1366, height: 768 });   // ขนาดจอเดียวกับรอบที่เจอ
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/leads`, { waitUntil: "domcontentloaded" }); await settle(page);
  await page.getByPlaceholder("ค้นหาบริษัท ผู้ติดต่อ...", { exact: true }).fill(บริษัท);
  const แถว = page.locator("tbody tr").filter({ hasText: บริษัท });
  await expect(แถว).toHaveCount(1, { timeout: 20_000 });
  await แถว.locator("td").first().click();
  const ขั้นต่อไป = page.locator('[data-panel="next-step"]:not([aria-busy])');
  await ขั้นต่อไป.locator('[data-next-step="make_quote"]').click({ timeout: 20_000 });
  await page.getByRole("button", { name: "สร้างใบเสนอราคา", exact: true }).click();

  // กั้นคำขอส่งใบไว้จนกว่าจะตรวจระหว่างส่งเสร็จ
  const กั้น: Route[] = [];
  let ปล่อยแล้ว = false;
  await page.route(/\/api\/v1\/quotations\?op=send/, r => { if (ปล่อยแล้ว) return r.continue(); กั้น.push(r); });
  await ขั้นต่อไป.locator('[data-next-step="send_quote"]').click({ timeout: 25_000 });
  const กล่องส่ง = page.getByRole("alertdialog", { name: /^ส่งใบ .* ให้ลูกค้า \?$/ });
  await กล่องส่ง.getByRole("button", { name: "ส่งให้ลูกค้า", exact: true }).click();
  await expect.poll(() => กั้น.length, { message: "คำขอส่งใบถูกกั้นไว้" }).toBeGreaterThan(0);

  // ── ระหว่างส่ง (ฐานยังไม่ตอบ) ──
  await expect(กล่องส่ง.getByRole("button", { name: "กำลังส่ง…", exact: true }), "กล่องขึ้นกำลังส่ง").toBeVisible();
  await expect(page.locator('[data-panel="next-step"] [data-next-step="await_customer"]'), "ระหว่างส่ง: ยังไม่มีปุ่มบันทึกผลจากลูกค้า").toHaveCount(0);
  await expect(page.locator('[data-panel="next-step"]'), "ระหว่างส่ง: ยังไม่บอกว่าส่งแล้ว").not.toContainText("ส่งใบให้ลูกค้าแล้ว");

  // ── ปล่อย = ส่งเสร็จจริง ──
  ปล่อยแล้ว = true;
  for (const r of กั้น.splice(0)) await r.continue();
  await expect(ขั้นต่อไป, "ส่งเสร็จแล้วจึงบอกว่าส่งแล้ว").toContainText("ส่งใบให้ลูกค้าแล้ว — รอผลจากลูกค้า", { timeout: 25_000 });
  await expect(กล่องส่ง, "ส่งเสร็จ = กล่องยืนยันปิด").toHaveCount(0, { timeout: 10_000 });

  // ── บันทึกผลต่อทันที → ลูกค้าปฏิเสธ = กล่องเหตุผลใบเดียว อยู่ในจอทั้งใบ ──
  await ขั้นต่อไป.locator('[data-next-step="await_customer"]').click();
  const เลือก = page.getByRole("dialog", { name: "บันทึกผลจากลูกค้า", exact: true });
  await เลือก.getByRole("button", { name: "ลูกค้าปฏิเสธ", exact: true }).click();
  const กล่องเหตุผล = page.locator("[data-reason-dialog]");
  await expect(กล่องเหตุผล, "กล่องเหตุผลขึ้น").toContainText("เลือกเหตุผล", { timeout: 10_000 });
  await expect(page.getByRole("alertdialog"), "กล่องยืนยันบนหน้ามีใบเดียว (ไม่มีกล่องส่งค้าง)").toHaveCount(1);
  await expect(กล่องส่ง, "กล่องส่งไม่ค้างในหน้า").toHaveCount(0);
  await expect.poll(async () => (await กล่องเหตุผล.boundingBox())?.y ?? -1, { message: "กล่องเหตุผลอยู่ในจอ (หัวไม่หลุดขอบบน)" }).toBeGreaterThanOrEqual(0);
  await กล่องเหตุผล.locator("[data-dialog-cancel]").click();
  await expect(page.getByRole("alertdialog"), "ยกเลิกแล้วไม่มีกล่องค้าง").toHaveCount(0, { timeout: 10_000 });
  assertNoErrors(errs, "ส่งใบแล้วบันทึกผล");
});
