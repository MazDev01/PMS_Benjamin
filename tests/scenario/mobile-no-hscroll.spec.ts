import { test, expect, type Page } from "@playwright/test";
import { RYG, ADMIN, skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, HQ_ORIGIN, loginUI } from "./funcHelpers";
import { settle } from "./helpers";
import { adminClient } from "./testDealers";

// ── มือถือ 390px: หน้าไม่เลื่อนซ้ายขวา · แถวตัวกรองไม่ทับกัน · หัวหน้าต่างรายละเอียดไม่บีบชื่อ (รอบที่ 1 ข้อ 5 + 6 · 30 พ.ย. 69) ──
//   ผลทดลองใช้ (ui/mainx.out.txt · ui/ix/*_m_eye.png):
//     หน้ากว้างเกินจอ: /calendar 454 · /dashboard 447 · /hq/dashboard 423 · /hq/leads 418 · /hq/quotations 538 — การ์ดในกริด 1fr ขยายตามเนื้อใน
//     /hq/pipeline ช่องค้นหาเหลือ 48px ตัวกรองทับ · หัวหน้าต่าง (ใบเสนอราคา · ใบค่าแฟรนไชส์ · ผู้สนใจ) ชื่อบรรทัดละตัวอักษร ปุ่มปิดหลุดจอ
//   ตกบนโค้ดเดิม: scrollWidth > 390 ทั้ง 5 หน้า · ช่องค้นหา pipeline < 100px · ชื่อในหัวหน้าต่างแคบ < 120px / ปุ่มปิดเลยขอบขวา
//   ตรวจแค่หน้าตา (ไม่นับข้อมูล) — ใช้บัญชีร่วมได้
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.setTimeout(240_000);
const จอ = { width: 390, height: 844 };

async function กว้างหน้า(page: Page) {
  await settle(page);
  // รอจนความกว้างหน้านิ่ง (กราฟวาดเสร็จ · ขนาดการ์ดขึ้นกับกราฟ): ค่าเดิมติดกัน 30 เฟรม · สูงสุด 900 เฟรม — ไม่ใช้รอตายตัว
  return page.evaluate(async () => {
    const กว้าง = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
    let เดิม = กว้าง(), นิ่ง = 0;
    for (let i = 0; i < 900 && นิ่ง < 30; i++) {
      await new Promise(r => requestAnimationFrame(r));
      const w = กว้าง();
      นิ่ง = w === เดิม ? นิ่ง + 1 : 0;
      เดิม = w;
    }
    return เดิม;
  });
}

test("[มือถือ·dealer] 390px: /dashboard · /calendar ไม่เลื่อนซ้ายขวา", async ({ page }) => {
  await page.setViewportSize(จอ);
  await loginUI(page, DEALER_ORIGIN, "/dashboard", RYG);
  expect(await กว้างหน้า(page), "/dashboard กว้างไม่เกินจอ").toBeLessThanOrEqual(จอ.width);
  await page.goto(`${DEALER_ORIGIN}/calendar`, { waitUntil: "domcontentloaded" });
  expect(await กว้างหน้า(page), "/calendar กว้างไม่เกินจอ").toBeLessThanOrEqual(จอ.width);
});

test("[มือถือ·hq] 390px: /hq/dashboard · /hq/leads · /hq/quotations ไม่เลื่อนซ้ายขวา · /hq/pipeline ช่องค้นหาไม่ถูกบีบ", async ({ page }) => {
  await page.setViewportSize(จอ);
  await loginUI(page, HQ_ORIGIN, "/hq/dashboard", ADMIN);
  for (const p of ["/hq/dashboard", "/hq/leads", "/hq/quotations"]) {
    await page.goto(`${HQ_ORIGIN}${p}`, { waitUntil: "domcontentloaded" });
    expect(await กว้างหน้า(page), `${p} กว้างไม่เกินจอ`).toBeLessThanOrEqual(จอ.width);
  }
  await page.goto(`${HQ_ORIGIN}/hq/pipeline`, { waitUntil: "domcontentloaded" });
  const ค้น = page.locator("[data-filter-row] .search-bar");
  await expect(ค้น).toBeVisible({ timeout: 30_000 });
  const กล่องค้น = await ค้น.boundingBox();
  expect(กล่องค้น?.width ?? 0, "ช่องค้นหากว้างพอพิมพ์ (เดิม 48px)").toBeGreaterThan(250);
  // ตัวกรองไม่ทับช่องค้นหา
  const ทับ = await page.locator("[data-filter-row] .card-body > :not(.search-bar)").evaluateAll((es, ค) => es.filter(e => {
    const r = e.getBoundingClientRect(); return r.top < ค.y + ค.height - 1 && r.bottom > ค.y + 1 && r.left < ค.x + ค.width - 1 && r.right > ค.x + 1;
  }).length, กล่องค้น!);
  expect(ทับ, "ไม่มีตัวกรองทับช่องค้นหา").toBe(0);
  expect(await กว้างหน้า(page), "/hq/pipeline กว้างไม่เกินจอ").toBeLessThanOrEqual(จอ.width);
});

