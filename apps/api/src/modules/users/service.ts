import {
  type UpdateUserProfileBody,
  UpdateUserProfileBodySchema,
  type UserResponse,
  UserResponseSchema,
  usersContract,
} from "@software/contract";
import {
  appendAuditLog,
  type DatabaseClient,
  findUserById,
  lockUserById,
  updateUserProfile,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import {
  toUserDto,
  toUserProfileChanges,
} from "./mappers.js";

export interface UsersServiceOptions {
  db: DatabaseClient;
}

export function createUsersService({ db }: UsersServiceOptions) {
  async function current(userId: string): Promise<UserResponse> {
    const user = await findUserById(db, userId);

    if (!user || user.disabled_at !== null) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    return { user: toUserDto(user) };
  }

  async function updateProfile(
    userId: string,
    body: UpdateUserProfileBody,
    idempotencyKey: string,
  ): Promise<UserResponse> {
    const parsed = UpdateUserProfileBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Provide a valid profile update.",
      );
    }

    const changes = toUserProfileChanges(parsed.data);

    if (Object.keys(changes).length === 0) {
      throw new AppError(
        "validation_error",
        "Provide at least one profile field.",
      );
    }

    return executeIdempotently<UserResponse>({
      db,
      scope: { user_id: userId },
      key: idempotencyKey,
      method: usersContract.updateProfile.method,
      path: usersContract.updateProfile.url,
      body: parsed.data,
      responseCode: 200,
      responseSchema: UserResponseSchema,

      authorize: async (trx) => {
        const user = await lockUserById(trx, userId);

        if (!user || user.disabled_at !== null) {
          throw new AppError(
            "unauthorized",
            "Authentication failed.",
          );
        }
      },

      execute: async (trx) => {
        const user = await updateUserProfile(
          trx,
          userId,
          changes,
        );

        if (!user) {
          throw new Error("The locked user could not be updated");
        }

        await appendAuditLog(trx, {
          actor: { kind: "user", id: userId },
          action: "user.profile_updated",
          target: { kind: "user", id: userId },
        });

        return { user: toUserDto(user) };
      },
    });
  }

  return { current, updateProfile };
}

export type UsersService = ReturnType<typeof createUsersService>;