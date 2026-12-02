-- ── ข้อทดสอบใบ 0306: ค่าตั้งภาษีของสาขา 0–100 (รอบที่ 1 ข้อ 1 · บอสสั่ง 30 พ.ย. 69) — ข้อมูลปลอมทั้งหมด ────────────────────
--   1) สร้างแถว/แก้ VAT เป็น -5 · 150 · "abc" = ปฏิเสธ (tax_rate_range) · 0 · 7 · 100 · 6.5 = ผ่าน
--   2) หัก ณ ที่จ่าย กติกาเดียวกัน
--   3) แถวเก่าที่ค่าผิดอยู่แล้ว (ก่อนใบนี้) แก้ช่องอื่นได้ · แก้ค่าภาษีเป็นค่าผิดอื่น = ปฏิเสธ
--   4) ผ่านสิทธิ์ดีลเลอร์จริง (authenticated · DEALER_ADMIN สาขาตัวเอง) ก็ถูกกัน
--   ตกบนโค้ดก่อนใบ 0306: ข้อแรกที่ควรถูกปฏิเสธ "ผ่าน"
-- รัน: docker exec -i <คอนเทนเนอร์ฐานทดสอบ> psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 < supabase/tests/dealer_settings_tax_range.sql
begin;
create schema txtest;
create function txtest.must_fail(p_sql text, p_like text, p_what text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_like || '%' then raise notice 'ok  % (ถูกปฏิเสธ: %)', p_what, sqlerrm; return; end if;
    raise exception 'FAIL: % — ถูกปฏิเสธแต่ข้อความไม่ตรง: %', p_what, sqlerrm;
  end;
  raise exception 'FAIL: % — ควรถูกปฏิเสธแต่ผ่าน', p_what;
end $$;
create function txtest.must_pass(p_sql text, p_what text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then raise exception 'FAIL: % — ควรผ่านแต่ถูกปฏิเสธ: %', p_what, sqlerrm;
  end;
  raise notice 'ok  %', p_what;
end $$;
create function txtest.as_dealer(p_uid uuid, p_dealer text) returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'user_role', 'DEALER_ADMIN', 'dealer_code', p_dealer, 'email', 'zztx@example.test')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function txtest.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
grant usage on schema txtest to authenticated;
grant execute on all functions in schema txtest to authenticated;

-- ── แถวทดสอบ (replica = ข้ามด่าน: สาขาปลอม 2 แห่ง · แถวเก่าที่ VAT ติดลบอยู่แล้ว = สภาพก่อนใบนี้) ──
set local session_replication_role = replica;
insert into dealers (code, name, region, province, status) values
  ('ZZTX1', 'ZZTEST-TX สาขาหนึ่ง', 'กลาง', 'กรุงเทพมหานคร', 'active'),
  ('ZZTX2', 'ZZTEST-TX สาขาเก่า', 'กลาง', 'กรุงเทพมหานคร', 'active');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000a7701', 'zztx-dealer@example.test', 'authenticated', 'authenticated');
insert into profiles (id, role, dealer_code, name, status) values
  ('00000000-0000-4000-8000-0000000a7701', 'DEALER_ADMIN', 'ZZTX1', 'ZZTX ผู้จัดการ', 'active');
insert into dealer_settings (dealer_code, document) values ('ZZTX2', '{"vatPercent": -5, "whtPercent": 3, "validityDays": 30}');
set local session_replication_role = origin;

do $$
begin
  -- 1) VAT
  perform txtest.must_fail($q$insert into dealer_settings (dealer_code, document) values ('ZZTX1', '{"vatPercent": -5}')$q$, 'tax_rate_range', '1) สร้างแถว VAT -5 = ปฏิเสธ');
  perform txtest.must_pass($q$insert into dealer_settings (dealer_code, document) values ('ZZTX1', '{"vatPercent": 7, "whtPercent": 3}')$q$, '1) สร้างแถว VAT 7 = ผ่าน');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": -5}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '1) แก้ VAT เป็น -5 = ปฏิเสธ');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": 150}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '1) แก้ VAT เป็น 150 = ปฏิเสธ');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": "abc"}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '1) แก้ VAT เป็นข้อความ = ปฏิเสธ');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": 100.01}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '1) แก้ VAT เป็น 100.01 = ปฏิเสธ');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"vatPercent": 0}' where dealer_code = 'ZZTX1'$q$, '1) แก้ VAT เป็น 0 = ผ่าน');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"vatPercent": 100}' where dealer_code = 'ZZTX1'$q$, '1) แก้ VAT เป็น 100 = ผ่าน');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"vatPercent": 6.5}' where dealer_code = 'ZZTX1'$q$, '1) แก้ VAT เป็น 6.5 = ผ่าน');
  if (select document->>'vatPercent' from dealer_settings where dealer_code = 'ZZTX1') <> '6.5' then raise exception 'FAIL: 1) ค่าที่บันทึกต้องตามที่ส่ง (6.5) ไม่ถูกแก้เอง'; end if;
  raise notice 'ok  1) ค่าที่บันทึก = 6.5 ตามที่ส่ง';

  -- 2) หัก ณ ที่จ่าย
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"whtPercent": -1}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '2) แก้หัก ณ ที่จ่ายเป็น -1 = ปฏิเสธ');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"whtPercent": 101}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '2) แก้หัก ณ ที่จ่ายเป็น 101 = ปฏิเสธ');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"whtPercent": 5}' where dealer_code = 'ZZTX1'$q$, '2) แก้หัก ณ ที่จ่ายเป็น 5 = ผ่าน');

  -- 3) แถวเก่าที่ VAT ผิดอยู่แล้ว
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"validityDays": 45}' where dealer_code = 'ZZTX2'$q$, '3) แถวเก่า VAT -5 แก้ช่องอื่น = ผ่าน (ไม่ขวางงานอื่น)');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": -6}' where dealer_code = 'ZZTX2'$q$, 'tax_rate_range', '3) แถวเก่าแก้ VAT เป็นค่าผิดอื่น = ปฏิเสธ');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"vatPercent": 7}' where dealer_code = 'ZZTX2'$q$, '3) แถวเก่าแก้ VAT เป็น 7 = ผ่าน');

  -- 4) ผ่านสิทธิ์ดีลเลอร์จริง
  perform txtest.as_dealer('00000000-0000-4000-8000-0000000a7701', 'ZZTX1');
  perform txtest.must_fail($q$update dealer_settings set document = document || '{"vatPercent": -5}' where dealer_code = 'ZZTX1'$q$, 'tax_rate_range', '4) ดีลเลอร์ (authenticated) ตั้ง VAT -5 = ปฏิเสธ');
  perform txtest.must_pass($q$update dealer_settings set document = document || '{"vatPercent": 7}' where dealer_code = 'ZZTX1'$q$, '4) ดีลเลอร์ตั้ง VAT 7 = ผ่าน');
  if (select document->>'vatPercent' from dealer_settings where dealer_code = 'ZZTX1') <> '7' then raise exception 'FAIL: 4) ดีลเลอร์บันทึก VAT 7 ไม่ลงจริง (RLS ปฏิเสธเงียบ?)'; end if;
  raise notice 'ok  4) ดีลเลอร์บันทึก VAT 7 ลงจริง';
  perform txtest.as_admin();
end $$;

select 'ALL PASS' as result;
rollback;
