-- ── ข้อทดสอบใบ 0307: เลขที่ใบเสนอราคาเริ่ม 0001 ใหม่ทุกปี (เวลาไทย) + ตัวอย่างเลขถัดไป (รอบที่ 1 ข้อ 10 · บอสสั่ง 30 พ.ย. 69) — ข้อมูลปลอม ──
--   1) ปีตามเวลาไทย: 31 ธ.ค. 17:30 UTC (= 1 ม.ค. 00:30 เวลาไทย) = ปีใหม่ · 31 ธ.ค. 16:59 UTC = ปีเดิม
--   2) ข้ามปีได้ 0001: สาขาที่ปีก่อนออกไปถึง 0042 → ใบแรกของปีนี้ = 0001 (ตัวนับปีก่อนไม่ขยับ)
--   3) create_quotation ออกเลข Q-{สาขา}-{ปีไทย}-{เลข} ต่อกัน 0001 → 0002 · ตัวอย่างเลขถัดไป = เลขที่ออกจริงใบถัดไป · อ่านซ้ำไม่จองเลข
--   4) เลขเต็ม (สาขา+ปี+เลข) ซ้ำ = ฐานปฏิเสธ (คีย์หลัก dealer_code+id) · สาขาอื่นใช้เลขเดียวกันได้ (คนละสาขา)
--   5) ตัวอย่างเห็นเฉพาะสาขาตัวเอง · HQ = null · anon เรียกไม่ได้
--   ตกบนโค้ดก่อนใบ 0307: ไม่มีตัวนับรายปี/ฟังก์ชัน (เดิมปีใหม่เลขต่อจากปีเก่า · ปีตาม UTC)
-- รัน: docker exec -i <คอนเทนเนอร์ฐานทดสอบ> psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 < supabase/tests/quote_next_no_preview.sql
begin;
create schema qntest;
create function qntest.as_user(p_uid uuid, p_role text, p_dealer text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'user_role', p_role, 'dealer_code', p_dealer, 'email', 'zzqn@example.test')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- ผู้ดูแลฐานที่ถือสิทธิ์ของดีลเลอร์ (เรียก create_quotation ได้ · ข้ามด่านอื่นของตารางใบด้วย replica ตอนสร้างใบ)
create function qntest.as_dealer_admin(p_uid uuid, p_dealer text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'user_role', 'DEALER_ADMIN', 'dealer_code', p_dealer, 'email', 'zzqn@example.test')::text, true);
end $$;
create function qntest.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
grant usage on schema qntest to authenticated;
grant execute on all functions in schema qntest to authenticated;

set local session_replication_role = replica;
insert into dealers (code, name, region, province, status) values
  ('ZZQN', 'ZZTEST-QN สาขาหนึ่ง', 'กลาง', 'กรุงเทพมหานคร', 'active'),
  ('ZZQO', 'ZZTEST-QN สาขาสอง', 'กลาง', 'นนทบุรี', 'active');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000a7801', 'zzqn-1@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000a7802', 'zzqn-2@example.test', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000a7803', 'zzqn-hq@example.test', 'authenticated', 'authenticated');
insert into profiles (id, role, dealer_code, name, status) values
  ('00000000-0000-4000-8000-0000000a7801', 'DEALER_ADMIN', 'ZZQN', 'ZZQN ผู้จัดการหนึ่ง', 'active'),
  ('00000000-0000-4000-8000-0000000a7802', 'DEALER_ADMIN', 'ZZQO', 'ZZQN ผู้จัดการสอง', 'active'),
  ('00000000-0000-4000-8000-0000000a7803', 'SUPER_ADMIN', '', 'ZZQN HQ', 'active');
-- ปีก่อน ZZQN ออกไปถึง 0042 (ตัวนับปีก่อน = 43) · ตัวนับเดิมแบบไม่แยกปีก็ 43
insert into quote_counters_yearly (dealer_code, year, next_no) values ('ZZQN', _quote_year() - 1, 43);
insert into quote_counters (dealer_code, next_no) values ('ZZQN', 43) on conflict (dealer_code) do update set next_no = 43;
set local session_replication_role = origin;

do $$
declare
  ปี int := _quote_year();
  ก text; ข text; ค text;
  ใบ1 quotations; ใบ2 quotations; ใบอื่น quotations;
  ข้อมูลใบ jsonb := '{"customer": "ZZTEST-QN ลูกค้า", "line_items": [{"name": "ZZ รายการ", "qty": 1, "unit_price": 1000}]}';
