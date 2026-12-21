# @atlas/crypto

Security primitives for the payments platform. A **thin wrapper over vetted
libraries** (Node's built-in `crypto`, `@node-rs/argon2`, AWS KMS).
No homemade cryptography: this package chooses safe algorithms and parameters
and gives the rest of the codebase a small, hard-to-misuse API.

| Module                                   | Use it for                                                               | Built on                                |
| ---------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------- |
| `FieldEncryptor`                         | Encrypting RIBs, payment provider credentials, webhook secrets in the DB | AES-256-GCM + envelope encryption (KMS) |
| `LocalKeyProvider` / `AwsKmsKeyProvider` | Protecting the data keys                                                 | AES-256-GCM / AWS KMS                   |
| `BlindIndexer`                           | Looking up encrypted values ("is this RIB already used?")                | HMAC-SHA256 + HKDF                      |
| `signWebhook` / `verifyWebhook`          | Signing webhooks sent to merchants                                       | HMAC-SHA256 + timestamp                 |
| `ApiKeyHasher`                           | `sk_…` / `pk_…` keys, stored hashed                                      | HMAC-SHA256 with a pepper               |
| `PasswordHasher`                         | Dashboard user passwords                                                 | Argon2id (OWASP parameters)             |
| `createSecretToken` / `OtpService`       | Checkout tokens, reset links, payout OTPs                                | SHA-256 / HMAC-SHA256                   |
| `generateId`, `randomToken`, …           | Public ids (`pay_…`), random tokens                                      | Node CSPRNG                             |
| `safeEqual`                              | Comparing secrets                                                        | `timingSafeEqual`                       |
| `maskRib`, `maskEmail`, …                | Showing values in UIs                                                    | —                                       |

## Install (inside the monorepo)

```bash
pnpm --filter @atlas/crypto install
pnpm --filter @atlas/crypto test
pnpm --filter @atlas/crypto build
```

## Field encryption

```ts
import { getConfig } from "@atlas/config";
import { createConfiguredKeyProvider, FieldEncryptor } from "@atlas/crypto";

const keyProvider = createConfiguredKeyProvider(getConfig());
const fields = new FieldEncryptor({ keyProvider });

try {
  const options = { context: "rib", aad: `bank_account:${id}` };
  const encrypted = await fields.encrypt(rib, options);
  const decrypted = await fields.decryptString(encrypted, options);
} finally {
  // In a service, do this once at shutdown after requests and jobs have finished.
  fields.clearCache();
  keyProvider.close?.();
}
```

- `context` = what the value is (`rib`, `paymentProviderCredentialsContext`, `webhook_secret`).
- `aad` = which record it belongs to. **Required by default**: without it,
  someone with database write access could copy one merchant's encrypted RIB
  onto another merchant's row and it would still decrypt. With it, a
  ciphertext copied into another row or column fails. (`requireAad: false`
  opts out, for values with no natural record.)
- Store the result in a `TEXT` column (the schema's `*_encrypted BYTEA`
  columns can become `TEXT`, or store `Buffer.from(ciphertext)`).

### Stored format

```
v1.<keyId>.<wrappedDek>.<iv>.<ciphertext>.<tag>      all parts base64url
```

- **AES-256-GCM** with a random 96-bit IV per value.
- **Associated data:** `v1|<keyId>|<context>|1|<aad>` (or `…|0|` without aad,
  so "no aad" and "empty aad" are different bindings).
- **Canonical base64url only:** one ciphertext has exactly one valid text form.
- **DEK:** random 256-bit key, wrapped by the key provider with `context` bound.
- **DEK caching:** one DEK per context is reused for up to 5 minutes or
  100,000 values (hard cap 2³¹, far below GCM's 2³² random-IV limit). That
  keeps KMS calls to a handful per minute. Configure with `dataKeyCache`, or
  pass `false`. Callers always get a private copy of the key, so
  `clearCache()` and cache eviction are safe while requests are in flight.

### Key rotation

Terraform enables automatic rotation of the AWS KMS key. The ARN stays the
same, so existing ciphertexts remain readable without rewriting any rows.
The provider accepts only the configured key ARN. Changing the ARN requires a
separate data migration before switching keys.

### Local keys

Set `CRYPTO_KEY_PROVIDER=local` and generate `ENCRYPTION_KEY` once for each
development or test environment.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep that value to read existing local data. The application configuration
rejects local keys in production.

### AWS KMS setup (production)

1. Terraform's `kms` module creates one symmetric `ENCRYPT_DECRYPT` key with
   automatic rotation. Rotated material keeps the same ARN, and older material
   still decrypts.
2. The API and worker task roles may call only `kms:Encrypt` and `kms:Decrypt`
   on that key; the webhooks task role only `kms:Decrypt`.
3. Set `CRYPTO_KEY_PROVIDER=aws-kms` and `AWS_KMS_KEY_ARN` to the full key ARN,
   never an alias. The key's region must match `AWS_REGION` when that is set.
   Credentials come from the SDK's default provider chain: the ECS task role
   on AWS, never static keys in configuration.
4. The field purpose (`context`, such as `rib`) is sent as the KMS encryption
   context, so a wrapped key only unwraps for the purpose it was made for.
   CloudTrail logs it with every call, so it never contains personal data or
   secrets. KMS must report the configured key ARN, and an unwrapped data key
   must be exactly 32 bytes; anything else is refused.

**Error codes, and what to do with them:**

| Code                                     | Meaning                                                    | Action                                                         |
| ---------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| `DECRYPTION_FAILED`                      | Data, context or aad is wrong (tampering or a bug)         | Alert, investigate the row                                     |
| `KEY_PROVIDER_ERROR`                     | KMS unavailable, timeout, quota, permission (IAM)          | Retry with backoff, alert. **Never** treat the data as corrupt |
| `UNKNOWN_KEY`                            | Ciphertext refers to a key not in the keyring / allow-list | Check key configuration                                        |
| `INVALID_FORMAT` / `UNSUPPORTED_VERSION` | Not one of our ciphertexts                                 | Investigate                                                    |

## Blind indexes

```ts
import { BlindIndexer, normalizers } from "@atlas/crypto";

const indexer = new BlindIndexer({ key: Buffer.from(config.BLIND_INDEX_KEY, "hex") });
const ribIndex = indexer.index(rib, "rib", normalizers.digits);
// store ribIndex in bank_accounts.rib_index (UNIQUE) next to rib_encrypted
```

Keep this key separate from encryption keys, and don't rotate it casually:
changing it means recomputing every index.

Always use the same normalizer for a column. `normalizers.phoneMA` maps every
spelling of a Moroccan number to one E.164 value, and **throws** on anything
that isn't a valid Moroccan number, so a reformatted number can't slip past a
uniqueness check or a blocklist. Catch that error and show "invalid phone
number" to the user.

## Webhooks (sending to merchants)

```ts
import { signWebhook, verifyWebhook, generateWebhookSecret, WEBHOOK_SIGNATURE_HEADER } from "@atlas/crypto";

const secret = generateWebhookSecret(); // "whsec_…", store encrypted
const body = JSON.stringify(event);
const { header } = signWebhook({ payload: body, secrets: secret });
await fetch(url, { method: "POST", body, headers: { [WEBHOOK_SIGNATURE_HEADER]: header } });

// What merchants (and your SDKs/docs) do on their side:
const result = verifyWebhook({ payload: rawBody, header: req.headers["x-signature"], secrets: secret });
if (!result.valid) return res.status(400).end();
```

- Header: `t=<unix seconds>,v1=<hex>`. Signed content: `<t>.<raw body>`.
- Requests older or newer than 5 minutes are rejected (replay protection).
- **Rotation:** sign with `[newSecret, oldSecret]` for a few days. Receivers
  accept any secret they know.
- Always verify the **raw** body, never re-serialized JSON.
- A captured request can still be replayed **inside** the 5-minute window.
  Merchants must also de-duplicate on the event id in the body. Say this
  clearly in your webhook docs and SDKs (Stripe documents the same rule).

## API keys

```ts
import { ApiKeyHasher, parseApiKey } from "@atlas/crypto";

const apiKeys = new ApiKeyHasher(Buffer.from(config.API_KEY_PEPPER, "hex"));
const { key, prefix, hash } = apiKeys.generate("sk"); // "sk_" + 32 base62 characters
// show `key` once; store prefix + hash in api_keys

// On each request:
const parsed = parseApiKey(presented); // cheap format check, no DB hit for garbage
const row = parsed && (await findByPrefix(parsed.prefix)); // index on prefix
const ok = row && apiKeys.verify(presented, row.key_hash);
```

Keys are `sk_<32 base62>` or `pk_<32 base62>`; the stored prefix is the first
16 characters. Keys have no environment segment.

`webhookSecretEncryptionOptions({ merchantId, endpointId })` binds a webhook secret
to its merchant and endpoint with `webhook_endpoint:<merchant>:<endpoint>`.

## Passwords

```ts
import { PasswordHasher } from "@atlas/crypto";

const passwords = new PasswordHasher(); // Argon2id, m=19 MiB, t=2, p=1 (policies below OWASP minimums are refused)
const hash = await passwords.hash(plain);
if ((await passwords.verify(hash, plain)) && passwords.needsRehash(hash)) {
  await saveHash(await passwords.hash(plain)); // upgrade parameters on login
}
```

## Tokens and OTPs

```ts
import { createSecretToken, verifySecretToken, OtpService } from "@atlas/crypto";

const { token, hash } = createSecretToken("cs"); // checkout session: put token in the URL, store hash

const otp = new OtpService(process.env.OTP_PEPPER!);
const { code, hash: otpHash } = otp.create("payout_confirm", payoutId); // send code by SMS/WhatsApp
otp.verify("payout_confirm", payoutId, userInput, otpHash);
// The app must also enforce: expiry ≤ 10 min, max 5 attempts, single use.
```

## Application configuration

ECS supplies the key ARN as a regular environment variable and injects production
secrets from AWS Secrets Manager. `@atlas/config` validates the resulting environment.

| Variable          | Format            | Used by                                 |
| ----------------- | ----------------- | --------------------------------------- |
| `AWS_KMS_KEY_ARN` | Full key ARN      | AWS KMS provider                        |
| `ENCRYPTION_KEY`  | 64 hex characters | Local provider in development and tests |
| `BLIND_INDEX_KEY` | 64 hex characters | Blind indexes                           |
| `API_KEY_PEPPER`  | 64 hex characters | API key hashing                         |

Use a **different** value for each. Never reuse one secret for two purposes.

## Rules

1. Never log plaintext, keys, tokens, OTPs or ciphertexts. `CryptoError`
   messages are safe to log: they never include secret material.
2. Compare secrets with `safeEqual`, never `===`. It returns `false` (never
   throws) when a value is missing, so "no such record" and "wrong secret"
   look the same to an attacker.
3. Payment provider-specific signature schemes (CMI hashes) belong in
   `packages/gateways`. They may use helpers from here.
4. Get this package reviewed by a security engineer before real money or real
   personal data goes through it.

## Tests

`pnpm --filter @atlas/crypto test` covers round-trips, tamper detection on every segment,
non-canonical encodings, wrong context/aad/key, key rotation, DEK caching
(including `clearCache()` and eviction during concurrent requests), KMS
behaviour with a fake client (key ARN and context checks, outage vs. bad-data errors), RFC 4231
HMAC vectors, webhook replay, rotation and invalid tolerances, API keys, OTPs,
Argon2id policy limits, randomness distribution, phone normalization and
masking.
