// ── ข้อทดสอบ: ฐานทดสอบต้องพร้อมจริงก่อนข้อทดสอบข้อแรก (บอสสั่ง 1 ธ.ค. 69 · scripts/lib/testDbReady.mjs) ──────────────────
// เซิร์ฟเวอร์ HTTP จำลอง Kong + PostgREST จริงบนเครื่อง (ไม่แตะฐานทดสอบ · พอร์ตสุ่ม) + สารบบจำลอง:
//   ก. พร้อมตั้งแต่ครั้งแรก → ไปต่อทันที ไม่หลับเลย (ห้ามรอคงที่)
//   ข. PostgREST ยังไม่พร้อม (503 PGRST001 / ปิดการเชื่อมต่อ) แล้วพร้อมทีหลัง → ถามซ้ำจนพร้อม · บอกสาเหตุระหว่างรอ
//   ค. PostgREST ตอบแล้วแต่โครงฐานไม่ครบ (แคชเก่า ขาดตาราง/ฟังก์ชันใหม่) → ยังไม่พร้อม จนโหลดครบ
//   ง. ไม่พร้อมตลอด → หยุดเมื่อเกินเพดานเวลา พร้อมสาเหตุล่าสุด (ไม่ค้างไม่รู้จบ)
//   จ. Kong ไม่ตอบ (พอร์ตปิด) · ระบบเข้าสู่ระบบตอบ 502 · อ่านสารบบไม่ได้ → ยังไม่พร้อม พร้อมสาเหตุ
//   ฉ. ตัวรันรอบตรวจ (scripts/test-prodbuild.mjs): รอฐานพร้อมก่อนข้อแรก · ไม่พร้อม = ปิดเซิร์ฟเวอร์แล้วออก ก่อนสั่ง playwright ทุกโหมด
// รัน: node tests/tools/testdb-ready.test.mjs   (โค้ดเดิมไม่มี scripts/lib/testDbReady.mjs → ตก)
import { existsSync, readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ราก = process.cwd();
let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(-1500)}`}`); };
const ที่lib = path.join(ราก, "scripts/lib/testDbReady.mjs");
if (!existsSync(ที่lib)) { ผล(false, "มีตัวเช็กฐานทดสอบพร้อม (scripts/lib/testDbReady.mjs)", "ไม่มีไฟล์"); console.log(`\n${ตก} FAIL`); process.exit(1); }
const { รอฐานทดสอบพร้อม, ตรวจครั้งเดียว, แยกสารบบ } = await import(pathToFileURL(ที่lib).href);

