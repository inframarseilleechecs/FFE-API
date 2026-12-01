import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_FETCH_COMPARE } from "./test_helpers";

describe("test_FETCH_COMPARE", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it.runIf(shouldRunLive)(
    "runs test_FETCH_COMPARE suite (live)",
    async () => {
      await test_FETCH_COMPARE();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    60000
  );
});