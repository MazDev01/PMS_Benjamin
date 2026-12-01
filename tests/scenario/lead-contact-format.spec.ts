import { test, expect } from "@playwright/test";
import { skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI, db, watchErrors, assertNoErrors } from "./funcHelpers";
import { settle } from "./helpers";
import { adminClient } from "./testDealers";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";

// ── ลูกค้าเป้าหมาย: เบอร์/อีเมลผิดรูปแบบ — หน้าเว็บเตือนใต้ช่อง ไม่บันทึก · ฐานปฏิเสธทุกทาง (รอบที่ 1 ข้อ 4 · บอสสั่ง 30 พ.ย. 69) ──
//   บอส: "เบอร์/อีเมล: ตรวจที่เซิร์ฟเวอร์ด้วย" · ผลทดลองใช้: ฟอร์มรับเบอร์ "12" อีเมล "not-an-email"
//   ตกบนโค้ดเดิม: ฟอร์มบันทึกลีดเบอร์ 12 ลงฐาน · สร้างตรงด้วยสิทธิ์ดีลเลอร์ผ่าน (ไม่มีใบ 0308)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.describe.configure({ mode: "serial" });
const แท็ก = Date.now() % 100_000;
let สาขา: สาขาของข้อ;
test.beforeAll(async () => { สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด", ภาค: "ตะวันออก" }); });
test.afterAll(async () => { await สาขา?.ลบ(); });

const นับลีด = async (บริษัท: string) =>
  (await adminClient().from("leads").select("id", { count: "exact", head: true }).eq("dealer_code", สาขา.รหัส).eq("company", บริษัท)).count;

test("[D·dealer] ฟอร์มเพิ่มลูกค้าเป้าหมาย: เบอร์ 12 / อีเมล not-an-email → เตือนใต้ช่อง ไม่บันทึก · แก้แล้วบันทึกได้", async ({ page }) => {
  const errs = watchErrors(page);
  const บริษัท = `ZZTEST-รูปแบบติดต่อ-${แท็ก}`;
  await loginUI(page, DEALER_ORIGIN, "/leads", สาขา.บัญชี);
  await settle(page);
  await page.getByRole("button", { name: "เพิ่มลูกค้าเป้าหมาย", exact: true }).first().click();
  await page.locator("#lf-company").fill(บริษัท);
  await page.locator("#lf-contact").fill("ZZ ผู้ติดต่อ");
  await page.locator("#lf-phone").fill("12");
  await page.locator("#lf-email").fill("not-an-email");
  await page.locator("#lf-province").selectOption("ตราด");
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();

  await expect(page.locator("#lf-phone"), "เบอร์ผิด = กรอบแดง").toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#lf-email"), "อีเมลผิด = กรอบแดง").toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("dialog").getByText("เบอร์โทรศัพท์ต้องเป็นตัวเลข 9–10 หลักขึ้นต้นด้วย 0 เช่น 0XX-XXX-XXXX หรือ 0X-XXX-XXXX").first()).toBeVisible();
  await expect(page.getByRole("dialog").getByText("รูปแบบอีเมลไม่ถูกต้อง เช่น name@example.com").first()).toBeVisible();
  await expect(page.locator("#lf-phone"), "โฟกัสช่องแรกที่ผิด").toBeFocused();
  await expect.poll(() => นับลีด(บริษัท), { timeout: 4_000, message: "ไม่มีลีดลงฐาน" }).toBe(0);

  await page.locator("#lf-phone").fill("000-000-7611");
  await page.locator("#lf-email").fill("zz@example.test");
  await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  await expect.poll(() => นับลีด(บริษัท), { timeout: 20_000, message: "แก้แล้วบันทึกได้ 1 ราย" }).toBe(1);
  assertNoErrors(errs, "ฟอร์มลีดเบอร์/อีเมล");
});

test("[api·dealer] สร้าง/แก้ลีดตรงด้วยสิทธิ์ดีลเลอร์: เบอร์ 12 / อีเมลผิด = ฐานปฏิเสธ (lead_phone_format / lead_email_format) · lead_apply ก็ถูกกัน", async () => {
  const sb = await db(สาขา.บัญชี);
  const เลข = 970_000_000 + (Date.now() % 9_000_000);
  const แถว = (n: number, phone: string, email: string | null) => ({ id: `#L-${40321 + n}`, num_id: n, dealer_code: สาขา.รหัส,
    company: `ZZTEST-รูปแบบตรง-${แท็ก}-${n}`, name: `ZZTEST-รูปแบบตรง-${แท็ก}-${n}`, contact: "ZZ", phone, email, province: "ตราด", status: "WAITING" });
  const ผิดเบอร์ = await sb.from("leads").insert(แถว(เลข, "12", null)).select("id");
  expect(ผิดเบอร์.error?.message ?? "บันทึกผ่าน", "เบอร์ 12").toContain("lead_phone_format");
  const ผิดอีเมล = await sb.from("leads").insert(แถว(เลข + 1, "000-000-7612", "not-an-email")).select("id");
  expect(ผิดอีเมล.error?.message ?? "บันทึกผ่าน", "อีเมลผิด").toContain("lead_email_format");
  const ถูก = await sb.from("leads").insert(แถว(เลข + 2, "000-000-7613", "zz@example.test")).select("id");
  expect(ถูก.error, "เบอร์/อีเมลถูกรูป = บันทึกได้").toBeNull();
  const ผ่านตัวกลาง = await sb.rpc("lead_apply", { p_id: `#L-${40321 + เลข + 2}`, p_intent: { fields: { phone: "12" } } });
  expect(ผ่านตัวกลาง.error?.message ?? "บันทึกผ่าน", "lead_apply แก้เบอร์เป็น 12").toContain("lead_phone_format");
});
