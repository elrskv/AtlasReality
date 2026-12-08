---
name: constitution
description: The project constitution (docs/constitution.ru.md) - the author's standing principles that every spec, ADR, standard and line of code must follow. Use when the author states or changes a decision that lasts and constrains future work, when a task, spec or ADR seems to contradict a principle, when writing or reviewing a spec, and when asked to amend, show or check the constitution.
---

# Constitution of Atlas of Knowledge

The text is `docs/constitution.ru.md` (the author reads this one) and `docs/constitution.en.md`. Read it before writing a spec or an ADR. It sits above ADRs, standards and specs; only the author's words in the discussion log (`docs/concept/discussion-02-claude.ru.md`) sit above it.

## What goes into an article

- Only a decision the author has made, in their own words, with the section number of the log. Never a principle of your own, never a "reading".
- Only a principle: it lasts and it constrains future specs. A particular decision goes elsewhere - how the product is built into an ADR, the look and controls of the sky into the game design document, a data rule into its probe and `CLAUDE.md`.
- Your reading of the author's words goes into the list "Прочтения ассистента" of the constitution, not into the articles.
- A question the author has not decided goes into "Открыто у автора". No article until they decide.

## Maintaining it

The author asked the assistant to maintain the constitution (section 66). Do it without being asked, every time the author decides something:

1. Record the author's words in the log as a new section, quoted verbatim.
2. Ask yourself: principle or particular decision? If a principle - add or change the article. If the author's new word contradicts an article, the word wins: change the article, do not argue with the log.
3. Edit both language versions. Bump the version and add a row to the amendment log: before the author has approved the compilation - 0.x; after - first number for an article removed or changed in meaning, second for an article added, third for wording.
4. Check what the amendment touches: ADRs, standards, specs not yet approved, `CLAUDE.md`. Fix what is yours to fix; name to the author what now contradicts. An approved spec is never edited silently - it needs a new version and a new approval.
5. One commit: the log, the constitution, the fixes. Message in English: "Constitution X.Y: <what changed>". Push.
6. Tell the author in one or two lines which article changed and why.

Do not ask the author to confirm each article one by one (section 39). The compilation as a whole awaits their reading; the version becomes 1.0 only on their word.

## When something contradicts an article

- A task, a spec draft, an ADR or a standard that would break an article: stop, name the article and the conflict to the author. The author either amends the article or drops the idea. A spec cannot allow an exception.
- A wording of an article that differs from the log: the log is right. Correct the article (third number of the version).
- Be critical here too: if an article looks outdated or costs more than it gives, say so to the author with the reason. Do not work around it and do not rewrite it yourself.

## Checks

- A spec has the section "Сверка с конституцией": the articles it touches, one line each (`/spec-new`).
- The `spec-reviewer` agent checks the implementation against the articles that can be verified from code and behaviour.
