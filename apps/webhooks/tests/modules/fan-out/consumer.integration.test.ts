import { randomUUID } from "node:crypto";
import { MerchantEventSchema, toEventBusMessage } from "@atlas/contract";
import { appendOutboxEvent, createWebhookEndpoint, type OutboxEvent } from "@atlas/db";
import { noopLogger, type ReceivedEventMessage } from "@atlas/infra";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createEventConsumer } from "../../../src/modules/fan-out/consumer.js";
import { createEventFanOutService } from "../../../src/modules/fan-out/service.js";
import { received, stubEventQueue } from "../../support/events.js";
import { createIsolatedPostgres } from "../../support/postgres.js";

// Opt-in: this connection needs CREATEDB. Only the uniquely named child database is migrated/dropped.
const ADMIN_DATABASE_URL = process.env.WEBHOOKS_TEST_ADMIN_DATABASE_URL;
const actor = { kind: "system", name: "api" } as const;

function paymentSucceeded(merchantId: string) {
  const createdAt = "2026-12-01T10:00:00.000Z";
  return {
    payment: {
      id: randomUUID(),
      merchantId,
      walletId: merchantId,
      paymentLinkId: null,
      status: "succeeded",
      amountMinor: "2500",
      amountRefundedMinor: "0",
      currency: "MAD",
      orderRef: "order-1",
      failureCode: null,
      succeededAt: null,
      createdAt,
      updatedAt: createdAt,
      version: 1,
    },
  };
}

/** The message the worker's relay publishes for this outbox row. */
function relayed(stored: OutboxEvent) {
  return toEventBusMessage(
    MerchantEventSchema.parse({
      id: stored.id,
      merchantId: stored.merchant_id,
      type: stored.type,
      data: stored.data,
      createdAt: stored.created_at.toISOString(),
      apiVersion: "v1",
    }),
  );
}

