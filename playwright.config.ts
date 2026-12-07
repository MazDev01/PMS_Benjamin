import { defineConfig, devices } from "@playwright/test";
import { ที่อยู่เว็บ } from "./tests/scenario/sessionPorts";
import path from "node:path";
import { ส่งตัวแนบให้ลูก } from "./tests/scenario/testDbFetchKey";   // โหลด = แนบกุญแจของรอบในคำขอที่ไปฐานทดสอบ (โปรเซสหลัก + ทุก worker)
import { installSocketEvidence } from "./scripts/lib/socketEvidence.mjs";

// /scenario harness — ทดสอบเบราว์เซอร์จริง หลาย persona พร้อมกัน (user / UX / UI)
// โมโนเรโป: `npm run dev` (turbo) สตาร์ท dealer + hq ที่พอร์ตของโฟลเดอร์นี้ (tests/scenario/sessionPorts.ts) · baseURL = HQ
// เพราะเทสต์ส่วนใหญ่ยิง route /hq/* · เทสต์ dealer-only ใช้ DEALER_ORIGIN (funcHelpers.ts)
// reuseExistingServer=true → ถ้ามี dev server รันอยู่แล้วใช้ตัวนั้น ไม่สตาร์ทซ้ำ (กัน .next เขียนทับกัน)
// ── หลักฐานของข้อที่ตก แยกโฟลเดอร์ตามรอบ (บอสสั่ง 15 ต.ค. 69) ─────────────────────────────────────────────
//   เดิมทุกรอบเขียนทับโฟลเดอร์เดียวกัน — hq-quote-flow:120 ตกครั้งแรกในรอบปิดด่าน 3 แล้วหลักฐานถูกรอบหลังลบทิ้ง
//   ตอนนี้: ข้อที่ตกเก็บ trace (มีคำขอเครือข่าย + คำตอบ + ภาพทุกขั้น) และภาพหน้าจอ ไว้ที่โฟลเดอร์ของรอบ (วันเวลา)
//   รหัสรอบตั้งครั้งเดียวใน process หลัก แล้ว worker ได้ค่าเดียวกันผ่าน env · ตัวรันเป็นช่วงตั้งค่าเดียวให้ทุกช่วง
//   ดู trace: npx playwright show-trace <โฟลเดอร์ของข้อ>/trace.zip
// ── โหมดข้อมูลของเว็บที่ใช้ทดสอบ = api เหมือนเว็บจริง (บอสตัดสิน 16 พ.ย. 69) ─────────────────────────────────────────────
//   เดิมเว็บที่ใช้ทดสอบในโฟลเดอร์อ่านโหมดจาก .env.local (supabase) แต่รอบตรวจเต็ม (test-prodbuild) รัน api → ข้อที่ต้องใช้ cookie/เส้นทาง /api/v1
//   ตกในโฟลเดอร์แต่ผ่านในรอบตรวจ (quote-request-files:162 · hq-quote-send-failure:70) · ตั้งตรงนี้ = เซิร์ฟเวอร์ทดสอบ (webServer) + worker + appEnv() ได้ค่าเดียวกัน
//   สั่งโหมดอื่นได้ผ่าน env (เช่น NEXT_PUBLIC_DATA_SOURCE=supabase npx playwright test …) เพื่อเทียบว่าข้อตกบนโหมดนั้นด้วยไหม
process.env.NEXT_PUBLIC_DATA_SOURCE ||= "api";
// ── เว็บโหมดพัฒนาของข้อทดสอบเก็บหน้าที่อุ่นไว้ตลอดการรัน (บอสเลือก ก) อุ่นหน้าก่อนเริ่ม · 7 ธ.ค. 69) ─────────────────────────────
//   next dev ค่าตั้งต้นทิ้งหน้าที่ไม่มีคนเปิดเกิน 60 วิ เก็บแค่ 5 หน้าล่าสุด → ตัวอุ่นเครื่องใน global-setup อุ่นแล้วหน้าหายก่อนข้อทดสอบมาเปิด
//   (หน้าแรก ~18.9 วิ ชิดเพดาน navigationTimeout 20 วิ) · ตัวแปรนี้ให้ next.config เก็บหน้าไว้ (packages/shared/lib/devKeepPages.mjs)
//   รอบตรวจเต็มใช้ next start ไม่มีผล · ข้อทดสอบ tests/unit/devKeepPages.test.ts
process.env.PMS_DEV_KEEP_PAGES ||= "1";
process.env.PMS_RUN_ID ??= new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19).replace(/[:T]/g, "-");
// ── หลักฐานเมื่อการเชื่อมต่อถูกตัด (บอสสั่ง 2 ธ.ค. 69 · scripts/lib/socketEvidence.mjs) ─────────────────────────────────
//   ไฟล์นี้ถูกโหลดในทุกโปรเซส worker → จดคำขอที่ตก ECONNRESET ฯลฯ (ใช้การเชื่อมต่อซ้ำไหม · ว่างมากี่ ms · คำขอก่อนหน้าบน worker)
//   ลง <รอบ>-server/socket-errors.jsonl · ทำเฉพาะรอบที่ test-prodbuild ส่ง PMS_SERVER_LOG_DIR · เก็บของอย่างเดียว ไม่ลองซ้ำ ไม่รอ
installSocketEvidence();

