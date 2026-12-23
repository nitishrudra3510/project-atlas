# Audit of the original 100 companies

Each record was checked on 2026-12-18 against freshly retrieved pages, its Wikidata item and GLEIF record where they exist, and its stored sources. Eleven websites could not be read by the script that day (EPAM Systems, SEEK, ManpowerGroup, Revolut, Udemy, Novartis, Etsy, C.H. Robinson, Cushman & Wakefield, Netflix, Hilton); for them the pages inspected on 2026-12-17 were used.

| Classification | Companies |
| --- | ---: |
| genuine, incomplete | 92 |
| genuine, sources conflict | 4 |
| incorrect (corrected) | 2 |
| identity not independently established | 1 |
| entity mismatch (corrected) | 1 |

No duplicate and no fake company was found, and no record was deleted. All 100 IDs and all original research statuses (33 verified, 67 partially verified) are unchanged.

## How each check was made

| Checks | Method |
| --- | --- |
| Existence, public name, website ownership | Official page names the company, and an independent record ties the website or legal entity to it |
| Legal name | Compared with the active GLEIF record |
| Description, industry, subcategory, products or services | Read one by one against the site's own description and Wikidata; no mismatch found |
| Headquarters, founded year, company size | Compared with Wikidata and GLEIF; differences decided below |
| Operating locations | Stored source pages requested again; the wording of each address was not compared again |
| Business type | Read together with the description |
| LinkedIn | Compared with the link on the official site today; LinkedIn itself was not opened |
| Logo, contact page, sources | Every stored address requested again |
| Field evidence | Each value must point to a source of its own company (validator and import checks) |

Stored addresses requested: 492. Results: 200 = 471, 403 = 14, robots_disallowed = 7. A 403 or a robots.txt refusal means the site blocks automated readers; it was not bypassed and not counted against the company. The 404 addresses in the data quality report are pages that were tried during research and never used as evidence, except four Freshfields pages that failed in that check and answered normally in this one.

## What was changed

Previous values are kept here and in `research/expansion/existing_company_corrections.csv`.

| Company | Field | Before | After | Reason | Source |
| --- | --- | --- | --- | --- | --- |
| dhl-group | legal_name | Deutsche Post AG | DHL AG | Entity correction: the group parent (HRB 6792 Bonn) is now registered as DHL AG, previous legal name Deutsche Post AG. The LEI used before belongs to a separate Deutsche Post AG (HRB 30085) registered in August 2025 | https://api.gleif.org/api/v1/lei-records/8ER8GIG7CSMVD8VUFE78 |
| spotify | founded_year | 2008 | 2006 | The cited newsroom page says Spotify launched in 2008, which is not its founding year; Wikidata records 2006 | https://www.wikidata.org/wiki/Q689141 |
| booking-holdings | official_linkedin_url | https://www.linkedin.com/company/the-priceline-group | https://www.linkedin.com/company/bookingholdings | The official website now links the company's current LinkedIn address; the old one carries its former name | https://www.bookingholdings.com/ |

### Conflicts recorded without changing the value

| Company | Conflict |
| --- | --- |
| stripe | Founded year: Y Combinator states 2009, Wikidata states 2010; 2009 kept |
| mercado-libre | Headquarters: recorded in Montevideo from its own evidence, Wikidata names Buenos Aires (Saavedra); recorded value kept |
| vestas | Founded year: the company dates its history from 1898, Wikidata gives 1945; the company's own statement is kept |
| airbnb | Founded year: official newsroom value 2007 (Part 1) retained; the Y Combinator directory states 2008 ('Founded in August of 2008'). |

### Blank fields completed (59)

