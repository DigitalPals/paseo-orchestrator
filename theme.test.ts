import assert from "node:assert/strict";
import test from "node:test";
import { mixHexColors } from "./theme.logic";

test("builds theme-aware layered surface colors", () => {
  assert.equal(mixHexColors("#ffffff", "#000000", 0.1), "#e6e6e6");
  assert.equal(mixHexColors("#181b1a", "#fafafa", 0.04), "#212423");
  assert.equal(mixHexColors("#fff", "#000", 0.1), "#e6e6e6");
  assert.equal(mixHexColors("#ffffff", "#000000", -1), "#ffffff");
  assert.equal(mixHexColors("#ffffff", "#000000", 2), "#000000");
  assert.equal(mixHexColors("not-a-color", "#000000", 0.1), "not-a-color");
});
