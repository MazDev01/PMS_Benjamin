import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── คำขอฝั่งผู้ดูแล (adminApi.ts) ต่ออายุใบผ่านเมื่อได้ 401 แล้วยิงซ้ำ (ทดลองใช้เว็บจริงแทนบอส 21 ต.ค. 69) ──
//   เจอบนเว็บจริง: ใช้หน้า HQ จนใบผ่านหมดอายุ แล้วกด "เข้าระบบแทน" → POST /api/admin/dealers/impersonate ตอบ 401 ใช้งานไม่ได้
//   คำขอทั่วไป (apiFetch) ต่ออายุให้อยู่แล้ว · คำขอฝั่งผู้ดูแลยิง fetch ตรง ๆ จึงพัง
// ตัวจำลองลงทะเบียนด้วย vi.doMock ในตัวช่วยโหลด() หลัง vi.resetModules ก่อน import (บอสสั่ง 7 ธ.ค. 69 · รอบ deploy48 ไม่นิ่ง)
//   เดิม: vi.mock บนสุดของไฟล์ + resetModules + adminApi import("./cookieAuth") แบบไดนามิก → รันทั้งชุดบางรอบได้ cookieAuth ตัวจริง
//   ตัวจริงยิง fetch ต่ออายุเข้า fetch ปลอม → ข้อตกด้วยอาการปลายทาง ("ติดต่อระบบไม่ได้" · fetch 2 ครั้ง) ไม่บอกว่าเกิดอะไร
//   ตอนนี้: ตรวจก่อนทุกข้อว่า cookieAuth ที่โหลดได้คือตัวจำลอง → ถ้าไม่ใช่ ตกชัดว่า "ตัวจำลองไม่ถูกใช้"
const caRefresh = vi.fn();
const ที่cookieAuth = "../../packages/shared/lib/cookieAuth";
const ที่client = "../../packages/shared/lib/data/supabase/client";

const ตอบ = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function โหลด() {
  vi.resetModules();
  vi.doMock(ที่cookieAuth, () => ({ caRefresh }));
  vi.doMock(ที่client, () => ({ getSupabase: () => ({}) }));
  vi.stubEnv("NEXT_PUBLIC_DATA_SOURCE", "api");   // เว็บจริงใช้โหมด api (ใบผ่านอยู่ใน cookie)
  const ใช้จริง = (await import("../../packages/shared/lib/cookieAuth")).caRefresh;
  expect(ใช้จริง, "ตัวจำลองไม่ถูกใช้ — cookieAuth ที่ adminApi จะโหลดเป็นตัวจริง (ผลข้อนี้เชื่อไม่ได้)").toBe(caRefresh);
  return await import("../../packages/shared/lib/adminApi");
}

beforeEach(() => { caRefresh.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.doUnmock(ที่cookieAuth); vi.doUnmock(ที่client); });

describe("adminFetch", () => {
  it("401 → ต่ออายุใบผ่าน → ยิงซ้ำแล้วสำเร็จ", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(ตอบ(401)).mockResolvedValueOnce(ตอบ(200, { link: "https://ลิงก์" }));
    vi.stubGlobal("fetch", fetch);
    caRefresh.mockResolvedValue({ user: "ok" });
    const { impersonateDealer } = await โหลด();
    const r = await impersonateDealer("ZZU");
    expect(caRefresh, "ต่ออายุผ่านตัวจำลอง 1 ครั้ง").toHaveBeenCalledTimes(1);
    expect(r).toEqual({ ok: true, link: "https://ลิงก์" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("ต่ออายุไม่สำเร็จ → ไม่ยิงซ้ำ · บอก error ตามจริง", async () => {
    const fetch = vi.fn().mockResolvedValue(ตอบ(401, { error: "ยังไม่ได้เข้าสู่ระบบ" }));
    vi.stubGlobal("fetch", fetch);
    caRefresh.mockResolvedValue(null);
    const { impersonateDealer } = await โหลด();
    const r = await impersonateDealer("ZZU");
    expect(caRefresh, "ต่ออายุผ่านตัวจำลอง 1 ครั้ง").toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("ตอบปกติ → ไม่ต่ออายุ", async () => {
    const fetch = vi.fn().mockResolvedValue(ตอบ(200, { link: "x" }));
    vi.stubGlobal("fetch", fetch);
    const { impersonateDealer } = await โหลด();
    await impersonateDealer("ZZU");
    expect(caRefresh).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
