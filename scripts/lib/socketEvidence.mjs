// ── หลักฐานเมื่อการเชื่อมต่อถูกตัด (ECONNRESET ฯลฯ) ระหว่างข้อทดสอบ (บอสสั่ง 2 ธ.ค. 69 · หลังข้อไม่นิ่ง deploy43) ──────────
//   เหตุ: deploy43 ข้อ dealer-password-change-relogin ตก "read ECONNRESET" หลังส่งคำขอ 2 ms — เซิร์ฟเวอร์ไม่พิมพ์อะไร
//         trace ของ playwright ไม่บอกว่าใช้การเชื่อมต่อเดิมซ้ำ (keep-alive) หรือเปิดใหม่ และไม่รู้เวลาคำขอก่อนหน้าบน worker เดียวกัน
//         จึงยืนยันต้นเหตุไม่ได้ (สงสัย: หยิบการเชื่อมต่อที่ว่างค้างมาใช้ซ้ำ ตอนเซิร์ฟเวอร์ปิดที่ 5 วิพอดี)
//   วิธี: ฟัง diagnostics_channel ของ Node ในโปรเซส worker (playwright.config.ts ติดตั้ง · ทุกคำขอ http ของโปรเซส รวม APIRequestContext)
//     - จดทุกคำขอที่ตอบเสร็จ: เวลาเสร็จต่อการเชื่อมต่อ (socket) + คำขอล่าสุดต่อปลายทาง (origin)
//     - คำขอที่ตกด้วยการเชื่อมต่อถูกตัด → เขียน 1 บรรทัด JSON ลง <โฟลเดอร์บันทึกเซิร์ฟเวอร์>/socket-errors.jsonl:
//         ใช้การเชื่อมต่อซ้ำไหม (request.reusedSocket) · การเชื่อมต่อนั้นว่างมากี่ ms · คำขอก่อนหน้าบน worker นี้ไปปลายทางเดียวกัน (เริ่ม/เสร็จ/ห่าง)
//   ตัวรายงาน tests/reporters/failure-evidence.ts ตัดบรรทัดของ worker + ช่วงเวลาของข้อที่ตกไปต่อท้าย server-log.txt
//   ⛔ เก็บของอย่างเดียว: ไม่ลองซ้ำ ไม่รอ ไม่เปลี่ยนผลคำขอ/ผลข้อ
// ข้อทดสอบ: tests/tools/socket-evidence.test.mjs
import diagnostics_channel from "node:diagnostics_channel";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const SOCKET_ERRORS_FILE = "socket-errors.jsonl";
const รหัสถูกตัด = new Set(["ECONNRESET", "EPIPE", "ECONNABORTED", "ERR_STREAM_PREMATURE_CLOSE"]);
export const isConnectionCut = (e) => รหัสถูกตัด.has(e?.code) || /socket hang up/i.test(String(e?.message ?? ""));

