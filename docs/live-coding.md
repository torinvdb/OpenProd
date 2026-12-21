# Live coding

A code track plays a pattern written in a small JavaScript language. It runs in time with the rest of the studio: same tempo, same transport, its own mixer strip, effects and sends, and it renders into every export.

The ideas come from Tidal Cycles and Strudel. The code here is written from scratch, so the function set is smaller and some details differ.

![The Code workspace running a pattern](media/code.png)

## Basics

- Add a code track from the Session view or the Code tab.
- Type a pattern and press **Ctrl+Enter** (Cmd+Enter on a Mac) or **Run**. The new pattern starts at the next cycle, so you can change things while it plays.
- If the code has an error, the old pattern keeps playing and the error shows under the editor.
- **One cycle is one bar** (four beats at the project tempo).
- The last expression in the editor is the pattern. Earlier lines can define helpers with `const`.

```js
const hats = s("hh*8").gain(0.5)
stack(s("bd ~ bd ~"), s("~ sd"), hats)
```

## Sources

| Code | What it makes |
| --- | --- |
| `s("bd sd")` | Drum hits on a drum track. Names: `bd sd cp hh oh lt mt ht rim cb cr rd sh tb perc fx` |
| `note("c4 e4 g4")` | Notes by name or MIDI number |
| `n("0 2 4").scale("A:minor")` | Scale degrees. Octave in the root: `"A2:minor"` |
| `stack(a, b)` | Play patterns together |
| `cat(a, b)` | One pattern per cycle, in turn |
| `seq(a, b)` | Squeeze all into one cycle |

Scales: major, minor, dorian, phrygian, lydian, mixolydian, locrian, harmonic, pentatonic, minpent, blues, chromatic, whole.

## Mini-notation

The strings inside `s()`, `note()` and `n()` are mini-notation:

| Syntax | Meaning |
| --- | --- |
| `a b c` | Three steps in one cycle |
| `[a b]` | Group into one step |
| `<a b>` | One per cycle, alternating |
| `a*2` / `a/2` | Faster / slower |
| `~` | Rest |
| `a?` | Plays half the time |
| `a!3` | Repeat three times |
| `a@3` | Take three steps of length |
| `a _ _` | Hold over the next steps |
| `a(3,8)` | Euclidean rhythm: 3 hits spread over 8 steps, optional rotation `(3,8,2)` |
| `a, b` | Play both at once |

## Time and structure

`.fast(2)` `.slow(2)` `.rev()` `.every(4, rev)` `.firstOf(4, fn)` `.lastOf(4, fn)` `.iter(4)` `.ply(2)` `.palindrome()` `.chunk(4, fn)` `.off(0.25, fn)` `.superimpose(fn)` `.late(0.1)` `.early(0.1)`

`fast`, `slow`, `rev`, `ply` and `degrade` also exist as plain functions for use inside `every`, so `.every(4, fast(2))` works.

## Chance

`.sometimes(fn)` `.often(fn)` `.rarely(fn)` `.sometimesBy(0.3, fn)` `.degradeBy(0.3)` `.struct("x ~ x x")` `.mask("1 0 1 1")` `.euclid(3, 8)`

Randomness is seeded by time, so a pattern plays the same way every time you render it.

## Sound

`.gain()` `.pan()` `.cutoff()` (or `.lpf()`) `.resonance()` `.attack()` `.release()` `.legato()` `.velocity()` `.decay()` `.speed()` `.tune()` `.begin()`

Every value can be a mini-notation string, so `.cutoff("<400 800 1600>")` changes cutoff each cycle.

## Notes

`.scale("D:dorian")` `.add(7)` `.transpose(12)` `.arp("up" | "down" | "updown")` `.jux(rev)` (left side plain, right side changed)

## Signals

`sine`, `saw` and `rand` move from 0 to 1 over each cycle. Use `.range(lo, hi)` to scale them:

```js
n("0 3 5 7").scale("C2:minor").fast(2).cutoff(sine.range(300, 3000))
```

## Examples

The **Examples** menu in the editor loads seven patterns. Two to start with:

```js
// Euclid groove (drum track)
stack(
  s("bd(3,8)"),
  s("sd(2,8,2)"),
  s("hh(7,16)").gain(0.5)
).every(4, fast(2))
```

```js
// Acid line (synth track)
n("0 0 12 0 3 0 7 10")
  .scale("C2:minor")
  .fast(2)
  .cutoff("<400 800 1600 3200>")
  .resonance(16)
  .legato(0.5)
```

## Code from outside

With the OSC bridge running (`npx openprod bridge`), any app that sends OSC can drive the studio: `/openprod/play`, `/openprod/stop`, `/openprod/tempo 128`, `/openprod/scene 2`. See [integrations.md](integrations.md).
