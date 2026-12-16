-- V31__fix_content_shares_recipient_fk.sql
-- Allow content_shares.recipient_id to store either a user ID (recipient_type = 'USER')
-- or a group ID (recipient_type = 'GROUP') without violating the users(id) foreign key.

ALTER TABLE content_shares
    DROP CONSTRAINT IF EXISTS content_shares_recipient_id_fkey;