let ติดตั้งแล้ว = false;
/** ติดตั้งตัวจดในโปรเซสนี้ (เรียกซ้ำได้ ติดครั้งเดียว) · โฟลเดอร์ไม่มี = ไม่ทำอะไร */
export function installSocketEvidence(โฟลเดอร์ = process.env.PMS_SERVER_LOG_DIR, { worker = process.env.TEST_WORKER_INDEX ?? "", เวลา = Date.now } = {}) {
  if (!โฟลเดอร์ || ติดตั้งแล้ว) return false;
  ติดตั้งแล้ว = true;
  const ไฟล์ = path.join(โฟลเดอร์, SOCKET_ERRORS_FILE);
  const เสร็จล่าสุดของsocket = new WeakMap();   // socket → เวลาที่คำขอล่าสุดบนการเชื่อมต่อนี้ตอบเสร็จ
  const ข้อมูลคำขอ = new WeakMap();              // request → { เริ่ม, origin, ทาง, method }
  const ล่าสุดต่อปลายทาง = new Map();            // origin → { เริ่ม, เสร็จ, ทาง, method } ของคำขอที่ตอบเสร็จล่าสุด
  // หัว host มีพอร์ตด้วย (req.host มีแต่ชื่อเครื่อง → ทุกพอร์ตของ localhost จะปนเป็นปลายทางเดียว)
  const ปลายทางของ = (req) => `${req.protocol ?? "http:"}//${req.getHeader?.("host") ?? req.host ?? "?"}`;
  diagnostics_channel.subscribe("http.client.request.start", ({ request }) => {
    ข้อมูลคำขอ.set(request, { เริ่ม: เวลา(), origin: ปลายทางของ(request), ทาง: request.path, method: request.method });
  });
  diagnostics_channel.subscribe("http.client.response.finish", ({ request }) => {
    const ตอนนี้ = เวลา(), ข = ข้อมูลคำขอ.get(request);
    if (request.socket) เสร็จล่าสุดของsocket.set(request.socket, ตอนนี้);
    if (ข) ล่าสุดต่อปลายทาง.set(ข.origin, { ...ข, เสร็จ: ตอนนี้ });
  });
  diagnostics_channel.subscribe("http.client.request.error", ({ request, error }) => {
    if (!isConnectionCut(error)) return;
    try {
      const ตอนนี้ = เวลา(), ข = ข้อมูลคำขอ.get(request) ?? { เริ่ม: null, origin: ปลายทางของ(request), ทาง: request.path, method: request.method };
      const socket = request.socket;
      const เสร็จก่อน = socket ? เสร็จล่าสุดของsocket.get(socket) : undefined;
      const ก่อนหน้า = ล่าสุดต่อปลายทาง.get(ข.origin);
      const แถว = {
        เวลา: ตอนนี้, worker: String(worker), pid: process.pid,
        method: ข.method, ปลายทาง: ข.origin, ทาง: ข.ทาง, รหัส: error?.code ?? null, ข้อความ: String(error?.message ?? "").slice(0, 200),
        ใช้ซ้ำ: request.reusedSocket === true,
        ว่างมาms: request.reusedSocket && ข.เริ่ม != null && เสร็จก่อน != null ? ข.เริ่ม - เสร็จก่อน : null,
        ส่งถึงตัดms: ข.เริ่ม != null ? ตอนนี้ - ข.เริ่ม : null,
        พอร์ตเครื่อง: socket?.localPort ?? null,
        ก่อนหน้า: ก่อนหน้า ? { method: ก่อนหน้า.method, ทาง: ก่อนหน้า.ทาง, เริ่ม: ก่อนหน้า.เริ่ม, เสร็จ: ก่อนหน้า.เสร็จ, ห่างms: ข.เริ่ม != null ? ข.เริ่ม - ก่อนหน้า.เสร็จ : null } : null,
      };
      mkdirSync(โฟลเดอร์, { recursive: true });
      appendFileSync(ไฟล์, JSON.stringify(แถว) + "\n");
    } catch { /* เก็บหลักฐานพลาด ห้ามกระทบข้อทดสอบ */ }
  });
  return true;
}

/** บรรทัดของ worker นี้ในช่วงเวลา [จาก, ถึง] */
export function socketErrorsBetween(โฟลเดอร์, worker, จาก, ถึง) {
  const ไฟล์ = path.join(โฟลเดอร์, SOCKET_ERRORS_FILE);
  if (!existsSync(ไฟล์)) return [];
  const ออก = [];
  for (const l of readFileSync(ไฟล์, "utf8").split(/\r?\n/)) {
    if (!l.trim()) continue;
    try { const j = JSON.parse(l); if (String(j.worker) === String(worker) && j.เวลา >= จาก && j.เวลา <= ถึง) ออก.push(j); } catch { /* บรรทัดเสีย */ }
  }
  return ออก;
}

const ไทย = (ms) => new Date(ms + 7 * 3_600_000).toISOString().slice(11, 23);
/** ข้อความภาษาคนสำหรับต่อท้าย server-log.txt */
export function formatSocketEvidence(แถว) {
  if (!แถว.length) return "การเชื่อมต่อถูกตัดในช่วงนี้ (worker เดียวกัน): ไม่มี";
  return ["การเชื่อมต่อถูกตัดในช่วงนี้ (worker เดียวกัน):", ...แถว.map(j => {
    const ส่วน = [`  ${ไทย(j.เวลา)} ${j.method} ${j.ปลายทาง}${j.ทาง} · ${j.รหัส ?? j.ข้อความ}`,
      `    ใช้การเชื่อมต่อเดิมซ้ำ (keep-alive): ${j.ใช้ซ้ำ ? "ใช่" : "ไม่ (เปิดการเชื่อมต่อใหม่)"}` +
        (j.ใช้ซ้ำ ? ` · การเชื่อมต่อนี้ว่างมา ${j.ว่างมาms ?? "?"} ms ก่อนใช้ (next start ปิดการเชื่อมต่อที่ว่างครบ 5000 ms)` : "") +
        ` · ส่งถึงถูกตัด ${j.ส่งถึงตัดms ?? "?"} ms`,
      j.ก่อนหน้า
        ? `    คำขอก่อนหน้าบน worker นี้ไปปลายทางเดียวกัน: ${j.ก่อนหน้า.method} ${j.ก่อนหน้า.ทาง} เริ่ม ${ไทย(j.ก่อนหน้า.เริ่ม)} เสร็จ ${ไทย(j.ก่อนหน้า.เสร็จ)} · ห่างจากคำขอนี้ ${j.ก่อนหน้า.ห่างms ?? "?"} ms`
        : "    คำขอก่อนหน้าบน worker นี้ไปปลายทางเดียวกัน: ไม่มี (คำขอแรกของโปรเซส)"];
    return ส่วน.join("\n");
  })].join("\n");
}
