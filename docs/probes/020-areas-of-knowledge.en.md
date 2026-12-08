# Probe 020 — areas of knowledge: a convenient system

- **Date:** 8 December 2026
- **Status:** done; the author approved the system of areas (three axes, two levels of the theme) on 8 December 2026 (discussion 2, §57), the areas are in the draft; the list of large areas, the rules of assignment and the numbers are hypotheses
- **Question:** how to arrange areas of knowledge so that they fit the structure of the atlas and are assigned on their own, without the author?
- **Russian version:** [`020-areas-of-knowledge.ru.md`](020-areas-of-knowledge.ru.md)

The author on areas (discussion 2, §22; analysis 01, §5): their number is unlimited, an area is a knowledge like any other, areas are nested and intersect; "the main thing for me is to get a working structure". The assistant's choice then: a knowledge has one kind and any number of areas. The kind of a knowledge already exists (probe 016). This probe is about areas: what the system should be and whether it can be spread over the whole base without manual work.

## The answer in short

- **One tree of areas will not work.** Napoleon is politics, and war, and France, and the 19th century. Three independent axes are more convenient: **theme, place, time**. Only the theme is called an area of knowledge.
- **The theme has two levels.** On top, 18 large areas: a short list made by hand. Under them, area nodes without a limit on their number: any knowledge can be an area for others ("Thermodynamics" for "Entropy").
- **There are already 6.5 thousand area nodes.** These are the articles Wikidata itself names as somebody's field, genre or sport. 4,255 of them have a parent area.
- **The large area is assigned automatically and is right for 92–93% of the articles.** For concepts, 81–82%. The reference is a labelling by the AI; two passes of it agree with each other in 96%.
- **No source is the best alone.** Wikidata 82%, Wikipedia categories 89%, closeness in meaning 90%, links 78%. Together 93%.
- **The whole base takes a minute and a half.** The sum of three sources without a search over vectors gives the same 92%. All 1.85 million articles got a large area.
- **Place and time come straight from Wikidata.** 79% of the articles have a place, 58% have a date.
- **The second area is found poorly.** When a knowledge has two large areas, both are guessed in 53% of the cases.

## The system

### Three axes instead of one tree

| Axis | What it is | Where from | Example: Napoleon I |
|---|---|---|---|
| theme | what the knowledge is about | the rule below | Society, Military |
| place | where | Wikidata: country, territory, coordinates | France |
| time | when | Wikidata: dates | 1769–1821 |

Place and time are not areas. A knowledge has them independently of its theme, and they can be used to select separately: "physics, Germany, 20th century".

| Kind of knowledge | Articles | With a place | With a date |
|---|---|---|---|
| person | 615,642 | 94% | 98% |
| place | 546,788 | 99% | 24% |
| work | 148,608 | 59% | 87% |
| organization | 108,303 | 87% | 74% |
| natural object | 105,105 | 3% | 13% |
| event | 94,698 | 83% | 85% |
| concept | 93,584 | 21% | 12% |
| artifact | 58,870 | 46% | 38% |
| the whole base | 1,849,217 | 79% | 58% |

Concepts and natural objects have almost no place and time, and should not: "Entropy" is nowhere and never.

### Large areas

Eighteen. The assistant made the list; it is a hypothesis, and changing it is cheap: the classes and occupations are labelled again (a minute of work for the helpers), the rest is recomputed.

