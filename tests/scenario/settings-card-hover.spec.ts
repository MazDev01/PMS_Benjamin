import { test, expect, type Locator } from "@playwright/test";
import { RYG, skipReason } from "./supabaseEnv";
import { DEALER_ORIGIN, loginUI } from "./funcHelpers";
import { settle } from "./helpers";

// ── การ์ดที่กดได้ในหน้าตั้งค่า (มีลูกศร >) ชี้เมาส์แล้วต้องรู้ว่าเป็นปุ่ม (บอสสั่ง 1 ธ.ค. 69 · ภาพตัวอย่าง) ──
//   ปกติพื้นขาว · ชี้แล้วพื้น/ขอบเท่าปุ่ม "กลับไปหน้าตั้งค่า" (.btn-secondary:hover · ตัวแปร --btn-secondary-hover-bg) · เคอร์เซอร์รูปมือ
//   คลาสกลาง .card-click (globals.css) ตัวเดียว · ตกบนโค้ดเดิม: ชี้แล้วพื้นยังขาว (สีอยู่ใน style ของการ์ด) · ไม่มี data-card-click
//   ตรวจแค่หน้าตา — ใช้บัญชีร่วมได้ (ไม่กดบันทึกอะไร)
test.skip(() => skipReason() !== "", skipReason() || "พร้อมรัน");

const พื้น = (l: Locator) => l.evaluate(e => getComputedStyle(e).backgroundColor);
const ขอบ = (l: Locator) => l.evaluate(e => getComputedStyle(e).borderTopColor);

test("[ui·dealer] ตั้งค่า › การ์ด \"เปลี่ยนอีเมล / รหัสผ่าน\": ชี้แล้วพื้น/ขอบเท่าปุ่มกลับไปหน้าตั้งค่า · เคอร์เซอร์มือ", async ({ page }) => {
  await loginUI(page, DEALER_ORIGIN, "/settings/account", RYG);
  await settle(page);
  // ค่าอ้างอิง: ปุ่ม "กลับไปหน้าตั้งค่า" ตอนชี้
  const กลับ = page.getByRole("button", { name: "กลับไปหน้าตั้งค่า", exact: true });
  await expect(กลับ).toBeVisible({ timeout: 20_000 });
  const ปุ่มปกติ = await พื้น(กลับ);
  await กลับ.hover();
  await expect.poll(() => พื้น(กลับ), { message: "ปุ่มเปลี่ยนสีตอนชี้ (ค่าอ้างอิง)" }).not.toBe(ปุ่มปกติ);
  // ปุ่มมี transition สี: อ่านค่าอ้างอิงหลังภาพเคลื่อนไหวจบ (รอบแรกได้สีกลางทาง rgb(250,250,252) · ไม่ใช้เวลารอคงที่)
  await กลับ.evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
  const ปุ่มชี้ = { พื้น: await พื้น(กลับ), ขอบ: await ขอบ(กลับ) };

  await page.goto(`${DEALER_ORIGIN}/settings`, { waitUntil: "domcontentloaded" });
  await settle(page);
  const การ์ด = page.locator("[data-card-click]").filter({ hasText: "เปลี่ยนอีเมล / รหัสผ่าน" });
  await expect(การ์ด, "การ์ดที่กดได้ใช้คลาสกลาง").toHaveCount(1, { timeout: 20_000 });
  await expect(การ์ด).toHaveClass(/\bcard-click\b/);
  await page.mouse.move(0, 0);
  await expect.poll(() => พื้น(การ์ด), { message: "ปกติพื้นขาว" }).toBe("rgb(255, 255, 255)");
  expect(await การ์ด.evaluate(e => getComputedStyle(e).cursor), "เคอร์เซอร์รูปมือ").toBe("pointer");
  await การ์ด.hover();
  await expect.poll(() => พื้น(การ์ด), { message: "ชี้แล้วพื้นเท่าปุ่มกลับไปหน้าตั้งค่าตอนชี้" }).toBe(ปุ่มชี้.พื้น);
  await expect.poll(() => ขอบ(การ์ด), { message: "ชี้แล้วขอบเท่าปุ่มกลับไปหน้าตั้งค่าตอนชี้" }).toBe(ปุ่มชี้.ขอบ);
});
