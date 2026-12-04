-- 0309 · เวลาที่ผู้ใช้บันทึกเนื้อหาใบเสนอราคา (บอสตัดสิน 4 ธ.ค. 69 "ตัดตามเวลาบันทึก")
--
-- เหตุ: บอสตัดสินวิธีปัด "ปัดแต่ละบรรทัดเป็น 2 ตำแหน่งก่อน แล้ว 'มูลค่างาน' = ผลรวมของบรรทัดที่ปัดแล้ว … ใช้กับใบใหม่เท่านั้น ·
--   ใบที่ส่งลูกค้าแล้วห้ามเปลี่ยนตัวเลข" + "ใบร่างเดิม: เปิดแก้แล้วบันทึกใหม่ = คิดตามวิธีใหม่ได้ · เปิดดูเฉย ๆ ห้ามเปลี่ยนตัวเลข"
--   → แอปต้องรู้ว่าใบไหน "ผู้ใช้บันทึกเนื้อหาหลังขึ้นเว็บ" · คอลัมน์เดิมใช้ไม่ได้: date (ตั้งใหม่ตอนส่ง) · created_at (ไม่ครอบใบร่างเก่า
--   ที่แก้หลังวันตัด) · updated_at (เปลี่ยนทุก UPDATE รวมงานระบบเปลี่ยนสถานะ)
-- ทางนี้: content_saved_at — ว่าง = ใบที่บันทึกก่อนใบนี้ (แสดง/พิมพ์แบบเดิม) · มีค่า = ใช้ตัวคิดกลาง (lib/boq.ts ยอดบรรทัด)
--   ตั้งค่าเฉพาะ: INSERT (ใบใหม่ · ฉบับใหม่) · UPDATE ที่ใบเป็นใบร่างทั้งก่อนและหลัง และเนื้อหาเปลี่ยน (line_items · markup_percent · total_value)
--   ไม่ตั้ง: งานระบบเปลี่ยนสถานะ (ส่ง · หมดอายุ · superseded · won/lost) · กู้ข้อมูล (pms.restore = '1') · ค่าที่หน้าเว็บส่งมาไม่มีผล
--   ⚠️ ไม่เติมย้อนหลัง — ใบเดิมทุกใบว่าง (บอสสั่ง: ไม่ไล่แก้ข้อมูลเดิม)
-- ลำดับตัวดัก BEFORE = ตามชื่อ: quotations_zy_… ทำงานหลัง quotations_hq_apply_markup (0291 คิด line_items/total_value ใหม่จากใบ HQ)
--   และก่อน quotations_zz_sent_lock / zz_quotations_updated_at → เทียบค่าหลังคิดแล้ว
-- ข้อทดสอบ: tests/scenario/quote-line-rounding.spec.ts (ใบใหม่ · ใบร่างเดิมเปิดดู/แก้แล้วบันทึก · ใบส่งแล้วเปลี่ยนสถานะ ผ่าน API ของแอป)
-- ไม่แปลงข้อมูลเดิม (เพิ่มคอลัมน์ว่าง + ตัวดัก) · ซ้อมลงใบใน begin…rollback บนฐาน dev แล้ว 4 ธ.ค. 69

alter table public.quotations add column if not exists content_saved_at timestamptz;
comment on column public.quotations.content_saved_at is
  'เวลาที่ผู้ใช้บันทึกเนื้อหาใบ (ใบ 0309) — ว่าง = ใบที่บันทึกก่อนวิธีปัดใหม่ (แสดงแบบเดิม) · ฐานตั้งเอง หน้าเว็บส่งมาไม่มีผล';

create or replace function public.quotations_content_saved_at() returns trigger
  language plpgsql as $$
begin
  if coalesce(current_setting('pms.restore', true), '') = '1' then return new; end if;   -- กู้ข้อมูล = คงค่าตามชุดสำรอง
  if tg_op = 'INSERT' then
    new.content_saved_at := now();
    return new;
  end if;
  new.content_saved_at := old.content_saved_at;   -- หน้าเว็บ/งานอื่นเขียนทับเองไม่ได้
  if old.status = 'draft' and new.status = 'draft'
     and (new.line_items is distinct from old.line_items
          or new.markup_percent is distinct from old.markup_percent
          or new.total_value is distinct from old.total_value) then
    new.content_saved_at := now();
  end if;
  return new;
end $$;
comment on function public.quotations_content_saved_at() is
  'ตั้ง content_saved_at เมื่อผู้ใช้บันทึกเนื้อหาใบ (สร้างใบ · แก้ใบร่าง) — งานระบบเปลี่ยนสถานะไม่แตะ (ใบ 0309)';

drop trigger if exists quotations_zy_content_saved_at on public.quotations;
create trigger quotations_zy_content_saved_at
  before insert or update on public.quotations
  for each row execute function public.quotations_content_saved_at();

revoke all on function public.quotations_content_saved_at() from public, anon, authenticated, service_role;   -- ตัวดักเท่านั้น ไม่มีผู้เรียกตรง