// ── เซิร์ฟเวอร์จำลอง: สถานะเปลี่ยนได้ระหว่างทดสอบ ──
const สถานะ = { auth: 200, rest: 200, ปิดการเชื่อมต่อ: false, ตาราง: ["leads", "dealers"], ฟังก์ชัน: ["lead_apply"], นับrest: 0 };
const srv = http.createServer((req, res) => {
  if (req.url.startsWith("/auth/v1/health")) { res.writeHead(สถานะ.auth); return res.end("{}"); }
  if (req.url === "/rest/v1/") {
    สถานะ.นับrest++;
    if (สถานะ.ปิดการเชื่อมต่อ) return req.socket.destroy();
    if (สถานะ.rest !== 200) { res.writeHead(สถานะ.rest, { "content-type": "application/json" }); return res.end('{"code":"PGRST001","message":"Database client error. Retrying the connection."}'); }
    const paths = { "/": {} };
    for (const t of สถานะ.ตาราง) paths[`/${t}`] = {};
    for (const f of สถานะ.ฟังก์ชัน) paths[`/rpc/${f}`] = {};
    res.writeHead(200, { "content-type": "application/openapi+json" }); return res.end(JSON.stringify({ paths }));
  }
  res.writeHead(404); res.end();
});
await new Promise(r => srv.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${srv.address().port}`;
const สารบบ = { ตาราง: ["leads", "dealers"], ฟังก์ชัน: ["lead_apply"] };
const อ่านสารบบ = async () => สารบบ;

// นาฬิกาจำลอง: หลับ = เลื่อนเวลา (ไม่รอจริง) + จดว่าหลับเท่าไร · ระหว่างหลับเรียก hook ให้สถานะเปลี่ยนได้
const นาฬิกา = (เมื่อหลับ = () => {}) => {
  let t = 1_000_000; const หลับไป = [];
  return { เวลา: () => t, หลับ: async (ms) => { หลับไป.push(ms); t += ms; เมื่อหลับ(หลับไป.length); }, หลับไป };
};
const บันทึก = []; const จด = (s) => บันทึก.push(s);

try {
  // ก
  {
    const n = นาฬิกา();
    const r = await รอฐานทดสอบพร้อม({ url, key: "k", อ่านสารบบ, เวลา: n.เวลา, หลับ: n.หลับ, บันทึก: จด });
    ผล(r.พร้อม && r.ครั้ง === 1 && n.หลับไป.length === 0 && r.ตาราง === 2 && r.ฟังก์ชัน === 1,
      "ก. พร้อมตั้งแต่ครั้งแรก → ไปต่อทันที ไม่หลับเลย (ไม่มีเวลารอคงที่)", JSON.stringify({ r, หลับ: n.หลับไป }));
  }
  // ข. PostgREST 503 (PGRST001) 3 ครั้ง → ปิดการเชื่อมต่อ 1 ครั้ง → พร้อม
  {
    บันทึก.length = 0;
    สถานะ.rest = 503;
    const n = นาฬิกา((i) => { if (i === 3) { สถานะ.rest = 200; สถานะ.ปิดการเชื่อมต่อ = true; } if (i === 4) สถานะ.ปิดการเชื่อมต่อ = false; });
    const r = await รอฐานทดสอบพร้อม({ url, key: "k", อ่านสารบบ, เวลา: n.เวลา, หลับ: n.หลับ, บันทึก: จด });
    const เพิ่มขึ้น = n.หลับไป.every((ms, i) => i === 0 || ms >= n.หลับไป[i - 1]) && Math.max(...n.หลับไป) <= 2000;
    ผล(r.พร้อม && r.ครั้ง === 5 && n.หลับไป.length === 4 && เพิ่มขึ้น,
      "ข. PostgREST ยังไม่พร้อม → ถามซ้ำจนพร้อม (ห่างขึ้นทีละขั้น ≤ 2 วิ) แล้วไปต่อ", JSON.stringify({ r, หลับ: n.หลับไป }));
    ผล(บันทึก.some(s => s.includes("PostgREST ตอบ 503") && s.includes("PGRST001")) && บันทึก.some(s => s.includes("PostgREST ไม่ตอบ")),
      "ข. ระหว่างรอบอกสาเหตุบนจอ (503 PGRST001 · ปิดการเชื่อมต่อ)", บันทึก.join("\n"));
  }
  // ค. แคชโครงฐานเก่า: สารบบมีตาราง/ฟังก์ชันใหม่ แต่ PostgREST ยังไม่โหลด
  {
    บันทึก.length = 0;
    สารบบ.ตาราง = ["leads", "dealers", "dealer_account_changes"]; สารบบ.ฟังก์ชัน = ["lead_apply", "quote_next_no"];
    const n = นาฬิกา((i) => { if (i === 2) { สถานะ.ตาราง = [...สารบบ.ตาราง]; สถานะ.ฟังก์ชัน = [...สารบบ.ฟังก์ชัน]; } });
    const r = await รอฐานทดสอบพร้อม({ url, key: "k", อ่านสารบบ, เวลา: n.เวลา, หลับ: n.หลับ, บันทึก: จด });
    ผล(r.พร้อม && r.ครั้ง === 3 && r.ตาราง === 3 && r.ฟังก์ชัน === 2, "ค. โครงฐานที่ PostgREST โหลดไม่ครบ → รอจนครบ", JSON.stringify(r));
    ผล(บันทึก.some(s => s.includes("โหลดโครงฐานไม่ครบ") && s.includes("dealer_account_changes") && s.includes("quote_next_no")),
      "ค. สาเหตุบอกชื่อตาราง/ฟังก์ชันที่ขาด", บันทึก.join("\n"));
  }
  // ง. ไม่พร้อมตลอด → หยุดที่เพดาน
  {
    บันทึก.length = 0;
    สถานะ.rest = 503;
    const n = นาฬิกา();
    const r = await รอฐานทดสอบพร้อม({ url, key: "k", อ่านสารบบ, เพดานวินาที: 30, เวลา: n.เวลา, หลับ: n.หลับ, บันทึก: จด });
    const รวม = n.หลับไป.reduce((a, b) => a + b, 0);
    ผล(!r.พร้อม && r.เหตุ.includes("PostgREST ตอบ 503") && รวม <= 30_000 && รวม >= 29_000 && r.ครั้ง > 5,
      "ง. ไม่พร้อมตลอด → หยุดเมื่อเกินเพดานเวลา พร้อมสาเหตุล่าสุด", JSON.stringify({ r, รวม }));
    ผล(บันทึก.length === 1, "ง. สาเหตุเดิมซ้ำ → บอกบนจอครั้งเดียว (ไม่ท่วมจอ)", บันทึก.join("\n"));
    สถานะ.rest = 200;
  }
  // จ. สาเหตุอื่น
  {
    const ปิด = http.createServer(); await new Promise(r => ปิด.listen(0, "127.0.0.1", r));
    const พอร์ตปิด = ปิด.address().port; await new Promise(r => ปิด.close(r));
    const r1 = await ตรวจครั้งเดียว({ url: `http://127.0.0.1:${พอร์ตปิด}`, key: "k", อ่านสารบบ });
    ผล(!r1.พร้อม && r1.เหตุ.includes("Kong/ระบบเข้าสู่ระบบ ไม่ตอบ") && r1.เหตุ.includes("ECONNREFUSED"), "จ. Kong ไม่ตอบ (พอร์ตปิด) → ยังไม่พร้อม", JSON.stringify(r1));
    สถานะ.auth = 502;
    const r2 = await ตรวจครั้งเดียว({ url, key: "k", อ่านสารบบ });
    ผล(!r2.พร้อม && r2.เหตุ.includes("ตอบ 502"), "จ. ระบบเข้าสู่ระบบตอบ 502 → ยังไม่พร้อม", JSON.stringify(r2));
    สถานะ.auth = 200;
    const r3 = await ตรวจครั้งเดียว({ url, key: "k", อ่านสารบบ: async () => { throw new Error("อ่านสารบบฐานไม่ได้: connection refused"); } });
    ผล(!r3.พร้อม && r3.เหตุ.includes("อ่านสารบบฐานไม่ได้"), "จ. อ่านสารบบฐานไม่ได้ → ยังไม่พร้อม", JSON.stringify(r3));
    const r4 = await ตรวจครั้งเดียว({ url, key: "k", อ่านสารบบ: async () => ({ ตาราง: [], ฟังก์ชัน: [] }) });
    ผล(!r4.พร้อม && r4.เหตุ.includes("ไม่มีตาราง"), "จ. ฐานยังไม่มีตาราง (ลงใบไม่เสร็จ) → ยังไม่พร้อม", JSON.stringify(r4));
    const r5 = await ตรวจครั้งเดียว({ url: "", key: "", อ่านสารบบ });
    ผล(!r5.พร้อม && r5.เหตุ.includes("ไม่มีที่อยู่ฐานทดสอบ"), "จ. ไม่มีค่าเชื่อมต่อ → ยังไม่พร้อม (ไม่ข้าม)", JSON.stringify(r5));
    const s = แยกสารบบ("R|leads\nF|lead_apply\nR|dealers\n");
    ผล(s.ตาราง.join() === "leads,dealers" && s.ฟังก์ชัน.join() === "lead_apply", "จ. แยกผล psql เป็นตาราง/ฟังก์ชัน", JSON.stringify(s));
  }
  // ฉ. ตัวรันรอบตรวจ
  {
    const t = readFileSync(path.join(ราก, "scripts/test-prodbuild.mjs"), "utf8");
    const จุดรอ = t.indexOf("await จับเวลา(\"รอฐานทดสอบพร้อม\"");
    const จุดรันแรก = Math.min(...["const code = await รัน(อาร์กิวเมนต์)", "await รันprodLive()", "รัน([`--project=${โปรเจกต์}`"].map(s => t.indexOf(s)).filter(i => i >= 0));
    const จุดสตาร์ท = t.indexOf("await จับเวลา(\"สตาร์ทเซิร์ฟเวอร์\"");
    ผล(จุดรอ > จุดสตาร์ท && จุดรอ < จุดรันแรก, "ฉ. รอฐานพร้อมหลังเซิร์ฟเวอร์ขึ้น ก่อนสั่ง playwright ครั้งแรกทุกโหมด", JSON.stringify({ จุดสตาร์ท, จุดรอ, จุดรันแรก }));
    const ท่อน = t.slice(จุดรอ, จุดรอ + 900);
    ผล(/if \(!พร้อม\.พร้อม\) \{\s*ปิดทั้งหมด\(\);[\s\S]*?process\.exit\(3\)/.test(ท่อน) && ท่อน.includes("พร้อม.เหตุ"),
      "ฉ. ไม่พร้อม = ปิดเซิร์ฟเวอร์ บอกสาเหตุ แล้วออก (ไม่เริ่มข้อแรก)", ท่อน);
    ผล(!/PMS_TESTDB_READY|SKIP_READY/.test(t), "ฉ. ไม่มีตัวแปรแวดล้อมข้ามตัวเช็ก", "");
  }
} finally {
  srv.close();
}
console.log(`\n${ตก ? `${ตก} FAIL` : "ALL PASS"}`);
process.exit(ตก ? 1 : 0);
