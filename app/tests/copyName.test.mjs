// Names of copied maps (features/account/copyName).
import test from "node:test";
import assert from "node:assert/strict";
import { copyName } from "../features/account/copyName.ts";

test("copies are numbered from the original's name", () => {
  assert.equal(copyName("Atlas", "(copy)", ["Atlas"]), "Atlas (copy)");
  const taken = ["Atlas", "Atlas (copy)"];
  assert.equal(copyName("Atlas", "(copy)", taken), "Atlas (copy 2)");
  assert.equal(copyName("Atlas (copy)", "(copy)", taken), "Atlas (copy 2)");
  assert.equal(
    copyName("أطلس (نسخة 2)", "(نسخة)", ["أطلس (نسخة)", "أطلس (نسخة 2)"]),
    "أطلس (نسخة 3)",
  );
});

test("a long name is cut to leave room for the ending", () => {
  const made = copyName("x".repeat(120), "(copy)", []);
  assert.equal(made.length, 80);
  assert.ok(made.endsWith(" (copy)"));
});