begin
  -- 1) ปีตามเวลาไทย
  if _quote_year('2026-12-31 17:30:00+00') <> 2027 then raise exception 'FAIL: 1) 1 ม.ค. 00:30 เวลาไทยต้องเป็นปี 2027 (ได้ %)', _quote_year('2026-12-31 17:30:00+00'); end if;
  if _quote_year('2026-12-31 16:59:00+00') <> 2026 then raise exception 'FAIL: 1) 31 ธ.ค. 23:59 เวลาไทยต้องเป็นปี 2026'; end if;
  if ปี <> extract(year from (now() at time zone 'Asia/Bangkok'))::int then raise exception 'FAIL: 1) ปีปัจจุบันต้องตามเวลาไทย'; end if;
  raise notice 'ok  1) ปีตามเวลาไทย (31 ธ.ค. 17:30 UTC = 2027 · 16:59 UTC = 2026)';

  -- 2+3) ตัวอย่างก่อนออกใบปีนี้ = 0001 (ปีก่อนไปถึง 0042)
  perform qntest.as_user('00000000-0000-4000-8000-0000000a7801', 'DEALER_ADMIN', 'ZZQN');
  ก := quote_next_no_preview();
  ข := quote_next_no_preview();
  if ก is distinct from 'Q-ZZQN-' || ปี || '-0001' or ข is distinct from ก then raise exception 'FAIL: 2) ปีใหม่ต้องเริ่ม 0001 และอ่านซ้ำไม่เดิน (ได้ % / %)', ก, ข; end if;
  raise notice 'ok  2) ปีก่อนถึง 0042 → ตัวอย่างปีนี้ = % · อ่านซ้ำไม่จองเลข', ก;

  -- ออกใบจริงผ่าน create_quotation 2 ใบ (replica = ข้ามด่านอื่นของตารางใบ เช่นต้องผูกใบ HQ — ข้อนี้ตรวจแค่การออกเลข)
  perform qntest.as_dealer_admin('00000000-0000-4000-8000-0000000a7801', 'ZZQN');
  set local session_replication_role = replica;
  ใบ1 := create_quotation('ZZQN', 'Q-', ข้อมูลใบ);
  ใบ2 := create_quotation('ZZQN', 'Q-', ข้อมูลใบ);
  set local session_replication_role = origin;
  if ใบ1.id <> 'Q-ZZQN-' || ปี || '-0001' or ใบ2.id <> 'Q-ZZQN-' || ปี || '-0002' then raise exception 'FAIL: 3) เลขที่ออกจริงต้องเป็น 0001 แล้ว 0002 (ได้ % / %)', ใบ1.id, ใบ2.id; end if;
  if ก <> ใบ1.id then raise exception 'FAIL: 3) ตัวอย่างก่อนออก (%) ต้องตรงเลขที่ออกจริง (%)', ก, ใบ1.id; end if;
  raise notice 'ok  3) ออกจริง % → % · ตรงกับตัวอย่าง', ใบ1.id, ใบ2.id;
  perform qntest.as_admin();
  if (select next_no from quote_counters_yearly where dealer_code = 'ZZQN' and year = ปี - 1) <> 43 then raise exception 'FAIL: 2) ตัวนับปีก่อนต้องไม่ขยับ'; end if;
  raise notice 'ok  2) ตัวนับปีก่อนคง 43 (ใบเก่าคงเลขเดิม)';
  perform qntest.as_user('00000000-0000-4000-8000-0000000a7801', 'DEALER_ADMIN', 'ZZQN');
  ค := quote_next_no_preview();
  if ค is distinct from 'Q-ZZQN-' || ปี || '-0003' then raise exception 'FAIL: 3) หลังออก 2 ใบ ตัวอย่างต้องเป็น 0003 (ได้ %)', ค; end if;
  raise notice 'ok  3) หลังออก 2 ใบ ตัวอย่าง = %', ค;
  perform qntest.as_admin();

  -- 4) เลขเต็มซ้ำ = ปฏิเสธ · สาขาอื่นเลขเดียวกันได้
  begin
    set local session_replication_role = replica;
    insert into quotations select * from quotations where dealer_code = 'ZZQN' and id = ใบ1.id;
    raise exception 'FAIL: 4) เลขเต็มซ้ำ (%) ต้องถูกปฏิเสธ แต่บันทึกผ่าน', ใบ1.id;
  exception when unique_violation then
    raise notice 'ok  4) เลขเต็มซ้ำ % = ฐานปฏิเสธ (%)', ใบ1.id, sqlerrm;
  end;
  set local session_replication_role = origin;
  perform qntest.as_dealer_admin('00000000-0000-4000-8000-0000000a7802', 'ZZQO');
  set local session_replication_role = replica;
  ใบอื่น := create_quotation('ZZQO', 'Q-', ข้อมูลใบ);
  set local session_replication_role = origin;
  if ใบอื่น.id <> 'Q-ZZQO-' || ปี || '-0001' then raise exception 'FAIL: 4) สาขาอื่นเริ่ม 0001 ของตัวเอง (ได้ %)', ใบอื่น.id; end if;
  raise notice 'ok  4) สาขาอื่นออก % (ตัวนับแยกสาขา)', ใบอื่น.id;
  perform qntest.as_admin();

  -- 6) ใบที่เข้าตารางโดยไม่ผ่านตัวนับ (ข้อมูลตั้งต้นใส่หลังลงใบ · ย้าย/กู้ข้อมูล) → เลขใหม่ต้องข้ามเลขที่มีอยู่ ไม่ชน
  --    (รอบตรวจ 1 ธ.ค. 69: ตัวนับรายปีว่าง ออก 0001 ชนใบของข้อมูลตั้งต้น quotations_pkey) — ข้อถัดไป
