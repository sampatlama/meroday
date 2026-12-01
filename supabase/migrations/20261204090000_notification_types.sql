-- New notification types for push delivery. Kept in their own migration because enum values
-- added with ALTER TYPE cannot be used in the same transaction that adds them.
alter type public.notification_type add value if not exists 'shift_cancelled';
alter type public.notification_type add value if not exists 'shift_reminder';
