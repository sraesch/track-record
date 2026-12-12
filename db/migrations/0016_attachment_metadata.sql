-- Metadata of attachments (FR-5, ADR 0030): a JSON object the uploader
-- fills, e.g. the time code of a screenshot. It is stored with the file and,
-- like the rest of an attachment, never changes. A quantity under the name
-- of a series' x-dimension places the attachment on that series of its
-- sample; the backend reads that, the database only keeps the object.
--
-- Adding the column fills existing rows with the default without an UPDATE,
-- so the immutability trigger of `attachment` stays as it is.

ALTER TABLE attachment
    ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'
        CHECK (jsonb_typeof(metadata) = 'object');
