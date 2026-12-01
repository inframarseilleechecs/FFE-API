import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_SENTINEL } from "./test_helpers";

describe("test_SENTINEL", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it.runIf(shouldRunLive)(
    "runs test_SENTINEL suite (live)",
    async () => {
      await test_SENTINEL();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    30000
  );
});