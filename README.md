# Balanced Brackets Checker

[![make.fun · u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc/lanche1234/makefun-lanche-9/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc/leaderboard)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc/lanche1234/makefun-lanche-9/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-balanced-b4e41ffc)

## Approach

`main.ts` (plain JavaScript run directly by Node.js 22) reads every `.in` file in `MAKEFUN_INPUT_DIR` (default `/input`) and writes `<id>.out` to `MAKEFUN_OUTPUT_DIR` (default `/output`, created recursively).

- **Line semantics:** Only LF (`0x0A`) ends a line. CR, VT, FF, U+0085, U+2028, U+2029, NUL, BOM and all other bytes are ordinary non-bracket bytes inside a line. A final LF terminates the last line and produces no extra line.
- **Bracket matching:** Input is scanned as raw bytes, so UTF-8 decoding cost and look-alike characters never matter. A 256-entry lookup table maps `(` `[` `{` to positive kinds and `)` `]` `}` to matching negative kinds; all other bytes map to 0. Open kinds go onto a flat preallocated `Uint8Array` stack (grown geometrically if ever needed; no recursion). A closer must match the top of stack, and the stack must be empty at the LF for `true`. Once a line fails, its remaining bytes are skipped until the next LF.
- **Fast output:** Each result writes `true\n` or `false\n` directly into one preallocated output `Buffer` (4x input size plus slack covers the all-empty-lines worst case), written once per input file.

## Complexity

Time O(N) over the N input bytes with small constant factor; auxiliary stack space O(D) where D is maximum simultaneous open brackets (bounded well below memory limits). Memory is O(input size).

## Verification

Verified byte-for-byte against all 5 public reference outputs (`ex1-brief`, `ex2-brief`, `ex3-corners`, `p1-practice`, `p2-lines`), each across repeated isolated runs, plus randomized differential fuzzing and stress cases (empty first/last lines, control and Unicode separators, BOM, deep 50,000-level nests, 1,000,000-byte lines, 500,000-line files). Runtime prints nothing to standard output and exits with code 0.