// ── ถือล็อกฐานทดสอบก่อนเปิดเซิร์ฟเวอร์ทดสอบ (26 ต.ค. 69 · ฐานทดสอบเขียนได้เฉพาะผู้ถือล็อก) ─────────────────────────────
//   ได้ล็อก = ได้กุญแจเขียนของรอบใน env → เซิร์ฟเวอร์ (webServer) และ worker ที่เปิดหลังจากนี้ได้กุญแจด้วย
//   global-setup ขอเร็วไม่ทัน (เซิร์ฟเวอร์เปิดก่อน global-setup) · เฉพาะตอนรันข้อทดสอบจริง — แสดงรายการ/ตัวขยายของ VS Code ไม่ขอล็อก
// ข้อทดสอบห้ามแตะฐาน dev (บอสสั่ง 26 ต.ค. 69) — สั่งรันจากหน้าต่างที่เปิด npm run dev ค้างไว้ env อาจชี้ฐาน dev
if (process.env.PMS_DB_TARGET === "dev" || /:57321/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")) {
  throw new Error("⛔ ชุดทดสอบชี้ฐาน dev — ข้อทดสอบใช้ฐานทดสอบเท่านั้น (เปิดหน้าต่างใหม่ที่ไม่ได้รัน npm run dev)");
}
if (!process.env.TEST_WORKER_INDEX && !process.env.PMS_TESTDB_LOCK_HELD && process.argv.includes("test") && !process.argv.includes("--list")) {
  // ตัวตั้งค่าโหลดแบบ CommonJS ดึงไฟล์ล็อก (ESM ใช้ import.meta) ตรง ๆ ไม่ได้ → คำสั่งช่วยขอล็อกในนามโปรเซสนี้ (pid ในไฟล์ล็อก = โปรเซสนี้)
  //   แล้วเอากุญแจของรอบมาใส่ env · จบ = ปล่อยด้วยคำสั่งช่วย (ตายกลางทาง = ล็อกค้างที่คนถัดไปเก็บกวาดเอง แล้วกุญแจถูกสุ่มใหม่)
  const { spawnSync } = require("node:child_process") as typeof import("node:child_process");
  const คำสั่งล็อก = path.join(__dirname, "scripts/testdb-lock-cli.mjs");
  const ได้ = spawnSync(process.execPath, [คำสั่งล็อก, "acquire", "--pid", String(process.pid), "--job", "playwright (ข้อทดสอบ)",
    "--wait", process.env.PMS_TESTDB_LOCK_WAIT ?? "0"], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (ได้.status !== 0) process.exit(ได้.status ?? 1);
  const กุญแจ = JSON.parse(ได้.stdout) as Record<string, string>;
  Object.assign(process.env, กุญแจ);
  let ปล่อยแล้ว = false;
  const ปล่อย = () => {
    if (ปล่อยแล้ว) return; ปล่อยแล้ว = true;
    spawnSync(process.execPath, [คำสั่งล็อก, "release", "--token", กุญแจ.PMS_TESTDB_LOCK_HELD, "--key", กุญแจ.PMS_TESTDB_PG_PASSWORD], { stdio: "ignore" });
  };
  process.on("exit", ปล่อย);
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { ปล่อย(); process.exit(130); });
}
ส่งตัวแนบให้ลูก();   // worker: NODE_OPTIONS ถูก playwright ตั้งทับ — ใส่ตัวแนบกลับให้โปรแกรมลูกที่ข้อทดสอบเปิด

