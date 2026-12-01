import { describe, it, expect, vi, beforeEach } from "vitest";
import { TestRunner, test_NOMINAL } from "./test_helpers";

describe("test_NOMINAL", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it(
    "runs test_NOMINAL suite",
    async () => {
      await test_NOMINAL();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    30000
  );
});