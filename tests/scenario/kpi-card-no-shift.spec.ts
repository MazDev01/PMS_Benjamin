import { test, expect, type Page, type Route } from "@playwright/test";
import { open } from "./helpers";
import { REAL_BACKEND } from "./supabaseEnv";

// ── การ์ดตัวเลขด้านบนตอนกำลังโหลดต้องสูงเท่าตอนมีข้อมูล · ตารางข้างล่างไม่เลื่อน (บอสสั่ง 30 พ.ย. 69 · เลือก ก) ──────────────
//   เหตุจริง รอบตรวจ deploy40 (edge-cases-sales:104 · trace): การ์ดโหลดเสร็จแล้วสูงขึ้น ดันตารางลง ~20 px ระหว่างกดรูปตา → กดพลาด แผงไม่เปิด
//   ต้นเหตุ: การ์ดตัวกลาง (KpiCard) ตอนยังไม่มีตัวเลขไม่วาดบรรทัดหน่วยใต้ตัวเลข · ข้อมูลมา = บรรทัดหน่วยโผล่
//   วิธีวัด: กั้นคำขอตัวเลขการ์ด (POST /api/v1/metrics?k=kpiCards) ไว้ → การ์ดอยู่สถานะกำลังโหลด ("—") → วัดแถวการ์ด + สิ่งถัดลงไป
//     → ปล่อยคำขอ → รอการ์ดมีตัวเลข → วัดซ้ำ · ต้องไม่ขยับเกิน 1 px · ทุกหน้าใช้การ์ดตัวกลางเดียวกัน (ดีลเลอร์ + HQ)
//   ตกบนโค้ดเดิม: แถวการ์ดสูงขึ้น ~20 px หลังโหลด · ไม่แตะข้อมูลในฐาน (อ่านอย่างเดียว)
test.skip(() => !REAL_BACKEND, "ต้องมีฐานทดสอบ (ตัวเลขการ์ดคิดที่ฐาน)");
test.setTimeout(90_000);

/** กั้นคำขอตัวเลขการ์ดทุกครั้งจนกว่าจะปล่อย · หลังปล่อยแล้วผ่านทันที */
async function กั้นตัวเลขการ์ด(page: Page) {
  const ค้าง: Route[] = [];
  let ปล่อยแล้ว = false;
  await page.route(/\/api\/v1\/metrics\?k=kpiCards/, r => { if (ปล่อยแล้ว) return r.continue(); ค้าง.push(r); });
  return {
    จำนวนที่กั้น: () => ค้าง.length,
    ปล่อย: async () => { ปล่อยแล้ว = true; for (const r of ค้าง.splice(0)) await r.continue(); },
  };
}

/** ตำแหน่งแถวการ์ด (บน · สูง) และสิ่งถัดลงไป (ตัวกรอง/ตาราง) — px ของจอ */
const วัด = (page: Page) => page.locator("[data-kpi-row]").first().evaluate(แถว => {
  const ถัดไป = แถว.nextElementSibling as HTMLElement | null;
  const r = แถว.getBoundingClientRect();
  return { บน: r.top, สูง: r.height, ถัดไปบน: ถัดไป ? ถัดไป.getBoundingClientRect().top : NaN };
});

for (const [role, path] of [
  ["dealer", "/leads"], ["dealer", "/quotations"], ["dealer", "/customers"],
  ["hq", "/hq/dealers"], ["hq", "/hq/prospects"], ["hq", "/hq/audit"],
] as const) {
  test(`[ui·${role}] ${path}: การ์ดตัวเลขตอนกำลังโหลดสูงเท่าตอนมีข้อมูล · สิ่งที่อยู่ข้างล่างไม่เลื่อน`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });   // ขนาดจอเดียวกับรอบตรวจที่กดพลาด
    const กั้น = await กั้นตัวเลขการ์ด(page);
    await open(page, role, path);
    const การ์ด = page.locator("[data-kpi-row] [data-kpi]");
    await expect(การ์ด, "แถวการ์ด 4 ใบ").toHaveCount(4, { timeout: 30_000 });
    // ตัวเลขยังไม่มา = การ์ดทุกใบเป็น "—" · คำขอตัวเลขถูกกั้นอยู่จริง (ดูแค่สถานะโหลด ไม่อ่านค่าตัวเลข — ไม่ขึ้นกับข้อมูลร่วม)
    const ตัวเลขการ์ด = page.locator("[data-kpi-row] [data-kpi] b");
    await expect(ตัวเลขการ์ด, "การ์ดอยู่สถานะกำลังโหลด (—)").toHaveText(["—", "—", "—", "—"]);
    await expect.poll(() => กั้น.จำนวนที่กั้น(), { message: "คำขอตัวเลขการ์ดถูกกั้นไว้" }).toBeGreaterThan(0);
    await expect(page.locator("[data-kpi-row] + *").first(), "สิ่งที่อยู่ถัดจากแถวการ์ด").toBeVisible();
    const ก่อน = await วัด(page);

    await กั้น.ปล่อย();
    // ตัวเลขมาแล้ว = การ์ดไม่ได้เป็น "—" ทั้งแถวอีก (ไม่สนว่าเป็นเลขอะไร)
    await expect.poll(() => ตัวเลขการ์ด.allTextContents(), { message: "การ์ดได้ตัวเลขแล้ว", timeout: 30_000 }).not.toEqual(["—", "—", "—", "—"]);
    const หลัง = await วัด(page);

    expect(Math.abs(หลัง.สูง - ก่อน.สูง), `แถวการ์ดสูงเท่าเดิม (ก่อน ${ก่อน.สูง.toFixed(1)} · หลัง ${หลัง.สูง.toFixed(1)} px)`).toBeLessThan(1);
    expect(Math.abs(หลัง.ถัดไปบน - ก่อน.ถัดไปบน), `สิ่งที่อยู่ข้างล่างไม่เลื่อน (ก่อน ${ก่อน.ถัดไปบน.toFixed(1)} · หลัง ${หลัง.ถัดไปบน.toFixed(1)} px)`).toBeLessThan(1);
  });
}
