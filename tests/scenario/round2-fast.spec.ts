import { test, expect, type Page } from "@playwright/test";
import { ADMIN, skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, HQ_ORIGIN, db, loginUI, watchErrors, assertNoErrors, specNS, waitRow } from "./funcHelpers";
import { settle } from "./helpers";
import { รันSQLในฐาน } from "./localDb";
import { สร้างสาขาของข้อ, type สาขาของข้อ } from "./ownDealer";
import { เบอร์ทดสอบ, ช่องใบครบ } from "./requiredFixtures";

// ── รอบที่ 2 (โหมดเร็ว · บอสเลือก 30 พ.ย. 69 "🟡 ที่เหลือ + ⚪ ทั้งหมด") — ผลทดลองใช้ระบบข้อ 14–30 ──
//   ข้อที่ตกบนโค้ดเดิม (แต่ละข้อเขียนในชื่อ test): กดแถว "ปิดไม่สำเร็จ" หน้าหลักแล้วได้รายการเปิดอยู่ ·
//   การ์ดเปิดอยู่ขึ้น "กดอีกครั้ง…" ตั้งแต่เข้าหน้า · การ์ดขั้น 3 ชื่อ "ได้ราคาแล้ว รอทำใบ" · มูลค่าใบถูกตัดที่จอ 1366 ·
//   แท็บเล็ตตารางถูกบีบ · ปุ่มท้ายแถวมือถือกว้าง 15px · ฟอร์มตั้งค่ามือถือ 2 คอลัมน์ · ลูกศรปฏิทินไม่มีชื่อ ·
//   กระดิ่งขึ้น "นัดหมายวันนี้" ของวันก่อน · "(ว่าง)" รูปแบบอีเมลไม่ถูกต้อง · แถบบนโปร่ง · แถบจังหวัดไม่อัปเดต ·
//   ฟอร์มใบค่าแฟรนไชส์วันที่ dd/mm/yyyy · กล่องยืนยันส่งข้อมูลบริษัท "ย้อนขั้นเองไม่ได้"
//   ข้อหน่วย (กติกากลาง): tests/unit/round2-fast.test.ts
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");
test.setTimeout(240_000);

// ข้อฝั่งดีลเลอร์ใช้สาขาของข้อเอง (ข้อมูลที่รู้ค่า · ไม่ชนข้อมูลตั้งต้นร่วม) — วางที่ฐานตรงแบบ kpi-cards.spec
let สาขา: สาขาของข้อ;
const ไทย = new Date(Date.now() + 7 * 3600_000);
const วันนี้ = ไทย.toISOString().slice(0, 10);
const ฐานเลข = 1_600_000_000 + Math.floor(Math.random() * 500_000) * 100;
// ลีด: ทุกขั้น 1–4 จำนวนไม่ซ้ำกัน (บอสสั่ง 2 ธ.ค. 69 "ทุกแถวขั้น … จำนวนรายการตรงกับตัวเลขบนแถว") + ปิดไม่สำเร็จ 2
//   ขั้น 1 = 3 (WAITING 2 · BULLET 1) · ขั้น 2 = 1 · ขั้น 3 = 2 (HQ_QUOTED ไม่มีใบร่าง) · ขั้น 4 = 4 (QUOTED) · เปิดอยู่รวม 10
const ลีดของข้อ = ["WAITING", "WAITING", "BULLET", "HQ_PRICING", "HQ_QUOTED", "HQ_QUOTED", "QUOTED", "QUOTED", "QUOTED", "QUOTED", "CANCELLED", "CANCELLED"];
const จำนวนตามขั้น: [number, string, number][] = [[1, "1. เก็บข้อมูลลูกค้า", 3], [2, "2. รอราคาจาก HQ", 1], [3, "3. ได้ราคาจาก HQ แล้ว", 2], [4, "4. ทำใบเสนอราคาให้ลูกค้า", 4], [7, "ปิดไม่สำเร็จ", 2]];
const มูลค่าใหญ่ = 12_345_678;

