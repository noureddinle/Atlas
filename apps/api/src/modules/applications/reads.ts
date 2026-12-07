import type {
  AccountApplicationListResponse,
  AccountApplicationResponse,
  ListAccountApplicationsQuery,
} from "@atlas/contract";
import { ListAccountApplicationsQuerySchema } from "@atlas/contract";
import {
  type AccountApplication,
  type DatabaseClient,
  findAccountApplicationById,
  findMainAccountOpeningsByApplications,
  listAccountApplications,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { authorizeApplicationRead } from "./access.js";
import { toAccountApplicationDto } from "./mappers.js";
import { parseApplicationUuid } from "./validation.js";

async function withMainAccountOpenings(
  db: DatabaseClient,
  merchantId: string,
  applications: AccountApplication[],
) {
  const accounts = await findMainAccountOpeningsByApplications(db, {
    merchant_id: merchantId,
    application_ids: applications.map((application) => application.id),
  });
  const byApplication = new Map(accounts.map((account) => [account.application_id, account]));

  return applications.map((application) =>
    toAccountApplicationDto(application, byApplication.get(application.id) ?? null),
  );
}

export function createAccountApplicationsReadService({ db }: { db: DatabaseClient }) {
  async function list(
    context: AuthContext | null,
    query: ListAccountApplicationsQuery,
  ): Promise<AccountApplicationListResponse> {
    const scope = await authorizeApplicationRead(db, context, "list");
    const parsed = ListAccountApplicationsQuerySchema.safeParse(query);
    if (!parsed.success) throw new AppError("validation_error", "Invalid application filters.");

    const cursor = parsed.data.cursor?.toLowerCase();
    if (
      cursor !== undefined &&
      !(await findAccountApplicationById(db, { ...scope, application_id: cursor }))
    ) {
      throw new AppError("validation_error", "Invalid application cursor.");
    }

    const page = await listAccountApplications(db, {
      ...scope,
      limit: Number(parsed.data.limit ?? "50"),
      ...(cursor === undefined ? {} : { after_application_id: cursor }),
    });

    return {
      items: await withMainAccountOpenings(db, scope.merchant_id, page.items),
      nextCursor: page.next_cursor,
    };
  }

  async function get(
    context: AuthContext | null,
    applicationId: string,
  ): Promise<AccountApplicationResponse> {
    const scope = await authorizeApplicationRead(db, context, "get");
    const application = await findAccountApplicationById(db, {
      ...scope,
      application_id: parseApplicationUuid(applicationId),
    });

    if (!application) throw new AppError("not_found", "Account application not found.");

    const [dto] = await withMainAccountOpenings(db, scope.merchant_id, [application]);
    if (!dto) throw new AppError("not_found", "Account application not found.");

    return { accountApplication: dto };
  }

  return { list, get };
}
