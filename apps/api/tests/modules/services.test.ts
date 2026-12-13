import { randomUUID } from "node:crypto";
import { LocalKeyProvider } from "@atlas/crypto";
import type { DatabaseClient } from "@atlas/db";
import { createChatRunEncryption } from "@atlas/infra";
import { AppError } from "@atlas/shared";
import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { ChatClient } from "../../src/clients/index.js";
import { accountsRoutes, createAccountsService } from "../../src/modules/accounts/index.js";
import { apiKeysRoutes, createApiKeysService } from "../../src/modules/api-keys/index.js";
import {
  accountApplicationsRoutes,
  createAccountApplicationsService,
} from "../../src/modules/applications/index.js";
import { auditLogsRoutes, createAuditLogsService } from "../../src/modules/audit-logs/index.js";
import {
  createPaymentCallbacksService,
  paymentCallbacksRoutes,
} from "../../src/modules/callbacks/index.js";
import {
  type ChatAccess,
  type ChatToolsService,
  chatRoutes,
  createChatService,
} from "../../src/modules/chat/index.js";
import { createApiCrypto } from "../../src/modules/crypto/index.js";
import { createCustomersService, customersRoutes } from "../../src/modules/customers/index.js";
import { createLedgerService, ledgerRoutes } from "../../src/modules/ledger/index.js";
import {
  createMembershipsService,
  membershipsRoutes,
} from "../../src/modules/memberships/index.js";
import { createMerchantsService, merchantsRoutes } from "../../src/modules/merchants/index.js";
import {
  createPaymentLinksService,
  paymentLinksRoutes,
} from "../../src/modules/payment-links/index.js";
import {
  createPaymentsReadService,
  createPaymentsService,
  paymentsRoutes,
} from "../../src/modules/payments/index.js";
import { createPayoutsService, payoutsRoutes } from "../../src/modules/payouts/index.js";
import { createRecipientsService, recipientsRoutes } from "../../src/modules/recipients/index.js";
import { createRefundsService, refundsRoutes } from "../../src/modules/refunds/index.js";
import { createSessionsService, sessionsRoutes } from "../../src/modules/sessions/index.js";
import {
  createSettlementsService,
  settlementsRoutes,
} from "../../src/modules/settlements/index.js";
import { createTransfersService, transfersRoutes } from "../../src/modules/transfers/index.js";
import { createUsersService, usersRoutes } from "../../src/modules/users/index.js";
import {
  createVerificationsService,
  verificationsRoutes,
} from "../../src/modules/verifications/index.js";
import { createWalletsService, walletsRoutes } from "../../src/modules/wallets/index.js";
import { apiErrorHandler, configureValidation } from "../../src/plugins/index.js";

// Service composers only wire reads/writes together; construction must not touch the database.
const db = {} as DatabaseClient;
const crypto = createApiCrypto({
  apiKeyPepper: Buffer.alloc(32, 1),
  blindIndexKey: Buffer.alloc(32, 2),
  keyProvider: new LocalKeyProvider({ keys: { test: Buffer.alloc(32, 3) }, currentKeyId: "test" }),
});

