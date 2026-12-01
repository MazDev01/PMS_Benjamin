// ── ข้อทดสอบ: ซ้อมลงใบ 0307 (เลขใบเสนอราคาเริ่ม 0001 ใหม่ทุกปี · รอบที่ 1 ข้อ 10 · บอสสั่ง 30 พ.ย. 69) แบบ db push บนฐานแยกชั่วคราว ──
//   ก่อนลงใบ: สาขา ZZA มีใบปี 2026 เลขสูงสุด 0042 (มีฉบับ -V2) + ใบปี 2025 เลข 0007 · สาขา ZZB มีใบปี 2026 เลข 0003
//     · ใบเลขรูปแบบอื่น (ไม่ตรง Q-{สาขา}-{ปี}-{เลข}) ไม่นับ · ใบของสาขาที่ไม่มีในตาราง dealers ไม่นับ
//   หลังลงใบ: ตัวนับรายปีตั้งจากเลขสูงสุด + 1 ต่อสาขา+ปี (ใบเก่าคงเลขเดิม) · ใบที่มีอยู่ไม่ถูกแก้ · ลงใบไม่มี WARNING
//   ตกบนโค้ดเดิม: ไม่มีใบ 0307 (ซ้อมใบโยน "ไม่พบใบ")
// รัน: node tests/tools/migration-0307.test.mjs   (ต้องมี docker + ฐานทดสอบเปิดอยู่ · ไม่แตะข้อมูลฐานทดสอบร่วม)
import { existsSync } from "node:fs";
import { ซ้อมใบ } from "../../scripts/lib/migrationRehearsal.mjs";

let ตก = 0;
const ผล = (ถูก, ชื่อ, เพิ่ม = "") => { if (!ถูก) ตก++; console.log(`${ถูก ? "✓" : "✗"} ${ชื่อ}${ถูก ? "" : `\n   ${String(เพิ่ม).slice(0, 1500)}`}`); };
const ใบ = "0307_quote_next_no_preview.sql";
ผล(existsSync(`supabase/migrations/${ใบ}`), `มีใบ ${ใบ}`);

const ก่อนลงใบ = `insert into public.dealers (code, name, province, region, status) values ('ZZA', 'ZZTEST ก', 'ตราด', 'ตะวันออก', 'active'), ('ZZB', 'ZZTEST ข', 'ตราด', 'ตะวันออก', 'active');
set session_replication_role = replica;
insert into public.quotations (id, dealer_code, customer, status, total_value, line_items) values
  ('Q-ZZA-2026-0005', 'ZZA', 'ZZTEST 1', 'draft', 0, '[]'),
  ('Q-ZZA-2026-0042', 'ZZA', 'ZZTEST 2', 'draft', 0, '[]'),
  ('Q-ZZA-2026-0042-V2', 'ZZA', 'ZZTEST 3', 'draft', 0, '[]'),
  ('Q-ZZA-2025-0007', 'ZZA', 'ZZTEST 4', 'draft', 0, '[]'),
  ('Q-ZZB-2026-0003', 'ZZB', 'ZZTEST 5', 'draft', 0, '[]'),
  ('ZZ-ไม่ตรงรูป-9999', 'ZZB', 'ZZTEST 6', 'draft', 0, '[]'),
  ('Q-ZZX-2026-0500', 'ZZX', 'ZZTEST 7', 'draft', 0, '[]');
set session_replication_role = origin;`;

const หลังลงใบ = `select 'ตัวนับ=' || string_agg(dealer_code || ':' || year || ':' || next_no, ',' order by dealer_code, year) from public.quote_counters_yearly;
select 'ใบเดิม=' || count(*) || ':' || string_agg(id, ',' order by id) from public.quotations;
select 'anon=' || has_table_privilege('anon', 'public.quote_counters_yearly', 'select');`;

try {
  const r = ซ้อมใบ({ ใบ, ก่อนลงใบ, หลังลงใบ });
  const ค่า = (k) => new RegExp(`(?:^|NOTICE:\\s+)${k}=(.*)$`, "m").exec(r.ผลตรวจ)?.[1]?.trim() ?? "(ไม่มีบรรทัด)";
  ผล(r.warnings.length === 0, "ลงใบแบบ db push ไม่มี WARNING", r.warnings.join("\n"));
  ผล(ค่า("ตัวนับ") === "ZZA:2025:8,ZZA:2026:43,ZZB:2026:4",
    "ตัวนับรายปี = เลขสูงสุด + 1 ต่อสาขา+ปี (นับฉบับ -V2 · ไม่นับเลขผิดรูป · ไม่นับสาขาที่ไม่มีในตาราง)", ค่า("ตัวนับ"));
  ผล(ค่า("ใบเดิม") === "7:Q-ZZA-2025-0007,Q-ZZA-2026-0005,Q-ZZA-2026-0042,Q-ZZA-2026-0042-V2,Q-ZZB-2026-0003,Q-ZZX-2026-0500,ZZ-ไม่ตรงรูป-9999",
    "ใบที่มีอยู่คงเลขเดิมทุกใบ", ค่า("ใบเดิม"));
  ผล(ค่า("anon") === "false", "anon อ่านตัวนับไม่ได้", ค่า("anon"));
} catch (e) {
  ผล(false, "ซ้อมลงใบ 0307 + ตรวจ", e.message);
}
console.log(ตก ? `\n✗ ตก ${ตก} ข้อ` : "\nALL PASS");
process.exit(ตก ? 1 : 0);
