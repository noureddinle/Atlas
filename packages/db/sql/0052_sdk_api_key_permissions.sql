ALTER TYPE public.api_key_permission ADD VALUE 'customers:read';
ALTER TYPE public.api_key_permission ADD VALUE 'customers:write';

ALTER TYPE public.api_key_permission ADD VALUE 'products:read';
ALTER TYPE public.api_key_permission ADD VALUE 'products:write';

ALTER TYPE public.api_key_permission ADD VALUE 'prices:read';
ALTER TYPE public.api_key_permission ADD VALUE 'prices:write';

ALTER TYPE public.api_key_permission ADD VALUE 'plans:read';
ALTER TYPE public.api_key_permission ADD VALUE 'plans:write';

ALTER TYPE public.api_key_permission ADD VALUE 'invoices:read';
ALTER TYPE public.api_key_permission ADD VALUE 'invoices:write';

ALTER TYPE public.api_key_permission ADD VALUE 'subscriptions:read';
ALTER TYPE public.api_key_permission ADD VALUE 'subscriptions:write';

ALTER TYPE public.api_key_permission ADD VALUE 'tax_rates:read';
ALTER TYPE public.api_key_permission ADD VALUE 'tax_rates:write';