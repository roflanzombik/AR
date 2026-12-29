import { test } from "node:test";
import assert from "node:assert/strict";
import { pins, maxLength, labelFor, readNames } from "../pins.mjs";

test("All Uno headers have unique IDs and ordered coordinates inside the target", () => {
  for (const [prefix, count] of [["D", 14], ["A", 6]]) {
    const group = pins.filter(pin => pin.id.startsWith(prefix));
    assert.equal(group.length, count);
    group.forEach(({ id, x, y, analog }, i) => {
      assert.equal(id, prefix + (analog ? i : count - i - 1));
      assert.ok(x > 0 && x < 1286 && y > 0 && y < 1713);
      if (i) assert.ok(y > group[i - 1].y);
    });
  }
});

test("Switching modes keeps Cyrillic labels and displays IDs for cleared pins", () => {
  const names = readNames({ D13: "  Свет  ", A0: "" });
  const a0 = pins.find(pin => pin.id === "A0");
  assert.equal(labelFor(pins[0], names, true), "Свет");
  assert.equal(labelFor(pins[0], names, false), "D13");
  assert.equal(labelFor(a0, names, true), "A0");
  assert.deepEqual(readNames(JSON.parse(JSON.stringify(names))), names);
});

test("Invalid and oversized values fall back to the original examples", () => {
  const invalid = { D13: {}, D12: null, A1: "A".repeat(maxLength + 1), D15: "unknown" };
  assert.deepEqual(readNames(invalid), readNames());
  assert.equal(readNames().D13, "LED");
});
