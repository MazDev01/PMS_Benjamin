// ── ข้อทดสอบ: หลักฐานเมื่อการเชื่อมต่อถูกตัด (ECONNRESET) ระหว่างข้อทดสอบ (บอสสั่ง 2 ธ.ค. 69 · scripts/lib/socketEvidence.mjs) ──
// เซิร์ฟเวอร์ HTTP จริงบนเครื่อง (พอร์ตสุ่ม · ไม่แตะฐาน) + คำขอผ่าน APIRequestContext ของ playwright (ตัวเดียวกับข้อทดสอบ):
//   ก. การเชื่อมต่อเดิมถูกใช้ซ้ำ (keep-alive) แล้วเซิร์ฟเวอร์ตัด → จด "ใช้ซ้ำ: ใช่" + การเชื่อมต่อว่างมากี่ ms + คำขอก่อนหน้าบน worker นี้ (เริ่ม/เสร็จ/ห่าง)
//   ข. การเชื่อมต่อใหม่ถูกตัดทันที → จด "ใช้ซ้ำ: ไม่" · ปลายทางนี้ไม่มีคำขอก่อนหน้า = ไม่มี
//   ค. ข้อผิดพลาดอื่น (ต่อไม่ติด ECONNREFUSED) ไม่จด · คำขอที่สำเร็จไม่จด
//   ง. ตัดบรรทัดตาม worker + ช่วงเวลา · ข้อความภาษาคนบอกครบ (ใช้ซ้ำ · ว่างมา · คำขอก่อนหน้า) · ไม่มี = เขียนว่าไม่มี
//   จ. ต่อสาย: playwright.config.ts ติดตั้งตัวจดในทุกโปรเซส worker · ตัวรายงาน failure-evidence ต่อท้าย server-log.txt ของข้อที่ตก
//   ฉ. เก็บของอย่างเดียว: ไม่มีการลองซ้ำ/เวลารอในตัวจด · ผลของคำขอไม่เปลี่ยน (ยังตก ECONNRESET เหมือนเดิม)
// รัน: node tests/tools/socket-evidence.test.mjs   (โค้ดเดิมไม่มี scripts/lib/socketEvidence.mjs → ตก)
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const ราก = process.cwd();
let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(-1500)}`}`); };
const ที่lib = path.join(ราก, "scripts/lib/socketEvidence.mjs");
if (!existsSync(ที่lib)) { ผล(false, "มีตัวจดการเชื่อมต่อถูกตัด (scripts/lib/socketEvidence.mjs)", "ไม่มีไฟล์"); console.log(`\n${ตก} FAIL`); process.exit(1); }
const { installSocketEvidence, socketErrorsBetween, formatSocketEvidence, SOCKET_ERRORS_FILE } = await import(pathToFileURL(ที่lib).href);
const { request } = createRequire(path.join(ราก, "package.json"))("@playwright/test");

const โฟลเดอร์ = mkdtempSync(path.join(tmpdir(), "pms-socket-evidence-"));
ผล(installSocketEvidence(โฟลเดอร์, { worker: "7" }) === true, "ติดตั้งตัวจดได้");
ผล(installSocketEvidence(โฟลเดอร์, { worker: "7" }) === false, "ติดตั้งซ้ำ = ไม่ติดซ้อน (จดบรรทัดเดียวต่อเหตุ)");
const แถว = () => existsSync(path.join(โฟลเดอร์, SOCKET_ERRORS_FILE)) ? readFileSync(path.join(โฟลเดอร์, SOCKET_ERRORS_FILE), "utf8").trim().split("\n").filter(Boolean).map(l => JSON.parse(l)) : [];

