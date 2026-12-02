// รันชุดทดสอบเต็มบน "โค้ดแบบที่ขึ้นเว็บจริง" (next build + next start) ไม่ใช่โหมดพัฒนา
//
// ขั้นตอน: build ทั้งสองแอป -> สตาร์ททั้งสองแอปแบบ production -> รอจนพร้อม
//          -> รันชุดทดสอบ -> ปิดเซิร์ฟเวอร์ให้เรียบร้อยเสมอ (แม้เทสต์ล้ม)
//
// ใช้: npm run test:prodbuild
//      npm run test:prodbuild -- tests/scenario/ui.spec.ts     (เจาะไฟล์เดียว)
//      SKIP_BUILD=1 npm run test:prodbuild                      (ใช้ของที่ build ไว้แล้ว)
//      node scripts/test-prodbuild.mjs --build-only             (build อย่างเดียว ไม่ถือล็อกฐาน — ข้อทดสอบ dev-build-separate ใช้)
// ผล build อยู่โฟลเดอร์ของรอบตรวจเอง (.next-test · PMS_TEST_DIST_DIR เปลี่ยนได้) ไม่ใช่ .next ที่ npm run dev ใช้
//   เดิม build ทับ .next ขณะเปิด dev ค้างในโฟลเดอร์เดียวกัน → dev พัง/build ตก "Cannot find module for page" (บอสสั่งแยก 28 ต.ค. 69)
//   next.config ของทั้งสองแอปอ่าน PMS_DIST_DIR · turbo.json ประกาศ PMS_DIST_DIR ให้งาน build (โหมด strict กรองทิ้งถ้าไม่ประกาศ)
//   ข้อทดสอบ: tests/tools/dev-build-separate.test.mjs
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { บันทึกเมื่อผ่าน, ไฟล์บันทึก } from "./lib/migrationGate.mjs";
import { สภาพตอนเริ่ม, บันทึกcommitที่ผ่าน, ไฟล์ยังไม่commit, ไฟล์บันทึกโค้ด } from "./lib/commitGate.mjs";
import { จดรอรับทราบ, เหตุรอรับทราบ, พิมพ์สรุปไม่นิ่ง, ไฟล์รับทราบ, ข้อไม่นิ่งของรอบ } from "./lib/flakyAck.mjs";
import { ขอล็อกฐานทดสอบ } from "./lib/testDbLock.mjs";
import { ป้ายล็อกรอบทดสอบ } from "./lib/gateLockLabel.mjs";
import { พอร์ต, ต้นทาง, ชื่อเซสชัน } from "./lib/session.mjs";
import { ตรวจไม่นิ่งท้ายรอบ, ต้องหาต้นเหตุ } from "./lib/flakyLog.mjs";
import { จดรอบที่ตก, ตรวจรันต่อได้, ลบที่จด, ข้อที่หาย } from "./lib/gateResume.mjs";
import { ไฟล์ทดสอบที่เปลี่ยน, ช่วงก่อนรอบเต็ม, ตัวเลือกก่อนรอบ } from "./lib/gatePrecheck.mjs";
import { ปิดของค้างบนพอร์ต } from "./lib/stalePorts.mjs";
import { ตัดสินพร้อมรันซ้ำ } from "./lib/gateRerun.mjs";
import { อาร์กิวเมนต์psql, คอนเทนเนอร์ as คอนเทนเนอร์ฐานทดสอบ } from "./lib/testDbGuard.mjs";
import { ตรวจก่อนรอบเต็ม, เริ่มรอบ as จดเริ่มรอบ, จบรอบ } from "./lib/roundQueue.mjs";
import { ตรวจใบก่อนรอบเต็ม } from "./lib/migrationOrder.mjs";
import { serverLogDir, attachServerLog } from "./lib/serverLog.mjs";
import { รอฐานทดสอบพร้อม, ค่าเชื่อมต่อ as ค่าเชื่อมต่อฐานทดสอบ, สารบบจากpsql, เพดานวินาทีตั้งต้น } from "./lib/testDbReady.mjs";

const โฟลเดอร์build = process.env.PMS_TEST_DIST_DIR || ".next-test";
if (process.argv.includes("--build-only")) {
  const { PMS_TESTDB_LOCK_HELD: _ไม่ใช้, ...เดิม } = process.env;
  const b = spawnSync("npm", ["run", "build"], { env: { ...เดิม, PMS_DIST_DIR: โฟลเดอร์build }, stdio: "inherit", shell: true });
  process.exit(b.status ?? 1);
}

// ── รอบตรวจเต็มต้องผ่านการอนุมัติของบอสก่อน (บอสสั่ง 5 พ.ย. 69 · scripts/lib/roundQueue.mjs) ─────────────────────────────
//   รอบเต็ม = ไม่ระบุไฟล์ (รวม PMS_GATE_FULL=1 และโหมดรันต่อเฉพาะไฟล์ที่ตกของรอบเดิม) → ต้องปิดรอบแล้ว (round:close หลังบอสตอบ "ตรวจเลย")
//   รายการรอรอบไม่เปลี่ยนหลังปิด · รอบนั้นยังไม่ผ่าน (ใช้ไปแล้ว) — ไม่ผ่าน = หยุดก่อนขอล็อกฐาน/build · ไม่มีตัวแปรแวดล้อมปิดตัวกัน
//   ระบุไฟล์ (ข้อทดสอบของส่วนที่ตัวเองแก้) รันได้เสมอ · ข้อทดสอบ: tests/tools/round-queue.test.mjs
//   โหมดเจาะช่วง prod-live (PMS_GATE_ONLY_LIVE=1 · ทดสอบส่วนตัวของงานที่แก้ชุดเว็บจริง) ไม่ใช่รอบเต็ม — รันได้เสมอ (บอสอนุญาต 5 พ.ย. 69)
//     โหมดนี้ไม่จดเริ่มรอบ · ไม่เข้าโหมดรันต่อ · ไม่ลบผลรอบที่ตกที่จดไว้ · ออกก่อนขั้นจดผลผ่าน (ไม่นับเป็นรอบผ่าน)
const เจาะช่วงprodLive = process.env.PMS_GATE_ONLY_LIVE === "1";
const รอบเต็มของบอส = !เจาะช่วงprodLive && !process.argv.slice(2).some(a => !a.startsWith("--reporter"));
if (รอบเต็มของบอส) {
  // ไฟล์ค้างในโฟลเดอร์ = ไม่เริ่ม (บอสสั่ง 9 พ.ย. 69) — รอบตรวจต้องตรวจโค้ดที่ commit แล้วเท่านั้น · บอกชื่อไฟล์ให้ commit หรือย้ายออกก่อน
  const ค้างก่อนเริ่ม = ไฟล์ยังไม่commit();
  if (ค้างก่อนเริ่ม.length) {
    console.error(`⛔ ไม่เริ่มรอบตรวจเต็ม — มีไฟล์ที่ยังไม่ commit ในโฟลเดอร์ ${ค้างก่อนเริ่ม.length} ไฟล์ (รอบตรวจต้องตรวจโค้ดที่ commit แล้วเท่านั้น):`);
    for (const f of ค้างก่อนเริ่ม.slice(0, 50)) console.error(`   ${f}`);
    if (ค้างก่อนเริ่ม.length > 50) console.error(`   … อีก ${ค้างก่อนเริ่ม.length - 50} ไฟล์`);
    console.error("   commit ไฟล์ที่เป็นงาน (ด้วย pathspec) หรือย้ายไฟล์ที่ไม่ใช่งานออกจากโฟลเดอร์ แล้วเริ่มใหม่");
    process.exit(2);
  }
  const ผลรอบ = ตรวจก่อนรอบเต็ม();
  if (!ผลรอบ.ได้) {
    console.error(`⛔ ไม่เริ่มรอบตรวจเต็ม — ${ผลรอบ.เหตุ}`);
    console.error("   ระหว่างวัน: รันเฉพาะข้อทดสอบของส่วนที่แก้ (npm run test:prodbuild -- <ไฟล์>) แล้วเพิ่มงานเข้ารายการรอรอบ (npm run round:add)");
    process.exit(2);
  }
  // ตัวกันเลขใบ (บอสสั่ง 5 พ.ย. 69 · scripts/lib/migrationOrder.mjs): ใบใหม่ในเครื่องต้องไม่ข้ามลำดับใบบนฐานจริง (ที่ db:push จดไว้)
  //   และตรงกับรายการใบของรอบ (เกิน/ขาด = ไม่เริ่ม) — ไม่ต่อฐานจริงเอง
  const ผลใบ = ตรวจใบก่อนรอบเต็ม({ รอบ: ผลรอบ.รอบ });
  if (!ผลใบ.ได้) {
    console.error(`⛔ ไม่เริ่มรอบตรวจเต็ม — ${ผลใบ.เหตุ}`);
    process.exit(2);
  }
  console.log(`▶ รอบ ${ผลรอบ.รอบ.รอบ}${ผลรอบ.รอบ.เร่งด่วน ? " (เร่งด่วน)" : ""} · บอสตอบ "ตรวจเลย" ${ผลรอบ.รอบ.บอสตอบ} · ${ผลรอบ.รอบ.งาน.length} งาน · ใบ ${(ผลรอบ.รอบ.ใบ ?? []).join(", ") || "ไม่มี"}`);
}