| Company | Field | Value | Source |
| --- | --- | --- | --- |
| y-combinator | founded_year | 2005 | https://www.wikidata.org/wiki/Q2616400 |
| founder-institute | public_contact_url | https://fi.co/support | https://fi.co/support |
| epam-systems | legal_name | EPAM SYSTEMS, INC. | https://api.gleif.org/api/v1/lei-records/549300XCR4R530HJP604 |
| epam-systems | founded_year | 1993 | https://www.wikidata.org/wiki/Q1275613 |
| salesforce | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q941127 |
| hubspot | legal_name | HUBSPOT, INC. | https://api.gleif.org/api/v1/lei-records/529900BLNVEW0MVKJB37 |
| atlassian | founded_year | 2002 | https://www.atlassian.com/ |
| wpp | founded_year | 1971 | https://www.wikidata.org/wiki/Q1318049 |
| wpp | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q1318049 |
| ogilvy | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q1937850 |
| havas | founded_year | 1835 | https://www.havas.com/who-we-are/our-mission/ |
| figma | founded_year | 2012 | https://www.wikidata.org/wiki/Q138548226 |
| canva | founded_year | 2013 | https://www.wikidata.org/wiki/Q23498528 |
| manpowergroup | legal_name | MANPOWERGROUP INC. | https://api.gleif.org/api/v1/lei-records/ERO1WSFOSR0JJ6CRQ987 |
| manpowergroup | founded_year | 1948 | https://www.wikidata.org/wiki/Q1472539 |
| boston-consulting-group | founded_year | 1963 | https://www.bcg.com/about/overview |
| boston-consulting-group | official_linkedin_url | https://www.linkedin.com/company/boston-consulting-group | https://www.bcg.com/ |
| boston-consulting-group | official_logo_url | https://web-assets.bcg.com/b7/a0/539fb16e45f4bcd0c8caeafb1802/bcg-logo.png | https://www.bcg.com/ |
| bain-company | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q764850 |
| ey | founded_year | 1989 | https://www.wikidata.org/wiki/Q489097 |
| toyota | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q53268 |
| tata-motors | official_linkedin_url | https://www.linkedin.com/company/tata-motors | https://www.tatamotors.com/ |
| tata-motors | public_contact_url | https://www.tatamotors.com/contact-us/ | https://www.tatamotors.com/contact-us/ |
| coursera | founded_year | 2012 | https://www.wikidata.org/wiki/Q499962 |
| udemy | founded_year | 2010 | https://www.wikidata.org/wiki/Q7877165 |
| pearson | founded_year | 1844 | https://www.wikidata.org/wiki/Q1916402 |
| novartis | founded_year | 1996 | https://www.wikidata.org/wiki/Q507154 |
| philips | founded_year | 1891 | https://www.wikidata.org/wiki/Q170416 |
| philips | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q170416 |
| etsy | founded_year | 2005 | https://www.wikidata.org/wiki/Q1353939 |
| amazon | legal_name | AMAZON.COM, INC. | https://api.gleif.org/api/v1/lei-records/ZXTILKJKG63JELOEG630 |
| amazon | founded_year | 1994 | https://www.wikidata.org/wiki/Q3884 |
| zalando | legal_name | Zalando SE | https://api.gleif.org/api/v1/lei-records/529900YRFFGH5AXU4S86 |
| zalando | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q136570 |
| mercado-libre | founded_year | 1997 | https://www.wikidata.org/wiki/Q950419 |
| dhl-group | official_linkedin_url | https://www.linkedin.com/company/dhl | https://group.dhl.com/en.html |
| dhl-group | official_logo_url | https://group.dhl.com/content/dam/deutschepostdhl/en/logos/DHL_Group_logo_rgb_BG.svg | https://group.dhl.com/en.html |
| dhl-group | public_contact_url | https://group.dhl.com/en/contact.html | https://group.dhl.com/en/contact.html |
| dp-world | founded_year | 2005 | https://www.wikidata.org/wiki/Q1154956 |
| postnord | legal_name | PostNord AB | https://api.gleif.org/api/v1/lei-records/549300W4IYQJIBX9XR63 |
| postnord | founded_year | 2009 | https://www.wikidata.org/wiki/Q3181430 |
| postnord | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q3181430 |
| ch-robinson | founded_year | 1905 | https://www.wikidata.org/wiki/Q931200 |
| zillow | official_linkedin_url | https://www.linkedin.com/company/zillow | https://www.zillow.com/news/about/ |
| zillow | public_contact_url | https://www.zillow.com/c/info/contact-us/ | https://www.zillow.com/c/info/contact-us/ |
| walt-disney-company | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q7414 |
| bbc | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q9531 |
| new-york-times-company | legal_name | New York Times Co. | https://api.gleif.org/api/v1/lei-records/529900J1WEMMIW7BOH57 |
| booking-holdings | founded_year | 1997 | https://www.wikidata.org/wiki/Q18674747 |
| hilton | founded_year | 1919 | https://www.wikidata.org/wiki/Q1057464 |
| anthropic | founded_year | 2021 | https://www.wikidata.org/wiki/Q116758847 |
| anthropic | employee_range | 5,001-10,000 | https://www.wikidata.org/wiki/Q116758847 |
| openai | founded_year | 2015 | https://www.wikidata.org/wiki/Q21708200 |
| openai | employee_range | 1,001-5,000 | https://www.wikidata.org/wiki/Q21708200 |
| google-deepmind | founded_year | 2010 | https://www.wikidata.org/wiki/Q15733006 |
| vodafone | founded_year | 1984 | https://www.wikidata.org/wiki/Q122141 |
| vodafone | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q122141 |
| enel | employee_range | 10,001+ | https://www.wikidata.org/wiki/Q651222 |
| ikea | founded_year | 1943 | https://www.wikidata.org/wiki/Q54078 |