test.beforeAll(async () => {
  สาขา = await สร้างสาขาของข้อ({ จังหวัด: "ตราด" });
  const c = สาขา.รหัส;
  const ล = ลีดของข้อ.map((st, i) =>
    `('#L-${ฐานเลข + i}', ${ฐานเลข + i}, '${c}', 'ZZTEST-รอบ2-${c}-ลีด${i}', 'ZZTEST', '000-000-${String(i).padStart(4, "0")}', 'ตราด', '${st}', '${วันนี้}')`);
  const ผล = รันSQLในฐาน(`set local session_replication_role = replica;
    insert into public.leads (id, num_id, dealer_code, company, name, phone, province, status, created_date) values ${ล.join(",\n")};
    insert into public.quotations (id, dealer_code, customer, project, status, total_value, date) values
      ('${c}-Q1', '${c}', 'ZZTEST-รอบ2-${c}-ลูกค้า', 'ZZTEST', 'sent_to_client', ${มูลค่าใหญ่}, '${วันนี้}');
    insert into public.notifications (kind, audience, dealer_code, title, body, href, dedupe_key, created_at) values
      ('appointment_due', 'dealer', '${c}', 'นัดหมายวันนี้', 'ZZTEST-รอบ2 นัดเก่า', '/calendar', 'zztest-r2-${c}-old', now() - interval '3 days');
    set local session_replication_role = origin;`);
  if (ผล === null) throw new Error("ไม่พบฐานทดสอบในเครื่อง (docker) — วางข้อมูลของสาขาไม่ได้");
});
test.afterAll(async () => {
  รันSQLในฐาน(`delete from public.notifications where dealer_code = '${สาขา.รหัส}';`);
  await สาขา.ลบ();
});

const ตาราง = (page: Page) => page.locator("tbody tr").filter({ hasNot: page.locator("td[colspan]") });

test("[r2·dealer] ข้อ 14/15/27: ทุกแถวขั้นหน้าหลัก → ลีดกรองตามขั้น จำนวนตรงเลขบนแถว · การ์ดเปิดอยู่ไม่ขึ้น กดอีกครั้ง · การ์ดขั้น 3 ใช้ชื่อขั้น", async ({ page }) => {
  const errs = watchErrors(page);
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);

  // ข้อ 15 + 27 — หน้าลีดเปิดมาเฉย ๆ
  await page.goto(`${DEALER_ORIGIN}/leads`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("button", { name: "ตาราง", exact: true }).click();
  const เปิดอยู่ = page.locator('[data-kpi="open"]');
  await expect(เปิดอยู่.locator("[data-value]")).toHaveAttribute("data-value", "10", { timeout: 20_000 });
  await expect(เปิดอยู่, "การ์ดค่าเริ่มต้นกดซ้ำไม่เปลี่ยนอะไร → ไม่บอกให้กดอีกครั้ง").not.toContainText("กดอีกครั้ง");
  await expect(เปิดอยู่).toContainText("ดูรายการ");
  await expect(page.locator('[data-kpi="hq-quoted"]'), "การ์ดขั้น 3 = ชื่อขั้นตัวกลาง").toContainText("3. ได้ราคาจาก HQ แล้ว");
  await expect(page.locator('[data-kpi="hq-quoted"]')).not.toContainText("ได้ราคาแล้ว รอทำใบ");

  // ข้อ 14 — หน้าหลัก › สัดส่วนตามขั้นการขาย: ทุกแถว (ขั้น 1–4 + ปิดไม่สำเร็จ) กดแล้วรายการกรองเฉพาะขั้นนั้น จำนวนตรงตัวเลขบนแถวเป๊ะ
  //   (บอสสั่ง 2 ธ.ค. 69 · เดิมทุกแถวไป /leads เฉย ๆ = รายการเปิดอยู่ 10 แถว ไม่ตรงเลขบนแถว)
  for (const [n, ชื่อ, คาด] of จำนวนตามขั้น) {
    await page.goto(`${DEALER_ORIGIN}/dashboard`, { waitUntil: "domcontentloaded" });
    await settle(page);
    const แถว = page.locator(`[data-deal-stage-chart] button[title="ดูลูกค้าเป้าหมายขั้น ${ชื่อ}"]`);
    await expect(แถว, `มีแถว ${ชื่อ}`).toBeVisible({ timeout: 25_000 });
    const ข้อความ = (await แถว.innerText()).replace(ชื่อ, "").replace(/\s+/g, "");
    const บนแถว = Number(/^(\d+)/.exec(ข้อความ)?.[1]);
    expect(บนแถว, `ตัวเลขบนแถว ${ชื่อ} = ข้อมูลที่วางไว้`).toBe(คาด);
    await แถว.click();
    await expect(page).toHaveURL(new RegExp(`/leads\\?stage=${n}$`));
    await settle(page);
    await page.getByRole("button", { name: "ตาราง", exact: true }).click();
    await expect(ตาราง(page), `กด ${ชื่อ}: รายการ = ตัวเลขบนแถว (${บนแถว})`).toHaveCount(บนแถว, { timeout: 20_000 });
    for (const t of await ตาราง(page).allInnerTexts()) expect(t, `กด ${ชื่อ}: ทุกแถวเป็นขั้นนั้น`).toContain(ชื่อ);
  }
  assertNoErrors(errs, "รอบที่ 2 ข้อ 14/15/27");
});