// ── จับเวลาแต่ละช่วง + รันชุดที่ไม่ใช้ฐานร่วมกันพร้อมกัน (บอสสั่งเร่ง 28 ต.ค. 69) ─────────────────────────────────────
//   พร้อมกัน: ตัวตรวจกับดัก ∥ ข้อทดสอบหน่วย ∥ build (หลัง typecheck — typecheck อ่านไฟล์ชนิดที่ build เขียน)
//             ช่วง tools (*-tool.spec.ts ไม่ใช้เว็บ/ฐานทดสอบ) ∥ ช่วง chromium
//   ชุดที่ใช้ฐานทดสอบร่วมกัน (chromium · hq-settings · safari · stress · prod-live) ยังรันทีละช่วงเหมือนเดิม
//   PMS_GATE_PARALLEL=0 = เรียงทีละขั้นแบบเดิม (ใช้วัดเวลาก่อน/หลัง) · ผลเวลาอยู่ test-results/gate-timing.json
const พร้อมกัน = process.env.PMS_GATE_PARALLEL !== "0";
const เริ่มรอบ = Date.now();
let รอคิววินาที = 0;   // เวลารอล็อกฐานทดสอบ (เซสชันอื่นใช้อยู่) — ไม่นับเป็นเวลาทำงานของรอบ
const เวลา = [];
const จับเวลา = async (ช่วง, fn) => {
  const s = Date.now();
  try { return await fn(); } finally { เวลา.push({ ช่วง, วินาที: Math.round((Date.now() - s) / 1000) }); }
};
const สรุปเวลา = () => {
  const รวม = Math.round((Date.now() - เริ่มรอบ) / 1000) - รอคิววินาที;
  console.log(`▶ เวลาแต่ละช่วง (${พร้อมกัน ? "รันพร้อมกัน" : "เรียงทีละขั้น"} · รวม ${(รวม / 60).toFixed(1)} นาที ไม่นับรอคิวฐานทดสอบ ${รอคิววินาที} วิ):`);
  for (const x of เวลา) console.log(`   ${String(x.วินาที).padStart(5)} วิ  ${x.ช่วง}`);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/gate-timing.json", JSON.stringify({ รอบ: PMS_RUN_ID, รอคิววินาที, โหมด: พร้อมกัน ? "พร้อมกัน" : "เรียง", รวมวินาที: รวม, ช่วง: เวลา }, null, 2) + "\n");
};
// รันคำสั่งเบื้องหลัง เก็บข้อความลงไฟล์ (หลายตัวพร้อมกัน = ข้อความไม่ปนกันบนจอ) · ตกแล้วพิมพ์ท้ายไฟล์ให้เห็น
const รันเก็บข้อความ = (ชื่อ, cmd, args, opt) => new Promise(ok => {
  mkdirSync("test-results/gate-logs", { recursive: true });
  const ไฟล์ = `test-results/gate-logs/${ชื่อ.replace(/[^\w-]+/g, "_")}.log`;
  const out = createWriteStream(ไฟล์);
  const p = spawn(cmd, args, { ...opt, shell: true });
  p.stdout.pipe(out); p.stderr.pipe(out);
  p.on("exit", code => out.end(() => ok({ ชื่อ, code: code ?? 1, ไฟล์ })));
});
const พิมพ์ท้าย = (ไฟล์, n = 60) => console.error(readFileSync(ไฟล์, "utf8").split(/\r?\n/).slice(-n).join("\n"));

// commit ที่กำลังตรวจ + ไฟล์ค้างตอนเริ่ม — ผลผ่านผูกกับ commit นี้ (ตัวกัน push ขึ้น monorepo · 22 ต.ค. 69)
const ตอนเริ่ม = สภาพตอนเริ่ม();
if (รอบเต็มของบอส) จดเริ่มรอบ(ตอนเริ่ม.sha);   // รอบที่บอสอนุมัติ → "กำลังตรวจ" (ตก = รันต่อเฉพาะไฟล์ที่ตกในรอบเดิมได้)

// ── รันต่อจากรอบที่ตกเพราะข้อทดสอบ (บอสสั่ง 29 ต.ค. 69 · คิวข้อ 5 · scripts/lib/gateResume.mjs) ─────────────────────────
//   รอบก่อนตกเพราะข้อทดสอบล้วน และตั้งแต่นั้นแก้เฉพาะไฟล์ทดสอบที่ตก → รันเฉพาะไฟล์นั้น + ตัวตรวจ แล้วนับรวมผลเดิม
//   แตะไฟล์อื่น = รันเต็มเหมือนเดิม · PMS_GATE_FULL=1 = บังคับรันเต็ม
const รอบเต็มไม่ระบุไฟล์ = !เจาะช่วงprodLive && !process.argv.slice(2).length;   // เจาะช่วง prod-live ไม่รันต่อ/ไม่ลบผลที่จด
const รันต่อ = รอบเต็มไม่ระบุไฟล์ && process.env.PMS_GATE_FULL !== "1" ? ตรวจรันต่อได้() : { ได้: false, เหตุ: "" };
if (รอบเต็มไม่ระบุไฟล์) {
  if (รันต่อ.ได้) {
    console.log(`▶ โหมดรันต่อ: รอบ ${รันต่อ.จด.sha.slice(0, 7)} ตกเพราะข้อทดสอบ · ตั้งแต่นั้นแก้เฉพาะไฟล์ที่ตก (${รันต่อ.เปลี่ยน.length ? รันต่อ.เปลี่ยน.join(" · ") : "ไม่มีไฟล์เปลี่ยน"})`);
    console.log(`   รันเฉพาะไฟล์ที่ตก ${รันต่อ.จด.ไฟล์ตก.length} ไฟล์ + typecheck + ตัวตรวจกับดัก + ตัวตรวจท้ายรอบ (นับรวมรายงานเดิมทุกช่วง)`);
  } else {
    if (รันต่อ.เหตุ) console.log(`▶ รอบเต็ม (${รันต่อ.เหตุ})`);
    ลบที่จด();   // รอบเต็มรอบใหม่ = ผลรอบที่ตกก่อนหน้าใช้ไม่ได้อีก (ผูกกับรอบเดียว)
  }
}

