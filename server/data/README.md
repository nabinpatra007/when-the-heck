# The event bank

The web catalog has 965 verified cards, spanning the medieval era through the 2020s across 17 categories. Of these, 451 carry the India region. Region identifies the historical setting or the location tied to the cited record. A film premiere, a patent grant, a company's founding and a later award for the same work can have different dates. Each card names the milestone being ranked.

## Add a card

1. Open the private JSON file configured by `EVENTS_PATH`. Copy an existing entry and give it a fresh stable ID. Do not encode its year in the ID or title.
2. Write a short title, one short reveal fact, the historical year, category, geographic region, difficulty (`easy`, `medium` or `hard`) and an event-specific source link. Use `verificationStatus: "pending"` until you check the entry. The server deals only verified cards.
3. Open the cited record and check the event wording, year and fact. For a catalogue or table, locate the named record. Distinguish an original launch from a rerelease, a first screening from a wide release, and an award's nominal year from the actual ceremony. Prefer a different event if sources conflict.
4. Use whole years. Positive values represent CE and negative values represent BCE, excluding zero. The current bank uses CE exclusively. Include an optional ISO date only when a source establishes the exact day.
5. Mark a checked card `verified`. Run `npm run validate`, then `npm test`. Validate the private file and replace it on the volume. No client data file needs updating.

The validator checks required fields, IDs, titles, URLs, years, date consistency, difficulty, category, status and the count of verified cards. It checks the structure offline. Historical verification requires reading the cited record.

## Source notes

Original captions were written for this game. Individual records carry their own links. Verification used both institutional chronologies and published structured datasets. For the latter, titles, years and related fields were matched to the same source row. Clickable museum, film and competition records are supplied where available. A link to a table identifies the source through the name and year of the card.

- Indian history, railways and UNESCO inscriptions use India's Press Information Bureau, the Gazette of India, Tata's company archive, ISRO and the Mani Bhavan Gandhi museum.
- Space and invention milestones use NASA, the US National Park Service, the US National Archives and the Smithsonian. Web and personal computing milestones use CERN and the Computer History Museum.
- Paintings use Tate's open catalogue. The selection excludes works with approximate or ranged dates and identifies the work by artist and title. [Tate collection data](https://github.com/tategallery/collection)
- Indian film records are drawn from IMDb title records and WIPO's Indian film chronology. The release dataset was matched using the IMDb title ID. [Film metadata snapshot](https://github.com/devensinghbhagtani/Bollywood-Movie-Dataset)
- Nobel prizes, Pixar releases, Olympic events, programming languages, meteorite falls and Eurovision finals use published TidyTuesday snapshots. The records include named winners, observed falls or releases. For Eurovision, only grand-final first-place entries were retained. [TidyTuesday data archives](https://github.com/rfordatascience/tidytuesday/tree/main/data)
- Food, toy and brand milestones use McDonald’s, LEGO and Tata corporate timelines. Exploratory voyages use The Exploration Museum.

For any correction, update the title, fact or date and retain the original ID. Set the card to pending while resolving a disputed year.

Player-facing topics group these editorial categories in `server/src/topics.ts`. Additional dated records cover Olympic hockey results, IPL titles, National Games hosts, state and union territory formation, national parks, first ascents, UNESCO inscriptions, UN admissions, and ISRO missions. Keep at least twenty distinct verified years per region and topic so any five-round draw remains possible.

### Pool inventory before and after expansion

| Pack | Topic | Before (cards / years) | After (cards / years) |
|---|---|---:|---:|
| India | Random | 196 / 92 | 383 / 151 |
| World | Random | 317 / 151 | 460 / 179 |
| India | Sports | 36 / 25 | 80 / 68 |
| World | Sports | 39 / 31 | 80 / 71 |
| India | History | 45 / 31 | 80 / 66 |
| World | History | 28 / 28 | 80 / 80 |
| India | Geography | 27 / 25 | 80 / 78 |
| World | Geography | 34 / 27 | 80 / 65 |
| India | Science | 25 / 24 | 80 / 79 |
| World | Science | 83 / 60 | 87 / 62 |


### Production pool inventory

| Topic | India cards / years | World cards / years |
|---|---:|---:|
| random | 451 / 152 | 514 / 182 |
| sports | 120 / 79 | 136 / 101 |
| history | 80 / 66 | 80 / 80 |
| geography | 80 / 78 | 80 / 65 |
| science | 80 / 79 | 87 / 62 |
| cinema | 81 / 61 | 111 / 86 |
| cricket | 89 / 76 | 97 / 90 |

Keep reveal facts to 20 words or fewer. Prefer a connection, a consequence or a comparison that the cited record supports.
Rate familiarity from 1 (specialist) through 3 (widely recognisable). Rounds one through three favor higher ratings.
Use a canonical country in scripts/countries.json. Use the country of the named institution for catalogues and the launch site or departure country for cross-border journeys. For a peak on a border, use the country of the cited approach.
