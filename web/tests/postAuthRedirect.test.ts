import { describe, expect, it } from "vitest";
import { postAuthRedirectPath } from "../src/lib/server/postAuthRedirect";

describe("postAuthRedirectPath", () => {
  it("sends a first-time user to /bienvenue without an invitation", () => {
    const path = postAuthRedirectPath({ isNewUser: true, invitationToken: null });
    expect(path).toBe("/bienvenue");
  });

  it("carries the invitation token to /bienvenue for a first-time user (R-102/R-115)", () => {
    const path = postAuthRedirectPath({ isNewUser: true, invitationToken: "abc123" });
    expect(path).toBe("/bienvenue?invite=abc123");
  });

  it("sends a returning user straight to /groupes without an invitation", () => {
    const path = postAuthRedirectPath({ isNewUser: false, invitationToken: null });
    expect(path).toBe("/a-faire");
  });

  it("sends a returning user to the join context page when an invitation is present", () => {
    const path = postAuthRedirectPath({ isNewUser: false, invitationToken: "xyz789" });
    expect(path).toBe("/rejoindre/xyz789");
  });

  it("url-encodes the invitation token", () => {
    const path = postAuthRedirectPath({ isNewUser: true, invitationToken: "a b/c" });
    expect(path).toBe("/bienvenue?invite=a%20b%2Fc");
  });
});