### Suggestions that were refused

| Company | Reason |
| --- | --- |
| netflix | Wikidata gives 2007 (start of streaming) as inception; not used as the founding year |
| tata-motors | Wikidata gives 2024 (a demerged entity) as inception; not used. The logo found belongs to another Tata Motors company; not used |
| stripe | The LEI named by Wikidata is Stripe, LLC, not clearly the parent; legal name left empty. Official dual headquarters stay as recorded |
| cushman-wakefield | The LEI named by Wikidata is a US subsidiary; legal name and headquarters left empty |
| ntt-data | The LEI named by Wikidata is NTT DATA Americas, Inc.; not used |
| atlassian | The LEI named by Wikidata is Atlassian Corporation PLC, the former UK parent; not used |
| razorpay | The company was converted to a public limited company; the legal name is left for a registry check |
| kpmg | Federated network: the earlier decision not to name a group headquarters stands |
| y-combinator | Wikidata gives Mountain View; the company's own pages name no headquarters, so it stays empty |
| 500-global | Wikidata gives Mountain View without support from the company's pages; left empty |
| pentagram | Partner-owned studio without a stated headquarters; left empty |
| ogilvy | The contact page names no headquarters; Wikidata alone was not used to overrule the earlier decision |
| duolingo | Headquarters left empty: only Wikidata and Wellfound name Pittsburgh |
| openai | Headquarters left empty: the earlier registered-office finding stands |
| walt-disney-company | The earlier decision to record Burbank as a corporate office stands |
| mistral-ai | Wikidata gives 1,000 employees, exactly on a category boundary; left empty |
| hubspot | '9,000+ employees' is too close to the category limit; employee range stays empty |

## Result per company

"Sources" counts the stored addresses that answered normally today.

