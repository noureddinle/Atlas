import type { UserResponse } from "@software/contract";
import { type DatabaseClient, findUserById } from "@software/db";
import { AppError } from "@software/shared";
import { toUserDto } from "./mappers.js";

export interface UsersReadServiceOptions {
  db: DatabaseClient;
}

export function createUsersReadService({ db }: UsersReadServiceOptions) {
  async function current(userId: string): Promise<UserResponse> {
    const user = await findUserById(db, userId);

    if (!user || user.disabled_at !== null) {
      throw new AppError("unauthorized", "Authentication failed.");
    }

    return { user: toUserDto(user) };
  }

  return { current };
}

export type UsersReadService = ReturnType<typeof createUsersReadService>;
