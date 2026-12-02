-- ── ใบ 0308: รูปแบบเบอร์โทร / อีเมลของลูกค้าเป้าหมาย (รอบที่ 1 ข้อ 4 · บอสสั่ง 30 พ.ย. 69 "เบอร์/อีเมล: ตรวจที่เซิร์ฟเวอร์ด้วย") ──────────
-- เดิม: ฟอร์มเพิ่มลูกค้าเป้าหมายรับเบอร์ "12" อีเมล "not-an-email" · ฐานตรวจแค่ว่าไม่ว่าง (ใบ 0276) → ทุกทาง (หน้าเว็บ · /api/v1 · lead_apply) บันทึกได้
-- กติกา (ตัวกันเดียวที่ตาราง leads — ครอบทุกทางที่บันทึกลีด: สร้างใหม่ · lead_apply · API · เรียกฐานตรง):
--   · เบอร์: ตัวเลข (ตัดขีด/ช่องว่าง · +66 = 0) ต้องขึ้นต้น 0 และยาว 9–10 หลัก — 0X-XXX-XXXX · 0XX-XXX-XXX (บ้าน 9 หลัก) · 0XX-XXX-XXXX (มือถือ 10 หลัก)
--     ตรงกับช่องพิมพ์ของหน้าเว็บ (formatPhone ตัดที่ 10 หลัก) · ว่าง = ตัวกันช่องบังคับเดิม (0276) เป็นคนตัดสิน ไม่ใช่ใบนี้
--   · อีเมล: ไม่บังคับ · มีค่า = ต้องเป็น x@y.test (รูปเดียวกับหน้าเว็บทุกฟอร์ม)
--   · ตรวจเฉพาะตอนสร้างแถว หรือแก้ช่องนั้น — ลีดเก่าที่เบอร์/อีเมลผิดอยู่แล้วแก้ช่องอื่น/เปลี่ยนขั้นได้ (แบบเดียวกับใบ 0276 · ไม่ใช้ CHECK)
--   · ข้อมูลตั้งต้น (session_replication_role = replica) ไม่ผ่าน trigger
-- ข้อผิดพลาด: errcode 23514 · "lead_phone_format: …" / "lead_email_format: …" (ข้อความไทยขึ้นจอผ่าน friendlyError)
-- ข้อทดสอบ: supabase/tests/lead_contact_format.sql · tests/scenario/lead-contact-format.spec.ts

create or replace function public.leads_contact_format() returns trigger
  language plpgsql security definer set search_path to 'public' as $$
declare
  เบอร์ text;
  อีเมล text;
begin
  -- ตรวจรูปแบบเฉพาะเมื่อมีตัวเลขอย่างน้อย 1 ตัว — ไม่มีตัวเลขเลย ("-" · "ไม่มี" · ช่องว่าง) = "ไม่มีเบอร์" ให้ตัวกันเดิม
  --   leads_new_lead_guard (ใบ 0186 · lead_phone_required) ตัดสิน · trigger นี้ชื่อเรียงก่อน จึงทำงานก่อน — เดิมตรวจทุกค่าที่ไม่ว่าง
  --   → "-" ได้ lead_phone_format แทน lead_phone_required (รอบตรวจเต็ม deploy42 1 ธ.ค. 69 · flow-lead-rules-at-db.spec.ts)
  if (tg_op = 'INSERT' or new.phone is distinct from old.phone) and regexp_replace(coalesce(new.phone, ''), '\D', '', 'g') <> '' then
    เบอร์ := _phone_digits(new.phone);
    if เบอร์ !~ '^0[0-9]{8,9}$' then
      raise exception 'lead_phone_format: เบอร์โทรศัพท์ "%" ไม่ถูกต้อง — ต้องเป็นตัวเลข 9–10 หลักขึ้นต้นด้วย 0 เช่น 0XX-XXX-XXXX หรือ 0X-XXX-XXXX', new.phone
        using errcode = '23514';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.email is distinct from old.email) and btrim(coalesce(new.email, '')) <> '' then
    อีเมล := btrim(new.email);
    if อีเมล !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]{2,}$' then
      raise exception 'lead_email_format: อีเมล "%" รูปแบบไม่ถูกต้อง เช่น name@example.com', new.email
        using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.leads_contact_format() from public, anon, authenticated, service_role;

drop trigger if exists leads_contact_format on public.leads;
create trigger leads_contact_format before insert or update of phone, email on public.leads
  for each row execute function public.leads_contact_format();
