-- ── ข้อทดสอบใบ 0308: รูปแบบเบอร์/อีเมลของลูกค้าเป้าหมาย (รอบที่ 1 ข้อ 4 · บอสสั่ง 30 พ.ย. 69) — ข้อมูลปลอมทั้งหมด ─────────────────
--   1) สร้างลีด: เบอร์ "12" / อีเมล "not-an-email" = ปฏิเสธ · เบอร์/อีเมลถูกรูป = ผ่าน (ชุดค่าเดียวกับ tests/unit/contactFormat.test.ts)
--   2) แก้เบอร์/อีเมลเป็นค่าผิด = ปฏิเสธ · ล้างอีเมลเป็นว่าง = ผ่าน (ไม่บังคับ)
--   3) ลีดเก่าที่เบอร์/อีเมลผิดอยู่แล้ว (ก่อนใบนี้) แก้ช่องอื่นได้ · แก้เบอร์เป็นค่าผิดอื่น = ปฏิเสธ
--   4) ผ่าน lead_apply ด้วยสิทธิ์ดีลเลอร์จริง (authenticated) ก็ถูกกัน
--   ตกบนโค้ดก่อนใบ 0308: ข้อแรกที่ควรถูกปฏิเสธ "ผ่าน"
-- รัน: docker exec -i <คอนเทนเนอร์ฐานทดสอบ> psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 < supabase/tests/lead_contact_format.sql
begin;
create schema lctest;
create function lctest.must_fail(p_sql text, p_like text, p_what text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ilike '%' || p_like || '%' then raise notice 'ok  % (ถูกปฏิเสธ: %)', p_what, sqlerrm; return; end if;
    raise exception 'FAIL: % — ถูกปฏิเสธแต่ข้อความไม่ตรง: %', p_what, sqlerrm;
  end;
  raise exception 'FAIL: % — ควรถูกปฏิเสธแต่ผ่าน', p_what;
end $$;
create function lctest.must_pass(p_sql text, p_what text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then raise exception 'FAIL: % — ควรผ่านแต่ถูกปฏิเสธ: %', p_what, sqlerrm;
  end;
  raise notice 'ok  %', p_what;
end $$;
create function lctest.as_dealer() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000a7901', 'role', 'authenticated',
    'user_role', 'DEALER_ADMIN', 'dealer_code', 'ZZLC', 'email', 'zzlc@example.test')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function lctest.as_admin() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claims', '', true); end $$;
-- สร้างลีดใหม่ 1 แถว (ใช้ num_id ไม่ซ้ำ) — คืนคำสั่ง insert
create function lctest.ins(p_n int, p_phone text, p_email text) returns text language sql as $$
  select format($f$insert into leads (id, num_id, dealer_code, company, name, contact, phone, email, province, status)
                   values (%L, %s, 'ZZLC', %L, %L, 'ZZ ผู้ติดต่อ', %L, %L, 'ตราด', 'WAITING')$f$,
                '#L-ZZLC' || p_n, 997900 + p_n, 'ZZTEST-LC บริษัท ' || p_n, 'ZZTEST-LC บริษัท ' || p_n, p_phone, p_email)
$$;
grant usage on schema lctest to authenticated;
grant execute on all functions in schema lctest to authenticated;

set local session_replication_role = replica;
insert into dealers (code, name, region, province, status) values ('ZZLC', 'ZZTEST-LC สาขา', 'ตะวันออก', 'ตราด', 'active');
insert into dealer_territories (province, dealer_code) values ('ตราด', 'ZZLC');
insert into auth.users (id, email, aud, role) values ('00000000-0000-4000-8000-0000000a7901', 'zzlc@example.test', 'authenticated', 'authenticated');
insert into profiles (id, role, dealer_code, name, status) values ('00000000-0000-4000-8000-0000000a7901', 'DEALER_ADMIN', 'ZZLC', 'ZZLC ผู้จัดการ', 'active');
-- ลีดเก่าที่เบอร์/อีเมลผิดอยู่แล้ว (สภาพก่อนใบนี้)
insert into leads (id, num_id, dealer_code, company, name, contact, phone, email, province, status) values
  ('#L-ZZLC-OLD', 997999, 'ZZLC', 'ZZTEST-LC ลีดเก่า', 'ZZTEST-LC ลีดเก่า', 'ZZ ผู้ติดต่อ', '12', 'not-an-email', 'ตราด', 'WAITING');
set local session_replication_role = origin;

do $$
declare
  เบอร์ถูก text[] := array['000-000-7601', '0000007602', '00-000-7603', '000-000-760', '+66 00 000 7604', '000 000 7605'];
  เบอร์ผิด text[] := array['12', '000-000-76', '12345678901', '1000007601', '000-000-76012', 'โทร 12'];
  -- ไม่มีตัวเลขเลย = "ไม่มีเบอร์" → ตัวกันเดิม lead_phone_required (ใบ 0186) ตัดสิน ไม่ใช่ lead_phone_format (รอบตรวจ deploy42 1 ธ.ค. 69)
  ไม่มีเบอร์ text[] := array['-', 'ไม่มี', 'abc', '   '];
  อีเมลถูก text[] := array['name@example.com', 'a.b+c@example.test', ' x@y.test '];
  อีเมลผิด text[] := array['not-an-email', 'a@b', 'a@b.c', 'a b@c.test', '@c.test', 'a@@c.test'];
  v text;
  n int := 0;
begin
  -- 1) สร้างลีด
  foreach v in array เบอร์ผิด loop
    n := n + 1; perform lctest.must_fail(lctest.ins(n, v, null), 'lead_phone_format', format('1) สร้างลีดเบอร์ %s = ปฏิเสธ', v));
  end loop;
  foreach v in array อีเมลผิด loop
    n := n + 1; perform lctest.must_fail(lctest.ins(n, '000-001-' || lpad(n::text, 4, '0'), v), 'lead_email_format', format('1) สร้างลีดอีเมล %s = ปฏิเสธ', v));
  end loop;
  -- 1b) ไม่มีตัวเลขเลย ด้วยสิทธิ์ดีลเลอร์ (ตัวกันเบอร์ว่างทำงานเฉพาะผู้ใช้ที่ล็อกอิน) → lead_phone_required
  perform lctest.as_dealer();
  foreach v in array ไม่มีเบอร์ loop
    n := n + 1; perform lctest.must_fail(lctest.ins(n, v, null), 'lead_phone_required', format('1b) สร้างลีดเบอร์ "%s" (ไม่มีตัวเลข) = ไม่มีเบอร์ ไม่ใช่รูปแบบผิด', v));
  end loop;
  perform lctest.as_admin();
  foreach v in array เบอร์ถูก loop
    n := n + 1; perform lctest.must_pass(lctest.ins(n, v, null), format('1) สร้างลีดเบอร์ %s = ผ่าน', v));
  end loop;
  foreach v in array อีเมลถูก loop
    n := n + 1; perform lctest.must_pass(lctest.ins(n, '000-002-' || lpad(n::text, 4, '0'), v), format('1) สร้างลีดอีเมล %s = ผ่าน', v));
  end loop;

  -- 2) แก้เบอร์/อีเมล
  perform lctest.must_fail($q$update leads set phone = '12' where dealer_code = 'ZZLC' and num_id between 997901 and 997998$q$, 'lead_phone_format', '2) แก้เบอร์เป็น 12 = ปฏิเสธ');
  perform lctest.must_fail($q$update leads set email = 'not-an-email' where dealer_code = 'ZZLC' and num_id between 997901 and 997998$q$, 'lead_email_format', '2) แก้อีเมลเป็น not-an-email = ปฏิเสธ');
  perform lctest.must_pass($q$update leads set email = null where dealer_code = 'ZZLC' and num_id between 997901 and 997998$q$, '2) ล้างอีเมลเป็นว่าง = ผ่าน');

  -- 3) ลีดเก่าที่ผิดอยู่แล้ว
  perform lctest.must_pass($q$update leads set note = 'ZZ แก้ช่องอื่น' where id = '#L-ZZLC-OLD' and dealer_code = 'ZZLC'$q$, '3) ลีดเก่าเบอร์ 12 แก้ช่องอื่น = ผ่าน');
  perform lctest.must_fail($q$update leads set phone = '13' where id = '#L-ZZLC-OLD' and dealer_code = 'ZZLC'$q$, 'lead_phone_format', '3) ลีดเก่าแก้เบอร์เป็นค่าผิดอื่น = ปฏิเสธ');
  perform lctest.must_pass($q$update leads set phone = '000-000-7699', email = 'zz@example.test' where id = '#L-ZZLC-OLD' and dealer_code = 'ZZLC'$q$, '3) ลีดเก่าแก้เป็นค่าถูก = ผ่าน');

  -- 4) ผ่าน lead_apply ด้วยสิทธิ์ดีลเลอร์จริง
  perform lctest.as_dealer();
  perform lctest.must_fail($q$select lead_apply('#L-ZZLC-OLD', '{"fields": {"phone": "12"}}'::jsonb)$q$, 'lead_phone_format', '4) ดีลเลอร์แก้เบอร์เป็น 12 ผ่าน lead_apply = ปฏิเสธ');
  perform lctest.must_fail($q$select lead_apply('#L-ZZLC-OLD', '{"fields": {"email": "not-an-email"}}'::jsonb)$q$, 'lead_email_format', '4) ดีลเลอร์แก้อีเมลผ่าน lead_apply = ปฏิเสธ');
  perform lctest.as_admin();
  if (select phone from leads where id = '#L-ZZLC-OLD' and dealer_code = 'ZZLC') <> '000-000-7699' then raise exception 'FAIL: 4) เบอร์ต้องคงค่าเดิมหลังถูกปฏิเสธ'; end if;
  raise notice 'ok  4) เบอร์คงค่าเดิมหลังถูกปฏิเสธ';
end $$;

select 'ALL PASS' as result;
rollback;
