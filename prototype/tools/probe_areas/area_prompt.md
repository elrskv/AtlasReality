# Labelling with areas of knowledge (probe 020)

You get a file of rows separated by tabs. For every row name the large area of knowledge it belongs to.

## The areas

| Code | Area | What goes there |
|---|---|---|
| math | Mathematics and logic | mathematics, logic, statistics, theory of computation |
| physics | Physics | mechanics, particles, energy, optics, units of measurement |
| chemistry | Chemistry and matter | substances, elements, compounds, materials, minerals as substances |
| space | Space | astronomy, stars, galaxies, planets, space flight |
| earth | Earth | geography, geology, climate, rivers, mountains, settlements and territories as places |
| life | Living nature | biology, species and other taxa, ecology, anatomy, genetics |
| medicine | Medicine and health | diseases, drugs, treatment, physicians |
| mind | Mind and behaviour | psychology, cognition, emotions, education as learning |
| language | Language and writing | languages, linguistics, scripts, words, names as words |
| tech | Technology | engineering, machines, transport, computing, software, energy, industry, construction as engineering |
| society | Society | politics, state, law, economy, business, media, social groups, education as an institution |
| history | History | past eras, former states, dynasties, archaeology, historical events that are not wars |
| military | Military | wars, battles, armies, weapons, military people and units |
| religion | Religion and mythology | religions, churches, saints, clergy, myths, the occult |
| philosophy | Philosophy | philosophy, ethics, world views |
| art | Art and entertainment | literature, music, cinema, television, theatre, painting, architecture as art, video games, comics |
| sport | Sport | sports, athletes, clubs, competitions, chess and other mind sports |
| everyday | Culture and daily life | traditions, food, clothing, holidays, peoples and their customs, hobbies, awards and honours |

## Rules

- Give one main area. Give a second area only when the thing clearly belongs to two (a physician who was a writer; a temple: religion and art). Do not give a second area just to be safe.
- Judge by what the thing is about, not by where or when it is. A village in France is `earth`. A French physicist is `physics`. A battle of 1812 is `military`, a second area may be `history`.
- People: by what the person is known for. A footballer is `sport`, a politician is `society`, a general is `military`, a ruler of a former state is `history` (second: `society`), a writer or an actor is `art`, a priest or a saint is `religion`, a scientist is the area of the science.
- Places: settlements, districts, rivers, mountains, islands, countries of today are `earth`. A former state is `history`. A building is the area of what it is for: a stadium is `sport`, a church is `religion`, a museum or a theatre is `art`, a railway station or a bridge is `tech`, a university or a parliament is `society`.
- Works (films, books, albums, games, paintings) are `art`. A scientific work is the area of its science.
- Organizations: a sports club is `sport`, a party or a government body is `society`, a company is `society` or, when it is known for what it makes, `tech`; a band is `art`; a military unit is `military`; a university is `society`.
- Living things and their groups are `life`. Stars, galaxies, asteroids are `space`. Chemical substances are `chemistry`. Diseases are `medicine`.
- `any` is allowed only in the files of classes and occupations: write it when the class or the occupation says nothing about the area (class "human", "term", "list"; occupation "researcher", "author"). For an article always choose an area.

## The three kinds of files

- **`ref_N.tsv`** — articles: number, kind of the knowledge, title, the beginning of the article (in Russian).
- **`occ_N.tsv`** — occupations of people: number, name, how many articles, examples of people.
- **`cls_N.tsv`** — classes of Wikidata: number, name, how many articles, parent classes, examples of articles. The area of a class is the area most of its articles belong to.

## The answer

Write a file with one line for every row of the input, in the same order, tab-separated, no header:

```
number<TAB>main area code<TAB>second area code or nothing
```

Use only the codes from the table (and `any` where allowed). Do not skip rows. Do not write anything else into the file.