end $$;

do $$
declare
  ปี int := _quote_year();
  ก text; ใบ quotations;
begin
  set local session_replication_role = replica;
  insert into quotations (id, dealer_code, customer, status, total_value, line_items)
    values ('Q-ZZQO-' || ปี || '-0007', 'ZZQO', 'ZZTEST-QN เข้าตรง', 'draft', 0, '[]'),
           ('Q-ZZQO-' || ปี || '-0009-V2', 'ZZQO', 'ZZTEST-QN เข้าตรง ฉบับ 2', 'draft', 0, '[]');
  set local session_replication_role = origin;
  perform qntest.as_user('00000000-0000-4000-8000-0000000a7802', 'DEALER_ADMIN', 'ZZQO');
  ก := quote_next_no_preview();
  perform qntest.as_dealer_admin('00000000-0000-4000-8000-0000000a7802', 'ZZQO');
  set local session_replication_role = replica;
  ใบ := create_quotation('ZZQO', 'Q-', '{"customer": "ZZTEST-QN ลูกค้า", "line_items": [{"name": "ZZ รายการ", "qty": 1, "unit_price": 1000}]}'::jsonb);
  set local session_replication_role = origin;
  if ใบ.id <> 'Q-ZZQO-' || ปี || '-0010' or ก <> ใบ.id then
    raise exception 'FAIL: 6) มีใบ 0007 / 0009-V2 ที่ไม่ผ่านตัวนับ → ตัวอย่างและเลขที่ออกต้องเป็น 0010 (ได้ % / %)', ก, ใบ.id; end if;
  raise notice 'ok  6) ใบที่เข้าตรงไม่ผ่านตัวนับ → ข้ามเลขที่มี: ตัวอย่าง % = ออกจริง %', ก, ใบ.id;
  perform qntest.as_admin();

  -- 5) HQ = null
  perform qntest.as_user('00000000-0000-4000-8000-0000000a7803', 'SUPER_ADMIN', '');
  if quote_next_no_preview() is not null then raise exception 'FAIL: 5) HQ ต้องได้ null'; end if;
  raise notice 'ok  5) HQ = null';
  perform qntest.as_admin();
end $$;

do $$
begin
  if has_function_privilege('anon', 'public.quote_next_no_preview()', 'execute') then raise exception 'FAIL: 5) anon ต้องเรียกไม่ได้'; end if;
  if not has_function_privilege('authenticated', 'public.quote_next_no_preview()', 'execute') then raise exception 'FAIL: 5) ผู้ล็อกอินต้องเรียกได้'; end if;
  if has_table_privilege('authenticated', 'public.quote_counters_yearly', 'select') then raise exception 'FAIL: 5) ตัวนับอ่านตรงไม่ได้'; end if;
  raise notice 'ok  5) anon เรียกไม่ได้ · ผู้ล็อกอินเรียกได้ · ตัวนับอ่านตรงไม่ได้';
end $$;

select 'ALL PASS' as result;
rollback;
