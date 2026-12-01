-- Push notifications: token storage, preferences, delivery dedupe, reminders, invitations.
begin;
\ir ../helpers/fixtures.psql
select plan(38);

-- ---------------------------------------------------------------------------
-- Token storage is private
-- ---------------------------------------------------------------------------
select ok(not has_table_privilege('authenticated', 'public.push_devices', 'SELECT'),
  'clients cannot read push tokens');
select ok(not has_table_privilege('authenticated', 'public.push_devices', 'INSERT'),
  'clients cannot write push tokens directly');
select ok(not has_table_privilege('authenticated', 'public.push_deliveries', 'SELECT'),
  'clients cannot read delivery records');
select ok(not has_function_privilege('authenticated', 'public.claim_push_batch(integer)', 'EXECUTE'),
  'clients cannot claim push batches');
select ok(not has_function_privilege('authenticated', 'public.enqueue_shift_reminders(timestamptz)', 'EXECUTE'),
  'clients cannot enqueue reminders');
select ok(not has_function_privilege('anon', 'public.register_push_device(uuid, text, text, text)', 'EXECUTE'),
  'anonymous users cannot register devices');

-- ---------------------------------------------------------------------------
-- Registration: users and devices, multiple devices, account switches
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select lives_ok(
  $$select public.register_push_device('11111111-1111-4111-8111-111111111111', 'ExponentPushToken[phoneAAAAAAAA]', 'ios', '0.1.0')$$,
  'an employee registers their phone'
);
select lives_ok(
  $$select public.register_push_device('22222222-2222-4222-8222-222222222222', 'ExponentPushToken[tabletAAAAAAA]', 'android')$$,
  'the same employee registers a second device'
);
select lives_ok(
  $$select public.register_push_device('11111111-1111-4111-8111-111111111111', 'ExponentPushToken[phoneAAAAAAAA]', 'ios', '0.1.0')$$,
  're-registering is idempotent'
);
select throws_ok(
  $$select public.register_push_device('33333333-3333-4333-8333-333333333333', 'not-a-token', 'ios')$$,
  '22023', null, 'malformed tokens are rejected'
);
select throws_ok(
  $$select public.register_push_device('33333333-3333-4333-8333-333333333333', 'ExponentPushToken[webAAAAAAAAA]', 'web')$$,
  '22023', null, 'unknown platforms are rejected'
);
select tests.logout();
select is(
  (select count(*)::int from public.push_devices where user_id = tests.id('employee_a1')),
  2, 'one row per installation, several devices per user'
);

-- Another account signs in on the phone: the phone now belongs to them only.
select tests.login_as('employee_a1b');
select public.register_push_device('11111111-1111-4111-8111-111111111111', 'ExponentPushToken[phoneAAAAAAAA]', 'ios');
select tests.logout();
select results_eq(
  $$select user_id from public.push_devices where installation_id = '11111111-1111-4111-8111-111111111111'$$,
  format($$values (%L::uuid)$$, tests.id('employee_a1b')),
  'an account switch moves the installation to the new user'
);

-- The tablet is reinstalled (new installation id, same token): the old row is replaced.
select tests.login_as('employee_a1');
select public.register_push_device('44444444-4444-4444-8444-444444444444', 'ExponentPushToken[tabletAAAAAAA]', 'android');
select tests.logout();
select is(
  (select count(*)::int from public.push_devices where expo_push_token = 'ExponentPushToken[tabletAAAAAAA]'),
  1, 'a token is never stored twice'
);

-- Unregister: only your own installation.
select tests.login_as('employee_a1');
select public.unregister_push_device('11111111-1111-4111-8111-111111111111');
select tests.logout();
select is(
  (select count(*)::int from public.push_devices where installation_id = '11111111-1111-4111-8111-111111111111'),
  1, 'users cannot unregister someone else''s device'
);
select tests.login_as('employee_a1b');
select public.unregister_push_device('11111111-1111-4111-8111-111111111111');
select tests.logout();
select is(
  (select count(*)::int from public.push_devices where installation_id = '11111111-1111-4111-8111-111111111111'),
  0, 'sign-out unregisters the installation'
);

-- ---------------------------------------------------------------------------
-- Preferences
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1b');
select lives_ok(
  $$insert into public.notification_preferences (schedule_published) values (false)$$,
  'users create their own preferences'
);
select throws_ok(
  format($$insert into public.notification_preferences (user_id) values (%L)$$, tests.id('employee_a1')),
  '42501', null, 'users cannot write preferences for others'
);
select is(
  tests.row_count($$update public.notification_preferences set schedule_published = false, reminder_minutes_before = 30$$),
  1, 'users update their own preferences (the app path: update, then insert if missing)'
);
select tests.login_as('employee_a1');
select is((select count(*)::int from public.notification_preferences), 0,
  'users cannot read others'' preferences');
select throws_ok(
  $$insert into public.notification_preferences (reminder_minutes_before) values (7)$$,
  '23514', null, 'reminder lead time must be one of the offered options'
);
select tests.logout();

-- ---------------------------------------------------------------------------
-- Delivery: claim, dedupe, preferences, invalid tokens
-- ---------------------------------------------------------------------------
-- employee_a1b has no device now; give them one to test the preference filter.
select tests.login_as('employee_a1b');
select public.register_push_device('55555555-5555-4555-8555-555555555555', 'ExponentPushToken[otherAAAAAAAA]', 'ios');
select tests.logout();

