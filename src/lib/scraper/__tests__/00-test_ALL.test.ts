import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_ALL } from "./test_helpers";

describe("test_ALL", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it(
    "runs test_ALL suite (offline only unless RUN_LIVE_TESTS=true)",
    async () => {
      await test_ALL();
      expect(TestRunner.globalTotal).toBeGreaterThan(0);
      if (shouldRunLive) {
        expect(TestRunner.globalSuccess).toBe(TestRunner.globalTotal);
      }
    },
    90000
  );
});