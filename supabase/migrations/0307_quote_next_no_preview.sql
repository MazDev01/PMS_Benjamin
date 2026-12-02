-- ── ใบ 0307: เลขที่ใบเสนอราคาเริ่ม 0001 ใหม่ทุกปี + ตัวอย่างเลขถัดไปของสาขา (รอบที่ 1 ข้อ 10 · บอสสั่ง 30 พ.ย. 69) ───────────────────
-- บอส: "เลขใบเสนอราคา: เริ่ม 0001 ใหม่ทุกปี (เลขมีปีอยู่ในใบแล้ว) · ต้องมีข้อทดสอบว่าเลขใบเต็ม (สาขา+ปี+เลข) ซ้ำกันไม่ได้ที่ฐาน"
-- เดิม (ใบ 0151): ตัวนับ quote_counters ต่อสาขาไม่แยกปี → ปีใหม่เลขต่อจากปีเก่า (Q-SKN-2027-0043) · ปีในเลขคิดตามเวลา UTC
--   (ใบที่ออก 1 ม.ค. 00:00–06:59 เวลาไทยได้ปีเก่า) · ช่อง "ตัวอย่างเลขที่ถัดไป" ในตั้งค่าเอาค่า runningNumber (1001/1101) ที่ระบบไม่เคยใช้มาโชว์
--   ไล่โค้ด 30 พ.ย. 69: เลขจริงไม่เคยกระโดด — ออกจากตัวนับในทรานแซกชันเดียวกับการบันทึกใบ (แจ้งคนรวมงานแล้ว)
-- ใหม่:
--   1) ตัวนับ quote_counters_yearly (สาขา + ปี) · ปี = ปีตามเวลาไทย (Asia/Bangkok) · ปีใหม่เริ่ม 0001
--      ตั้งค่าเริ่มจากใบที่มีอยู่: เลขสูงสุดของแต่ละสาขา+ปีในเลขที่ใบ + 1 (ใบเก่าคงเลขเดิมทุกใบ · ปีนี้ต่อจากเลขเดิม ไม่ชนใบที่มี)
--      quote_counters เดิมคงไว้ (ไม่ drop · ไม่ใช้ออกเลขแล้ว)
--   2) create_quotation ออกเลขจากตัวนับรายปี (เนื้อเดิมของใบ 0151 ทุกอย่าง ยกเว้นบรรทัดออกเลข) · next_quote_no (ไม่มีหน้าเว็บเรียกแล้ว) ใช้ตัวนับเดียวกัน
--   3) quote_next_no_preview() = เลขถัดไปของสาขาที่ล็อกอิน ปีนี้ (อ่านอย่างเดียว ไม่จอง) · HQ/ไม่มีสาขา = null
--   เลขเต็มซ้ำไม่ได้: คีย์หลักของ quotations = (dealer_code, id) ตั้งแต่ใบ 0022 · id = Q-{สาขา}-{ปี}-{เลข}
-- ข้อทดสอบ: supabase/tests/quote_next_no_preview.sql (ข้ามปีได้ 0001 · ปีตามเวลาไทย · เลขเต็มซ้ำ = ปฏิเสธ · ตัวอย่าง = เลขที่ออกจริง)

create table if not exists public.quote_counters_yearly (
  dealer_code text not null references public.dealers(code) on update cascade on delete cascade,
  year        integer not null check (year between 2000 and 2999),
  next_no     integer not null default 1 check (next_no >= 1),
  primary key (dealer_code, year)
);
alter table public.quote_counters_yearly enable row level security;
-- ไม่มี policy = อ่าน/เขียนตรงไม่ได้ (ผ่านฟังก์ชันด้านล่างเท่านั้น · แบบเดียวกับ quote_counters ใบ 0031)
revoke all on table public.quote_counters_yearly from public, anon, authenticated;

-- ปีตามเวลาไทย (รับเวลาได้ — ข้อทดสอบพิสูจน์ 31 ธ.ค. 17:30 UTC = 1 ม.ค. 00:30 เวลาไทย = ปีใหม่)
create or replace function public._quote_year(p_at timestamptz default now()) returns integer
  language sql stable set search_path to 'public' as $$ select extract(year from (p_at at time zone 'Asia/Bangkok'))::integer $$;
revoke all on function public._quote_year(timestamptz) from public, anon, authenticated, service_role;

-- ค่าเริ่มจากใบที่มีอยู่: Q-{สาขา}-{ปี}-{เลข}[-Vn] → เลขสูงสุด + 1 ต่อสาขา+ปี
insert into public.quote_counters_yearly (dealer_code, year, next_no)
select q.dealer_code, (m[1])::integer, max((m[2])::integer) + 1
  from public.quotations q
  cross join lateral regexp_match(q.id, '^Q-' || q.dealer_code || '-([0-9]{4})-([0-9]{1,9})(-V[0-9]+)?$') as m
 where m is not null and exists (select 1 from public.dealers d where d.code = q.dealer_code)
 group by q.dealer_code, (m[1])::integer
on conflict (dealer_code, year) do update set next_no = greatest(quote_counters_yearly.next_no, excluded.next_no);

