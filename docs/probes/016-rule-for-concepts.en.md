# Probe 016 — the rule for concepts: kind of a knowledge from labelled Wikidata classes

- **Date:** 8 December 2026
- **Status:** done; the rule is adopted — the author entrusted the choice to the assistant ("decide yourself", discussion 2, §51) and can cancel it
- **Question:** how to decide for every article of the base whether it is a concept, without an AI call per article and without questions to the author?
- **Russian version:** [`016-rule-for-concepts.ru.md`](016-rule-for-concepts.ru.md)

The author approved: the kind of a knowledge comes from Wikidata classes, and the rule for concepts is built from the remainder without a named kind (discussion 2, §49). Probe 013 found that remainder — 164 thousand articles — and showed that the class tree leaks. Here is the rule itself and its check on the whole base.

## The answer in short

- **There are 93.6 thousand concepts in the base — 5.1% of the articles.** The estimate of probe 005 (90–100 thousand) is confirmed on the whole base.
- **97.7% of the articles get a kind, with no AI call per article and in a minute and a half of computing.** The other 2.3% (42 thousand) are articles Wikidata says nothing about; the AI sets their kind when the author first enters the knowledge.
- **The method differs from probe 013.** There the kind came from 16 roots of the class tree, and the tree leaked. Here the AI labels the classes themselves once — the 2,127 most frequent ones — and an article takes the kind of its nearest labelled class.
- **Compared with the roots, 110 thousand articles changed their kind.** Ships and cars are no longer "works" (38 thousand), museums and schools are no longer only "places" (15 thousand), phenomena and techniques are no longer "events" (10 thousand).
- **By eye the rule is rarely wrong:** 112 of 120 are right in the sample of concepts, 262 of 268 in the samples of the other kinds. This is the assistant's reading of small samples, not a measurement (discussion 2, §25).

## What a concept is

**A concept is a knowledge about something general rather than one single thing:** a phenomenon, a process, a property, a law, a theory, a method, a discipline, a genre, a profession, a disease, a language, a people, a type of anything.

The other kinds are about one thing or about a thing of a definite sort:

| Kind | The article is about | Examples from the base |
|---|---|---|
| person | one human being | Marcello Abbado; Cain |
| place | one place on a map | Sesto Fiorentino; Palikha Street; Norvajärvi |
| organization | one organization or group | Union Carbide; Tokyo Verdy; 308th Rifle Division |
| work | one work | The Ninth Wave (painting by Aivazovsky); Record Mirror |
| event | one event with a date, or a named recurring one | Battle of the Trebbia; 1980 Italian Grand Prix |
| natural object | a thing of nature, one or a sort | Columbidae; (3836) Lem; Ice XII |
| artifact | a man-made thing, one or a model | An-124; Tallboy (bomb); Harrow |
| **concept** | the general and the abstract | Molecular physics; Hard bop; Karger's algorithm |
| overview | an article surveying a topic, not one thing | History of Sheffield; Economy of Barbados; lists |
| fictional | a character, a creature, a place of fiction or myth | Phil Coulson; Auðumbla; Philosopher's stone |

## The rule

1. **Every Wikidata class has a kind.** The 2,127 most frequent classes are labelled by the AI following an instruction: "an article is an instance of this class; what is it about?". A class without a label takes the kind of its nearest labelled ancestor along the "subclass of" chain. The classes at the top of the tree ("entity", "object", "system") are labelled "says nothing" and pass no kind on.
2. **The article is an instance of a class: the kind of that class.** "Tagalog" is an instance of "natural language" → concept. "Avtroil" is an instance of "destroyer" → artifact. If there are several classes and they disagree, the nearest one wins, and at equal distance the order of precedence of the kinds decides.
3. **The article is a class itself and an instance of nothing: it is a sort of things, that is, a concept.** "Nightclub", "Price war", "Steam distillation". The exception is sorts of natural, man-made and fictional things: they keep their kind. "Harrow" is an artifact, "Nickel nitrides" is a natural object, "Philosopher's stone" is fictional.
4. **The article is an instance of a place, an organization, a work or an event, but is a class itself and is tied to nothing:** no date, no coordinates, no country, no location, no sport. Then it is a concept. "Balcony", "Mass", "Takeoff", "Trilogy", "Opinion poll".
5. **Wikidata is silent — no kind is set.** The AI sets it when the knowledge is first entered.

### Disputed borders — how the rule draws them

This is a choice the author should see: it defines what gets into concepts.

