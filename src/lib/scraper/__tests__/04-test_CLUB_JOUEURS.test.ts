import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_CLUB_JOUEURS } from "./test_helpers";

describe("test_CLUB_JOUEURS", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it.runIf(shouldRunLive)(
    "runs test_CLUB_JOUEURS suite (live)",
    async () => {
      await test_CLUB_JOUEURS();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    30000
  );
});