-- ออกเลขถัดไปของสาขา+ปีนี้ (จองเลข · เรียกในทรานแซกชันเดียวกับการบันทึกใบ)
-- เลขสูงสุดที่ใช้แล้วของสาขา+ปี (อ่านจากเลขที่ใบจริง · รวมฉบับ -Vn) — ตัวออกเลข/ตัวอย่างเลขไม่ต่ำกว่านี้ + 1 เสมอ
--   ใบที่เข้าตารางโดยไม่ผ่านตัวนับ (ข้อมูลตั้งต้นของฐานทดสอบใส่หลังลงใบ · ย้าย/กู้ข้อมูล) ต้องไม่ทำให้เลขใหม่ชนเลขเดิม
--   (รอบตรวจของงานนี้ 1 ธ.ค. 69: ตัวนับรายปีว่าง → ออก 0001 ชนใบ Q-CNX-…-0001 ของข้อมูลตั้งต้น · quotations_pkey)
create or replace function public._quote_max_used(p_dealer text, p_year integer) returns integer
  language sql stable security definer set search_path to 'public' as $$
  select coalesce(max((m[1])::integer), 0)
    from quotations q
    cross join lateral regexp_match(q.id, '^Q-' || p_dealer || '-' || p_year || '-([0-9]{1,9})(-V[0-9]+)?$') as m
   where q.dealer_code = p_dealer and m is not null
$$;
revoke all on function public._quote_max_used(text, integer) from public, anon, authenticated, service_role;

create or replace function public._quote_take_no(p_dealer text) returns integer
  language plpgsql security definer set search_path to 'public' as $$
declare
  n integer;
  y integer := _quote_year();
  ใช้แล้ว integer := _quote_max_used(p_dealer, y);
begin
  insert into quote_counters_yearly (dealer_code, year, next_no) values (p_dealer, y, ใช้แล้ว + 2)
    on conflict (dealer_code, year) do update set next_no = greatest(quote_counters_yearly.next_no, ใช้แล้ว + 1) + 1
    returning next_no - 1 into n;
  return n;
end $$;
revoke all on function public._quote_take_no(text) from public, anon, authenticated, service_role;

create or replace function public.create_quotation(
  p_dealer text, p_prefix text, p_payload jsonb
) returns quotations
language plpgsql
security definer
set search_path = public
as $$
declare
  n        integer;
  num      text;
  result   quotations;
  defaults jsonb := jsonb_build_object(
    'total_value',   0,
    'material_cost', 0,
    'items',         0,
    'line_items',    '[]'::jsonb,
    'price_history', '[]'::jsonb,   -- 0148 · ห้ามว่าง — ต้องมีที่นี่ ไม่งั้นสร้างใบไม่ได้เลย
    'status',        'draft'
  );
begin
  if not (can_write_sales() and p_dealer = auth_dealer()) then
    raise exception 'forbidden: no permission to create quotation for %', p_dealer;
  end if;
  if p_dealer is null or p_dealer = '' then
    raise exception 'forbidden: empty dealer';
  end if;
  if coalesce(jsonb_array_length(p_payload->'line_items'), 0) = 0 then
    raise exception 'invalid: quotation must have at least one line item';
  end if;

  -- ใบ 0307: ตัวนับแยกสาขา+ปี (ปีตามเวลาไทย) — ปีใหม่เริ่ม 0001
  n := _quote_take_no(p_dealer);
  num := coalesce(nullif(p_prefix, ''), 'Q-') || p_dealer || '-' || _quote_year() || '-' || lpad(n::text, 4, '0');

  insert into quotations
    select * from jsonb_populate_record(
      null::quotations,
      defaults || p_payload || jsonb_build_object('id', num, 'dealer_code', p_dealer, 'created_at', now()))
    returning * into result;

  return result;
end $$;

-- ตัวออกเลขเดิม (ไม่มีหน้าเว็บเรียกแล้ว) — ใช้ตัวนับเดียวกัน กันเลขสองชุดออกมาชนกัน · ตรวจสาขาแบบเดิม (ใบ 0031)
create or replace function public.next_quote_no(p_dealer text, p_prefix text default 'Q-')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  if not (can_write_sales() and p_dealer = auth_dealer()) then
    raise exception 'forbidden: no permission to issue quote number for %', p_dealer;
  end if;
  n := _quote_take_no(p_dealer);
  return coalesce(nullif(p_prefix, ''), 'Q-') || p_dealer || '-' || _quote_year() || '-' || lpad(n::text, 4, '0');
end $$;

-- เลขถัดไปของสาขาที่ล็อกอิน ปีนี้ (อ่านอย่างเดียว ไม่จอง · สองคนเปิดพร้อมกันเห็นเลขเดียวกัน — เป็นตัวอย่าง ไม่ใช่การจอง)
create or replace function public.quote_next_no_preview() returns text
  language plpgsql stable security definer set search_path to 'public' as $$
declare
  d text := auth_dealer();
  n integer;
begin
  if d is null or d = '' then return null; end if;
  select c.next_no into n from quote_counters_yearly c where c.dealer_code = d and c.year = _quote_year();
  n := greatest(coalesce(n, 1), _quote_max_used(d, _quote_year()) + 1);
  return 'Q-' || d || '-' || _quote_year() || '-' || lpad(n::text, 4, '0');
end $$;
revoke all on function public.quote_next_no_preview() from public, anon, authenticated, service_role;
grant execute on function public.quote_next_no_preview() to authenticated;
