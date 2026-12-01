import { describe, it, expect, vi, beforeEach } from "vitest";
import { shouldRunLive, TestRunner, test_HTML_STRUCTURE } from "./test_helpers";

describe("test_HTML_STRUCTURE", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    TestRunner.reset();
  });

  it.runIf(shouldRunLive)(
    "runs test_HTML_STRUCTURE suite (live)",
    async () => {
      await test_HTML_STRUCTURE();
      expect(TestRunner.total).toBeGreaterThan(0);
      expect(TestRunner.success).toBe(TestRunner.total);
    },
    30000
  );
});