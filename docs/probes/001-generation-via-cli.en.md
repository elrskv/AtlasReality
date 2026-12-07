# Probe 001 — generating a card through Claude Code in non-interactive mode

- **Date:** 29 November 2026
- **Status:** closed
- **Question:** can a local application write cards with the `claude -p` command on a subscription, and how long does it take.
- **Russian:** [`001-generation-via-cli.ru.md`](001-generation-via-cli.ru.md). The author reads and approves the Russian version; this one mirrors it.

## What was done

Claude Code 2.1.332 was installed as a command (`npm install -g @anthropic-ai/claude-code`), and the author signed in with a Max subscription. The card "электрон" (electron) was written with the same request as in the prototype, on three models; a second verification pass was run for two cards. Scripts: `prototype/tools/probe_cli/`.

The call: `claude -p --output-format json --tools "" --strict-mcp-config --disable-slash-commands --no-session-persistence --system-prompt "…" --model …`, the request is fed to the input.

## Measurements (one run per row)

| Step | Model | Time, s | Response size, tokens |
|---|---|---|---|
| Card | not specified (came out as Opus 5.5) | 30 | 2512 |
| Card | Sonnet 5.5 | 15 | 1436 |
| Card | Haiku 5.5 | 11 | 1247 |
| Verification | not specified (came out as Fable 5.2) | 15 | 1132 |
| Verification | Sonnet 5.5 | 7 | 391 |

Of this time, about 4–5 seconds is the launch of the command itself. The overhead added to the request is about 1.8 thousand tokens per call.

## What turned out

- **The method works.** All five responses are correct JSON with no wrappers, the right number of statements and exactly five doors of the right types.
- **A full card (write + verify):** about 22 s on Sonnet, about 45 s on the top model. The prototype on the page gave "up to a minute".
- **The model must be specified explicitly.** Without it, two calls in a row went to different models.
- **Quality.** The top model and Sonnet produced substantive cards with checkable supports. Haiku is weaker: the "unexpected link" stayed inside physics (the Hall effect), the description is longer than specified, the hooks are written as textbook questions.
- **Verification finds real things.** On the Sonnet card the second pass flagged two simplifications: about the Pauli principle and about the Millikan experiment. On the top model's card there were no remarks.

## What the probe did not show

- **The share of the subscription limit.** The command reports only a notional cost at API prices (card + verification: about 4 cents on Sonnet, about 15 on the top models); this is not a charge but a guide. How many cards a day the subscription sustains alongside the author's work use of it is not measured.
- **Stability.** One run each; the spread of time and the share of format failures are unknown.
- **Parallel calls** for preparing neighbours in advance.

## What goes into the generation spec

- Generation through `claude -p` with an explicitly set model.
- The default candidate is Sonnet for the card; which model to verify with is an open question (verification by the same model is weaker than independent verification).
- Do not use Haiku for cards.
