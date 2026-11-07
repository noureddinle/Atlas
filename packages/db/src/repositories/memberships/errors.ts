export class MembershipConflictError extends Error {
  constructor(readonly reason: "owner_required" | "last_owner") {
    super(
      reason === "owner_required"
        ? "Create an owner membership before adding other roles"
        : "The merchant must retain at least one owner",
    );
    this.name = "MembershipConflictError";
  }
}
