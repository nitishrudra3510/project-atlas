# Duplicate detection report

Every one of the 1,000 companies was compared with every other one by `research/scripts/detect_duplicates.py`.

Compared: public name, name without legal form, legal name, website host, website domain, LinkedIn page, Wikidata item, LEI, registration number with jurisdiction, aliases and previous names, parent company, and near-identical spelling.

**Result: 0 unresolved. No two records describe the same company, and no records were merged.** 29 pairs share something and were each decided by hand. A subsidiary with its own brand, website and business is not a duplicate.

| Company A | Company B | What they share | Decision | Reason |
| --- | --- | --- | --- | --- |
| 99designs | vistaprint | parent company: Vistaprint | keep both | Subsidiary with its own brand, website and service (design marketplace, not printing) |
| about-you | zalando | parent company: Zalando | keep both | Subsidiary with its own shop and website |
| accenture | avanade | parent company: Accenture | keep both | Subsidiary with its own brand, website and Microsoft-only services |
| accor | onefinestay | parent company: Accor | keep both | Subsidiary with its own brand and website (homes, not hotels) |
| adani-green-energy | adani-group | parent company: Adani Group | keep both | Separately listed company of the group |
| aditya-birla-group | hindalco | parent company: Aditya Birla Group | keep both | Separately listed company of the group |
| aerotek | allegis-group | parent company: Allegis Group | keep both | Operating company with its own brand and website |
| alibaba-group | lazada | parent company: Alibaba Group | keep both | Subsidiary with its own marketplace and website |
| allegis-group | teksystems | parent company: Allegis Group | keep both | Operating company with its own brand and website |
| boston-dynamics | hyundai-motor | parent company: Hyundai Motor Company | keep both | Robotics company owned by the car maker; different business |
| depositphotos | vistaprint | parent company: Vistaprint | keep both | Subsidiary with its own brand, website and service (stock images) |
| flipkart | myntra | parent company: Flipkart | keep both | Subsidiary with its own shop and website |
| fremantle | pearson | parent company: Pearson plc | keep both | Pearson is a former parent according to Wikidata; different businesses today |
| freshfields | slaughter-and-may | alias equals a name: magiccirclelawfirm | keep both | Both are nicknamed a "Magic Circle" law firm; different firms |
| graphisoft | nemetschek | parent company: Nemetschek SE | keep both | Software maker owned by the group, with its own brand and website |
| harpercollins | news-corp | parent company: News Corp | keep both | Book publisher owned by the media group |
| hindustan-unilever | unilever | parent company: Unilever | keep both | Separately listed Indian company |
| hochtief | turner-construction | parent company: Hochtief | keep both | US construction company owned by the German group |
| intel | mobileye | parent company: Intel | keep both | Separately listed company |
| intuit | mailchimp | parent company: Intuit | keep both | Product company with its own brand and website |
| ogilvy | wpp | parent company: WPP plc | keep both | Agency owned by the holding company |
| olam | temasek | parent company: Temasek Holdings | keep both | Agricultural company in which the investor holds shares |
| performics | publicis-groupe | parent company: Publicis | keep both | Agency owned by the holding company |
| preply | reply | similar names | keep both | Similar spelling only; a tutoring marketplace and an Italian IT group |
| reliance-industries | reliance-retail | parent company: Reliance Industries Limited | keep both | Retail company of the group |
| siemens | siemens-healthineers | parent company: Siemens | keep both | Separately listed medical technology company |
| singapore-airlines | temasek | parent company: Temasek Holdings | keep both | Listed airline in which the investor holds shares |
| sotc | thomas-cook-india | parent company: Thomas Cook (India) Limited | keep both | Travel company owned by Thomas Cook (India), with its own brand and website |
| st-engineering | temasek | parent company: Temasek Holdings | keep both | Listed engineering group in which the investor holds shares |

## Leads left out before import as the same or an overlapping entity

| Lead | Website | Reason |
| --- | --- | --- |
| Compass Group | compass-group.com | name without legal form 'compass' equals name without legal form of compass |
| PwC | pwc.com | website domain 'pwc.com' equals website domain of strategy-and |
| Square | squareup.com | public name 'square' equals alias of block |

Taj Hotels was also left out, in favour of its owner The Indian Hotels Company; see the rejected-record report.

The import adds a second barrier: the database refuses two companies with the same normalised name and registration country, and the import check fails on a repeated website host, public name or source address.