const MODE = process.env.NEXT_PUBLIC_DATA_SOURCE ?? "api";   // ค่าตั้งต้น = โหมดเดียวกับเว็บจริง
// รหัสรอบเดียวให้ทุกช่วง — หลักฐานข้อที่ตกของรอบนี้อยู่โฟลเดอร์เดียวกัน (playwright.config.ts)
const PMS_RUN_ID = process.env.PMS_RUN_ID ?? new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19).replace(/[:T]/g, "-");
// ── ถือล็อกฐานทดสอบตลอดรอบ (scripts/lib/testDbLock.mjs · 22 ต.ค. 69) — เซสชันอื่นใช้ฐานอยู่ = รอคิว (บอกว่าใคร) ─────────
//   ทุกขั้นย่อย (playwright · prod-live ในเครื่อง · สคริปต์ล้าง) ได้รหัสล็อกทาง env จึงไม่ล็อกซ้ำ/ไม่รอตัวเอง
const ก่อนล็อก = Date.now();
// ป้ายบอกตามจริง: รอบตรวจเต็ม / ทดสอบบางไฟล์ (n ไฟล์) / เจาะช่วง prod-live (คนรวมงานขอ 9 พ.ย. 69 · เดิมเขียน "รอบตรวจเต็ม" ทุกครั้ง)
const ล็อกฐาน = ขอล็อกฐานทดสอบ(ป้ายล็อกรอบทดสอบ({ args: process.argv.slice(2), onlyLive: เจาะช่วงprodLive, sha: ตอนเริ่ม.sha }), { รอนาที: Number(process.env.PMS_TESTDB_LOCK_WAIT || 180) });
รอคิววินาที = Math.round((Date.now() - ก่อนล็อก) / 1000);
// พอร์ตทดสอบของโฟลเดอร์นี้ (โฟลเดอร์หลัก = ค่าใน scripts/lib/ports.json · เซสชันลูก = .pms-session.json)
const พอร์ตทดสอบ = พอร์ต("test"), ที่อยู่ = ต้นทาง("test");
// PMS_LOCAL_HTTP_TEST: เซิร์ฟเวอร์ในเครื่องรันบน http — ให้คุกกี้ใบผ่านไม่ติด Secure (WebKit ทิ้งคุกกี้ Secure บน http · ดู _cookie.ts)
// บันทึกข้อความเซิร์ฟเวอร์ของรอบ (บอสสั่ง 12 พ.ย. 69 · หลักฐานตอนข้อตก — scripts/lib/serverLog.mjs · tests/reporters/failure-evidence.ts)
const บันทึกเซิร์ฟเวอร์ = path.resolve(serverLogDir(PMS_RUN_ID));
const env = { ...process.env, PMS_DIST_DIR: โฟลเดอร์build, NEXT_PUBLIC_DATA_SOURCE: MODE, PMS_RUN_ID, PMS_LOCAL_HTTP_TEST: "1", PMS_SERVER_LOG_DIR: บันทึกเซิร์ฟเวอร์,
  PMS_TESTDB_LOCK_HELD: ล็อกฐาน.token, PMS_DEALER_ORIGIN: ที่อยู่.dealer, PMS_HQ_ORIGIN: ที่อยู่.hq,
  // ที่อยู่แอปที่ฝังตอน build (ลิงก์ข้ามแอป · CORS) = พอร์ตทดสอบของโฟลเดอร์นี้ — ค่าใน env ชนะ .env.local (เซสชันลูกมีพอร์ต dev ในไฟล์นั้น)
  NEXT_PUBLIC_DEALER_APP_URL: ที่อยู่.dealer, DEALER_APP_ORIGIN: ที่อยู่.dealer, NEXT_PUBLIC_HQ_ORIGIN: ที่อยู่.hq };
const แอป = [
  { ชื่อ: "hq", cwd: "apps/hq", port: พอร์ตทดสอบ.hq },
  { ชื่อ: "dealer", cwd: "apps/dealer", port: พอร์ตทดสอบ.dealer },
];