| Large area | What goes there | Articles | Share of the base | Share of concepts | Area nodes |
|---|---|---|---|---|---|
| Earth | geography, geology, climate, settlements | 500,469 | 27.1% | 4.0% | 117 |
| Art and entertainment | literature, music, cinema, painting, games | 357,614 | 19.3% | 11.1% | 3,170 |
| Sport | sports, athletes, clubs, tournaments | 249,342 | 13.5% | 3.0% | 491 |
| Society | politics, law, economy, media | 240,123 | 13.0% | 19.8% | 645 |
| Military | wars, battles, armies, weapons | 97,633 | 5.3% | 1.6% | 54 |
| Technology | machines, transport, computing, industry | 91,468 | 4.9% | 13.0% | 235 |
| Living nature | biology, species, ecology | 88,228 | 4.8% | 2.6% | 190 |
| History | eras, former states, archaeology | 50,307 | 2.7% | 2.5% | 154 |
| Religion and mythology | religions, churches, saints, myths | 49,168 | 2.7% | 2.5% | 97 |
| Culture and daily life | traditions, food, clothing, peoples, awards | 23,945 | 1.3% | 7.0% | 61 |
| Space | astronomy, stars, space flight | 21,430 | 1.2% | 0.3% | 14 |
| Chemistry and matter | substances, elements, materials | 19,864 | 1.1% | 0.8% | 65 |
| Language and writing | languages, scripts, words, names | 15,865 | 0.9% | 10.6% | 182 |
| Mathematics and logic | mathematics, logic, statistics | 14,330 | 0.8% | 9.3% | 272 |
| Medicine and health | diseases, drugs, treatment | 13,948 | 0.8% | 4.8% | 151 |
| Physics | mechanics, particles, energy, units | 9,878 | 0.5% | 3.9% | 111 |
| Philosophy | philosophy, ethics, world views | 3,433 | 0.2% | 2.4% | 236 |
| Mind and behaviour | psychology, cognition, emotions | 2,058 | 0.1% | 0.8% | 49 |

The number of articles is by the sum of three sources over the whole base (step 9). Another 197 area nodes have no large area: nothing points to them and their classes are silent.

Two thirds of the base are Earth, art and sport: villages, films and footballers. Concepts are spread differently: society, technology, art, language, mathematics. The areas differ greatly in size, and that is a property of Wikipedia, not of the list.

### Area nodes

The second level is not invented but taken from the base. An area node is a concept article that other articles point to as their area. Wikidata has statements for that: field of work, studied by, sport, genre.

- **6,491 in all.** 4,531 of them are named as an area three or more times, 4,044 are marked in Wikidata as a discipline, a genre or a sport, 2,084 are both.
- **The most frequent:** History, Painting, Politics, Poetry, Literature, Music, Botany, Philosophy, Mathematics, Medicine, Physics; of the genres — Drama film, Pop music, Comedy film; of the sports — Football, Ice hockey.
- **The nesting is in the data:** for 4,255 area nodes Wikidata names a parent among the other areas ("Thermodynamics" is a part of "Physics").
- **The large area of an area node is taken from those who point to it.** "Mathematics" is the field of mathematicians, so it is mathematics. Its own Wikidata classes do worse: "Literature", "Botany" and "Physics" landed in philosophy. The correction changed the large area of 1,749 area nodes. The opposite error exists too: paintings point to "Buddhism" as a genre, and it moves to art. So in the draft (step 10) the surer of the two sources wins.
- **The list grows on its own.** When the AI writes a card and names an area that is not in the list, it is added — the same reconciliation as for links (§27).

How many articles reach an area node without the AI:

| Kind of knowledge | Through a Wikidata statement | A link in the first paragraph | Any link | In any way |
|---|---|---|---|---|
| work | 65% | 52% | 86% | 91% |
| event | 61% | 28% | 37% | 75% |
| concept | 12% | 50% | 70% | 72% |
| person | 41% | 45% | 65% | 71% |
| organization | 23% | 35% | 58% | 66% |
| artifact | 3% | 20% | 38% | 40% |
| place | 1% | 5% | 27% | 27% |
| natural object | 0% | 9% | 25% | 25% |
| the whole base | 25% | 29% | 50% | 55% |

Villages and animal species mostly have no area node. The large area is enough for them; the role of an "area" is played by the region and the taxon — these are the axes of place and of kinship, not of theme.

### How a knowledge gets its areas

**The large area** is a sum of the votes of four sources. The votes of each source are brought to a sum of 1, then added. The area with the largest sum wins; a second area is given when its sum is at least half of the first.