| What | Kind | Why |
|---|---|---|
| Languages, peoples, religions, archaeological cultures | concept | not one thing but a community or a system |
| Professions, positions, titles, ranks ("Educator", "Viscount Powerscourt") | concept | a role, not a person |
| Diseases, symptoms, kinds of sport, genres, styles | concept | — |
| Letters, words, given names ("Taras") | concept | — |
| Species of animals and plants, substances, minerals, organs, stars | natural object | "Cat", "Water", "Gold" are not concepts but things of nature |
| Models of vehicles and weapons, ship classes, dishes and drinks | artifact | a sort of thing one can hold |
| Awards, flags, coats of arms, brands of goods | artifact | — |
| A named recurring competition ("European Pairs Speedway Championship") | event | — |
| A national team, a dynasty, a clan | organization | — |
| A type of place, organization or event ("Nightclub", "Guardhouse") | concept | a sort, not one place |

The most visible border is **nature apart from concepts**. "Electron", "Water", "Heart" are natural objects under this rule. This is the assistant's choice on the author's behalf (§51). If the author needs them together with concepts, it is a one-line change: but then there would be about 200 thousand "concepts" instead of 94, and more than half of them would be beetle species and asteroids.

## The result on the whole base

1,849,217 articles.

| Kind | Articles | Share |
|---|---|---|
| person | 615,642 | 33.3% |
| place | 546,788 | 29.6% |
| work | 148,608 | 8.0% |
| organization | 108,303 | 5.9% |
| natural object | 105,105 | 5.7% |
| event | 94,698 | 5.1% |
| **concept** | **93,584** | **5.1%** |
| artifact | 58,870 | 3.2% |
| no kind set | 42,023 | 2.3% |
| overview | 25,713 | 1.4% |
| fictional | 9,254 | 0.5% |
| service page | 629 | 0.03% |

Where concepts come from:

| Step of the rule | Articles | Right in the sample |
|---|---|---|
| an instance of a concept class (step 2) | 66,088 | 58 of 60 |
| a class itself, an instance of nothing (step 3) | 25,838 | 33 of 35 |
| an instance of a place/organization/work/event, but a class itself (step 4) | 1,658 | 21 of 25 |

Why no kind is set:

| Reason | Articles |
|---|---|
| no class at all in Wikidata | 26,943 |
| the article has no Wikidata item | 12,540 |
| there are classes, but no labelled ancestor within reach | 2,540 |

The "no kind set" sample is mostly concepts and overviews: "Biocosmism", "Method of potentials", "Intelligent system", "Banking system of Oman", "Funding of Hamas".

### What changed against the roots of probe 013

| By the roots | Now | Articles | Who they are |
|---|---|---|---|
| work | artifact | 38,467 | ships, cars, aircraft, weapons |
| place | organization | 15,022 | museums, schools, dioceses |
| event | concept | 9,567 | phenomena, effects, techniques, holidays |
| work | concept | 8,928 | methods, effects, currencies, terms |
| organization | event | 8,185 | countries at the Olympic Games, congresses |
| work | event | 7,250 | elections, concert tours, races |
| remainder | concept | 44,998 | the bulk of the concepts |
| remainder | natural object | 17,905 | substances, genes, cultivars |
| remainder | overview | 8,309 | "X in country Y", relations between countries |
| remainder | artifact | 8,042 | — |
| "subclass only" | concept | 25,074 | — |
| "subclass only" | artifact | 9,262 | — |

### The check by eye

Random samples of every kind, 388 articles, read by the assistant; the full output is in `prototype/tools/probe_concept/out/samples.txt`.

| Kind | Right |
|---|---|
| concept | 112 of 120 |
| artifact | 42 of 42 |
| event | 30 of 30 |
| place | 30 of 30 |
| work | 30 of 30 |
| overview | 30 of 30 |
| organization | 29 of 30 |
| natural object | 37 of 40 |
| fictional | 18 of 20 |
| person | 8 of 8 |
| service page | 8 of 8 |

Typical errors:

- **The Wikipedia article is not about what the Wikidata item is about.** "Administrative divisions of Poland" is in Wikidata the class "administrative unit of Poland", and the rule calls it a concept although the article is an overview. There are about 250 of these.
- **An error in Wikidata itself.** "Hopewell Rocks" (rocks in Canada) are recorded as a "natural phenomenon" → concept. "Rise" (a plush toy on the ISS) is recorded as a "mascot character" → fictional.
- **The natural and the man-made get mixed with each other:** "Byzantine silk" and "Hair conditioner" are natural objects because their ancestor is "chemical substance". Concepts are not affected.
- **Step 4 is the weakest:** "World Youth Games", "CoolReader" and "Portuguese colonization of the Americas" went to concepts because Wikidata gives them neither a date nor a country. The step yields 1,658 articles of 93.6 thousand.

