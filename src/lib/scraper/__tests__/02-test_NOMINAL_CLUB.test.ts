import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_NOMINAL_CLUB } from "./test_helpers";

describe("test_NOMINAL_CLUB", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it.runIf(shouldRunLive)(
    "runs test_NOMINAL_CLUB suite (live)",
    async () => {
      await test_NOMINAL_CLUB();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    30000
  );
});