| Source | What votes | What is needed beforehand |
|---|---|---|
| Wikidata | the class of the article, the occupations of a person, the sport, the field statements | the AI labels 2,127 classes and 600 occupations once |
| categories | for every category of the article, the shares of the areas among its other articles | nothing: the areas of the neighbours come from Wikidata |
| links | the areas of the articles the article links to; the first paragraph counts three times | nothing |
| vectors | the areas of the 30 articles nearest in meaning | the vectors of the first paragraphs (probe 011) |

The vectors can be left out: the sum of the other three gives the same.

**Area nodes** are those the knowledge is tied to: by a Wikidata statement, a link in the first paragraph, a link in the body, a link back; the closer in meaning, the higher. Three or four are taken. The examples below were computed this way. In the draft the rule is simpler and uses no vectors — step 10.

### What comes out

| Knowledge | Large areas | Area nodes |
|---|---|---|
| Entropy | Physics 0.75; Mathematics 0.15 | Thermodynamics; Energy; Statistical physics; Probability |
| Quantum mechanics | Physics 0.60; Mathematics 0.15 | Quantum physics; Quantum field theory; Quantum chemistry; Quantum information science |
| Black hole | Space 0.45; Physics 0.33 | Astrophysics; Gravity; General relativity; Theoretical physics |
| Photosynthesis | Living nature 0.61; Chemistry 0.17 | Metabolism; Plant physiology; Energy; Solar energy |
| DNA | Living nature 0.36; Chemistry 0.33 | Genetics; Algorithm; Genetic engineering; Molecular biology |
| Influenza | Medicine 0.66; Living nature 0.19 | Vaccination; Infectious diseases; Infection; Vaccine |
| Democracy | Society 0.79; Philosophy 0.08 | Political system; Power; State; Elections |
| Inflation | Society 0.77 | Macroeconomics; Monetarism; Fiscal policy; Poverty |
| Consciousness | Philosophy 0.30; Mind 0.29 | Psychology; Philosophy of mind; Artificial intelligence; Cognitive science |
| Jazz | Art 0.83 | Bebop; Swing; Popular music; Art music |
| Napoleon I | Society 0.30; Military 0.24 | Military commander; Tactics; Early modern period; History of the Russian Empire |
| Albert Einstein | Physics 0.32; Art 0.16 | Theoretical physics; General relativity; Theory of relativity |
| Battle of Kulikovo | Military 0.56; History 0.17 | History of Russia; Old Russian literature; History of Kazakhstan; Military art |
| Roman Empire | History 0.64; Society 0.12 | Roman law; Middle Ages; History of Christianity; Romance languages |
| War and Peace | Art 0.76; Military 0.16 | Epic; Novel; Fiction; War |
| Lake Baikal | Earth 0.78; Living nature 0.07 | Paleoclimatology; Ecosystem; Limnology; Venus figurines |
| Borscht | Culture and daily life 0.83 | Jews; Russians; Cooking; Ukrainian language |
| Behaviorism | Philosophy 0.32; Technology 0.17 | Organizational behavior; Methodology; Philosophy; Perception |

The last two rows are where the system is wrong. "Behaviorism" should be in mind: that area is the smallest, and the neighbours pull it away. "Borscht" has peoples and a language among its areas: the list of area nodes holds things it should not. Einstein's second area is noise. On 35 well-known knowledge items about five area nodes of six look sensible; this is a judgement by eye, not a measurement.

## The measurement

**The reference.** 570 articles: 60 of every kind (120 concepts, 30 without a kind), half from the three thousand most visited of their kind, half random. Sonnet helpers read the title and the beginning of the article and named the large area and, when needed, a second one. The instruction is `area_prompt.md`. A second area is named for 134 articles.

**How far the reference can be trusted.** 228 articles were labelled a second time by another helper. The main area matched for 219 (96%); for 226 (99%) the main area of one pass is among the areas of the other.

**The ways.** "Right" means: the main area of the way is one of the areas of the reference.

| Way | An area is given | Right, of all | Main matches main |
|---|---|---|---|
| Wikidata: classes, occupations, sport | 91% | 82% | 78% |
| the same plus field statements | 92% | 83% | 77% |
| categories alone | 98% | 89% | 84% |
| links alone | 100% | 78% | 71% |
| vectors alone | 99% | 90% | 84% |
| Wikidata, and categories where it is silent | 100% | 89% | 82% |
| **the sum of four** | **100%** | **93%** | **86%** |
| the sum of three, without vectors | 100% | 92% | 85% |
| the sum of three, without the classes of the article itself | 100% | 94% | 88% |