## What was done

Code: `prototype/tools/probe_concept/`, the output of the calculations is in `out/` next to it. Data: database `atlas_probe`, tables `probe_wd.c_*` (1.1 GB). The schemas `atlas` and `draft` were not changed.

| Step | What | Time |
|---|---|---|
| 1 | `prepare.sql`: the articles with their classes and the kind by the roots of probe 013 | 42 s |
| 2 | `explore.sql`: what lies in the remainder | seconds |
| 3 | `classes.sql`: the 70,641 classes the articles are marked with, and their ancestors up to 12 steps (5.1 million pairs) | 22 s |
| 4 | `select_classes.sql`: the 1,300 most frequent classes (83% of the marks) and 827 ancestors for the rest — 2,127 in all; 99.8% of the marks have a labelled ancestor | seconds |
| 5 | Labelling: nine Sonnet helpers inside the session, 240 classes each, the instruction is `label_prompt.md`. The result is `class_kind.tsv` | minutes |
| 6 | `apply.sql`: the kind of every class and of every article | 22 s |
| 7 | `samples.sql`: samples to read; from them the assistant corrected 10 labels (`class_kind_fix.tsv`) and steps 3–4 of the rule | seconds |
| 8 | `to_draft.sql`: the kind of a knowledge goes into the draft, table `draft.kind` (after the decision of §51) | 3 s |

**The kind of a knowledge is in the draft:** table `draft.kind`, 1,807,194 rows, 172 MB — the knowledge number, the kind and the basis (an instance, a class itself, a subclass). No row means Wikidata is silent. The kind of one knowledge is read in 0.01 ms, the concepts among the 230 neighbours of "Black hole" in 0.4 ms. The author's layer was not changed: its kind field is empty, and the service of probe 017 does not read the table yet. As an example, neighbours by kind: "Entropy" has 51 concepts among 72 candidates, "Black hole" 106 among 230, "Renaissance" 75 concepts and 88 people among 229.

What was corrected after reading the samples:

- step 4 first looked only at a date and coordinates — national teams and championships went to concepts (12 errors of 25). A country, a location, a headquarters, a country of origin and a sport were added: 4 errors of 25 remain, and the step covers 1,658 articles instead of 3,073;
- a sort of overviews ("Transformism", "Midrash") is now a concept, not an overview;
- ten labels: "administrative unit of a country" is a place, not an overview (districts of Tashkent were "overviews"); "article covering multiple topics" says nothing; twins are people; storms and blizzards are events.

The labels are distributed as follows: concept 592 classes, place 429, organization 202, natural object 191, artifact 181, "says nothing" 169, event 136, work 101, overview 79, fictional 46, person 6, service page 3.

## What the probe does not show

- **How many concepts hide in the other kinds.** In the samples of the other kinds two or three of 268 are disputable ("Cabinet noir" among organizations, "Afterlife in Judaism" among the fictional). The sample is too small to estimate a share.
- **The quality of every label.** The 2,127 labels were set by Sonnet in one pass; the assistant read articles, not labels. A wrong label on a frequent class would show in the samples, on a rare one it would not.
- **Far ancestors.** 2,099 articles got their kind from an ancestor five or more steps away; three of a sample of 30 are wrong. No limit on the distance was introduced.
- **How the AI will set the kind for the 42 thousand** where Wikidata is silent.
- **The author's opinion on the borders.** The author did not go through the borders: the choice is entrusted to the assistant (§51).

## What follows — the proposal

1. **The kind of a knowledge is set from labelled Wikidata classes,** by the five steps of the rule above. The list of roots from probe 013 is not needed.
2. **The "class — kind" table is part of the product:** 2,135 rows, kept in the repository, edited by hand. A wrong kind is fixed by editing one label, not the code.
3. **A tenth kind, "fictional", is added to the nine** (9 thousand articles). A character is neither a person nor a work.
4. **Service pages (629) do not become knowledge.**
5. **Where Wikidata is silent (2.3%), the kind stays empty** until the knowledge is first entered; then the AI sets it together with the card.
6. **Nature is kept apart from concepts.**

**The author entrusted the choice to the assistant ("decide yourself", discussion 2, §51): all six items are adopted, and the author can cancel any of them.** They go into spec 001. The numbers of the probe and the labels of the classes themselves remain hypotheses.