async function ตรวจหัวหน้าต่าง(page: Page, ชื่อหน้า: string) {
  const หัว = page.locator("[role=dialog] [data-panel-head]").last();
  await expect(หัว, `${ชื่อหน้า}: เปิดหน้าต่างรายละเอียด`).toBeVisible({ timeout: 30_000 });
  const ผล = await หัว.evaluate(h => {
    const ลูก = [...h.children] as HTMLElement[];
    const ชื่อ = ลูก[0].getBoundingClientRect();
    const ปุ่ม = [...h.querySelectorAll("button")].map(b => b.getBoundingClientRect().right);
    return { ชื่อกว้าง: ชื่อ.width, ขวาสุด: Math.max(...ปุ่ม), จอ: window.innerWidth };
  });
  // ≥ 120px (ไม่ใช่เต็มแถว): หัวมือถือคงแบบข้อมูลซ้าย · กลุ่มปุ่มขวา (≤ 55%) ตามข้อทดสอบเดิม panel-head-close.spec (บอสสั่ง 3 พ.ย. 69)
  //   ฉบับ 60dc5915 ตั้ง > 250 (ชื่อเต็มแถว · ปุ่มย้ายขึ้นแถวบน) ขัดกับข้อนั้น → รอบตรวจ deploy42 ตก 2 ข้อ · เดิมก่อนรอบที่ 1 ชื่อเหลือ < 20px (บรรทัดละตัวอักษร)
  expect(ผล.ชื่อกว้าง, `${ชื่อหน้า}: ชื่อในหัวหน้าต่างไม่ถูกบีบ (เดิมบรรทัดละตัวอักษร)`).toBeGreaterThanOrEqual(120);
  expect(ผล.ขวาสุด, `${ชื่อหน้า}: ปุ่มบนหัว (รวมปุ่มปิด) อยู่ในจอ`).toBeLessThanOrEqual(ผล.จอ);
}
const ปุ่มตา = (page: Page) => page.locator("button:has(svg.lucide-eye), a:has(svg.lucide-eye)").first();

test("[มือถือ] 390px: หัวหน้าต่างรายละเอียด (ใบเสนอราคาดีลเลอร์ · ใบค่าแฟรนไชส์ · ผู้สนใจ) ชื่อเต็มแถว ปุ่มอยู่ในจอ", async ({ page, browser }) => {
  await page.setViewportSize(จอ);
  await loginUI(page, DEALER_ORIGIN, "/quotations", RYG);
  await settle(page);
  await ปุ่มตา(page).click({ timeout: 30_000 });
  await ตรวจหัวหน้าต่าง(page, "/quotations");
  // หน้าต่างลูกค้า: ข้อมูลลูกค้าคอลัมน์เดียว ค่าไม่ถูกตัด (เดิม 2 คอลัมน์ที่ 390px)
  await page.goto(`${DEALER_ORIGIN}/customers`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await ปุ่มตา(page).click({ timeout: 30_000 });
  const กริด = page.locator("[role=dialog] .cust-info-grid").first();
  await expect(กริด, "/customers: เปิดข้อมูลลูกค้า").toBeVisible({ timeout: 30_000 });
  expect(await กริด.evaluate(e => getComputedStyle(e).gridTemplateColumns.trim().split(/\s+/).length), "/customers: ข้อมูลลูกค้าคอลัมน์เดียว").toBe(1);

  const hq = await (await browser.newContext({ viewport: จอ })).newPage();
  await loginUI(hq, HQ_ORIGIN, "/hq/proposals", ADMIN);
  await hq.goto(`${HQ_ORIGIN}/hq/proposals`, { waitUntil: "domcontentloaded" });
  await settle(hq);
  await ปุ่มตา(hq).click({ timeout: 30_000 });
  await ตรวจหัวหน้าต่าง(hq, "/hq/proposals");
  // ผู้สนใจ: ตารางไม่มีปุ่มรูปตา (กดแถวเปิด) และบนมือถืออยู่ใต้การ์ด — เปิดหน้าต่างด้วยลิงก์ ?open= (ทางเดียวกับลิงก์จากหน้าอื่น)
  const { data: ราย, error } = await adminClient().from("dealer_prospects").select("id").order("id").limit(1).single();
  expect(error, "มีผู้สนใจในข้อมูลตั้งต้น").toBeNull();
  await hq.goto(`${HQ_ORIGIN}/hq/prospects?open=${ราย!.id}`, { waitUntil: "domcontentloaded" });
  await settle(hq);
  await ตรวจหัวหน้าต่าง(hq, "/hq/prospects");
  await hq.context().close();
});
