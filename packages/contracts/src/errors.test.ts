import { describe, expect, it } from "vitest";
import { ApiErrorSchema, httpStatusFor } from "./errors";

describe("API error contract (docs/05)", () => {
  it("shape is {code,message,requestId}", () => {
    expect(ApiErrorSchema.safeParse({ code: "FORBIDDEN", message: "無權限", requestId: "r1" }).success).toBe(true);
    expect(ApiErrorSchema.safeParse({ code: "FORBIDDEN", message: "x" }).success).toBe(false);
  });
  it("maps codes to documented HTTP statuses; cross-tenant is 404", () => {
    expect(httpStatusFor("VALIDATION_FAILED")).toBe(400);
    expect(httpStatusFor("UNAUTHENTICATED")).toBe(401);
    expect(httpStatusFor("FORBIDDEN")).toBe(403);
    expect(httpStatusFor("NOT_FOUND")).toBe(404);
    expect(httpStatusFor("VERSION_CONFLICT")).toBe(409);
    expect(httpStatusFor("PAYLOAD_TOO_LARGE")).toBe(413);
    expect(httpStatusFor("QUOTA_EXCEEDED")).toBe(429);
    expect(httpStatusFor("RATE_LIMITED")).toBe(429);
    expect(httpStatusFor("UNAVAILABLE")).toBe(503);
  });
});
