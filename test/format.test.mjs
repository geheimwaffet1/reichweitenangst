import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esc, fmt0, fmt1, kwToPs } from "../js/format.js";

describe("format helpers", () => {
  it("escapes HTML special characters safely and handles nullish values", () => {
    assert.equal(esc('<script>"a&b\'</script>'), "&lt;script&gt;&quot;a&amp;b&#39;&lt;/script&gt;");
    assert.equal(esc(null), "");
    assert.equal(esc(undefined), "");
    assert.equal(esc(42), "42");
  });

  it("formats German integer and one-decimal numbers", () => {
    assert.equal(fmt0.format(1234.6), "1.235");
    assert.equal(fmt1.format(15.5), "15,5");
    assert.equal(fmt1.format(77), "77,0");
  });

  it("converts kW to rounded PS and returns null for invalid or non-positive inputs", () => {
    assert.equal(kwToPs(150), 204);
    assert.equal(kwToPs(210), 286);
    assert.equal(kwToPs(0), null);
    assert.equal(kwToPs(-10), null);
    assert.equal(kwToPs(null), null);
    assert.equal(kwToPs(undefined), null);
    assert.equal(kwToPs(Number.NaN), null);
  });
});