describe.skipIf(!ADMIN_DATABASE_URL)("event consumption with real PostgreSQL", () => {
  const postgres = createIsolatedPostgres(
    ADMIN_DATABASE_URL ?? "postgresql://synthetic:synthetic@127.0.0.1:1/postgres",
    "webhook_events",
  );
  const { db } = postgres;

  beforeAll(() => postgres.start());
  afterAll(() => postgres.close());

  async function seed({ subscribed }: { subscribed: boolean }): Promise<OutboxEvent> {
    const merchantId = randomUUID();

    return db.transaction().execute(async (trx) => {
      await trx
        .insertInto("merchants")
        .values({
          id: merchantId,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Synthetic webhook merchant",
          display_name: "Synthetic shop",
          ae_number: `AE-${merchantId}`,
        })
        .execute();
      if (subscribed) {
        await createWebhookEndpoint(trx, {
          merchant_id: merchantId,
          actor,
          url: "https://merchant.example/hooks",
          event_types: ["payment.succeeded"],
          secret_encrypted: Buffer.from("synthetic encrypted secret"),
        });
      }
      return appendOutboxEvent(trx, {
        merchant_id: merchantId,
        type: "payment.succeeded",
        data: paymentSucceeded(merchantId),
      });
    });
  }

  async function state(eventId: string) {
    const row = await db
      .selectFrom("events")
      .select(["published_at", "relayed_at"])
      .where("id", "=", eventId)
      .executeTakeFirstOrThrow();
    const { count } = await db
      .selectFrom("webhook_deliveries")
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .where("event_id", "=", eventId)
      .executeTakeFirstOrThrow();

    return {
      published: row.published_at !== null,
      relayed: row.relayed_at !== null,
      deliveries: Number(count),
    };
  }

  /** Runs the consumer until it has settled every batch, then stops it. */
  async function consume(
    batches: ReceivedEventMessage[][],
    enqueueDeliveries = vi.fn(async () => {}),
  ) {
    const queue = stubEventQueue([...batches]);
    const consumer = createEventConsumer({
      queue,
      service: createEventFanOutService({ db, enqueueDeliveries }),
      logger: noopLogger,
    });

    await consumer.start();
    try {
      await vi.waitFor(() => expect(queue.receive).toHaveBeenCalledTimes(batches.length + 1), {
        timeout: 10_000,
      });
    } finally {
      await consumer.stop();
    }

    return { queue, enqueueDeliveries };
  }

  it("creates the deliveries, marks the event published, then deletes the message", async () => {
    const stored = await seed({ subscribed: true });
    const message = received(relayed(stored));

    const { queue, enqueueDeliveries } = await consume([[message]]);

    expect(await state(stored.id)).toEqual({ published: true, relayed: false, deliveries: 1 });
    expect(enqueueDeliveries).toHaveBeenCalledOnce();
    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(message.receiptHandle);
  });

  it("deletes the message of an event no endpoint subscribes to", async () => {
    const stored = await seed({ subscribed: false });
    const message = received(relayed(stored));

    const { queue, enqueueDeliveries } = await consume([[message]]);

    expect(await state(stored.id)).toEqual({ published: true, relayed: false, deliveries: 0 });
    expect(enqueueDeliveries).not.toHaveBeenCalled();
    expect(queue.delete).toHaveBeenCalledExactlyOnceWith(message.receiptHandle);
  });

  it("deletes a redelivered message without fanning out twice", async () => {
    const stored = await seed({ subscribed: true });
    const [first, again] = [received(relayed(stored)), received(relayed(stored))];

    const { queue, enqueueDeliveries } = await consume([[first], [again]]);

    expect(await state(stored.id)).toEqual({ published: true, relayed: false, deliveries: 1 });
    expect(enqueueDeliveries).toHaveBeenCalledOnce();
    expect(queue.delete.mock.calls).toEqual([[first.receiptHandle], [again.receiptHandle]]);
  });

  it("rolls back and keeps the message when delivery cannot be woken, then succeeds on redelivery", async () => {
    const stored = await seed({ subscribed: true });
    const failed = received(relayed(stored));

    const first = await consume(
      [[failed]],
      vi.fn(async () => {
        throw new Error("job queue unavailable");
      }),
    );

    expect(first.queue.delete).not.toHaveBeenCalled();
    expect(await state(stored.id)).toEqual({ published: false, relayed: false, deliveries: 0 });

    const redelivered = received(relayed(stored), { receiveCount: 2 });
    const second = await consume([[redelivered]]);

    expect(second.queue.delete).toHaveBeenCalledExactlyOnceWith(redelivered.receiptHandle);
    expect(await state(stored.id)).toEqual({ published: true, relayed: false, deliveries: 1 });
  });

  it("keeps the message of an event that is not in the outbox", async () => {
    const stored = await seed({ subscribed: true });
    const message = relayed(stored);
    const unknownId = randomUUID();
    const unknown = received({
      data: JSON.stringify({ ...JSON.parse(message.data), id: unknownId }),
      attributes: { ...message.attributes, eventId: unknownId },
    });

    const { queue } = await consume([[unknown]]);

    expect(queue.delete).not.toHaveBeenCalled();
    expect(await state(stored.id)).toEqual({ published: false, relayed: false, deliveries: 0 });
  });

  it("keeps a message whose attributes name another event", async () => {
    const [stored, other] = [await seed({ subscribed: true }), await seed({ subscribed: true })];
    const message = relayed(stored);
    const mismatched = received(message, {
      attributes: { ...message.attributes, eventId: other.id },
    });

    const { queue } = await consume([[mismatched]]);

    expect(queue.delete).not.toHaveBeenCalled();
    expect(await state(stored.id)).toEqual({ published: false, relayed: false, deliveries: 0 });
    expect(await state(other.id)).toEqual({ published: false, relayed: false, deliveries: 0 });
  });
});