const รอจนพร้อม = async (port, วินาที = 120) => {
  const หมดเวลา = Date.now() + วินาที * 1000;
  while (Date.now() < หมดเวลา) {
    try {
      const r = await fetch(`http://localhost:${port}/api/health`, { signal: AbortSignal.timeout(4000) });
      if (r.ok) return true;
    } catch { /* ยังไม่ขึ้น */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  return false;
};

// ── ปิดเซิร์ฟเวอร์ให้หมดทั้งต้น (15 ต.ค. 69) ─────────────────────────────────────────────────────────────
//   spawn(..., { shell: true }) บน Windows = cmd → npx → node next start · p.kill() ปิดแค่ cmd ตัวบนสุด
//   next start ข้างในค้างถือพอร์ตต่อ → รอบถัดไปสตาร์ทไม่ขึ้น (พอร์ตไม่ว่าง) แต่ตัวเช็กความพร้อมเจอเซิร์ฟเวอร์เก่าตอบแทน
//   ข้อทดสอบทั้งรอบคุยกับ build เก่าที่ไฟล์บนดิสก์ถูกแทนไปแล้ว (หน้าเปล่า · ไฟล์ JS ตอบ 400) — รอบปิดด่านพังทั้งรอบ
const เซิร์ฟเวอร์ = [];
const ปิดทั้งหมด = () => {
  for (const p of เซิร์ฟเวอร์) {
    try {
      if (process.platform === "win32" && p.pid) spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
      else p.kill();
    } catch { /* ปิดไปแล้ว */ }
  }
};
// พอร์ตต้องว่างก่อนสตาร์ท — ไม่ว่าง = มีเซิร์ฟเวอร์ค้าง (ของรอบก่อน/ของคนอื่น) · ห้ามรันต่อเพราะจะทดสอบผิดตัว
const พอร์ตว่าง = port => new Promise(ok => {
  const s = net.createServer().once("error", () => ok(false)).once("listening", () => s.close(() => ok(true)));
  s.listen(port);
});
process.on("exit", ปิดทั้งหมด);
process.on("SIGINT", () => { ปิดทั้งหมด(); process.exit(130); });

// ── ขั้นแรกของรอบปิดด่าน: typecheck + pnpm checks — แดง = หยุดทั้งรอบ (บอสสั่ง 15 ต.ค. 69) ───────────────────────
//   เดิมตัวตรวจกับดักแดงค้างมาตั้งแต่ด่าน 1–2 โดยไม่มีใครเห็น เพราะรอบปิดด่านไม่ได้รันมัน
//   ไม่มีตัวเลือกข้าม · เจาะไฟล์เดียว (ระบุอาร์กิวเมนต์เอง) ไม่ใช่รอบปิดด่าน จึงไม่บังคับ
//   โหมดรันต่อ: ไม่รันข้อทดสอบหน่วย (โค้ดไม่เปลี่ยนจากรอบที่ตก — แตะได้แค่ไฟล์ข้อทดสอบ e2e ที่ตก)
const ขั้นแรก = [["typecheck", "typecheck"], ["ตัวตรวจกับดัก (pnpm checks)", "checks"], ...(รันต่อ.ได้ ? [] : [["ข้อทดสอบหน่วย (vitest)", "test:unit"]])];
const envขั้นแรก = { ...process.env, PMS_TESTDB_LOCK_HELD: ล็อกฐาน.token };
const ทำbuild = !process.env.SKIP_BUILD;
if (!process.argv.slice(2).length && พร้อมกัน) {
  // typecheck ก่อน (อ่านไฟล์ชนิดใน .next-test ที่ build เขียนทับ) แล้ว ตัวตรวจกับดัก ∥ ข้อทดสอบหน่วย ∥ build
  console.log("▶ ขั้นแรก: typecheck");
  const t = await จับเวลา("ขั้นแรก: typecheck", async () => spawnSync("npm", ["run", "-s", "typecheck"], { env: envขั้นแรก, stdio: "inherit", shell: true }));
  if (t.status !== 0) { console.error("❌ typecheck ไม่ผ่าน — ไม่เริ่มรอบปิดด่าน"); process.exit(t.status ?? 1); }
  console.log(`▶ พร้อมกัน: ${ขั้นแรก.slice(1).map(([ชื่อ]) => ชื่อ).join(" · ")}${ทำbuild ? ` · build ทั้งสองแอป (โหมด ${MODE})` : ""} — ข้อความเต็มอยู่ test-results/gate-logs/`);
  const งาน = ขั้นแรก.slice(1).map(([ชื่อ, สคริปต์]) => จับเวลา(`ขั้นแรก: ${ชื่อ}`, () => รันเก็บข้อความ(ชื่อ, "npm", ["run", "-s", สคริปต์], { env: envขั้นแรก })));
  if (ทำbuild) งาน.push(จับเวลา("build", () => รันเก็บข้อความ("build", "npm", ["run", "build"], { env })));
  const ผล = await Promise.all(งาน);
  for (const r of ผล) console.log(`   ${r.code === 0 ? "✓" : "✗"} ${r.ชื่อ}`);
  const ตก = ผล.find(r => r.code !== 0);
  if (ตก) { พิมพ์ท้าย(ตก.ไฟล์); console.error(`❌ ${ตก.ชื่อ} ไม่ผ่าน — ไม่เริ่มรอบปิดด่าน (ข้อความเต็ม ${ตก.ไฟล์})`); process.exit(ตก.code); }
} else {
  if (!process.argv.slice(2).length) {
    // ข้อทดสอบหน่วย (vitest) อยู่ในขั้นแรกด้วย (21 ต.ค. 69) — เดิมไม่ได้รันในรอบปิดด่านเลย ข้อทดสอบของตัวกัน db:push จึงไม่ถูกตรวจก่อนขึ้นระบบ
    for (const [ชื่อ, สคริปต์] of ขั้นแรก) {
      console.log(`▶ ขั้นแรก: ${ชื่อ}`);
      const r = await จับเวลา(`ขั้นแรก: ${ชื่อ}`, async () => spawnSync("npm", ["run", "-s", สคริปต์], { env: envขั้นแรก, stdio: "inherit", shell: true }));
      if (r.status !== 0) { console.error(`❌ ${ชื่อ} ไม่ผ่าน — ไม่เริ่มรอบปิดด่าน`); process.exit(r.status ?? 1); }
    }
  }
  if (ทำbuild) {
    console.log(`▶ build ทั้งสองแอป (โหมด ${MODE}) — ใช้เวลาราว 1 นาที`);
    const b = await จับเวลา("build", async () => spawnSync("npm", ["run", "build"], { env, stdio: "inherit", shell: true }));
    if (b.status !== 0) { console.error("build ไม่ผ่าน — หยุด"); process.exit(b.status ?? 1); }
  }
}

// พอร์ตทดสอบของเซสชันนี้มีโปรเซสค้าง (รอบก่อนถูกหยุดกลางทาง) → ปิดเอง (บอสสั่ง 29 ต.ค. 69 · คิวข้อ 1 · scripts/lib/stalePorts.mjs)
//   เฉพาะพอร์ตของเซสชันนี้ (พอร์ต("test")) — ไม่แตะพอร์ตของเซสชันอื่น · ปิดแล้วยังไม่ว่าง = หยุดเหมือนเดิม
{
  const ไม่ว่าง = [];
  for (const a of แอป) if (!await พอร์ตว่าง(a.port)) ไม่ว่าง.push(a.port);
  if (ไม่ว่าง.length) { ปิดของค้างบนพอร์ต(ไม่ว่าง); await new Promise(r => setTimeout(r, 1500)); }
}
for (const a of แอป) {
  if (!await พอร์ตว่าง(a.port)) {
    console.error(`❌ พอร์ต ${a.port} ถูกใช้อยู่ (มีเซิร์ฟเวอร์ค้าง) — ปิดก่อนแล้วรันใหม่ · ไม่รันต่อเพราะข้อทดสอบจะคุยกับเซิร์ฟเวอร์ผิดตัว`);
    process.exit(1);
  }
}
await จับเวลา("สตาร์ทเซิร์ฟเวอร์", async () => {
  for (const a of แอป) {
    console.log(`▶ สตาร์ท ${a.ชื่อ} แบบ production ที่พอร์ต ${a.port}`);
    // ข้อความของเซิร์ฟเวอร์ลงไฟล์ของรอบ (เดิม stdio "ignore" ทิ้งหมด — ข้อตกเพราะเซิร์ฟเวอร์จึงไม่มีหลักฐาน)
    const p = spawn("npx", ["next", "start", "-p", String(a.port)], { cwd: a.cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: true });
    attachServerLog(p, path.join(บันทึกเซิร์ฟเวอร์, `${a.ชื่อ}.log`), a.ชื่อ);
    เซิร์ฟเวอร์.push(p);
  }
  for (const a of แอป) {
    if (!await รอจนพร้อม(a.port)) { console.error(`${a.ชื่อ} ไม่ขึ้นภายในเวลาที่รอ — หยุด`); ปิดทั้งหมด(); process.exit(1); }
  }
});
// ── ฐานทดสอบพร้อมจริงก่อนข้อแรก (บอสสั่ง 1 ธ.ค. 69 · scripts/lib/testDbReady.mjs) ─────────────────────────────────
//   Kong + ระบบเข้าสู่ระบบ + PostgREST ตอบได้ และ PostgREST โหลดโครงฐานครบตามสารบบ · ไม่พร้อม = ถามซ้ำจนพร้อม
//   เกินเพดาน = หยุดรอบ (ไม่เริ่มข้อแรก) พร้อมบอกสาเหตุ · ไม่มีเวลารอคงที่ · ทุกโหมด (รอบเต็ม · ระบุไฟล์ · prod-live)
{
  const { url, key } = ค่าเชื่อมต่อฐานทดสอบ();
  const พร้อม = await จับเวลา("รอฐานทดสอบพร้อม", () => รอฐานทดสอบพร้อม({ url, key, อ่านสารบบ: () => สารบบจากpsql(อาร์กิวเมนต์psql(คอนเทนเนอร์ฐานทดสอบ, { เขียน: false })) }));
  if (!พร้อม.พร้อม) {
    ปิดทั้งหมด();
    console.error(`⛔ ไม่เริ่มข้อทดสอบ — ฐานทดสอบไม่พร้อมภายใน ${เพดานวินาทีตั้งต้น} วิ (ถาม ${พร้อม.ครั้ง} ครั้ง) · สาเหตุล่าสุด: ${พร้อม.เหตุ}`);
    สรุปเวลา();
    process.exit(3);
  }
  console.log(`▶ ฐานทดสอบพร้อม (Kong · ระบบเข้าสู่ระบบ · PostgREST ตอบได้ · โครงฐานครบ ${พร้อม.ตาราง} ตาราง ${พร้อม.ฟังก์ชัน} ฟังก์ชัน · ครั้งที่ ${พร้อม.ครั้ง} · ${พร้อม.วินาที} วิ)`);
}
console.log("▶ เซิร์ฟเวอร์พร้อม เริ่มรันชุดทดสอบบนโค้ดแบบที่ขึ้นเว็บจริง");

// ── รอบปิดด่าน (ไม่ระบุไฟล์/โปรเจกต์) = รันเป็นช่วงต่อกัน แล้วตัวตรวจ check-e2e-ran เป็นขั้นบังคับท้ายรอบ ──────────
//   (บอสสั่ง 14 ต.ค. 69 · ปิดด่าน 3) เดิมสั่ง playwright ครั้งเดียวทุกโปรเจกต์ — safari/stress/price-switch พึ่งผลของ chromium
//   chromium ตกข้อเดียว 18 ข้อไม่ได้รันเลย ตอนนี้ทุกโปรเจกต์พึ่งแค่ setup และทุกช่วงรันเสมอไม่ว่าช่วงก่อนจะตก
//   ลำดับ: chromium → hq-settings (ไฟล์ที่แก้ค่ากลางของ HQ · ทีละไฟล์) → safari → stress (ไม่แย่งเครื่อง)
//   (ช่วง price-switch ถูกลบ 16 ต.ค. 69 — เอาแม่แบบออกทั้งระบบ ไม่มีสวิตช์ซ่อนราคาแม่แบบให้ทดสอบแล้ว)
//   ระบุไฟล์/ตัวเลือกเอง (เช่น เจาะไฟล์เดียว) = รันครั้งเดียวแบบเดิม ไม่มีตัวตรวจ
const อาร์กิวเมนต์ = process.argv.slice(2);
const รายงานหลัก = process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ?? "test-results/gate-report.json";
const เป็นรอบเต็ม = !อาร์กิวเมนต์.some(a => !a.startsWith("--reporter"));
const รัน = (args, extraEnv = {}) => new Promise(resolve => {
  const p = spawn("npx", ["playwright", "test", "-c", "playwright.prodbuild.config.ts", ...args], { env: { ...env, ...extraEnv }, stdio: "inherit", shell: true });
  p.on("exit", code => resolve(code ?? 1));
});
if (!เป็นรอบเต็ม) {
  const code = await รัน(อาร์กิวเมนต์);
  ปิดทั้งหมด(); process.exit(code);
}
// ── ช่วงสุดท้าย: ชุด prod-live กับระบบในเครื่อง (บอสสั่ง 20 ต.ค. 69 · รอบ 3 ข้อแรก) ─────────────────────────────
//   เหตุ: ช่วง ก2 เปลี่ยนปุ่ม "ทำใบเสนอราคาจากใบ HQ" เป็น "ทำใบให้ลูกค้า" — ข้อทดสอบในเครื่องตามไปแล้ว แต่ชุด prod-live ไม่ได้ตาม
//         ไปตกบนเว็บจริงหลังขึ้นระบบ · ต่อจากนี้ prod-live ล้าหลังหน้าเว็บเมื่อไร รอบปิดด่านในเครื่องต้องตกก่อน
//   ใช้สาขา/บัญชีชั่วคราวชุดเดียวกับเว็บจริง (run.mjs --target local · สาขา ZZT) แล้วล้างด้วย cleanup.sql ตัวเดียวกันเสมอ
//   ข้อที่ต้องมีของระบบจริงเท่านั้น (Send Email Hook ฯลฯ) ข้ามในเครื่องพร้อมเหตุผลในตัวข้อ
const รันprodLive = async () => {
  console.log("▶ ช่วง prod-live (ชุดเดียวกับเว็บจริง · รันกับระบบในเครื่อง)");
  const สถานะ = path.join(os.tmpdir(), `pms-live-local-${PMS_RUN_ID}`);
  mkdirSync(สถานะ, { recursive: true });
  const ขั้น = (phase) => spawnSync("node", ["tests/prod-live/run.mjs", "--target", "local", phase],
    { stdio: "inherit", env: { ...env, LIVE_STATE_DIR: สถานะ } }).status ?? 1;
  let code = 0;
  try {
    code = ขั้น("setup");
    if (code === 0) code = ขั้น("test");
  } finally {
    ขั้น("files");
    const ล้าง = spawnSync("docker", [...อาร์กิวเมนต์psql(คอนเทนเนอร์ฐานทดสอบ), "-X", "-q", "-v", "ON_ERROR_STOP=1"],
      { input: readFileSync("tests/prod-live/cleanup.sql", "utf8").replaceAll("__ชุดสำรองก่อนลบ__", "ฐานทดสอบในเครื่อง (รอบตรวจเต็ม · ไม่มีชุดสำรอง)"), encoding: "utf8" });   // ใบ 0245
    if (ล้าง.status !== 0) { console.error(`✗ ล้างข้อมูล prod-live ในเครื่องไม่สำเร็จ: ${ล้าง.stderr}`); code = code || 1; }
    rmSync(สถานะ, { recursive: true, force: true });
  }
  if (code !== 0) console.error("✗ ช่วง prod-live ตก — ชุดทดสอบของเว็บจริงล้าหลังหน้าเว็บ หรือ flow บนเว็บพัง (แก้ก่อนขึ้นระบบจริง)");
  return code;
};
if (รันต่อ.ได้) {
  // ── โหมดรันต่อ: รันเฉพาะไฟล์ที่ตกในช่วงเดิมของแต่ละไฟล์ → รันซ้ำไฟล์ที่ตกอีกครั้งแบบรอบเต็ม → ตัวตรวจท้ายรอบกับรายงานเดิม+ใหม่ ──
  const รีพอร์ต = "--reporter=line,json,./tests/reporters/flaky-names.ts,./tests/reporters/failure-evidence.ts";   // ชื่อข้อไม่นิ่งท้ายผลทุกช่วง (บอสสั่ง 11 พ.ย. 69) + หลักฐานตอนตก (12 พ.ย. 69)
  const ตามช่วง = new Map();
  for (const { ไฟล์, โปรเจกต์ } of รันต่อ.จด.ไฟล์ตก) ตามช่วง.set(โปรเจกต์, [...(ตามช่วง.get(โปรเจกต์) ?? []), ไฟล์]);
  const ลำดับ = ["tools", "chromium", "hq-settings", "safari", "stress"];
  const ผลต่อ = [];
  for (const [โปรเจกต์, ไฟล์] of [...ตามช่วง].sort((a, b) => ลำดับ.indexOf(a[0]) - ลำดับ.indexOf(b[0]))) {
    const รายงานต่อ = รายงานหลัก.replace(/\.json$/, "") + `.${โปรเจกต์}.resume.json`;
    console.log(`▶ รันต่อช่วง ${โปรเจกต์}: ${ไฟล์.join(" · ")}`);
    const code = await จับเวลา(`รันต่อ ${โปรเจกต์}`, () => รัน([`--project=${โปรเจกต์}`, ...ไฟล์, รีพอร์ต],
      { PLAYWRIGHT_JSON_OUTPUT_NAME: รายงานต่อ, PMS_RUN_STAGE: `${โปรเจกต์}-resume`, ...(โปรเจกต์ === "tools" ? { PMS_GLOBAL_SETUP_SKIP: "1" } : {}) }));
    ผลต่อ.push({ โปรเจกต์, รายงาน: รายงานต่อ, code });
  }
  const ตัดสินต่อ = await จับเวลา("รันซ้ำไฟล์ที่ตก", () => ตัดสินพร้อมรันซ้ำ({ ช่วง: ผลต่อ,
    รันซ้ำ: (โปรเจกต์, ไฟล์, รายงานใหม่) => รัน([`--project=${โปรเจกต์}`, ...ไฟล์, รีพอร์ต],
      { PLAYWRIGHT_JSON_OUTPUT_NAME: รายงานใหม่, PMS_RUN_STAGE: `${โปรเจกต์}-resume-rerun`, ...(โปรเจกต์ === "tools" ? { PMS_GLOBAL_SETUP_SKIP: "1" } : {}) }) }));
  ปิดทั้งหมด();
  let ตกต่อ = 0;
  if (ตัดสินต่อ.ตก) { ตกต่อ = 1; console.error("✗ ตกจริงในรอบรันต่อ:"); for (const l of ตัดสินต่อ.ตกจริง) console.error(`   ${l}`); }
  // ข้อในไฟล์ที่รันต่อหายไปจากรายงานใหม่ = ลดข้อทดสอบ (ห้าม) — ตัวตรวจท้ายรอบใช้ผลใหม่ของไฟล์แทนทั้งชุด จึงต้องเช็กตรงนี้
  const หาย = ข้อที่หาย(รันต่อ.จด.รายงาน, [...ผลต่อ.map(c => c.รายงาน), ...ตัดสินต่อ.รายงานรันซ้ำ], รันต่อ.จด.ไฟล์ตก.map(x => x.ไฟล์));
  if (หาย.length) { ตกต่อ = 1; console.error(`✗ ข้อทดสอบหายจากไฟล์ที่รันต่อ ${หาย.length} ข้อ (ลบข้อ = ลดข้อทดสอบ ห้าม):`); for (const k of หาย) console.error(`   ${k}`); }
  // รายงานเดิมทุกช่วงก่อน แล้วรายงานรันต่อ/รันซ้ำต่อท้าย = ทับผลข้อเดียวกัน (check-e2e-ran)
  const รายงานรวม = [...รันต่อ.จด.รายงาน, ...ผลต่อ.map(c => c.รายงาน), ...ตัดสินต่อ.รายงานรันซ้ำ];
  console.log("▶ ตัวตรวจรอบปิดด่าน (รายงานเดิมทุกช่วง + รันต่อ): ทุกข้อต้องได้รันจริง");
  const ตรวจต่อ = spawnSync("node", ["scripts/check-e2e-ran.mjs", ...รายงานรวม], { stdio: "inherit", shell: true });
  if (ตรวจไม่นิ่งท้ายรอบ([...ผลต่อ.map(c => c.รายงาน), ...ตัดสินต่อ.รายงานรันซ้ำ], { รอบ: `${ชื่อเซสชัน()}·${PMS_RUN_ID}·รันต่อ`, เพิ่ม: ตัดสินต่อ.ไม่นิ่ง })) ตกต่อ = 1;
  const ไม่นิ่งต่อ = ข้อไม่นิ่งของรอบ([...ผลต่อ.map(c => c.รายงาน), ...ตัดสินต่อ.รายงานรันซ้ำ], ตัดสินต่อ.ไม่นิ่ง);
  สรุปเวลา();
  if (บันทึกเมื่อผ่าน({ ตก: ตกต่อ, ตัวตรวจ: ตรวจต่อ.status ?? 1, ป้าย: `${PMS_RUN_ID} รันต่อจาก ${รันต่อ.จด.sha.slice(0, 7)}`, รอรับทราบ: ไม่นิ่งต่อ })) {
    const ไม่บันทึก = process.env.SKIP_BUILD ? "รอบนี้ข้าม build (SKIP_BUILD) — ไม่บันทึกผลผูก commit" : บันทึกcommitที่ผ่าน({ ...ตอนเริ่ม, ป้าย: `${PMS_RUN_ID} รันต่อจาก ${รันต่อ.จด.sha.slice(0, 7)}`, รอรับทราบ: ไม่นิ่งต่อ.length > 0 });
    if (!ไม่บันทึก && ไม่นิ่งต่อ.length) {
      // มีข้อไม่นิ่ง = ยังไม่นับว่าผ่าน (บอสสั่ง 11 พ.ย. 69 · flakyAck.mjs) — รอบอสรับทราบ · รอบยังไม่ปิดจบ (round:ack ปิดให้)
      จดรอรับทราบ({ ป้าย: PMS_RUN_ID, sha: ตอนเริ่ม.sha, ข้อ: ไม่นิ่งต่อ });
      console.error(`⛔ ${เหตุรอรับทราบ(PMS_RUN_ID, ไม่นิ่งต่อ)}`);
    } else {
      console.log(ไม่บันทึก ? `⚠️ ${ไม่บันทึก}` : `▶ ผ่าน (รันต่อจากรอบ ${รันต่อ.จด.sha.slice(0, 7)}) — บันทึกลายนิ้วมือโค้ดของ commit ${ตอนเริ่ม.sha.slice(0, 7)} → supabase/gate-passed-code.txt (commit ไฟล์นี้พร้อมงาน)`);
      const จบ = ไม่บันทึก ? null : จบรอบ({ sha: ตอนเริ่ม.sha, ป้าย: `${PMS_RUN_ID} รันต่อ` });   // ข้าม build = ไม่นับว่ารอบผ่าน
      if (จบ) console.log(`▶ รอบ ${จบ.รอบ} ปิดจบ (ผ่าน) — ใช้ซ้ำไม่ได้ · งานของรอบออกจากรายการรอรอบแล้ว`);
    }
    ลบที่จด();
  } else {
    console.error("✗ รอบรันต่อไม่ผ่าน — ผลรอบที่ตกเดิมยังจดไว้ (แก้ไฟล์ที่ตกแล้วรันใหม่ได้ · แตะไฟล์อื่น = รันเต็ม)");
  }
  พิมพ์สรุปไม่นิ่ง(ไม่นิ่งต่อ, { รอบเต็ม: true });
  process.exit(ตกต่อ || ตรวจต่อ.status || 0);
}
if (process.env.PMS_GATE_ONLY_LIVE === "1") {   // เจาะช่วง prod-live อย่างเดียว (ใช้ตอนแก้ชุด prod-live)
  const code = await รันprodLive();
  ปิดทั้งหมด(); process.exit(code);
}
// ── ก่อนเริ่มรอบเต็ม: รันไฟล์ทดสอบที่เปลี่ยนตั้งแต่รอบผ่านล่าสุดก่อน · ตก = ไม่เริ่มรอบเต็ม (บอสสั่ง 29 ต.ค. 69 · คิวข้อ 4 · scripts/lib/gatePrecheck.mjs) ──
//   ไฟล์เหล่านี้ยังรันในรอบเต็มอีกครั้งตามปกติ (ไม่ลดข้อทดสอบ) · ตกที่ขั้นนี้ = ไม่มีผลจดให้รันต่อ (ยังไม่ได้รันรอบเต็ม)
//   รายงานของขั้นนี้ใช้นับข้อไม่นิ่งเท่านั้น (ไม่ส่งให้ check-e2e-ran — ข้อพวกนี้รันในรอบเต็มอีกครั้งอยู่แล้ว)
const รายงานก่อนรอบ = [];
{
  const { ฐาน, ไฟล์ } = ไฟล์ทดสอบที่เปลี่ยน();
  if (!ฐาน) console.log("▶ ขั้นก่อนรอบเต็ม: ไม่พบรอบตรวจผ่านในประวัติของ commit นี้ — ไม่รู้ว่าไฟล์ทดสอบไหนเปลี่ยน ข้ามขั้นนี้");
  else if (!ไฟล์.length) console.log(`▶ ขั้นก่อนรอบเต็ม: ไม่มีไฟล์ทดสอบเปลี่ยนตั้งแต่รอบผ่าน ${ฐาน.slice(0, 7)}`);
  else {
    console.log(`▶ ขั้นก่อนรอบเต็ม: รันไฟล์ทดสอบที่เปลี่ยนตั้งแต่รอบผ่าน ${ฐาน.slice(0, 7)} ก่อน ${ไฟล์.length} ไฟล์ — ${ไฟล์.join(" · ")}`);
    for (const โปรเจกต์ of ช่วงก่อนรอบเต็ม) {
      // รายงาน JSON ของขั้นนี้แยกไฟล์ → ข้อไม่นิ่งของขั้นนี้เข้ารายการรอบอสรับทราบ + ตัวนับไม่นิ่ง (deploy20 11 พ.ย. 69 หลุด 2 ข้อ)
      const ก่อนรอบ = ตัวเลือกก่อนรอบ(โปรเจกต์, รายงานหลัก);
      รายงานก่อนรอบ.push(ก่อนรอบ.รายงาน);
      const code = await จับเวลา(`ก่อนรอบเต็ม ${โปรเจกต์}`, () => รัน([`--project=${โปรเจกต์}`, ...ไฟล์, "--pass-with-no-tests", ก่อนรอบ.reporter], ก่อนรอบ.env));
      if (code !== 0) {
        ปิดทั้งหมด();
        console.error(`❌ ไฟล์ทดสอบที่เปลี่ยนตกในช่วง ${โปรเจกต์} — ไม่เริ่มรอบตรวจเต็ม (แก้ไฟล์ที่ตกแล้วรันใหม่ · ประหยัดรอบเต็ม ~35 นาที)`);
        สรุปเวลา();
        process.exit(code);
      }
    }
    console.log("✓ ไฟล์ทดสอบที่เปลี่ยนผ่านครบ — เริ่มรอบตรวจเต็ม");
  }
}
const ช่วง = ["chromium", "hq-settings", "safari", "stress"];
const รีพอร์ตเตอร์ = อาร์กิวเมนต์.find(a => a.startsWith("--reporter")) ?? "--reporter=line,json,./tests/reporters/flaky-names.ts,./tests/reporters/failure-evidence.ts";   // ชื่อข้อไม่นิ่งท้ายผลทุกช่วง (บอสสั่ง 11 พ.ย. 69)
const รายงานของ = (โปรเจกต์) => รายงานหลัก.replace(/\.json$/, "") + `.${โปรเจกต์}.json`;
// ช่วง tools ไม่ใช้ฐานทดสอบ → ไม่ลงข้อมูลตั้งต้น/ไม่กวาดข้อมูลทดสอบ (กันชนช่วง chromium ที่รันพร้อมกัน · global-setup.ts)
const envช่วง = (โปรเจกต์) => ({ PLAYWRIGHT_JSON_OUTPUT_NAME: รายงานของ(โปรเจกต์), PMS_RUN_STAGE: โปรเจกต์, ...(โปรเจกต์ === "tools" ? { PMS_GLOBAL_SETUP_SKIP: "1" } : {}) });
const ผลช่วง = [];
const รันช่วง = (โปรเจกต์) => จับเวลา(`ช่วง ${โปรเจกต์}`, async () => {
  console.log(`▶ ช่วง ${โปรเจกต์}`);
  const code = await รัน([`--project=${โปรเจกต์}`, รีพอร์ตเตอร์], envช่วง(โปรเจกต์));
  ผลช่วง.push({ โปรเจกต์, รายงาน: รายงานของ(โปรเจกต์), code });
});
if (พร้อมกัน) {
  // tools ∥ chromium — ข้อความของ tools ลงไฟล์ (ไม่ปนกับ chromium บนจอ) · ตกแล้วพิมพ์ท้ายไฟล์
  console.log("▶ ช่วง tools (ไม่ใช้ฐานทดสอบ) รันพร้อมช่วง chromium — ข้อความอยู่ test-results/gate-logs/ช่วง_tools.log");
  const tools = จับเวลา("ช่วง tools (พร้อม chromium)", async () => {
    const r = await รันเก็บข้อความ("ช่วง tools", "npx", ["playwright", "test", "-c", "playwright.prodbuild.config.ts", "--project=tools", รีพอร์ตเตอร์],
      { env: { ...env, ...envช่วง("tools") } });
    ผลช่วง.push({ โปรเจกต์: "tools", รายงาน: รายงานของ("tools"), code: r.code });
    console.log(`   ${r.code === 0 ? "✓" : "✗"} ช่วง tools จบ`);
    if (r.code !== 0) พิมพ์ท้าย(r.ไฟล์, 40);
  });
  await จับเวลา("chromium ∥ tools (ตามนาฬิกา)", () => Promise.all([รันช่วง("chromium"), tools]));
  for (const โปรเจกต์ of ช่วง.slice(1)) await รันช่วง(โปรเจกต์);
} else {
  for (const โปรเจกต์ of [...ช่วง, "tools"]) await รันช่วง(โปรเจกต์);
}
let ตก = 0;
let prodLiveตก = false;
{ const code = await จับเวลา("ช่วง prod-live", รันprodLive); if (code !== 0) { ตก = code; prodLiveตก = true; } }
// ── ข้อตก → รันซ้ำเฉพาะไฟล์ที่ตก บน commit/เซิร์ฟเวอร์เดิม ก่อนปิดเซิร์ฟเวอร์ (บอสสั่ง 28 ต.ค. 69 · scripts/lib/gateRerun.mjs) ──
//   ผ่าน = ข้อนั้นนับเป็นไม่นิ่ง (จดลงตัวนับ) · ยังตก / ช่วงล้มทั้งช่วง = ตกจริง · ไม่ต้องรันใหม่ทั้งรอบ
const ตัดสิน = await จับเวลา("รันซ้ำไฟล์ที่ตก", () => ตัดสินพร้อมรันซ้ำ({
  ช่วง: ผลช่วง,
  รันซ้ำ: (โปรเจกต์, ไฟล์, รายงานใหม่) => รัน([`--project=${โปรเจกต์}`, ...ไฟล์, รีพอร์ตเตอร์],
    { ...envช่วง(โปรเจกต์), PLAYWRIGHT_JSON_OUTPUT_NAME: รายงานใหม่, PMS_RUN_STAGE: `${โปรเจกต์}-rerun` }),
}));
if (ตัดสิน.ตก) {
  ตก = ตก || 1;
  console.error("✗ ตกจริง (รันซ้ำแล้วยังตก / ช่วงล้มทั้งช่วง):");
  for (const l of ตัดสิน.ตกจริง) console.error(`   ${l}`);
}
ปิดทั้งหมด();
const รายงาน = [...ผลช่วง.map(c => c.รายงาน), ...ตัดสิน.รายงานรันซ้ำ];   // รายงานรันซ้ำต่อท้าย = ทับผลข้อเดียวกัน (check-e2e-ran)
console.log(`▶ หลักฐานข้อที่ตก (trace + ภาพหน้าจอ): node_modules/.cache/playwright-results/${PMS_RUN_ID}`);
console.log("▶ ตัวตรวจรอบปิดด่าน: ทุกข้อต้องได้รันจริง");
const ตรวจ = spawnSync("node", ["scripts/check-e2e-ran.mjs", ...รายงาน], { stdio: "inherit", shell: true });
// ── ตัวนับข้อไม่นิ่ง (บอสสั่ง 26 ต.ค. 69 · scripts/lib/flakyLog.mjs) ──────────────────────────────────────────────────
//   ทุกข้อที่ตกแล้วผ่านตอนรันซ้ำ (ในรอบ หรือรันซ้ำทั้งไฟล์ท้ายรอบ) → บรรทัด "ไม่นิ่ง" ใน tests/flaky-log.txt (commit พร้อมงาน · ไม่นับในลายนิ้วมือโค้ด)
//   ข้อไหนครบ 3 ครั้งโดยยังไม่มีบรรทัด "ต้นเหตุ" → รอบนี้ไม่ผ่าน (ไม่บันทึกผลผ่าน = ขึ้นเว็บไม่ได้)
const ไม่นิ่งตก = ตรวจไม่นิ่งท้ายรอบ([...รายงาน, ...รายงานก่อนรอบ], { รอบ: `${ชื่อเซสชัน()}·${PMS_RUN_ID}`, เพิ่ม: ตัดสิน.ไม่นิ่ง });
if (ไม่นิ่งตก) ตก = ตก || 1;
สรุปเวลา();
// รอบตกเพราะข้อทดสอบล้วน → จดไว้ให้รอบถัดไปรันต่อเฉพาะไฟล์ที่ตก (scripts/lib/gateResume.mjs · คิวข้อ 5)
if (ตก || ตรวจ.status) {
  const ขั้นอื่นตก = [...(prodLiveตก ? ["ช่วง prod-live"] : []), ...(ตรวจ.status && !ตัดสิน.ตก && !ไม่นิ่งตก ? ["ตัวตรวจท้ายรอบ"] : [])];
  const ไม่จด = จดรอบที่ตก({ sha: ตอนเริ่ม.sha, ค้าง: ตอนเริ่ม.ค้าง, ขั้นอื่นตก, รายงาน, ตกจริง: ตัดสิน.ตกจริงข้อ,
    ไม่นิ่งค้าง: ไม่นิ่งตก ? ต้องหาต้นเหตุ().map(x => x.ข้อ) : [] });
  console.log(ไม่จด ? `▶ ไม่จดผลรอบนี้ให้รันต่อ: ${ไม่จด} — รอบหน้ารันเต็ม`
    : "▶ จดผลรอบนี้แล้ว: แก้เฉพาะไฟล์ทดสอบที่ตกแล้ว commit → npm run test:prodbuild รันต่อเฉพาะไฟล์นั้น (แตะไฟล์อื่น = รันเต็ม)");
}
// ผ่านครบ (ตก 0 + ตัวตรวจท้ายรอบผ่าน) → บันทึกลายนิ้วมือใบปรับฐานทุกใบ · db:push:prod ลงได้เฉพาะใบที่ตรงกับบันทึกนี้
//   (บอสสั่ง 21 ต.ค. 69 · scripts/lib/migrationGate.mjs) · ต้อง commit ไฟล์บันทึกพร้อมงาน
// ข้อไม่นิ่งของรอบ (ตกครั้งแรก ผ่านตอนรันซ้ำ · ในรอบ + รันซ้ำไฟล์ที่ตกท้ายรอบ) — มี = รอบนี้ "รอรับทราบ" ไม่นับว่าผ่าน (บอสสั่ง 11 พ.ย. 69 · flakyAck.mjs)
const ไม่นิ่งรอบนี้ = ข้อไม่นิ่งของรอบ(รายงาน, ตัดสิน.ไม่นิ่ง, รายงานก่อนรอบ);
if (บันทึกเมื่อผ่าน({ ตก, ตัวตรวจ: ตรวจ.status ?? 1, ป้าย: PMS_RUN_ID, รอรับทราบ: ไม่นิ่งรอบนี้ })) {
  console.log(`▶ บันทึกใบปรับฐานที่ผ่านรอบตรวจเต็มแล้ว → ${ไฟล์บันทึก()} (commit ไฟล์นี้พร้อมงาน)${ไม่นิ่งรอบนี้.length ? " · มีข้อไม่นิ่ง = db:push:prod ไม่ลงจนกว่าบอสรับทราบ" : ""}`);
  // ผลผ่านของ commit นี้ (scripts/lib/commitGate.mjs) — git pre-push ให้ขึ้น monorepo ได้เฉพาะ commit ที่มีผลนี้
  //   SKIP_BUILD = ทดสอบของที่ build ไว้ก่อน อาจไม่ใช่ commit นี้ → ไม่บันทึก
  const ไม่บันทึก = process.env.SKIP_BUILD ? "รอบนี้ข้าม build (SKIP_BUILD) — ของที่ทดสอบอาจไม่ใช่ commit นี้ จึงไม่บันทึกผลผูก commit"
    : บันทึกcommitที่ผ่าน({ ...ตอนเริ่ม, ป้าย: PMS_RUN_ID, รอรับทราบ: ไม่นิ่งรอบนี้.length > 0 });
  if (!ไม่บันทึก && ไม่นิ่งรอบนี้.length) {
    // ยังไม่นับว่าผ่าน — session:merge / pre-push / Vercel / db:push:prod ปฏิเสธจนกว่าบอสรัน round:ack · รอบยังไม่ปิดจบ (round:ack ปิดให้)
    จดรอรับทราบ({ ป้าย: PMS_RUN_ID, sha: ตอนเริ่ม.sha, ข้อ: ไม่นิ่งรอบนี้ });
    console.error(`⛔ ${เหตุรอรับทราบ(PMS_RUN_ID, ไม่นิ่งรอบนี้)}`);
    console.error(`   commit ${ไฟล์บันทึกโค้ด} + gate-passed-migrations.json + ${ไฟล์รับทราบ} พร้อมงาน (ผลยังไม่นับจนกว่าบอสรับทราบ)`);
  } else {
    console.log(ไม่บันทึก ? `⚠️ ${ไม่บันทึก}` : `▶ บันทึกลายนิ้วมือโค้ดของ commit ${ตอนเริ่ม.sha.slice(0, 7)} → supabase/gate-passed-code.txt — commit ไฟล์นี้พร้อม gate-passed-migrations.json (ส่งงาน/merge/ขึ้นเว็บได้เฉพาะ commit ที่มีบรรทัดนี้)`);
    const จบ = ไม่บันทึก ? null : จบรอบ({ sha: ตอนเริ่ม.sha, ป้าย: PMS_RUN_ID });   // ข้าม build = ไม่นับว่ารอบผ่าน
    if (จบ) console.log(`▶ รอบ ${จบ.รอบ} ปิดจบ (ผ่าน) — ใช้ซ้ำไม่ได้ · งานของรอบออกจากรายการรอรอบแล้ว`);
  }
}
พิมพ์สรุปไม่นิ่ง(ไม่นิ่งรอบนี้, { รอบเต็ม: true });   // ขึ้นท้ายผลชัด ๆ ทุกรอบ (ไม่ใช่แค่ตัวเลข flaky)
process.exit(ตก || ตรวจ.status || 0);
