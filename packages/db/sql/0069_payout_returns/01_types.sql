-- Bank returns credit principal only. Atlas retains the payout fee.
ALTER TYPE public.ledger_txn_type ADD VALUE 'payout_returned';