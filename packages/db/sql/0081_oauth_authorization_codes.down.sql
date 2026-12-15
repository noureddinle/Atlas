DROP TABLE public.oauth_authorization_codes;

ALTER TABLE public.oauth_grants
  DROP CONSTRAINT oauth_grants_client_id_key;