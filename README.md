[![bounty](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)
[![rank](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/fynix39/five-more-minutes-reindeer/rank.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)
[![reward](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/fynix39/five-more-minutes-reindeer/reward.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)

# Five More Minutes

Christmas Eve, the biggest night of the year, and Santa's reindeer has
clocked off early. It is sprawled fast asleep across the loaded sleigh on
top of the gift sacks, legs dangling over the side, Santa's hat pulled down
over its eyes like a sleep mask. The harness is half on: the bell collar and
one chest strap are buckled, but the other strap trails unbuckled over the
side of the sleigh and ends in the snow, bells and loose buckle and all.
The lantern is still lit, the moon is up, and the sleigh is going nowhere.

## How it works

`main.ts` is a single Node.js program using only the standard library
(`node:zlib`, `node:fs`, `node:path`). It contains a small hand-written
rasteriser — filled ellipses and polygons, tapered round-capped strokes
stamped along bezier paths, alpha blending — that paints the whole scene
from flat storybook shapes at twice the final resolution, then box-downsamples
to 1024x1024 for clean edges. A hand-written PNG encoder (CRC32 plus
`deflateSync`) writes the result. Snow and stars come from a seeded RNG, so
every run produces a byte-identical image.

Run it with:

```sh
node main.ts
```

It writes `entry.png` to `$MAKEFUN_OUTPUT_DIR` when that variable is set,
otherwise to the current directory.