| Company | Classification | Wikidata | Registry name | Sources | Changes | Still missing |
| --- | --- | --- | --- | --- | --- | --- |
| Y Combinator | genuine, incomplete | yes | no | 4/4 | founded year: completed | Legal name, Headquarters, Company size, Logo, Business phone |
| Antler | genuine, incomplete | yes | no | 3/3 | none | Legal name, Founded year, Company size, Contact page, Business e-mail, Business phone |
| 500 Global | genuine, incomplete | yes | no | 4/4 | none | Legal name, Headquarters, Company size, Business phone |
| Founder Institute | genuine, incomplete | yes | no | 3/3 | public contact url: completed | Legal name, Headquarters, Company size, Business e-mail, Business phone |
| Plug and Play | genuine, incomplete | yes | no | 5/5 | none | Legal name, Company size, Business e-mail, Business phone |
| Accenture | genuine, incomplete | yes | yes | 5/5 | none | Founded year, Business e-mail |
| Thoughtworks | genuine, incomplete | yes | yes | 5/5 | none | Company size, Business e-mail, Business phone |
| Cognizant | genuine, incomplete | yes | yes | 5/5 | none | Business phone |
| EPAM Systems | genuine, incomplete | yes | yes | 0/2 | legal name: completed; founded year: completed | Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| NTT DATA | genuine, incomplete | yes | no | 3/3 | none | Legal name, Business e-mail, Business phone |
| Freshworks | genuine, incomplete | yes | yes | 4/4 | none | Company size |
| Salesforce | genuine, incomplete | yes | yes | 5/5 | employee range: completed | LinkedIn page, Business e-mail |
| HubSpot | genuine, incomplete | yes | yes | 3/3 | legal name: completed | Company size, Business e-mail |
| Atlassian | genuine, incomplete | yes | no | 3/3 | founded year: completed | Legal name, Business e-mail, Business phone |
| Xero | genuine, incomplete | yes | yes | 5/5 | none | Company size, Logo, Business e-mail, Business phone |
| WPP | genuine, incomplete | yes | yes | 5/5 | founded year: completed; employee range: completed | Logo |
| Ogilvy | genuine, incomplete | yes | no | 3/3 | employee range: completed | Legal name, Headquarters, Logo, Business e-mail, Business phone |
| Dentsu | genuine, incomplete | yes | no | 4/4 | none | Legal name, Company size, LinkedIn page, Business e-mail, Business phone |
| Havas | genuine, incomplete | yes | yes | 4/4 | founded year: completed | Company size, Business phone |
| Omnicom | genuine, incomplete | yes | yes | 3/3 | none | Founded year, Company size, Contact page, Business e-mail, Business phone |
| Figma | genuine, incomplete | yes | yes | 4/4 | founded year: completed | Company size, Business phone |
| IDEO | genuine, incomplete | yes | yes | 4/4 | none | Company size, Business e-mail, Business phone |
| Canva | genuine, incomplete | yes | yes | 4/5 | founded year: completed | Company size, LinkedIn page, Business e-mail, Business phone |
| Pentagram | genuine, incomplete | yes | no | 4/4 | none | Legal name, Headquarters, Founded year, Company size, Logo |
| Instrument | identity not independently established | no | no | 4/4 | none | Legal name, Headquarters, Founded year, Logo, Business e-mail |
| Deel | genuine, incomplete | no | yes | 4/4 | none | Contact page, Business e-mail, Business phone |
| SEEK | genuine, incomplete | yes | yes | 3/3 | none | Logo, LinkedIn page |
| Randstad | genuine, incomplete | yes | yes | 5/5 | none | Logo, Business e-mail |
| ManpowerGroup | genuine, incomplete | yes | yes | 0/2 | legal name: completed; founded year: completed | Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Robert Half | genuine, incomplete | yes | yes | 8/8 | none | Company size, Logo, Business e-mail |
| Stripe | genuine, sources conflict | yes | no | 10/10 | (conflict note): conflict recorded | Legal name, Business e-mail, Business phone |
| Wise | genuine, incomplete | yes | yes | 4/4 | none | Company size, Business e-mail, Business phone |
| Razorpay | genuine, incomplete | yes | no | 5/5 | none | Legal name, Business e-mail, Business phone |
| Nu | genuine, incomplete | yes | yes | 5/6 | none | Founded year, Contact page, Business e-mail, Business phone |
| Revolut | genuine, incomplete | yes | yes | 2/3 | none | Founded year, Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Boston Consulting Group | genuine, incomplete | yes | yes | 3/3 | founded year: completed; official linkedin url: completed; official logo url: completed | Contact page, Business e-mail, Business phone |
| Bain & Company | genuine, incomplete | yes | no | 6/6 | employee range: completed | Legal name, Business e-mail |
| Deloitte | genuine, incomplete | yes | no | 5/5 | none | Legal name, Headquarters, Business e-mail, Business phone |
| EY | genuine, incomplete | yes | no | 4/4 | founded year: completed | Legal name, Contact page, Business phone |
| KPMG | genuine, incomplete | yes | no | 5/5 | none | Legal name, Headquarters, Business e-mail, Business phone |
| Linklaters | genuine, incomplete | yes | yes | 7/7 | none | Founded year, Business e-mail, Business phone |
| Clifford Chance | genuine, incomplete | yes | yes | 5/5 | none | Company size, Business e-mail, Business phone |
| Latham & Watkins | genuine, incomplete | yes | yes | 3/3 | none | Founded year, Company size, Contact page, Business phone |
| Freshfields | genuine, incomplete | yes | yes | 5/5 | none | Business e-mail |
| A&O Shearman | genuine, incomplete | yes | yes | 5/5 | none | Founded year, Company size, Business e-mail, Business phone |
| Siemens | genuine, incomplete | yes | yes | 4/4 | none | Logo, LinkedIn page, Business e-mail, Business phone |
| Toyota | genuine, incomplete | yes | yes | 3/3 | employee range: completed | Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Bosch | genuine, incomplete | yes | yes | 6/6 | none | Business e-mail, Business phone |
| Schneider Electric | genuine, incomplete | yes | yes | 3/3 | none | Founded year, Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Tata Motors | genuine, incomplete | yes | yes | 3/3 | official linkedin url: completed; public contact url: completed | Founded year, Company size, Logo, Business e-mail, Business phone |
| Duolingo | genuine, incomplete | yes | no | 3/3 | none | Legal name, Headquarters, Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Coursera | genuine, incomplete | yes | yes | 5/5 | founded year: completed | Company size, Business phone |
| edX | genuine, incomplete | yes | yes | 4/4 | none | Company size, Business e-mail, Business phone |
| Udemy | genuine, incomplete | yes | no | 0/2 | founded year: completed | Legal name, Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| Pearson | genuine, incomplete | yes | yes | 4/4 | founded year: completed | Company size, Business e-mail, Business phone |
| Teladoc Health | genuine, incomplete | yes | yes | 4/4 | none | Founded year, Company size, Business e-mail |
| Roche | genuine, incomplete | yes | yes | 4/4 | none | Business e-mail |
| Novartis | genuine, incomplete | yes | yes | 1/5 | founded year: completed | Business e-mail |
| Philips | genuine, incomplete | yes | yes | 4/4 | founded year: completed; employee range: completed | Contact page, Business e-mail, Business phone |
| UnitedHealth Group | genuine, incomplete | yes | yes | 4/4 | none | Founded year, Business e-mail |
| Etsy | genuine, incomplete | yes | yes | 3/3 | founded year: completed | Company size, LinkedIn page, Contact page, Business e-mail, Business phone |
| Amazon | genuine, incomplete | yes | yes | 3/3 | legal name: completed; founded year: completed | Logo, Contact page, Business e-mail, Business phone |
| Walmart | genuine, incomplete | yes | yes | 6/6 | none | Founded year |
| Zalando | genuine, incomplete | yes | yes | 3/3 | legal name: completed; employee range: completed | Logo, Business e-mail, Business phone |
| Mercado Libre | genuine, sources conflict | yes | yes | 3/3 | founded year: completed; (conflict note): conflict recorded | Contact page, Business e-mail, Business phone |
| DHL Group | entity mismatch (corrected) | yes | yes | 2/2 | legal name: corrected; official linkedin url: completed; official logo url: completed; public contact url: completed | Business type, Founded year, Business e-mail, Business phone |
| DP World | genuine, incomplete | yes | yes | 5/5 | founded year: completed | Business e-mail, Business phone |
| PostNord | genuine, incomplete | yes | yes | 2/2 | legal name: completed; founded year: completed; employee range: completed | LinkedIn page |
| GXO Logistics | genuine, incomplete | yes | yes | 5/5 | none | Founded year, Business e-mail, Business phone |
| C.H. Robinson | genuine, incomplete | yes | yes | 1/2 | founded year: completed | Company size, Logo, LinkedIn page, Contact page, Business e-mail, Business phone |
| CBRE | genuine, incomplete | yes | yes | 7/7 | none | Logo, Business e-mail, Business phone |
| JLL | genuine, incomplete | yes | yes | 5/5 | none | Logo, Contact page, Business e-mail, Business phone |
| Zillow | genuine, incomplete | yes | yes | 2/2 | official linkedin url: completed; public contact url: completed | Company size, Logo, Business e-mail, Business phone |
| DLF | genuine, incomplete | yes | yes | 3/3 | none | Company size, LinkedIn page, Contact page, Business e-mail, Business phone |
| Cushman & Wakefield | genuine, incomplete | yes | no | 6/7 | none | Legal name, Headquarters, Business e-mail, Business phone |
| Netflix | genuine, incomplete | yes | yes | 3/4 | none | Founded year, Company size, LinkedIn page, Business e-mail, Business phone |
| Spotify | incorrect (corrected) | yes | yes | 3/3 | founded year: corrected | Company size, LinkedIn page, Business phone |
| The Walt Disney Company | genuine, incomplete | yes | yes | 5/5 | employee range: completed | Headquarters, Founded year, Business phone |
| BBC | genuine, incomplete | yes | yes | 3/3 | employee range: completed | Founded year, Logo, LinkedIn page, Business e-mail, Business phone |
| The New York Times Company | genuine, incomplete | yes | yes | 4/4 | legal name: completed | Headquarters, LinkedIn page, Business e-mail, Business phone |
| Airbnb | genuine, sources conflict | yes | yes | 4/4 | none | Business phone |
| Booking Holdings | incorrect (corrected) | yes | yes | 5/5 | founded year: completed; official linkedin url: corrected | Contact page, Business e-mail, Business phone |
| TUI Group | genuine, incomplete | yes | yes | 5/5 | none | Business e-mail, Business phone |
| Accor | genuine, incomplete | yes | yes | 6/6 | none | Company size, Business e-mail, Business phone |
| Hilton | genuine, incomplete | yes | yes | 3/3 | founded year: completed | Company size, Business e-mail |
| AECOM | genuine, incomplete | yes | yes | 4/4 | none | Company size, Business phone |
| Arup | genuine, incomplete | yes | yes | 5/5 | none | Company size, Business e-mail, Business phone |
| Gensler | genuine, incomplete | yes | yes | 5/5 | none | Business e-mail, Business phone |
| Sweco | genuine, incomplete | yes | yes | 5/5 | none | Business e-mail |
| HDR | genuine, incomplete | yes | no | 4/4 | none | Legal name, Business e-mail |
| Anthropic | genuine, incomplete | yes | yes | 5/5 | founded year: completed; employee range: completed | Contact page, Business e-mail, Business phone |
| OpenAI | genuine, incomplete | yes | no | 6/6 | founded year: completed; employee range: completed | Legal name, Headquarters, Logo, Business e-mail, Business phone |
| Cohere | genuine, incomplete | yes | no | 6/6 | none | Legal name, Company size, Business phone |
| Google DeepMind | genuine, incomplete | yes | no | 2/2 | founded year: completed | Legal name, Business type, Headquarters, Company size, Contact page, Business e-mail, Business phone |
| Mistral AI | genuine, incomplete | yes | yes | 3/4 | none | Company size, Business phone |
| Vodafone | genuine, incomplete | yes | yes | 4/4 | founded year: completed; employee range: completed | Business e-mail, Business phone |
| Vestas | genuine, sources conflict | yes | yes | 4/4 | (conflict note): conflict recorded | Logo, Contact page, Business e-mail, Business phone |
| Enel | genuine, incomplete | yes | yes | 5/5 | employee range: completed | Contact page, Business e-mail, Business phone |
| IKEA | genuine, incomplete | yes | no | 3/3 | founded year: completed | Legal name, Headquarters, Company size, Contact page, Business e-mail, Business phone |
| Brookfield | genuine, incomplete | yes | yes | 5/5 | none | Company size, Logo, Business e-mail |
