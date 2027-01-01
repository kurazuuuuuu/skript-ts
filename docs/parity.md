# Comparing Skript and the engine

Behavior tests check what somebody thought of. `tools/parity` looks for
the rest: it runs one generated program under the real Skript and under
the engine, and lists every result that differs. Use it when you add an
expression or a condition, and when you change how the engine reads,
compares or prints values.

```sh
engine/build.sh
SKRIPT_TS_JAVA=/path/to/jdk21/bin/java pnpm exec tsx tools/parity/run.ts
```

It needs Java 21 and the engine jar, and takes about a minute and a half.
It makes a server of its own in `server/parity`, starts it once for each
runtime on a free port, and stops it. The world, the scripts and the
variables in there are deleted at every start.

| Option                   | Meaning                                                    |
| ------------------------ | ---------------------------------------------------------- |
| `--only slotItem,equals` | only these nodes, by their `kind` in the AST               |
| `--examples 5`           | examples for each group of differences (3)                 |
| `--json out.json`        | also write every new difference to a file                  |
| `--fresh`                | ask Skript again; its answers to the same program are kept |
| `--java /path/to/java`   | the Java to use                                            |

The exit code is 1 when there are new differences.

## What it compares

The nodes come from the types in `src/ast.ts`, so a new one is included
by itself. Every one that takes values is called with about 55 single
values (numbers, texts, items, blocks, places, entities, one that was
removed, an offline player, inventories, no value, and more) and with 9
lists, in up to four ways: from a variable, from a list, written straight
into the expression, and inside a text. With two operands, every
combination is tried. Compared are whether there is a result, its type,
its text, and a number to six decimals; for a condition, whether it and
its negation hold.

Everything runs twice. A result that changes between two runs of one
runtime is listed apart. For random results and the time, only the type
is compared.

## The report

- **New differences**, by node, and in it by what became of what.
- **Known differences**: those in `tools/parity/known.ts`. Each names the
  document that tells users about it.
- **Given up**, only if there are any: the script ended more than 60 times
  in one probe, and the rest of it was not compared.
- **Not readable for Skript**: Skript refuses the line while loading, so
  there is nothing to compare. The engine often gives a result there.
- **Not written by the emitter**, only if there are any: a form that has
  no `.sk` text.
- **Not called**: the nodes that need an event, for example, with the
  reason.

## What the types refuse

The tool also calls expressions with values that their types do not
accept, since a value from a variable can be anything. Most of these have
no value in both runtimes. **Written straight into** `foodLevelOf`,
`levelOf`, `experienceOf`, `upperCase`, `lowerCase`, `formattedText` or
`slotIndexOf`, though, a wrong value gives something odd: Skript takes the
two for something else, such as `10 of dirt` for the food level of an
item. The engine has no value there.

## When it finds something

The real Skript is right. Either fix the engine, with a behavior test, or
write the difference into the [reference](reference.md) and add it to
`known.ts` with that place. `tests/parity.test.ts` checks that the
document still says so. A known difference that is gone is marked in the
report; remove it from the list.

What the types cannot say is in `tools/parity/config.ts`: the values, the
names to try for a field like `attribute`, and `NOT_CALLED` with the
reasons. A new node with a field that has no values to try fails in
`tests/parity.test.ts`, which says what to add.