A difference of one or two points on 570 articles is noise. The conclusion is one: together is better than alone, and which sum exactly does not matter.

**By kind** (right, of all):

| Kind | Articles | Wikidata | Categories | Links | Vectors | The sum of four |
|---|---|---|---|---|---|---|
| concept | 120 | 72% | 82% | 69% | 78% | 82% |
| person | 60 | 85% | 90% | 78% | 95% | 93% |
| place | 60 | 95% | 93% | 87% | 93% | 97% |
| work | 60 | 95% | 95% | 95% | 100% | 100% |
| organization | 60 | 87% | 90% | 80% | 90% | 93% |
| natural object | 60 | 100% | 98% | 85% | 98% | 100% |
| event | 60 | 88% | 88% | 73% | 88% | 93% |
| artifact | 60 | 88% | 93% | 68% | 92% | 93% |
| without a kind | 30 | 3% | 70% | 77% | 83% | 97% |

Concepts are the hardest: 82% against 93–100% for the rest. Articles without a kind (Wikidata is silent about them) get their area from the neighbours.

**By area** (the sum of four):

| Area of the reference | Articles | Right |
|---|---|---|
| Art | 109 | 98% |
| Society | 70 | 91% |
| Technology | 54 | 91% |
| Sport | 53 | 98% |
| Military | 48 | 90% |
| Living nature | 46 | 100% |
| Earth | 45 | 100% |
| Culture and daily life | 32 | 84% |
| History | 30 | 90% |
| Religion | 20 | 75% |
| Language | 13 | 77% |
| Space, medicine, chemistry | 30 | 100% |
| Physics | 9 | 78% |
| Philosophy, mathematics | 8 | 75% |
| Mind | 3 | 33% |

Neighbouring areas get confused: technology and society (companies), military and society, religion and art. Examples of errors: "Gaslighting" — language instead of mind; "Star of David" — art instead of religion; "Business process" — technology instead of society; "Fiat" — society instead of technology. All 41 are in `out/measure.txt`.

**Categories.** 207 thousand categories have five or more articles with an area. The most frequent area takes 85% of the articles of a category on average; 58% of the categories are 90% pure.

**Closeness of the large areas.** Links between articles of different areas, times the chance level:

| Area | Links inside itself | The nearest |
|---|---|---|
| Space | 39% | Physics 16.5; Philosophy 4.5; Mathematics 3.5 |
| Physics | 29% | Mathematics 7.4; Chemistry 5.7; Space 4.8 |
| Chemistry | 43% | Medicine 10.7; Physics 5.8; Mathematics 3.2 |
| Mathematics | 44% | Physics 4.6; Philosophy 3.9; Mind 3.3 |
| Medicine | 26% | Mind 6.3; Chemistry 5.2; Living nature 3.4 |
| Living nature | 56% | Chemistry 2.7; Medicine 2.4; Philosophy 2.3 |
| Technology | 36% | Physics 3.6; Mathematics 1.8; Chemistry 1.7 |
| Mind | 11% | Philosophy 9.8; Medicine 6.4; Mathematics 3.0 |
| Philosophy | 8% | Mind 13.0; Mathematics 5.7; Physics 4.3 |
| Language | 32% | Philosophy 2.4; Mind 1.7; Mathematics 1.6 |
| Religion | 33% | Philosophy 2.2; Mind 1.9; Culture and daily life 1.4 |
| History | 19% | Religion 1.5; Military 1.5; Society 1.4 |
| Society | 40% | Philosophy 1.4; Mind 1.4; History 1.3 |
| Military | 40% | Culture and daily life 1.8; History 1.6 |
| Culture and daily life | 15% | Language 2.2; Art 1.6; Chemistry 1.5 |
| Art | 56% | Mind 1.5; Language 1.0 |
| Earth | 64% | History 1.2; Culture and daily life 1.0 |
| Sport | 79% | none: everything is below 1 |

