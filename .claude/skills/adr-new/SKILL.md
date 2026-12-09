---
name: adr-new
description: Create a new architecture decision record (ADR) in docs/adr. Use when the author makes or asks for a decision about how the product is built, or when the assistant needs the author to choose between structural options.
argument-hint: "[decision in a few words]"
---

Create an ADR. The argument is the decision or the question: $ARGUMENTS

1. Read `docs/adr/README.ru.md`, the constitution `docs/constitution.ru.md` and the `architecture` skill. If the decision would contradict an article of the constitution, do not write an ADR: tell the author which article and ask whether they amend it (the `constitution` skill).
2. Take the next free number `NNNN` (four digits) from the registry.
3. Copy `docs/adr/_template.ru.md` to `docs/adr/NNNN-short-name.ru.md` (file name in English, hyphenated, locale before the extension) and fill it in. One decision per file, one page.
4. Status:
   - "принято" - only if the author said it; cite the section of `docs/concept/discussion-02-claude.ru.md`. If the author's words are not in the journal yet, add a section there first, quoting them verbatim.
   - "выбрано ассистентом по поручению автора; автор может отменить" - when the author handed the choice over.
   - "предложено, ждёт решения автора" - otherwise. Then the ADR ends with what is needed from the author, ideally a one-word answer.
5. Keep the author's decision and the assistant's additions in separate sections. Check facts (versions, licenses, measurements) before writing them down; say what was not checked.
6. Write the English version `NNNN-short-name.en.md` - a faithful translation, with links pointing to the `.en.md` counterparts.
7. Add the row to both registries: `docs/adr/README.ru.md` and `docs/adr/README.md`.
8. If the decision changes a standard (`docs/code-design/`, `docs/db-design/`), update both language versions of the standard in the same commit.
9. Commit: "ADR NNNN: <decision>". Push to GitLab.
10. Tell the author in a few lines: what is decided or asked, the recommendation, and what is needed from them.

## Models (skill `orchestration`)

The draft of an ADR is written by an agent with `model: "fable"`; you give it the question, the constitution, the ADR register and the relevant standard, then review and commit. After the commit GPT checks the ADR automatically (skill `cross-check`); a technical disagreement goes to the Fable arbiter.
