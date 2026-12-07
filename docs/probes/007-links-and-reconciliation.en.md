# Probe 007 — who builds the links and how generation reconciles the database

- **Date:** 7 December 2026
- **Status:** done. The author approved the mixed method and reconciliation after every generation (discussion 2, §27)
- **Question:** which links the AI gives from memory and which when it selects from the article's links; whether the author's idea of reconciling the database with every generated text works.
- **Russian:** [`007-links-and-reconciliation.ru.md`](007-links-and-reconciliation.ru.md). The author reads and approves the Russian version; this one mirrors it.

The probe is short: the author decided that perfect accuracy is not the goal (discussion 2, §25). Accuracy was not measured; the question was whether the method is fit for use.

## What was done

Scripts: `prototype/tools/probe_links/`. Data is in `data\probe_links\`, outside git; the AI's answers and the reconciliation are in `result.json` next to the scripts.

1. Ten knowledge items were taken: five well-known concepts ("Энтропия" (Entropy), "Фотосинтез" (Photosynthesis), "Инфляция" (Inflation), "Теорема Пифагора" (Pythagorean theorem), "Чёрная дыра" (Black hole)), three rare ones ("Линеаризация" (Linearization), "Рифмованная проза" (Rhymed prose), "Когнитивная этология" (Cognitive ethology)), a person ("Пушкин" (Pushkin)) and a place ("Байкал" (Baikal)).
2. `prepare.py` collected candidates for each — links from the article text without footnotes and reference sections (probe 006), at most one hundred: first from the introduction, then by number of reader transitions.
3. Sonnet received two requests. **From memory:** the title and the beginning of the article. **Mixed:** the same plus a list of candidates; select from the list, at most two links of its own, marked as such.
4. In both cases the AI wrote a description of 2–3 sentences in which the knowledge items mentioned are put in brackets, and 6–8 links: knowledge, family, kind, claim.
5. `check.py` reconciled everything the AI named with the database: with the name registry (titles and synonyms) and with the article's links.

There is no `claude` command on the second PC. The requests were run by two Sonnet assistants inside the session, ten knowledge items per request. Each worked for about 50 seconds.

## What turned out

### Reconciling links with the database

| Outcome | From memory | Mixed |
|---|---|---|
| Links in total | 70 | 76 |
| Confirmed: the article links to this knowledge | 53 | 73 |
| New link: the knowledge is in the registry, the article has no link | 14 | 3 |
| The name leads to a disambiguation page | 1 | 0 |
| Outside the registry: no article with such a title | 2 | 0 |

- **Reconciliation works.** Every named knowledge got one of four outcomes; nothing had to be sorted out by hand.
- **The AI from memory hardly invents knowledge:** 67 names out of 70 were found in the registry. Eleven of them were found only through synonyms: "Цикл Кальвина" (Calvin cycle) is the article "Восстановительный пентозофосфатный цикл" (Reductive pentose phosphate cycle), "Верлибр" (Free verse) is "Свободный стих" (Free verse), "Углекислый газ" (Carbon dioxide, colloquial) is "Диоксид углерода" (Carbon dioxide).
- The registry caught three misses: "Производная" (Derivative) is a disambiguation page; "Силлабо-тоническая система стихосложения" (Syllabo-tonic system of versification) and "Рассудочная деятельность животных" (Rational activity of animals) — there are no such articles.
- **The new links make sense.** "Фотосинтез → Клеточное дыхание" (Photosynthesis → Cellular respiration), "Теорема Пифагора → Теорема косинусов" (Pythagorean theorem → Law of cosines), "Инфляция → Центральный банк" (Inflation → Central bank), "Энтропия → Тепловая смерть Вселенной" (Entropy → Heat death of the universe). The articles have no such links — the database from Wikipedia is incomplete, and generation supplements it.
- In the mixed method the AI never claimed "from the list" something that was not in the list. It marked all three of its own links honestly: "Демон Максвелла" (Maxwell's demon), "Ряд Тейлора" (Taylor series), "Устойчивость по Ляпунову" (Lyapunov stability).

### Reconciling descriptions

| | From memory | Mixed |
|---|---|---|
| Knowledge items mentioned in descriptions | 36 | 19 |
| Confirmed by a link from the article | 32 | 19 |
| New link | 3 | 0 |
| Disambiguation page | 1 | 0 |

A description is reconciled in the same way as links. With a list of candidates the AI mentions half as many knowledge items in the description.

### How the methods differ

- The two methods have 39 links in common out of 70. These are two different views, not the same list.
- **On well-known knowledge the difference is small.** "Чёрная дыра" (Black hole): from memory, all seven links are confirmed.
- **On rare knowledge the difference is large, in both directions.**
  - "Рифмованная проза" (Rhymed prose), from memory: "Рифма" (Rhyme), "Проза" (Prose), "Верлибр" (Free verse), "Стихосложение" (Versification) — correct, but general. From the list: "Горгий" (Gorgias), "Садж" (Saj'), "Кирсанов" (Kirsanov) — what the AI did not recall by itself.
  - "Линеаризация" (Linearization): the article has four links, nothing to choose from. From memory the AI gave "Ряд Тейлора" (Taylor series), "Матрица Якоби" (Jacobian matrix), "Теория управления" (Control theory) — better than the article.
- **The AI does not select hub articles.** No "Россия" (Russia), no "США" (USA), no centuries — zero in both methods. A separate penalty for them is not needed at this step.
- **The AI does not follow the readers.** Of the 73 most frequent reader transitions, 17 ended up in links from memory and 20 from the list. Readers follow some of the links at least occasionally for 39 and 46 links respectively.
- The introduction alone is too little here too: of the 73 confirmed links of the mixed method, 49 stand in the article's main text and 24 in the introduction.

### Family and kind

- The sixth family, "родство и спор" (kinship and dispute), the AI split every time: it wrote "родство" (kinship) (31 times) or "спор" (dispute) (5 times). The other five families — no errors.
- The link kind again spreads out: 65 wordings for 70 links and 73 for 76. The same happened in probe 004.

## What is visible

- The mixed method is fit to be the main one: links are more specific, almost all are already in the database, and the AI marks its own additions.
- Forbidding the AI to add its own would be a mistake: knowledge with a short article has no candidates.
- The author's idea of reconciling at every generation is feasible cheaply: it is a lookup in the name registry and in the article's links, without the AI.
- Reconciliation checks that the knowledge exists and that the link is in Wikipedia. It does not check whether a claim is true.

## What the probe did not show

- The author did not read the links and descriptions.
- Claims about facts were not verified.
- One run, ten knowledge items, ten knowledge items in one request. The application will make one request per knowledge.
- Time and share of the subscription limit per request: `claude` is not installed on this PC.
- What to do with the outcome "outside the registry": look for a similar name, ask the AI, or create a new knowledge.
- Reconciliation in the opposite direction: what is in the database but the AI did not name.

## What goes into the model

Everything below is the assistant's hypothesis.

- Links are built by the mixed method: candidates from the article text, the AI selects and may add up to two of its own.
- After every generation — a reconciliation step without the AI. Outcomes: confirmed, new link, ambiguity, outside the registry.
- A link stores its origin: from the article, from the AI, or from both sources.
- A knowledge title is looked up by titles and synonyms, ignoring case and the letter "ё".
- Rename the family "родство и спор" (kinship and dispute) to a single word or split it into two.
- Folding link kinds into a common list remains necessary.
