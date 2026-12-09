-- M14: company logos. Public bucket: logos appear on the customer tracking page, in emails and on
-- labels, so they are readable by anyone with the address. Path is {business_id}/logo-{uuid}.{ext}.
-- No storage policies: only the server writes, with the secret key, after checking the file.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('brand-assets', 'brand-assets', true, 1048576, ARRAY['image/png', 'image/jpeg'])
ON CONFLICT (id) DO NOTHING;
