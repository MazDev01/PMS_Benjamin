import { test, expect } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI, db, watchErrors, assertNoErrors } from "./funcHelpers";
import { settle } from "./helpers";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";

// ── ตั้งค่าใบเสนอราคา › "ตัวอย่างเลขที่ถัดไป" = เลขที่ใบถัดไปจริงจากตัวนับของสาขา ปีนี้ (รอบที่ 1 ข้อ 10 · ใบ 0307 · 30 พ.ย. 69) ──
//   ผลทดลองใช้: ตัวอย่าง Q-SKN-2026-1001 แต่ใบที่มี Q-SKN-2026-0001 — ช่องเอา runningNumber (1001/1101) ที่ระบบไม่เคยใช้ออกเลขมาโชว์
//   บอส: เลขเริ่ม 0001 ใหม่ทุกปี (ปีตามเวลาไทย) — ตัวนับรายปี/เลขซ้ำ/ข้ามปี ตรวจที่ฐาน: supabase/tests/quote_next_no_preview.sql
//   ตกบนโค้ดเดิม: สาขาใหม่ (ยังไม่มีใบ) ตัวอย่างขึ้น ...-1101 ไม่ใช่ ...-0001
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
let สาขา: สาขาของข้อ;
test.beforeAll(async () => { สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด", ภาค: "ตะวันออก" }); });
test.afterAll(async () => { await สาขา?.ลบ(); });

test("[D·dealer] สาขาใหม่ยังไม่มีใบ → ตัวอย่างเลขที่ถัดไป = Q-{สาขา}-{ปีไทย}-0001 · ตรงกับที่ฐานตอบ", async ({ page }) => {
  const errs = watchErrors(page);
  const ปีไทย = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric" }).format(new Date());
  const จากฐาน = await (await db(สาขา.บัญชี)).rpc("quote_next_no_preview");
  expect(จากฐาน.error).toBeNull();
  expect(จากฐาน.data, "ฐาน: สาขาใหม่ = 0001 ของปีนี้").toBe(`Q-${สาขา.รหัส}-${ปีไทย}-0001`);

  await loginUI(page, DEALER_ORIGIN, "/settings", สาขา.บัญชี);
  await settle(page);
  await page.getByRole("button", { name: "ตั้งค่าใบเสนอราคา", exact: true }).click();
  await expect(page.getByTestId("quote-next-no"), "หน้าจอแสดงเลขเดียวกับฐาน (ไม่ใช่ runningNumber 1001/1101)").toHaveText(`Q-${สาขา.รหัส}-${ปีไทย}-0001`, { timeout: 20_000 });
  assertNoErrors(errs, "ตัวอย่างเลขที่ถัดไป");
});
