import { test, expect, type Page } from "@playwright/test";
import { ADMIN, RYG, skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, HQ_ORIGIN, loginUI } from "./funcHelpers";
import { settle } from "./helpers";

// ── ระยะหัวหน้าบนมือถือ = 78px ทุกหน้า (บอสตัดสิน 3 ธ.ค. 69 "78px (ชิดกว่า)") ──
//   วัดตำแหน่งบนของชื่อหน้า (h1.page-title) จากขอบจอ ที่จอ 390 ทุกหน้าในเมนูดีลเลอร์ + HQ + หน้าข้อมูลส่วนตัว
//   ต้องเท่ากันทุกหน้า และ = 78 (แถบบน 60 + ระยะบนของหัวหน้า 18 · packages/shared/globals.css)
//   ตกบนโค้ดเดิม (e0e61f85): หน้าที่มีปุ่มประจำหน้าในแถวหัวหน้า (เช่น หน้าหลักดีลเลอร์ · ใบค่าแฟรนไชส์ · ตั้งค่า) อยู่ที่ 88
//     เพราะแถวหัวหน้าจัดชิดล่าง และปุ่มมือถือ (สูง 40) สูงกว่าชื่อหน้า
test.skip(() => skipReason() !== "", skipReason());
test.setTimeout(300_000);

const ดีลเลอร์ = ["/dashboard", "/leads", "/quotations", "/customers", "/calendar", "/files", "/settings", "/settings/account", "/profile"];
const สำนักงานใหญ่ = ["/hq/dashboard", "/hq/prospects", "/hq/proposals", "/hq/dealers", "/hq/pipeline", "/hq/quote-requests",
  "/hq/leads", "/hq/quotations", "/hq/customers", "/hq/audit", "/hq/settings", "/hq/users", "/profile",
  // หน้ารายละเอียดดีลเลอร์ (บอสสั่ง 3 ธ.ค. 69 "ไม่งั้นรอบหน้าอาจกลับไปเป็น 88 โดยไม่มีใครรู้") — RYG = สาขาในข้อมูลตั้งต้นของชุดทดสอบ (tests/fixtures/test-baseline.sql)
  "/hq/dealers/RYG"];
const ระยะที่บอสเลือก = 78;

/** ตำแหน่งบนของชื่อหน้า — รอจนแถวปุ่มประจำหน้าลงตัว (ค่าไม่เปลี่ยน 2 ครั้งติด) แล้วคืนค่า */
async function บนของชื่อหน้า(page: Page): Promise<number> {
  const ชื่อหน้า = page.locator("h1.page-title");
  await expect(ชื่อหน้า).toBeVisible({ timeout: 25_000 });
  let ก่อน = NaN;
  await expect.poll(async () => {
    const ตอนนี้ = Math.round((await ชื่อหน้า.boundingBox())!.y);
    const นิ่ง = ตอนนี้ === ก่อน;
    ก่อน = ตอนนี้;
    return นิ่ง;
  }, { message: "ตำแหน่งชื่อหน้านิ่ง" }).toBe(true);
  return ก่อน;
}

for (const [ฝั่ง, ต้นทาง, หน้าเข้า, บัญชี, หน้า] of [
  ["ดีลเลอร์", DEALER_ORIGIN, "/login", RYG, ดีลเลอร์],
  ["HQ", HQ_ORIGIN, "/hq/login", ADMIN, สำนักงานใหญ่],
] as const) {
  test(`[mobile·${ฝั่ง}] ชื่อหน้าอยู่ที่ ${ระยะที่บอสเลือก}px จากขอบจอทุกหน้า (จอ 390)`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginUI(page, ต้นทาง, หน้าเข้า, บัญชี);
    const ผล: Record<string, number> = {};
    for (const ที่ of หน้า) {
      await page.goto(`${ต้นทาง}${ที่}`, { waitUntil: "domcontentloaded" });
      await settle(page);
      ผล[ที่] = await บนของชื่อหน้า(page);
    }
    // ตรวจทุกหน้าพร้อมกัน — รายงานครบทุกหน้าที่ไม่ตรง ไม่หยุดที่หน้าแรก
    const คาด = Object.fromEntries(หน้า.map(ที่ => [ที่, ระยะที่บอสเลือก]));
    expect(ผล, `ตำแหน่งชื่อหน้า (px จากขอบจอ) ทุกหน้า${ฝั่ง} ต้อง = ${ระยะที่บอสเลือก}`).toEqual(คาด);
  });
}
