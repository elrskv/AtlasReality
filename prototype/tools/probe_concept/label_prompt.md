# Labelling Wikidata classes with the kind of a knowledge (probe 016)

You get a TSV file. Every line is one Wikidata class:

```
class id <TAB> Russian label (may be empty) <TAB> weight <TAB> parent classes <TAB> examples
```

- "parent classes" are what the class is a subclass of.
- "examples" are titles of Russian Wikipedia articles that are an instance of the class (or, rarely, its subclass).

For every class answer one question: **an article that is an instance of this class — what kind of thing is it about?**
Look at the examples first: they show what the articles really are. The label of the class comes second.

## The kinds

| Kind | An article about |
|---|---|
| `person` | one human being |
| `place` | one place on a map: a settlement, a region, a country, a river, a mountain, a street, a building, a station, a park, an archaeological site |
| `organization` | one organization or group: a company, a party, a university, a sports club or team, a military unit, a music band, a government body, a record label, a TV channel, a dynasty or a noble family |
| `work` | one creative or intellectual work: a book, a film, a series or its episode, a song, an album, a painting, a video game, a computer program, a website, a newspaper, a law or a treaty as a document, a scientific article |
| `event` | one event with a date: a battle, a war, an election, a tournament or its season, an accident, a festival of a given year, a space mission, a storm of a given year; also a recurring named competition |
| `natural_object` | a thing of nature, one or a kind: a species or another taxon, a breed or a cultivar, a chemical element, substance or compound, a mineral, a gene or a protein, an organ or another anatomical structure, a star, a planet, an asteroid, a galaxy, a constellation, a particle, one famous animal |
| `artifact` | a man-made physical thing, one or a model: a ship, a vehicle or its model, an aircraft, a weapon or its model, a device, a satellite, a tool, a dish or a drink, clothing, a coin or a banknote, a flag or a coat of arms, an award (an order, a medal, a prize), a brand of goods |
| `concept` | something general or abstract: a phenomenon, a process, a property, a law of nature, a theory, a hypothesis, a theorem, a mathematical object, a method, a technique, a discipline or a field, a genre, a style, a movement in art or thought, a profession, a position or a rank, a title, a disease or a symptom, a kind of sport, a game as such, a language or a script, an ethnic group or a people, a religion or a belief, a holiday as a custom, a unit of measurement, a type of building, of organization, of event or of anything else |
| `fictional` | a fictional or mythological character, creature, place, object or universe |
| `overview` | an article that surveys a topic instead of naming one thing: "History of France", "Sport in Switzerland", "2007 in science", a list, a chronology, an administrative division of a country as a topic, an aspect of something in a region or a period |
| `service` | a page that is not about anything: a disambiguation page, a category, a template, a Wikimedia project page |
| `too_general` | the class says nothing about the kind: "entity", "object", "class", "type", "group", "system", "structure", "abstract object", "physical object", "concept" as such, and the like — the top of the ontology |

## How to decide

- A class whose instances are themselves kinds of things is judged by those kinds: "car model" → `artifact`, "type of chemical entity" → `natural_object`, "music genre" → `concept`, "type of sport" → `concept`, "profession" → `concept`.
- "Type of X" where X is a place, an organization, an event or a work is `concept`: "type of settlement", "form of government", "type of educational institution", "literary genre".
- One thing versus a kind does not matter for `natural_object` and `artifact`: both a single ship and a class of ships are `artifact`.
- If the examples disagree with the label, trust the examples.
- If the examples are a real mix of kinds and the class is broad, answer `too_general`.
- Do not invent kinds. Use exactly the words from the table.

## The answer

Write a TSV file with one line per input line, in the same order:

```
class id <TAB> kind
```

No header, no other columns, no comments. The number of lines must equal the number of input lines.
