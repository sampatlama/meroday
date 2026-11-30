-- Publishing notifies scheduled employees; changes are audited and the log is owner-only.
begin;
\ir ../helpers/fixtures.psql
select plan(12);

-- Fixture published sched_a1_pub (employee_a1 + employee_a1b) as the database owner.
select is(
  (select count(*)::int from public.notifications
   where type = 'schedule_published' and data ->> 'schedule_id' = tests.id('sched_a1_pub')::text),
  2, 'publishing notifies each scheduled employee once'
);

select tests.login_as('manager_a1');
select tests.row_count(format($$update public.schedules set status = 'published' where id = %L$$, tests.id('sched_a1_draft')));

select tests.logout();
select results_eq(
  format($$select recipient_id, title from public.notifications where data ->> 'schedule_id' = %L$$,
    tests.id('sched_a1_draft')),
  format($$values (%L::uuid, 'Dienstplan veröffentlicht')$$, tests.id('employee_a1')),
  'notification goes to the scheduled employee in their language'
);
select is(
  (select count(*)::int from public.notifications where recipient_id = tests.id('manager_a1')),
  0, 'the publishing manager is not notified about their own action'
);

-- English-speaking employees get English text.
update public.profiles set preferred_locale = 'en' where id = tests.id('employee_a2');
update public.schedules set status = 'archived' where id = tests.id('sched_a2_pub');
insert into public.schedules (business_id, location_id, week_start)
values (tests.id('business_a'), tests.id('loc_a2'), '2026-12-07');
insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
select business_id, location_id, id, tests.id('m_employee_a2'), '2026-12-08 07:00Z', '2026-12-08 15:00Z'
from public.schedules where location_id = tests.id('loc_a2') and week_start = '2026-12-07';
update public.schedules set status = 'published' where location_id = tests.id('loc_a2') and week_start = '2026-12-07';
select is(
  (select title from public.notifications
   where recipient_id = tests.id('employee_a2') and data ->> 'week_start' = '2026-12-07'),
  'Schedule published', 'English-speaking employees receive English notifications'
);

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
select ok(
  exists (
    select 1 from public.audit_logs
    where table_name = 'schedules' and action = 'UPDATE'
      and record_id = tests.id('sched_a1_draft')::text
      and actor_id = tests.id('manager_a1')
      and new_data ->> 'status' = 'published'
  ),
  'publishing is audited with the acting user'
);

select tests.login_as('owner_a');
select ok((select count(*) from public.audit_logs) > 0, 'owners can read their business audit log');
select is(
  (select count(*)::int from public.audit_logs where business_id <> tests.id('business_a')),
  0, 'owners see only their own business log'
);
select throws_ok(
  $$insert into public.audit_logs (action, table_name) values ('INSERT', 'forged')$$,
  '42501', null, 'audit entries cannot be forged'
);
select throws_ok(
  'update public.audit_logs set actor_id = null',
  '42501', null, 'audit entries cannot be altered'
);
select throws_ok(
  'delete from public.audit_logs',
  '42501', null, 'audit entries cannot be deleted'
);

select tests.login_as('manager_a_all');
select is((select count(*)::int from public.audit_logs), 0, 'managers cannot read the audit log');
select tests.login_as('owner_b');
select is(
  (select count(*)::int from public.audit_logs where business_id = tests.id('business_a')),
  0, 'other businesses cannot read the log'
);

select * from finish();
rollback;