// เซิร์ฟเวอร์ A: คำขอแรกของการเชื่อมต่อตอบปกติ (keep-alive) · คำขอที่ 2 บนการเชื่อมต่อเดิม = ตัดทิ้ง (แบบเซิร์ฟเวอร์ปิดการเชื่อมต่อที่ว่าง)
const นับต่อsocket = new WeakMap();
const A = http.createServer((req, res) => {
  const n = (นับต่อsocket.get(req.socket) ?? 0) + 1; นับต่อsocket.set(req.socket, n);
  req.resume();
  req.on("end", () => { if (n >= 2) return req.socket.destroy(); res.writeHead(200, { "content-type": "application/json" }); res.end('{"ok":true}'); });
});
// เซิร์ฟเวอร์ B: ตัดทุกการเชื่อมต่อทันทีที่ได้คำขอ (การเชื่อมต่อใหม่ถูกตัด)
const B = http.createServer((req) => { req.socket.destroy(); });
await new Promise(r => A.listen(0, "127.0.0.1", r));
await new Promise(r => B.listen(0, "127.0.0.1", r));
const ที่A = `http://127.0.0.1:${A.address().port}`, ที่B = `http://127.0.0.1:${B.address().port}`;

try {
  // ก. ใช้ซ้ำ
  const ก่อน = Date.now();
  const c1 = await request.newContext();
  const r1 = await c1.get(`${ที่A}/api/health`);
  ผล(r1.status() === 200, "ก. คำขอแรกสำเร็จ (ไม่ถูกจด)");
  await c1.dispose();
  await new Promise(r => setTimeout(r, 120));   // ให้การเชื่อมต่อว่างค้างในกองกลางของโปรเซส
  const c2 = await request.newContext();         // context ใหม่ = ข้อถัดไปบน worker เดียวกัน
  let ข้อผิด = "";
  try { await c2.post(`${ที่A}/api/admin/dealers`, { data: { code: "ZTP" } }); } catch (e) { ข้อผิด = String(e.message); }
  await c2.dispose();
  ผล(/ECONNRESET|socket hang up/i.test(ข้อผิด), "ฉ. คำขอยังตกเหมือนเดิม (ตัวจดไม่ลองซ้ำ ไม่เปลี่ยนผล)", ข้อผิด);
  const ก = แถว().filter(j => j.ปลายทาง === ที่A);
  ผล(ก.length === 1, "ก. จด 1 บรรทัดต่อการเชื่อมต่อที่ถูกตัด", JSON.stringify(แถว()));
  const j = ก[0] ?? {};
  ผล(j.ใช้ซ้ำ === true && j.method === "POST" && j.ทาง === "/api/admin/dealers" && j.worker === "7",
    "ก. จดว่าใช้การเชื่อมต่อเดิมซ้ำ + คำขอ + worker", JSON.stringify(j));
  ผล(typeof j.ว่างมาms === "number" && j.ว่างมาms >= 100 && j.ว่างมาms < 5000, "ก. จดว่าการเชื่อมต่อว่างมากี่ ms ก่อนถูกใช้ (~120)", JSON.stringify(j));
  ผล(j.ก่อนหน้า?.method === "GET" && j.ก่อนหน้า?.ทาง === "/api/health" && j.ก่อนหน้า.เริ่ม >= ก่อน && j.ก่อนหน้า.เสร็จ >= j.ก่อนหน้า.เริ่ม && j.ก่อนหน้า.ห่างms >= 100,
    "ก. จดคำขอก่อนหน้าบน worker นี้ไปปลายทางเดียวกัน (เริ่ม · เสร็จ · ห่าง)", JSON.stringify(j));

  // ข. การเชื่อมต่อใหม่ถูกตัด
  const c3 = await request.newContext();
  try { await c3.post(`${ที่B}/x`, { data: {} }); } catch { /* ตกตามคาด */ }
  await c3.dispose();
  const ข = แถว().filter(x => x.ปลายทาง === ที่B);
  ผล(ข.length === 1 && ข[0].ใช้ซ้ำ === false && ข[0].ว่างมาms === null && ข[0].ก่อนหน้า === null,
    "ข. การเชื่อมต่อใหม่ถูกตัด → ใช้ซ้ำ: ไม่ · ไม่มีคำขอก่อนหน้า", JSON.stringify(ข));

  // ค. ต่อไม่ติด ไม่จด
  const ปิด = http.createServer(); await new Promise(r => ปิด.listen(0, "127.0.0.1", r));
  const พอร์ตปิด = ปิด.address().port; await new Promise(r => ปิด.close(r));
  const c4 = await request.newContext();
  try { await c4.get(`http://127.0.0.1:${พอร์ตปิด}/`); } catch { /* ECONNREFUSED */ }
  await c4.dispose();
  ผล(แถว().length === 2, "ค. ต่อไม่ติด (ECONNREFUSED) ไม่จด · คำขอที่สำเร็จไม่จด", JSON.stringify(แถว()));

  // ง. ตัดตาม worker + ช่วงเวลา และข้อความ
  const ช่วง = socketErrorsBetween(โฟลเดอร์, 7, ก่อน, Date.now());
  ผล(ช่วง.length === 2, "ง. ตัดบรรทัดของ worker นี้ในช่วงเวลา", JSON.stringify(ช่วง));
  ผล(socketErrorsBetween(โฟลเดอร์, 3, ก่อน, Date.now()).length === 0, "ง. worker อื่นไม่ปน");
  ผล(socketErrorsBetween(โฟลเดอร์, 7, 0, ก่อน - 1).length === 0, "ง. นอกช่วงเวลาไม่ปน");
  const ข้อความ = formatSocketEvidence(ช่วง);
  ผล(ข้อความ.includes("ใช้การเชื่อมต่อเดิมซ้ำ (keep-alive): ใช่") && /ว่างมา \d+ ms/.test(ข้อความ) && ข้อความ.includes("คำขอก่อนหน้าบน worker นี้ไปปลายทางเดียวกัน: GET /api/health")
    && ข้อความ.includes("ไม่ (เปิดการเชื่อมต่อใหม่)") && ข้อความ.includes("ไม่มี (คำขอแรกของโปรเซส)"), "ง. ข้อความบอกครบ: ใช้ซ้ำ · ว่างมา · คำขอก่อนหน้า", ข้อความ);
  ผล(formatSocketEvidence([]).includes("ไม่มี"), "ง. ไม่มีการเชื่อมต่อถูกตัด = เขียนว่าไม่มี");

  // จ. ต่อสาย
  const cfg = readFileSync(path.join(ราก, "playwright.config.ts"), "utf8");
  ผล(/import \{ installSocketEvidence \} from "\.\/scripts\/lib\/socketEvidence\.mjs"/.test(cfg) && /installSocketEvidence\(\)/.test(cfg),
    "จ. playwright.config.ts ติดตั้งตัวจดในทุกโปรเซส (ไฟล์ตั้งค่าถูกโหลดในทุก worker)");
  const rep = readFileSync(path.join(ราก, "tests/reporters/failure-evidence.ts"), "utf8");
  ผล(/socketErrorsBetween\(โฟลเดอร์, r\.workerIndex/.test(rep) && rep.includes("formatSocketEvidence("),
    "จ. ตัวรายงานต่อท้ายหลักฐานการเชื่อมต่อของ worker + ช่วงเวลาของข้อที่ตกลง server-log.txt");
  const lib = readFileSync(ที่lib, "utf8").replace(/^\s*\/\/.*$/gm, "");
  ผล(!/setTimeout|setInterval|retry|ลองซ้ำ/.test(lib), "ฉ. ตัวจดไม่มีการลองซ้ำ/เวลารอ");
} finally {
  A.close(); B.close();
  rmSync(โฟลเดอร์, { recursive: true, force: true });
}
console.log(`\n${ตก ? `${ตก} FAIL` : "ALL PASS"}`);
process.exit(ตก ? 1 : 0);