-- Fixture: sched_a1_pub was published (one schedule_published notification each).
create temp table claim1 as select * from public.claim_push_batch(100);
select results_eq(
  $$select notification_type::text, expo_push_token from claim1$$,
  $$values ('schedule_published', 'ExponentPushToken[tabletAAAAAAA]')$$,
  'pending notifications are claimed per device; disabled types are not sent'
);
select is(
  (select push_status from public.notifications
   where recipient_id = tests.id('employee_a1b') and type = 'schedule_published'
     and data ->> 'schedule_id' = tests.id('sched_a1_pub')::text),
  'skipped', 'a notification type turned off in preferences is skipped'
);
select is((select count(*)::int from public.claim_push_batch(100)), 0,
  'a claimed notification is never handed out twice');

select public.complete_push_batch(
  (select jsonb_agg(jsonb_build_object('delivery_id', delivery_id, 'status', 'ok', 'ticket_id', 'ticket-1')) from claim1)
);
select is(
  (select push_status from public.notifications n join claim1 c on c.notification_id = n.id),
  'sent', 'the notification is marked sent after a successful ticket'
);

-- A stale claim is retried but never re-sent to a device that already got it.
update public.notifications n set push_status = 'sending', push_claimed_at = now() - interval '1 hour'
from claim1 c where c.notification_id = n.id;
select is((select count(*)::int from public.claim_push_batch(100)), 0,
  'retrying a stale claim does not resend to devices that already received it');

-- Three quick edits of one published shift → one push (the newest).
update public.shifts set ends_at = '2026-12-08 15:30Z' where id = tests.id('shift_a1_emp1_pub');
update public.shifts set ends_at = '2026-12-08 16:00Z' where id = tests.id('shift_a1_emp1_pub');
update public.shifts set status = 'cancelled' where id = tests.id('shift_a1_emp1_pub');
create temp table claim2 as select * from public.claim_push_batch(100);
select results_eq(
  $$select notification_type::text from claim2$$,
  $$values ('shift_cancelled')$$,
  'quick successive changes are collapsed into the newest notification'
);
select is(
  (select count(*)::int from public.notifications
   where recipient_id = tests.id('employee_a1') and data ->> 'shift_id' = tests.id('shift_a1_emp1_pub')::text),
  3, 'the inbox still keeps every change'
);

-- Expo reports the token as invalid → the device is removed.
select public.complete_push_batch(
  (select jsonb_agg(jsonb_build_object('delivery_id', delivery_id, 'status', 'error', 'error', 'DeviceNotRegistered')) from claim2)
);
select is(
  (select count(*)::int from public.push_devices where expo_push_token = 'ExponentPushToken[tabletAAAAAAA]'),
  0, 'DeviceNotRegistered removes the token'
);
select is(
  (select push_status from public.notifications n join claim2 c on c.notification_id = n.id),
  'failed', 'a notification with only failed deliveries is marked failed'
);

-- Receipts can also invalidate tokens.
insert into public.push_deliveries (notification_id, device_id, status, ticket_id, sent_at)
select n.id, d.id, 'sent', 'ticket-r', now() - interval '20 minutes'
from public.notifications n, public.push_devices d
where d.expo_push_token = 'ExponentPushToken[otherAAAAAAAA]' limit 1;
select is((select count(*)::int from public.pending_push_receipts(1000) where ticket_id = 'ticket-r'), 1,
  'tickets older than 15 minutes are due for a receipt check');
select public.record_push_receipts('[{"ticket_id":"ticket-r","status":"error","error":"DeviceNotRegistered"}]');
select is(
  (select count(*)::int from public.push_devices where expo_push_token = 'ExponentPushToken[otherAAAAAAAA]'),
  0, 'a DeviceNotRegistered receipt removes the token'
);

-- ---------------------------------------------------------------------------
-- Reminders
-- ---------------------------------------------------------------------------
-- employee_a1b chose a 30-minute lead time above; their shift starts 07:00Z.
select is(public.enqueue_shift_reminders('2026-12-08 06:15Z'), 0,
  'no reminder before the user''s chosen lead time');
select is(public.enqueue_shift_reminders('2026-12-08 06:35Z'), 1,
  'a reminder is created within the lead time (cancelled shifts excluded)');
select is(public.enqueue_shift_reminders('2026-12-08 06:40Z'), 0,
  'reminders are never duplicated');
update public.notification_preferences set shift_reminder = false where user_id = tests.id('employee_a1b');
delete from public.notifications where type = 'shift_reminder';
select is(public.enqueue_shift_reminders('2026-12-08 06:35Z'), 0,
  'users who turned reminders off get none');

-- ---------------------------------------------------------------------------
-- Invitations and recipients
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select public.create_invitation(tests.id('business_a'), 'employee_b@example.test', 'employee', tests.id('loc_a1'));
select tests.logout();
select is(
  (select count(*)::int from public.notifications
   where recipient_id = tests.id('employee_b') and type = 'invitation'),
  1, 'an existing account receives an invitation notification'
);

select throws_ok(
  format($$insert into public.notifications (business_id, recipient_id, type, title)
           values (%L, %L, 'general', 'x')$$, tests.id('business_a'), tests.id('employee_b')),
  '23503', null, 'other notification types still require membership'
);

select * from finish();
rollback;