test("[r2·dealer] ข้อ 23: มูลค่าใบ ฿12,345,678 ไม่ถูกตัดที่จอ 1366 · แท็บเล็ต 768 ตารางกว้างขั้นต่ำ 960 (เลื่อนในกล่อง)", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/quotations`, { waitUntil: "domcontentloaded" });
  await settle(page);
  const ช่อง = page.locator("td", { hasText: "12,345,678" });
  await expect(ช่อง).toBeVisible({ timeout: 25_000 });
  const ล้น = await ช่อง.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(ล้น, "ช่องมูลค่าต้องไม่ล้น (ถูกตัดเป็น …)").toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 768, height: 1024 });
  const ตารางใบ = ช่อง.locator("xpath=ancestor::table[1]");   // ตารางที่มีใบของข้อนี้ (ไม่หยิบตารางแรกของหน้า)
  await expect.poll(() => ตารางใบ.evaluate(el => el.getBoundingClientRect().width), { message: "แท็บเล็ต: ตารางไม่ถูกบีบตามจอ" }).toBeGreaterThanOrEqual(960);
});

test("[r2·dealer] ข้อ 25/30: มือถือ 390 ปุ่มท้ายแถวไม่ถูกบีบ · ฟอร์มตั้งค่า 1 คอลัมน์ · ลูกศรปฏิทินมีชื่อ", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/leads`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("button", { name: "ตาราง", exact: true }).click();
  const ปุ่มดู = ตาราง(page).filter({ hasText: `ZZTEST-รอบ2-${สาขา.รหัส}-ลีด0` }).getByRole("button", { name: "ดูรายละเอียด", exact: true });   // ไม่พึ่งแท็กใหม่ — วัดบนโค้ดเดิมได้
  await expect(ปุ่มดู).toBeVisible({ timeout: 25_000 });
  const กล่อง = await ปุ่มดู.boundingBox();
  expect(กล่อง?.width ?? 0, "ปุ่มรูปตากว้างพอกด (เดิม 15px)").toBeGreaterThanOrEqual(28);

  await page.goto(`${DEALER_ORIGIN}/settings`, { waitUntil: "domcontentloaded" });
  await settle(page);
  const ชื่อบริษัท = page.locator("#is-company");
  await expect(ชื่อบริษัท).toBeVisible({ timeout: 25_000 });
  const ช่องชื่อ = await ชื่อบริษัท.boundingBox();
  expect(ช่องชื่อ?.width ?? 0, "ช่องชื่อบริษัทเต็มแถว (เดิม 2 คอลัมน์ ~140px)").toBeGreaterThan(250);

  await page.goto(`${DEALER_ORIGIN}/calendar`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "เดือนก่อนหน้า", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("button", { name: "เดือนถัดไป", exact: true })).toBeVisible();
});

