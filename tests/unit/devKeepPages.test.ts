import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

// ── ข้อ 3 (บอสเลือก ก) อุ่นหน้าก่อนเริ่ม · 7 ธ.ค. 69): หน้าที่อุ่นไว้ต้องอยู่ตลอดการรันข้อทดสอบ ─────────────
//   next dev ค่าตั้งต้นทิ้งหน้าที่ไม่มีคนเปิดเกิน 60 วิ และเก็บแค่ 5 หน้าล่าสุด → ตัวอุ่นเครื่อง (global-setup) อุ่น 17 หน้า
//   แต่ข้อทดสอบที่มาเปิดทีหลังเจอหน้าที่ถูกทิ้งแล้ว ต้องรอสร้างใหม่ ~18.9 วิ (เพดาน 20 วิ) · ดู packages/shared/lib/devKeepPages.mjs
//   โค้ดเดิม (next.config ไม่มี onDemandEntries) ตกทุกข้อในชุด "ตอนรันข้อทดสอบ"

const ราก = path.resolve(__dirname, "../..");
const ค่าตั้งต้นNext = { maxInactiveAge: 60_000, pagesBufferLength: 5 };

/** จำนวนหน้า (page.tsx) ของแอป — ทุกหน้าต้องเก็บไว้ได้พร้อมกัน */
function นับหน้า(dir: string): number {
  let n = 0;
  for (const ชื่อ of readdirSync(dir)) {
    const p = path.join(dir, ชื่อ);
    if (statSync(p).isDirectory()) n += นับหน้า(p);
    else if (/^page\.(tsx|ts|jsx|js)$/.test(ชื่อ)) n++;
  }
  return n;
}

async function โหลดค่าตั้ง(แอป: "dealer" | "hq", ค่า: string | undefined) {
  vi.resetModules();
  if (ค่า === undefined) delete process.env.PMS_DEV_KEEP_PAGES;
  else process.env.PMS_DEV_KEEP_PAGES = ค่า;
  const mod = await import(`../../apps/${แอป}/next.config.ts`);
  return mod.default as { onDemandEntries?: { maxInactiveAge?: number; pagesBufferLength?: number } };
}

const เดิม = process.env.PMS_DEV_KEEP_PAGES;
afterEach(() => {
  if (เดิม === undefined) delete process.env.PMS_DEV_KEEP_PAGES;
  else process.env.PMS_DEV_KEEP_PAGES = เดิม;
});

describe("เว็บโหมดพัฒนาตอนรันข้อทดสอบ เก็บหน้าที่อุ่นไว้ตลอดการรัน", () => {
  for (const แอป of ["dealer", "hq"] as const) {
    it(`${แอป}: PMS_DEV_KEEP_PAGES=1 → เก็บหน้าอย่างน้อย 6 ชม. และเก็บได้ทุกหน้าของแอปพร้อมกัน`, async () => {
      const c = await โหลดค่าตั้ง(แอป, "1");
      const จำนวนหน้า = นับหน้า(path.join(ราก, `apps/${แอป}/app`));
      expect(จำนวนหน้า, "นับหน้าของแอปไม่ได้").toBeGreaterThan(5);
      const เก็บนาน = c.onDemandEntries?.maxInactiveAge ?? ค่าตั้งต้นNext.maxInactiveAge;
      const เก็บได้ = c.onDemandEntries?.pagesBufferLength ?? ค่าตั้งต้นNext.pagesBufferLength;
      expect(เก็บนาน, "หน้าที่อุ่นไว้ถูกทิ้งหลังไม่มีคนเปิด (ค่าตั้งต้น Next 60 วิ)").toBeGreaterThanOrEqual(6 * 60 * 60 * 1000);
      expect(เก็บได้, `เก็บหน้าได้น้อยกว่าจำนวนหน้าของแอป (${จำนวนหน้า})`).toBeGreaterThanOrEqual(จำนวนหน้า);
    });

    it(`${แอป}: ไม่ตั้งตัวแปร (npm run dev ปกติ · build · เว็บจริง) → ค่าตั้งต้นของ Next ไม่เปลี่ยน`, async () => {
      const c = await โหลดค่าตั้ง(แอป, undefined);
      expect(c.onDemandEntries).toBeUndefined();
    });
  }

  it("playwright.config.ts ตั้ง PMS_DEV_KEEP_PAGES=1 ให้เซิร์ฟเวอร์ทดสอบ · turbo ส่งต่อตัวแปรนี้ (โหมด strict กรองทิ้งถ้าไม่ประกาศ)", () => {
    const pw = readFileSync(path.join(ราก, "playwright.config.ts"), "utf8");
    expect(pw).toMatch(/process\.env\.PMS_DEV_KEEP_PAGES\s*\|\|=\s*"1"/);
    const turbo = readFileSync(path.join(ราก, "turbo.json"), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/[^"\n]*$/gm, "");
    const ส่งต่อ: string[] = JSON.parse(turbo).tasks.dev.passThroughEnv;
    expect(ส่งต่อ).toContain("PMS_DEV_KEEP_PAGES");
  });
});