export default defineConfig({
  testDir: "./tests/scenario",
  // ข้อมูลตั้งต้น (ลีด/ใบเสนอราคา/ลูกค้า ติดแท็ก ZZTEST-BASE) สำหรับกลุ่มเทสต์ที่แค่ "เปิดหน้าไปดู"
  // ไม่ได้สร้างข้อมูลเอง (hq-quotations/redesign/ui/ux/user/scenario-fixes) — DB จริงว่างเปล่า
  // ก่อนหน้านี้กลุ่มนี้พึ่ง mock.ts (local mode) ซึ่งใช้ไม่ได้แล้วเพราะแอปรันโหมด supabase จริง
  globalSetup: "./tests/scenario/global-setup.ts",
  globalTeardown: "./tests/scenario/global-teardown.ts",
  // เก็บ artifact ไว้ใน node_modules/.cache — ที่เดิม (test-results/) อยู่ในโปรเจกต์
  // ทุกครั้งที่เทสต์เขียนไฟล์ dev server จะเห็นไฟล์เปลี่ยนแล้ว recompile ทั้งหน้า → เทสต์เจอ 404 กลางคัน
  //   ช่วงของตัวรันเป็นช่วง (chromium/safari/…) ได้โฟลเดอร์ย่อยของตัวเอง — Playwright ล้าง outputDir ทุกครั้งที่เริ่ม
  //   ใช้โฟลเดอร์เดียวกันทั้งรอบ = ช่วงหลังลบหลักฐานของช่วงก่อน (รอบปิดด่าน 4 · 15 ต.ค. 69 โฟลเดอร์ว่างทั้งที่มีข้อตก)
  outputDir: `node_modules/.cache/playwright-results/${process.env.PMS_RUN_ID}${process.env.PMS_RUN_STAGE ? `/${process.env.PMS_RUN_STAGE}` : ""}`,
  // ⛔ ห้ามเปิด fullyParallel — เคยเปิดไว้แล้วทำให้ผลเทสต์เชื่อไม่ได้ (พิสูจน์แล้ว 6 ส.ค. 69)
  //
  // fullyParallel=true แจกเทสต์ "ในไฟล์เดียวกัน" ไปคนละ worker ได้ แต่ Playwright รัน
  // beforeAll/afterAll ของไฟล์ "ครั้งหนึ่งต่อ worker" → worker ที่ทำส่วนของตัวเองจบก่อน
  // จะยิง afterAll (= cleanup ลบข้อมูลทดสอบของไฟล์นั้นทั้งช่อง) ทั้งที่เทสต์ตัวช้าของไฟล์เดียวกัน
  // ยังทำงานอยู่บน worker อื่น → ข้อมูลที่เทสต์นั้นเพิ่งสร้างหายกลางคัน แล้วล้มแบบดูเหมือนบั๊กจริง
  //
  // หลักฐาน: upload-and-duplicate (workers=3) beforeAll ยิง 3 ครั้งตอนเริ่มพร้อมกัน แต่ afterAll
  //   ยิงที่วินาที 13 / 17 / 19 ระหว่างที่เทสต์ "กดบันทึกรัว" (รอแถวได้ถึง 60s) ยังค้างอยู่
  //   → แถวหายทั้งที่ waitRow เพิ่งเจอ (นับได้ 0) หรือไม่โผล่มาเลย · รัน workers=1 ผ่านทุกครั้ง
  //
  // false = ไฟล์ยังรันขนานกันข้าม worker เหมือนเดิม (ความเร็วส่วนใหญ่ยังอยู่) แต่เทสต์ในไฟล์เดียวกัน
  // อยู่ worker เดียวเรียงกัน → beforeAll/afterAll อย่างละครั้งเดียวต่อไฟล์ ตามที่ cleanup ออกแบบไว้
  // (ไม่ใช้ describe.configure({mode:"serial"}) เพราะโหมดนั้นจะข้ามเทสต์ที่เหลือทันทีที่มีตัวล้ม
  //  = ซ่อนผลตรวจที่เหลือ ซึ่งตรงข้ามกับสิ่งที่ต้องการตอนตรวจรับระบบ)
  fullyParallel: false,
  workers: 3, // 3 ไฟล์ทำงานพร้อมกัน
  // รันซ้ำ 1 ครั้งเฉพาะเทสต์ที่ล้ม — ไม่ใช่การกลบบั๊ก:
  //   ชุด supabase รันหลาย spec ขนานกัน ถล่ม dev server ตัวเดียวที่คอมไพล์ route ครั้งแรกไปด้วย
  //   test แรกที่แตะ route เย็น ๆ ใต้ 3 browser พร้อมกันเลยช้าเกิน timeout เป็นครั้งคราว (latency ของสภาพทดสอบ)
  //   บั๊กจริงจะล้มทั้งครั้งแรกและครั้งรัน (retry ไม่ช่วย) · เฉพาะ latency ชั่วคราวเท่านั้นที่ผ่านตอน retry
  retries: 1,
  timeout: 30_000,
  // 8 วินาทีตึงเกินไปสำหรับสภาพทดสอบจริง (3 เบราว์เซอร์ + เซิร์ฟเวอร์โหมดพัฒนา + ฐานข้อมูลบนคลาวด์)
  //   เทสต์ที่ล้มสลับหน้ากันไปมาทุกรอบล้วนล้มด้วย "รอ 8 วินาทีแล้วยังไม่ขึ้น" ไม่ใช่ผลที่ผิด (26 ส.ค. 69)
  //   ขยับเป็น 12 วินาที — บั๊กจริงล้มทุกค่า timeout อยู่แล้ว ตัวเลขนี้จึงไม่กลบบั๊ก แค่ตัดเสียงรบกวน
  expect: { timeout: 12_000 },
  // ชื่อข้อไม่นิ่ง (ตกครั้งแรก ผ่านตอนรันซ้ำ) ท้ายผลทุกครั้งที่รัน (บอสสั่ง 11 พ.ย. 69 · tests/reporters/flaky-names.ts)
  // + หลักฐานตอนตก: server-log.txt ข้าง trace/ภาพหน้าจอ เมื่อรันผ่าน test-prodbuild (บอสสั่ง 12 พ.ย. 69 · tests/reporters/failure-evidence.ts)
  reporter: [["list"], ["./tests/reporters/flaky-names.ts"], ["./tests/reporters/failure-evidence.ts"]],
  use: {
    baseURL: ที่อยู่เว็บ.hq,
    headless: true,
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",          // เก็บเฉพาะครั้งที่ตก (รวมครั้งแรกของข้อที่ไม่นิ่ง) — ผ่านแล้วลบทิ้ง
    screenshot: "only-on-failure",
    actionTimeout: 8_000,
    navigationTimeout: 20_000,
  },
  // ── แยก "ชุดทดสอบโหลดหนัก" ออกไปรันทีหลัง ห้ามรันคาบเกี่ยวกับชุดอื่น ────────────────
  //
  // ปัญหา (ผลตรวจสอบระบบ 7 ส.ค. 69 · M-3): รันชุดเต็มแล้วตกไม่ซ้ำข้อกันทุกรอบ 0–11 ข้อ
  //   ไล่แก้ต้นเหตุไปแล้ว 5 อย่าง (ล็อกอินถี่เกิน · ตัวเก็บกวาดไล่ลบข้อมูลรอบรันซ้ำ ·
  //   ตารางแบ่งหน้าไม่ค้นหาก่อน 2 จุด · อ่านตัวเลขก่อนข้อมูลมาถึง) แต่ยังเหลือเรื่องเชิงโครงสร้าง
  //
  // ตัวการที่ใหญ่ที่สุดที่เหลือคือ multi-dealer-stress: สร้างตัวแทนจริง 10 ราย เปิดเบราว์เซอร์
  //   10 บริบทพร้อมกัน แล้วให้ทุกรายเขียนข้อมูลรัว ๆ — ถล่ม dev server ตัวเดียวที่ชุดอื่นใช้อยู่ด้วย
  //   ชุดอื่นที่กำลังรอข้อมูลหรือรอหน้าจอจึงช้าเกิน timeout เป็นครั้งคราว (จับได้จากบันทึกทุกรอบ:
  //   ข้อที่ตกมักอยู่ในช่วงเวลาเดียวกับที่ชุดนี้กำลังทำงาน)
  //
  // แยกเป็นคนละ project + ให้ขึ้นกับ project หลัก = Playwright รันชุดหลักให้จบก่อนแล้วค่อยรันชุดนี้
  //   ชุดโหลดหนักจึงได้เครื่องทั้งเครื่อง และชุดอื่นไม่ต้องแย่งทรัพยากรกับมัน
  //   (ไม่ได้ลดความเข้มของการทดสอบเลย — ยังรัน 10 ตัวแทนพร้อมกันเหมือนเดิมทุกประการ)
  // ── ทุกโปรเจกต์พึ่งแค่ "setup" (บอสสั่ง 14 ต.ค. 69 · ปิดด่าน 3) ─────────────────────────────────────────────
  //   เดิม safari/stress พึ่งผลของ chromium → chromium ตกข้อเดียว 18 ข้อไม่ได้รันเลยโดยไม่มีใครเห็น
  //   ลำดับที่ต้องการ (stress ไม่แย่งเครื่อง) คุมที่ตัวรันเป็นช่วง scripts/test-prodbuild.mjs
  //   ⚠️ สั่ง `npx playwright test` ทุกโปรเจกต์พร้อมกันเอง = stress คาบเกี่ยวกับชุดอื่น → ใช้ตัวรันเป็นช่วงเสมอตอนปิดด่าน
  //   (ชุด price-switch ถูกลบ 16 ต.ค. 69 — เอาแม่แบบออกทั้งระบบ ไม่มีราคาแม่แบบให้ซ่อนแล้ว · ดู no-template.spec.ts)
  //   ตัวตรวจ scripts/check-e2e-ran.mjs ตกถ้ามีข้อที่ไม่ได้รัน/ถูกข้ามโดยไม่มีเหตุผลเขียนไว้ในโค้ด
  projects: [
    {
      name: "setup",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /setup-ready\.spec\.ts/,
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: [/(multi-dealer-stress|setup-ready|hq-recruit-settings|hq-prospects|franchise-recruit-flow|hq-overview|hq-dashboard|no-template|func-dealer-settings|hq-settings-backup-excel|hq-vat-not-override|goal-vs-allocated|hq-customer-total-one-rule|kpi-cards|hq-quote-requests-ux|numbers-consistency)\.spec\.ts/, /-tool\.spec\.ts$/],
      dependencies: ["setup"],
    },
    {
      // ── ข้อทดสอบเครื่องมือ (*-tool.spec.ts) — ไม่ใช้เว็บ/ฐานทดสอบ (โฟลเดอร์จำลอง · ฐานจำลองแยก · build ลงโฟลเดอร์ของตัวเอง) ──
      //   รอบตรวจเต็มรันช่วงนี้ "พร้อมกับ" ช่วง chromium (บอสสั่งเร่ง 28 ต.ค. 69 · scripts/test-prodbuild.mjs)
      //   ⚠️ ข้อที่ใช้ฐานทดสอบหรือเว็บของรอบตรวจ ห้ามตั้งชื่อ *-tool.spec.ts (จะรันชนกับ chromium)
      name: "tools",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /-tool\.spec\.ts$/,
      workers: 1,
    },
    {
      // ── ไฟล์ที่แก้ค่าตั้งค่ากลางของ HQ ชุดเดียวกัน — รันทีละไฟล์ ─────────────────────────────────
      // hq-recruit-settings / hq-prospects แก้ค่าตั้งหาดีลเลอร์ (hq_recruit_settings) แถวเดียวกัน · แยกโปรเจกต์ workers: 1 = ไม่มีวันคาบเกี่ยวกัน
      //   (dealer-package-target ลบแล้ว 25 พ.ย. 69 — แพ็กเกจเอาออกทั้งฟีเจอร์ · quote-requests-status-select ไม่มีไฟล์แล้ว)
      name: "hq-settings",
      use: { ...devices["Desktop Chrome"] },
      // no-template · func-dealer-settings แก้แถวตั้งค่าของ RYG (dealer_settings) แถวเดียวกัน — supabase-rls (ช่วง chromium) ลบแถวนั้นทิ้ง
      //   รันขนานกันแล้วข้อ "% บวกตั้งต้น" เห็น 0 แทน 15 (ไม่นิ่งในรอบเต็ม 16 ต.ค. 69) — ย้ายมารันทีละไฟล์หลังช่วง chromium
      // goal-vs-allocated · hq-customer-total-one-rule ตรวจยอดของทุกสาขาทั้งเครือ (ผลรวมเป้าทุกสาขา · ยอดซื้อทุกลูกค้า = ใบตอบรับ)
      //   ใช้สาขาของข้อแทนไม่ได้ (สิ่งที่ตรวจคือยอดรวมทุกสาขา) — รันพร้อมข้อที่สร้างสาขา/ปิดการขายไม่ได้ จึงรันทีละไฟล์ (29 ต.ค. 69 · คิวข้อ 3)
      // kpi-cards (ข้อ ทุกหน้า HQ) · hq-quote-requests-ux (การ์ด 4 ใบ) อ่านตัวเลขทั้งเครือโดยออกแบบ (หน้าไม่มีตัวกรองสาขา) — บอสตัดสิน 29 ต.ค. 69:
      //   รันทีละไฟล์ ไม่มีข้ออื่นเขียนพร้อมกัน ตรวจตรงเป๊ะได้เหมือนเดิม ไม่ลดสิ่งที่ตรวจ
      // numbers-consistency หัวการ์ด "ยอดขายรวมทั้งเครือ" = ผลบวกใบตอบรับทั้งเครือ (การ์ดทั้งเครือโดยออกแบบ · กรองสาขาแล้วเป็นการ์ดคนละใบ) — ทีละไฟล์ (29 ต.ค. 69)
      // quote-requests-status-select วัดความเร็วเปิดหน้า (เกณฑ์ 1 วิ) — ต้องรันตอนไม่มีข้ออื่นแย่งเครื่อง (รันเดี่ยว 0.2–0.3 วิ · รันพร้อม 3 worker ~2 วิ) ไม่เพิ่มเกณฑ์ (29 ต.ค. 69)
      // hq-settings-backup-excel นำไฟล์สำรองกลับ = เขียนทับค่าตั้งเครือทั้งชุด (ผู้รับอีเมล · เหตุผลไม่สำเร็จ · ข้อมูลบริษัท · เป้า)
      //   + บันทึกทะเบียนดีลเลอร์ตามไฟล์ (เป้าทุกสาขากลับเป็นค่าตอนส่งออก) — รันพร้อมชุดอื่นไม่ได้ (29 ต.ค. 69 · คิวข้อ 3)
      testMatch: /(hq-recruit-settings|hq-prospects|franchise-recruit-flow|hq-overview|hq-dashboard|no-template|func-dealer-settings|hq-settings-backup-excel|hq-vat-not-override|goal-vs-allocated|hq-customer-total-one-rule|kpi-cards|hq-quote-requests-ux|numbers-consistency)\.spec\.ts/,
      workers: 1,
      dependencies: ["setup"],
    },
    {
      // ── Safari (WebKit) — สำหรับผู้ใช้ iPhone / iPad / Mac ──────────────────────
      // ไม่รันทั้งชุด (ช้าและซ้ำกับ Chrome) — เอาเฉพาะ "หน้าหลักเปิดได้ไหม" กับ "จอมือถือไม่ล้น"
      // ซึ่งเป็นจุดที่เอนจินต่างกันจริง (ฟอนต์ · flex/grid · position:sticky · วันที่)
      // สั่งเฉพาะชุดนี้: npx playwright test --project=safari
      name: "safari",
      use: { ...devices["Desktop Safari"] },
      // เอาเฉพาะชุดจอมือถือ — ชุด user/ui ล็อกอินถี่มาก พอรันต่อจาก chromium จะโดน Supabase
      // กันชั่วคราว ("Request rate limit reached") แล้วขึ้นแดงทั้งที่ระบบไม่ได้พัง (เจอจริง 25 ส.ค. 69)
      // อยากรันครบบน Safari ให้สั่งเองตอนต้องการ: npx playwright test --project=safari tests/scenario/ui.spec.ts
      testMatch: /mobile-viewport\.spec\.ts/,
      dependencies: ["setup"],
    },
    {
      name: "stress",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /multi-dealer-stress\.spec\.ts/,
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // turbo dev ตรง (ไม่ใช่ npm run dev ซึ่งชี้ฐาน dev · scripts/dev-db.mjs) — สตาร์ท dealer + hq ที่พอร์ตของโฟลเดอร์นี้ ชี้ฐานทดสอบ (.env.local)
    command: "npx turbo dev",
    url: ที่อยู่เว็บ.hq,            // รอ HQ app พร้อม
    // ⚠️ ห้ามเปิด reuseExistingServer — เคยทำให้ผลเทสต์หลอกมาแล้ว
    //
    // NEXT_PUBLIC_* ถูกฝังลงบันเดิลตอนสตาร์ตเซิร์ฟเวอร์ ไม่ได้อ่านใหม่ตอนรัน
    // ถ้าสลับ NEXT_PUBLIC_DATA_SOURCE ใน .env.local แล้วใช้เซิร์ฟเวอร์ตัวเดิมต่อ
    // เทสต์จะยิงใส่แอปที่ยังเป็นโหมดเก่า → "ผ่าน/ไม่ผ่าน" ไม่ตรงกับสิ่งที่ตั้งใจวัด
    // (เคยหลงสรุปว่าปฏิทินไม่แสดงนัด ทั้งที่กำลังวัดแอปโหมด local ซึ่งอ่านชุดตัวอย่าง)
    //
    // อีกกรณี: รันสองชุดพร้อมกัน ชุดที่จบก่อนจะปิดเซิร์ฟเวอร์ที่อีกชุดใช้อยู่
    // → ERR_CONNECTION_REFUSED กลางคัน
    reuseExistingServer: false,
    timeout: 180_000,            // คอมไพล์ครั้งแรกนานได้
    stdout: "ignore",
    stderr: "pipe",
  },
});