Two clusters are visible: the natural sciences (space, physics, chemistry, mathematics, medicine, living nature, technology) and the humanities (history, religion, society, military, language, daily life). Sport is an island. Philosophy, mind and mathematics are close to almost everything and hardly closed on themselves — this is that very "the general at the centre" (§22). The closeness is computed from the data and need not be set by hand.

## What was done

Code: `prototype/tools/probe_areas/`, the output of the calculations is in `out/` next to it. Data: database `atlas_probe`, schema `probe_areas` (1.6 GB); working files are in `data\probe_areas\`. After the author's decision the areas were put into schema `draft` (step 10, 254 MB); schema `atlas` was not changed.

| Step | What | Time |
|---|---|---|
| 1 | `prepare.sql`: the reference sample of 570 articles, the 600 most frequent occupations | 38 s |
| 2 | Labelling: 17 Sonnet helpers — the sample, the occupations, 2,127 classes; two more — a second labelling of 228 articles | 20–40 s each |
| 3 | `fields.sql`: which articles Wikidata names as an area; `load_cats.sql`: the categories from the text of the articles into the database (6.7 million marks) | 33 s |
| 4 | `apply.sql`: the area of every article by Wikidata | 16 s |
| 5 | `nodes.sql`: area nodes, their large area by those who point to them; field statements | 17 s |
| 6 | `votes.sql`: the votes of the four sources for the sample, the closeness of the areas | 24 s |
| 7 | `measure.py`: the comparison of the ways with the reference | seconds |
| 8 | `demo.sql`: 35 well-known knowledge items; `facets.sql`: place and time by kind | seconds |
| 9 | `whole.sql`: the large area of every article of the base, the sum of three sources without vectors | 1.5 min |
| 10 | `to_draft.sql`: the areas go into the draft, after the author's decision (§57) | 35 s |

The result of step 9 is the table `probe_areas.area`: 1,849,103 articles, the main area with its weight and, where there is one, the second. A second area is given for 13% of the articles, for 27% of the concepts.

### Step 10: what is in the draft

| Table | What it holds | Rows |
|---|---|---|
| `draft.large_area` | the list of large areas: code, name in Russian and in English | 18 |
| `draft.area` | the large areas of a knowledge: the main one, its share of the votes, the second | 1,849,103 |
| `draft.area_node` | area nodes: the large area, how many times it is named as an area | 6,491 |
| `draft.area_node_parent` | nesting of the area nodes as Wikidata tells it | 5,730 |
| `draft.area_tie` | a knowledge and its area nodes: weight and rank | 1,305,461 |

The rules of step 10 are the assistant's choice (§41), and the author can cancel them:

- **The large area of an area node: the surer source wins.** Two shares are compared: the share of the main area among those who point to the area node, and the share of the main area among the votes. "Astronomy": 44% of those who point to it are space, the votes are spread (history, 21%) — space is taken. "Buddhism": 38% of those who point to it are art, the votes give religion 44% — religion stays. 795 area nodes were corrected this way.
- **The tie of a knowledge with an area node uses no vectors.** The weight: a Wikidata statement 4, a link in the first paragraph 3, a link in the body 1, a link back 1. A lone link in the body is not a tie: "Moscow" links to "Variety show", but that is not its area.
- **The order:** by weight; for equal weights, where readers go more often, then the narrower area. On 3,000 articles the first four match the order by vectors by 79% (measured before the lone links were left out).
- **Pairs that name each other as parents are left out** (three pairs). Longer cycles were not looked for.

39% of the articles of the base have an area node: 81% of the works, 69% of the events, 57% of the people, 56% of the concepts, 5% of the places. This is less than in the table above: any link was counted there. The large area in the draft matches the reference sample as before: 92%.

The areas of a knowledge are read in 0.03 ms, the knowledge items of one area node in half a millisecond. After a reload of the draft run again: `apply.sql`, `nodes.sql`, `votes.sql`, `whole.sql`, `to_draft.sql`.

| Knowledge | Large area | Second | Area nodes |
|---|---|---|---|
| Entropy | Physics | — | Thermodynamics; Statistical physics; Probability; Energy |
| Black hole | Space | Physics | Astrophysics; Gravity; General relativity; Theoretical physics |
| Buddhism | Religion and mythology | Language and writing | Buddhist studies; Religion; Tibetan Buddhism; Zen |
| Behaviorism | Mind and behaviour | — | Organizational behavior; Methodology; Philosophy; Perception |
| Albert Einstein | Physics | Art and entertainment | Theoretical physics; Theory of relativity; Special relativity; General relativity |
| Napoleon I | Military | Society | Military commander; Tactics (military) |
| The Matrix (film) | Art and entertainment | — | Artificial intelligence; Science fiction film; Action film; Cyberpunk |
| Moscow | Earth | — | Russians; Russian language; Buddhism; World War II |
| Battle of Kulikovo | Military | — | none |

The weak spots show too: the area nodes of "Moscow" are accidental (peoples and languages should not be in the list), the second area of Einstein is art, the large area of "Mechanics" is mathematics.

The tables "class — area" and "occupation — area" are `class_area.tsv` and `occupation_area.tsv` next to the code; the labelled sample is `reference_sample.tsv` (number of the knowledge, kind, title, main area, second area). Of the 2,127 classes 226 say nothing about the area ("human", "concept", "organization"), of the 600 occupations 16.

## What the probe does not show

- **Whether the list of 18 areas itself is good.** The assistant made it and nobody checked it. The measurement says the base can be laid out by this list, not that the list is good.
- **The author's view.** The reference is a labelling by Sonnet from the title and the first paragraph.
- **Small areas.** Mind has three articles in the sample, philosophy and mathematics four each. There are no numbers about them.
- **The second area.** Both areas are guessed for 53% of the articles that have two. The rule "the second if at least half of the first" was taken without fitting.
- **Area nodes in numbers.** Their quality was judged by eye on 35 well-known knowledge items. Peoples and languages ("Russians", "Latin") got into the list, and they should not be areas.
- **The nesting of area nodes.** How many errors and cycles it has was not looked at: only that 4,255 have a parent was counted.
- **An exact search over vectors.** The neighbours in meaning were taken through the index with a margin (`ef_search = 200`), not by a full scan.
- **How the areas look in the sky.** The probe is about data. After the probe (§59) the service of probe 017 began to read the areas from the draft, and the sky shows them at a star, in the card, at a constellation and at a way out of the fog (`concept/design-01-game-design.en.md`, §13); the author has not said whether it looks good.

## What follows

**The author approved items 1–3 on 8 December 2026 ("I approve", discussion 2, §57).** The list of 18 large areas remains a hypothesis. Item 4 is a technical rule; under the reading of §41 the assistant chooses it, and the author can cancel it.

1. **Three axes: theme, place, time.** Only the theme is called an area of knowledge. Place and time are kept with the knowledge separately and come from Wikidata.
2. **The theme has two levels:** large areas (18 now, the list is a hypothesis) and area nodes without a limit on their number. An area node is an ordinary knowledge of the atlas; it has a large area and may have a parent area.
3. **A knowledge has one or two large areas and several area nodes, with weights.** They are assigned when the draft is loaded, and the author is asked nothing. When the AI writes a card it may name the areas itself; a disagreement with the base is settled by the reconciliation.
4. **The large area is the sum of the votes of Wikidata, the categories and the links.** The vectors are not needed.

The areas are in the draft next to the kind of a knowledge (step 10). The service of probe 017 reads them and the sky shows them (§59). Place and time are not in the draft yet.

Hypotheses for later:

- The closeness of the large areas sets their position on the sphere; philosophy, mathematics and mind are at the centre.
- The list of area nodes is cleaned by a rule: only what Wikidata marks as a discipline, a genre or a sport, or what is named as an area many times.
- For places and natural objects the role of an area node is played by the region and the taxon.
- The small large areas (mind, philosophy) should either be merged with their neighbours or be labelled by the AI directly: they hold a few thousand concepts.
- The second area is better taken from the AI when it writes the card than from the votes.