// Public service methods, including additive merchant tax-settings operations.
const services = [
  {
    module: "accounts",
    routes: accountsRoutes,
    build: () => createAccountsService({ db, enqueueOpening: vi.fn(), enqueueClosure: vi.fn() }),
    methods: ["list", "get", "balance", "createPot", "updatePot", "closePot"],
  },
  {
    module: "applications",
    routes: accountApplicationsRoutes,
    build: () =>
      createAccountApplicationsService({
        db,
        enqueueProcessing: vi.fn(),
        enqueuePublication: vi.fn(),
      }),
    methods: ["create", "list", "get", "update", "submit"],
  },
  {
    module: "recipients",
    routes: recipientsRoutes,
    build: () =>
      createRecipientsService({
        db,
        encryptor: crypto.fieldEncryptor,
        responseEncryption: crypto.fieldEncryptor,
        notifyRecipientAdded: vi.fn(),
      }),
    methods: ["create", "list", "get", "startConfirmation", "confirm", "disable"],
  },
  {
    module: "transfers",
    routes: transfersRoutes,
    build: () => createTransfersService({ db, enqueueProcessing: vi.fn() }),
    methods: ["create", "list", "get", "cancel"],
  },
  {
    module: "api-keys",
    routes: apiKeysRoutes,
    build: () => createApiKeysService({ db, crypto }),
    methods: ["create", "list", "get", "rename", "revoke", "rotate"],
  },
  {
    module: "chat",
    routes: chatRoutes,
    build: () =>
      createChatService({
        db,
        client: {} as ChatClient,
        access: {} as ChatAccess,
        tools: {} as ChatToolsService,
        encryption: createChatRunEncryption(crypto.fieldEncryptor),
        enqueueProcessing: vi.fn(),
      }),
    methods: [
      "chat",
      "createVoiceToken",
      "executeTool",
      "createRun",
      "getRun",
      "getRunAction",
      "streamRun",
      "enableMoneyRule",
    ],
  },
  {
    module: "audit-logs",
    routes: auditLogsRoutes,
    build: () => createAuditLogsService({ db }),
    methods: ["list"],
  },
  {
    module: "callbacks",
    routes: paymentCallbacksRoutes,
    build: () =>
      createPaymentCallbacksService({
        db,
        resolveGateway: vi.fn(),
        enqueueProcessing: vi.fn(),
      }),
    methods: ["receive"],
  },
  {
    module: "customers",
    routes: customersRoutes,
    build: () => createCustomersService({ db, crypto }),
    methods: ["create", "list", "get", "update", "anonymize", "payments"],
  },
  {
    module: "ledger",
    routes: ledgerRoutes,
    build: () => createLedgerService({ db }),
    methods: ["list", "get", "walletEntries"],
  },
  {
    module: "memberships",
    routes: membershipsRoutes,
    build: () => createMembershipsService({ db }),
    methods: ["list", "get", "add", "changeRole", "remove"],
  },
  {
    module: "merchants",
    routes: merchantsRoutes,
    build: () => createMerchantsService({ db }),
    methods: [
      "create",
      "list",
      "get",
      "getOnboarding",
      "updateProfile",
      "updateDraft",
      "getTaxSettings",
      "updateTaxSettings",
    ],
  },
  {
    module: "payment-links",
    routes: paymentLinksRoutes,
    build: () =>
      createPaymentLinksService({
        db,
        publicPaymentLinkBaseUrl: "https://pay.example.invalid/l/",
        openCheckout: vi.fn(),
      }),
    methods: ["create", "list", "get", "update", "publicGet", "openCheckout"],
  },
  {
    module: "payments",
    routes: paymentsRoutes,
    build: () => createPaymentsService({ db, enqueueProcessing: vi.fn() }),
    methods: ["create", "list", "get", "events", "stream"],
  },
  {
    module: "payouts",
    routes: payoutsRoutes,
    build: () =>
      createPayoutsService({
        db,
        quoteFee: vi.fn(),
        enqueueProcessing: vi.fn(),
        enqueuePublication: vi.fn(),
      }),
    methods: ["quote", "request", "list", "get", "cancel", "stream"],
  },
  {
    module: "refunds",
    routes: refundsRoutes,
    build: () =>
      createRefundsService({ db, enqueueProcessing: vi.fn(), enqueuePublication: vi.fn() }),
    methods: ["request", "list", "get", "cancel", "stream"],
  },
  {
    module: "sessions",
    routes: sessionsRoutes,
    build: () => createSessionsService({ db }),
    methods: ["list", "revoke"],
  },
  {
    module: "settlements",
    routes: settlementsRoutes,
    build: () => createSettlementsService({ db }),
    methods: ["list", "get", "lines"],
  },
  {
    module: "users",
    routes: usersRoutes,
    build: () => createUsersService({ db }),
    methods: ["current", "updateProfile"],
  },
  {
    module: "verifications",
    routes: verificationsRoutes,
    build: () =>
      createVerificationsService({ db, resolveProvider: vi.fn(), enqueueDispatch: vi.fn() }),
    methods: ["start", "list", "get"],
  },
  {
    module: "wallets",
    routes: walletsRoutes,
    build: () => createWalletsService({ db }),
    methods: ["list", "get", "balance", "limits"],
  },
];

describe("service composition", () => {
  it("routes account applications separately from account ID lookups", async () => {
    const app = Fastify();
    const applications = createAccountApplicationsService({
      db,
      enqueueProcessing: vi.fn(),
      enqueuePublication: vi.fn(),
    });
    const accounts = createAccountsService({
      db,
      enqueueOpening: vi.fn(),
      enqueueClosure: vi.fn(),
    });
    const listApplications = vi
      .spyOn(applications, "list")
      .mockResolvedValue({ items: [], nextCursor: null });
    const getAccount = vi
      .spyOn(accounts, "get")
      .mockRejectedValue(new AppError("not_found", "Account not found."));
    const prefix = `/v1/merchants/${randomUUID()}`;
    const accountId = randomUUID();
    const headers = { authorization: "Bearer test-token" };

    try {
      configureValidation(app);
      app.setErrorHandler(apiErrorHandler);
      await app.register(accountsRoutes, { service: accounts });
      await app.register(accountApplicationsRoutes, { service: applications });

      const listed = await app.inject({ url: `${prefix}/accounts/applications`, headers });
      expect(listed.statusCode).toBe(200);
      expect(listApplications).toHaveBeenCalledOnce();
      expect(getAccount).not.toHaveBeenCalled();

      const account = await app.inject({ url: `${prefix}/accounts/${accountId}`, headers });
      expect(account.statusCode).toBe(404);
      expect(getAccount).toHaveBeenCalledWith(null, accountId);

      const retired = await app.inject({ url: `${prefix}/account-applications`, headers });
      expect(retired.statusCode).toBe(404);
      expect(listApplications).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });

  it.each(services)("$module exposes its routes and composes the same service methods", (entry) => {
    expect(entry.routes).toBeTypeOf("function");

    const service = entry.build();

    expect(Object.keys(service)).toEqual(entry.methods);
    for (const method of entry.methods) {
      expect(service[method as keyof typeof service]).toBeTypeOf("function");
    }
  });

  it("keeps payment events out of the shared payments read service", () => {
    // The chat tools depend on PaymentsReadService having exactly list/get.
    expect(Object.keys(createPaymentsReadService({ db }))).toEqual(["list", "get"]);
  });

  it.each([
    ["http://pay.example.invalid/l/", "Invalid public payment link base URL"],
    ["https://pay.example.invalid/l/?ref=1", "must not contain a query or fragment"],
  ])("rejects the public payment-link base URL %s when the service is built", (url, message) => {
    expect(() =>
      createPaymentLinksService({ db, publicPaymentLinkBaseUrl: url, openCheckout: vi.fn() }),
    ).toThrow(message);
  });
});
