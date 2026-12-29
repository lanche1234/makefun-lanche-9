# CSV Column Count

[![make.fun · u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78/lanche1234/makefun-lanche-9/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78/leaderboard)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78/lanche1234/makefun-lanche-9/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-csv-column-count-3d3d3f78)

Counts CSV fields per line using the brief's exact quote-toggle scanner and writes plain decimal answers separated by LF.

## Algorithm

The program reads each input file as raw bytes and performs one linear pass with a boolean in-quotes flag and a field counter initialized to one. A line ends only at LF, which emits the current field count, resets the counter to one, and clears the quote flag so an unclosed quote never carries into the next line.

When outside quotes, a double-quote turns the flag on regardless of its position in the field. When inside quotes, a double-quote immediately followed by another double-quote skips both bytes and leaves the flag on as a literal quote; any other double-quote turns the flag off. A comma increments the field count only when the flag is off.

## Input and output

The program reads every `.in` file found in the directory named by `MAKEFUN_INPUT_DIR` (falling back to `/input` when unset) and writes `<id>.out` into `MAKEFUN_OUTPUT_DIR` (falling back to `/output`), creating the output directory if necessary. It uses only Node.js built-in modules and plain erasable JavaScript syntax so Node.js 22.23.4 runs `main.ts` directly without build flags. It writes nothing to standard output and exits with status 0.

## Complexity

Time complexity is O(n) in the total input byte length with no recursion, regular expressions, or per-field string allocations. Memory complexity is O(n) for the input buffer plus a small preallocated output buffer that grows automatically if needed.

## Edge cases

- Empty lines, leading and trailing empty lines, and lines of only spaces each have exactly one field; a trailing LF never produces a phantom extra line.
- Quotes in the middle of unquoted text, empty quoted strings, runs of quotes such as four or three consecutive double-quotes, and unclosed quotes at end of line follow the toggle rule literally.
- Commas inside quotes, even past 20,000 per line, are ignored, while all outside commas including trailing commas count as field boundaries.
- Backslashes, single quotes, tabs, vertical tabs, form feeds, NUL bytes, UTF-8 byte-order marks, U+2028, U+2029, and non-ASCII comma or quote look-alikes have no special meaning. Scanning raw bytes works because UTF-8 continuation bytes never collide with ASCII comma, quote, or LF.
- Iterative scanning with fixed integer state never recurses, so lines with tens of thousands of quoted stretches or commas cannot overflow the call stack.

## Verification

The entry was graded locally against all five public examples across two independent runs with exact byte comparison and identical outputs. It was also checked against two independent reference implementations over directed corner cases, exhaustive short strings over quote/comma alphabets, randomized Unicode and control-character inputs, and stress inputs at the specification's limits including an exact 12,000,000-byte file and a 500,000-line file.