test("[r2·dealer] ข้อ 20/29: กระดิ่งไม่ขึ้น นัดหมายวันนี้ ของวันก่อน · เพิ่มอีเมลช่องว่างบอกให้พิมพ์", async ({ page }) => {
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/dashboard`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("button", { name: "การแจ้งเตือน", exact: true }).click();
  const แถว = page.locator('[data-notif-kind="appointment_due"]').filter({ hasText: "ZZTEST-รอบ2 นัดเก่า" });
  await expect(แถว).toBeVisible({ timeout: 25_000 });
  await expect(แถว, "แจ้งเตือนของ 3 วันก่อน ไม่ใช่ ‘วันนี้’").not.toContainText("นัดหมายวันนี้");
  await expect(แถว).toContainText("นัดหมาย");

  await page.keyboard.press("Escape");
  await page.goto(`${DEALER_ORIGIN}/settings`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("tab", { name: "การแจ้งเตือน", exact: true }).or(page.getByRole("button", { name: "การแจ้งเตือน", exact: true })).last().click();
  await page.getByRole("button", { name: "เพิ่มอีเมล", exact: true }).click({ timeout: 25_000 });
  await expect(page.getByRole("alert").filter({ hasText: "พิมพ์อีเมลก่อนกดเพิ่ม" }), "ช่องว่าง = บอกให้พิมพ์").toBeVisible();
  await expect(page.getByText("(ว่าง)”"), "ไม่ขึ้น “(ว่าง)” รูปแบบอีเมลไม่ถูกต้อง").toHaveCount(0);
});

test("[r2·hq] ข้อ 24/22/26/17: แถบบนทึบ · แถบจังหวัดอัปเดตเมื่อเพิ่มผู้สนใจ · วันที่ใบค่าแฟรนไชส์เป็นวันไทย · กล่องยืนยันส่งข้อมูลบริษัท", async ({ page }) => {
  const errs = watchErrors(page);
  const sb = await db(ADMIN);
  const ชื่อ = specNS("รอบ2-จังหวัด");
  await loginUI(page, HQ_ORIGIN, "/hq/prospects", ADMIN);
  await settle(page);

  // ข้อ 24 — แถบบนทึบ
  const พื้น = await page.locator("header.erp-topbar").evaluate(el => getComputedStyle(el).backgroundColor);
  expect(พื้น, "แถบบนต้องทึบ (เดิม rgba(255,255,255,.86))").toBe("rgb(255, 255, 255)");

  // ข้อ 22 — จังหวัดที่ไม่มีดีลเลอร์และยังไม่อยู่ในแถบ → เพิ่มผู้สนใจจังหวัดนั้น → แถบขึ้นเองไม่ต้องโหลดหน้าใหม่
  const แถบ = page.getByTestId("provinces-no-dealer");
  await expect(แถบ).toBeVisible({ timeout: 25_000 });
  const ก่อน = (await แถบ.textContent()) ?? "";
  const มีดีลเลอร์ = รันSQLในฐาน(`select string_agg(distinct p, ',') from (select province p from public.dealers where status = 'active' union select province from public.dealer_territories) x;`) ?? "";
  const ภาคของ: Record<string, string> = { แม่ฮ่องสอน: "เหนือ", น่าน: "เหนือ", นราธิวาส: "ใต้", สตูล: "ใต้", ยะลา: "ใต้", บึงกาฬ: "อีสาน", อำนาจเจริญ: "อีสาน", ตาก: "ตะวันตก" };
  const จังหวัด = Object.keys(ภาคของ).find(p => !ก่อน.includes(p) && !มีดีลเลอร์.includes(p));
  expect(จังหวัด, "ขาดข้อมูล: ทุกจังหวัดที่เตรียมไว้มีดีลเลอร์/อยู่ในแถบแล้ว — เพิ่มจังหวัดในรายการ").toBeTruthy();
  await page.getByRole("button", { name: "เพิ่มผู้สนใจ", exact: true }).first().click();
  const ฟอร์ม = page.getByRole("dialog", { name: "ข้อมูลผู้สนใจ", exact: true });
  await ฟอร์ม.locator("#pr-name").fill(ชื่อ);
  await ฟอร์ม.locator("#pr-phone").fill(เบอร์ทดสอบ());
  await ฟอร์ม.locator("#pr-region").selectOption(ภาคของ[จังหวัด!]);
  await ฟอร์ม.locator("#pr-province").selectOption(จังหวัด!);
  await ฟอร์ม.getByRole("button", { name: "เพิ่มผู้สนใจ", exact: true }).click();
  const แถวใหม่ = await waitRow<{ id: number }>(sb, "dealer_prospects", { name: ชื่อ });
  try {
    await expect(แถบ, "แถบจังหวัดอัปเดตเองหลังเพิ่มผู้สนใจ (เดิมต้องโหลดหน้าใหม่)").toContainText(จังหวัด!, { timeout: 20_000 });

    // ข้อ 17 — กล่องยืนยัน "ส่งข้อมูลบริษัทแล้ว" ไม่บอกว่าย้อนไม่ได้ (มีปุ่มยกเลิกงานล่าสุด)
    //   ผู้สนใจใหม่ = ขั้น new → งานถัดไปคือบันทึกการติดต่อ · วางขั้น contacted ที่ฐานแล้วเปิดแผงใหม่ให้ปุ่มส่งข้อมูลบริษัทขึ้น
    const { error: ตั้งขั้น } = await sb.from("dealer_prospects").update({ status: "contacted" }).eq("id", แถวใหม่.id);
    expect(ตั้งขั้น).toBeNull();
    await page.goto(`${HQ_ORIGIN}/hq/prospects?open=${แถวใหม่.id}`, { waitUntil: "domcontentloaded" });
    const แผง = page.getByRole("dialog", { name: "ข้อมูลผู้สนใจ", exact: true });
    await แผง.getByRole("tab", { name: /งาน/ }).click({ timeout: 25_000 });
    await แผง.getByRole("checkbox", { name: /ส่งข้อมูลบริษัท/ }).click({ timeout: 25_000 });
    const ยืนยัน = page.getByRole("alertdialog").or(page.getByRole("dialog", { name: /ยืนยันว่าส่งข้อมูลบริษัท/ })).last();
    await expect(ยืนยัน).toContainText("ยกเลิกงานล่าสุด", { timeout: 15_000 });
    await expect(ยืนยัน).not.toContainText("ย้อนขั้นเองไม่ได้");
    await ยืนยัน.getByRole("button", { name: "ยกเลิก", exact: true }).click();

    // ข้อ 26 — ฟอร์มใบค่าแฟรนไชส์: วันที่แสดงเป็นวันไทย พ.ศ. (ค่าที่เก็บยัง YYYY-MM-DD)
    await page.goto(`${HQ_ORIGIN}/hq/prospects?open=${แถวใหม่.id}`, { waitUntil: "domcontentloaded" });
    await แผง.getByRole("tab", { name: /ใบค่าแฟรนไชส์/ }).click({ timeout: 25_000 });
    await แผง.getByRole("button", { name: "ออกใบค่าแฟรนไชส์", exact: true }).click({ timeout: 25_000 });
    const ใบ = แผง.getByRole("region", { name: "ใบค่าแฟรนไชส์", exact: true });
    await expect(ใบ.locator("#pp-date")).toHaveValue(/^\d{4}-\d{2}-\d{2}$/, { timeout: 15_000 });
    const ป้ายวัน = await ใบ.locator("[data-thai-date]").allInnerTexts();
    expect(ป้ายวัน.length, "วันที่เสนอ + มีผลถึง = ช่องวันไทยทั้งคู่").toBe(2);
    for (const t of ป้ายวัน) expect(t, "วันไทย เช่น 2 ธ.ค. 2569").toMatch(/^\d{1,2} \S+ 25\d\d$/);
  } finally {
    await sb.from("dealer_prospects").delete().eq("id", แถวใหม่.id);
  }
  assertNoErrors(errs, "รอบที่ 2 ฝั่ง HQ");
});

test("[r2·dealer] ข้อ 18: รายชื่อผู้รับผิดชอบในฟอร์มเพิ่มลูกค้าเป้าหมายเห็นครบ ไม่ถูกแถบปุ่มบัง", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await loginUI(page, DEALER_ORIGIN, "/login", สาขา.บัญชี);
  await page.goto(`${DEALER_ORIGIN}/leads`, { waitUntil: "domcontentloaded" });
  await settle(page);
  await page.getByRole("button", { name: "เพิ่มลูกค้าเป้าหมาย", exact: true }).first().click();
  const ฟอร์ม = page.getByRole("dialog", { name: "เพิ่มลูกค้าเป้าหมาย", exact: true });
  await ฟอร์ม.getByRole("button", { name: /เลือกผู้รับผิดชอบ/ }).click({ timeout: 25_000 });
  const รายการ = ฟอร์ม.getByText(/^เลือกได้หลายคน/).locator("xpath=../..");   // หัว "เลือกได้หลายคน" › แถวหัว › กล่องรายการทั้งก้อน (ไม่พึ่งแท็กใหม่)
  await expect(รายการ).toBeVisible();
  const ปุ่มบันทึก = ฟอร์ม.getByRole("button", { name: "บันทึก", exact: true });
  // รอจนเลื่อนเสร็จ (requestAnimationFrame) — วัดระยะท้ายรายการถึงแถบปุ่ม ต้อง ≤ 0
  await expect.poll(async () => { const ร = (await รายการ.boundingBox())!; const ป = (await ปุ่มบันทึก.boundingBox())!; return ร.y + ร.height - ป.y; },
    { message: "ท้ายรายการต้องอยู่เหนือแถบปุ่ม บันทึก/ยกเลิก" }).toBeLessThanOrEqual(0);
});


test("[r2·hq] C1 (ข้อ 16): แผงผู้สนใจ › ใบที่ตอบรับมีปุ่ม ไปบันทึกการชำระ → หน้าใบค่าแฟรนไชส์เปิดใบนั้น (บันทึกเงินที่เดียว)", async ({ page }) => {
  const errs = watchErrors(page);
  const sb = await db(ADMIN);
  const ชื่อ = specNS("รอบ2-ไปชำระ");
  const { data: pr, error } = await sb.from("dealer_prospects").insert({ phone: เบอร์ทดสอบ(), name: ชื่อ, status: "considering" }).select("id").single();
  expect(error).toBeNull();
  const prospectId = (pr as { id: number }).id;
  try {
    const { data: ใบ, error: ใบErr } = await sb.from("dealer_package_proposals")
      .insert({ ...ช่องใบครบ(), prospect_id: prospectId, status: "sent", amount: 90_000 }).select("id").single();
    expect(ใบErr).toBeNull();
    const ใบId = (ใบ as { id: number }).id;
    expect((await sb.from("dealer_package_proposals").update({ status: "accepted" }).eq("id", ใบId)).error).toBeNull();

    await loginUI(page, HQ_ORIGIN, `/hq/prospects?open=${prospectId}`, ADMIN);
    const แผง = page.getByRole("dialog", { name: "ข้อมูลผู้สนใจ", exact: true });
    await แผง.getByRole("tab", { name: /ใบค่าแฟรนไชส์/ }).click({ timeout: 25_000 });
    const ปุ่ม = แผง.getByRole("link", { name: "ไปบันทึกการชำระ", exact: true });
    await expect(ปุ่ม, "ใบที่ตอบรับต้องมีทางไปบันทึกการชำระ (เดิมไม่มี)").toBeVisible({ timeout: 20_000 });
    await ปุ่ม.click();
    await expect(page).toHaveURL(new RegExp(`/hq/proposals\\?open=${ใบId}$`));
    await expect(page.getByRole("button", { name: "บันทึกการชำระ", exact: true }), "หน้าใบค่าแฟรนไชส์เปิดใบนั้นพร้อมช่องบันทึกเงิน").toBeVisible({ timeout: 25_000 });
  } finally {
    await sb.from("dealer_package_proposals").delete().eq("prospect_id", prospectId);
    await sb.from("dealer_prospects").delete().eq("id", prospectId);
  }
  assertNoErrors(errs, "รอบที่ 2 C1");
});
