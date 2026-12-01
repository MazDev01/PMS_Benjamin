-- ── ใบ 0306: ค่าตั้งภาษีของสาขาต้องอยู่ 0–100 (รอบที่ 1 ข้อ 1 · บอสสั่ง 30 พ.ย. 69) ──────────────────────────────────
-- บอส: "VAT: กันที่ฐาน (ค่าตั้งดีลเลอร์ 0–100) + หน้าเว็บต้องเตือน ห้ามแก้ค่าเองเงียบ ๆ"
-- เดิม: dealer_settings.document เป็น JSON ฐานไม่ตรวจค่า · หน้าเว็บบีบ -5 → 0 เงียบ ๆ · ทางอื่น (API/เรียกตรง) บันทึก -5 / 150 / "abc" ได้
--   (ใบ 0237 อ่าน VAT ติดลบ/ข้อความเป็น 7 ตอนสร้างใบ · ค่าเกิน 100 ตัดเหลือ 100 — ค่าในตั้งค่ากับใบที่ออกจึงไม่ตรงกันเงียบ ๆ)
-- กติกา (ตัวกันเดียว ครอบทุกทางที่บันทึกค่าตั้งสาขา: หน้าเว็บ · /api/v1 · เรียกฐานตรง):
--   · document.vatPercent / document.whtPercent ถ้ามีและไม่ใช่ null ต้องเป็นตัวเลข 0–100
--   · ตรวจเฉพาะตอนสร้างแถว หรือแก้ค่านั้น — แถวเก่าที่ค่าผิดอยู่แล้วแก้ช่องอื่นได้ (แบบเดียวกับใบ 0276 · ไม่ใช้ CHECK)
--   · ข้อมูลตั้งต้น (session_replication_role = replica) ไม่ผ่าน trigger
-- ข้อผิดพลาด: errcode 23514 · "tax_rate_range: …" (ข้อความไทยขึ้นจอผ่าน friendlyError)
-- ข้อทดสอบ: supabase/tests/dealer_settings_tax_range.sql · tests/scenario/settings-vat-range.spec.ts

create or replace function public.dealer_settings_tax_range() returns trigger
  language plpgsql security definer set search_path to 'public' as $$
declare
  k text;
  ชื่อ text;
  v jsonb;
begin
  foreach k in array array['vatPercent', 'whtPercent'] loop
    v := new.document -> k;
    if v is null or jsonb_typeof(v) = 'null' then continue; end if;
    if tg_op = 'UPDATE' and v is not distinct from (old.document -> k) then continue; end if;
    ชื่อ := case k when 'vatPercent' then 'ภาษีมูลค่าเพิ่ม (VAT)' else 'ภาษีหัก ณ ที่จ่าย' end;
    if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > 100 then
      raise exception 'tax_rate_range: % ต้องเป็นตัวเลข 0–100%% (ได้ %)', ชื่อ, v #>> '{}' using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.dealer_settings_tax_range() from public, anon, authenticated, service_role;

drop trigger if exists dealer_settings_tax_range on public.dealer_settings;
create trigger dealer_settings_tax_range before insert or update on public.dealer_settings
  for each row execute function public.dealer_settings_tax_range();
