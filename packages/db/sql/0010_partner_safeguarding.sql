-- Existing account identities and journal rows remain unchanged. In particular,
-- do not assign historical pooled assets to a partner without reconciliation.
LOCK TABLE public.wallets, public.ledger_accounts, public.ledger_transactions,
    public.ledger_entries IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.ledger_accounts
    ADD COLUMN acquirer_id SMALLINT REFERENCES public.acquirers(id),
    ADD CONSTRAINT ledger_accounts_partner_scope CHECK (
        acquirer_id IS NULL OR (
            type = 'partner_safeguard' AND wallet_id IS NULL
            AND normal_balance = 'debit' AND NOT allow_negative
            AND code = 'partner:' || acquirer_id::text || ':safeguard:' || mode::text || ':' || currency::text
        )
    ),
    ADD CONSTRAINT ledger_accounts_partner_context_key
        UNIQUE (acquirer_id, mode, currency, type);

CREATE FUNCTION public.ledger_require_safeguard_partner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.type = 'partner_safeguard' AND NEW.acquirer_id IS NULL THEN
        RAISE EXCEPTION 'New safeguarding accounts require an explicit partner'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER ledger_accounts_require_safeguard_partner
    BEFORE INSERT ON public.ledger_accounts
    FOR EACH ROW EXECUTE FUNCTION public.ledger_require_safeguard_partner();

CREATE FUNCTION public.wallet_preserve_partner()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.held_by IS DISTINCT FROM OLD.held_by THEN
        RAISE EXCEPTION 'Wallet safeguarding partner is immutable'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER wallets_preserve_partner
    BEFORE UPDATE OF held_by ON public.wallets
    FOR EACH ROW EXECUTE FUNCTION public.wallet_preserve_partner();

-- Check the completed journal, so validation is independent of entry order.
-- Inactive providers remain usable for recording confirmed events/reversals.
CREATE FUNCTION public.ledger_check_partner_context()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    journal public.ledger_transactions%ROWTYPE;
    partner SMALLINT;
    partner_count BIGINT;
BEGIN
    SELECT * INTO journal FROM public.ledger_transactions WHERE id = NEW.transaction_id;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        WHERE e.transaction_id = journal.id AND a.type = 'partner_safeguard' AND a.acquirer_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Pooled safeguarding accounts are historical; new postings require partner accounts'
            USING ERRCODE = '23514';
    END IF;
    SELECT MIN(a.acquirer_id), COUNT(DISTINCT a.acquirer_id) INTO partner, partner_count
    FROM public.ledger_entries e JOIN public.ledger_accounts a ON a.id = e.account_id
    WHERE e.transaction_id = journal.id AND a.acquirer_id IS NOT NULL;
    IF partner_count = 0 THEN RETURN NULL; END IF;
    IF partner_count <> 1 OR journal.merchant_id IS NULL THEN
        RAISE EXCEPTION 'Safeguarding journal requires one partner and an owning merchant'
            USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.ledger_entries e
        JOIN public.ledger_accounts a ON a.id = e.account_id
        JOIN public.wallets w ON w.id = a.wallet_id
        WHERE e.transaction_id = journal.id AND w.held_by IS DISTINCT FROM partner
    ) THEN
        RAISE EXCEPTION 'Safeguarding partner does not match the journal wallet'
            USING ERRCODE = '23514';
    END IF;
    IF (journal.payment_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payments WHERE id = journal.payment_id AND acquirer_id IS DISTINCT FROM partner
    )) OR (journal.payout_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.payouts WHERE id = journal.payout_id AND acquirer_id IS DISTINCT FROM partner
    )) OR (journal.refund_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.refunds r JOIN public.payments p ON p.id = r.payment_id
        WHERE r.id = journal.refund_id AND p.acquirer_id IS DISTINCT FROM partner
    )) THEN
        RAISE EXCEPTION 'Safeguarding partner does not match the journal business reference'
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_partner_context
    AFTER INSERT ON public.ledger_entries DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION public.ledger_check_partner_context();
