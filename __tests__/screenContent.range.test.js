import { parseRange } from "../lib/screenContent/range.js";

test.each([
  ["bytes=2-4", 10, 2, 4],
  ["bytes=2-", 10, 2, 9],
  ["bytes=-3", 10, 7, 9],
  ["bytes=-99", 10, 0, 9],
  ["bytes=5-99", 10, 5, 9],
  ["BYTES=0-0", 1, 0, 0],
  ["bytes=1-99999999999999999999999999", 10, 1, 9]
])("parses %s", (input, size, start, end) => {
  expect(parseRange(input, size)).toEqual({ type: "partial", start, end });
});

test.each([
  ["bytes=10-", 10], ["bytes=4-2", 10], ["bytes=0-0", 0], ["bytes=-1", 0], ["bytes=-0", 10]
])("rejects unsatisfiable %s at size %d", (input, size) => {
  expect(parseRange(input, size)).toEqual({ type: "unsatisfiable" });
});

test.each([null, "", "items=1-2", "bytes=1-2,3-4", "bytes=-", "bytes=abc", "bytes=1.2-4", "bytes=1 -4"])(
  "ignores unsupported range %p",
  (input) => expect(parseRange(input, 10)).toEqual({ type: "full" })
);
