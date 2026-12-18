# Project Atlas industry classification

Taxonomy version: 1.0.0. IDs are UUIDv5 values derived from the permanent industry/subcategory slug; preserve slugs and IDs when revising labels.

A company's primary operating activity determines its primary classification. Add secondary classifications only when distinct revenue-generating activities are evidenced. The database join table currently has no primary/secondary flag; see the data dictionary and import guide before loading company classifications.

The first group is a cross-cutting venture-support industry, not a company maturity tag. Startups should be classified by their actual operating sector unless they primarily provide startup-building services. The final group is residual and must not replace an unresolved classification.

## Startups and Emerging Businesses

**Inclusion rule:** Cross-cutting business-building services for newly formed or high-growth ventures. This is not a company age or funding-stage label; classify a startup by its actual operating industry unless it primarily provides startup support.

| Subcategory | Inclusion criteria |
| --- | --- |
| Startup Accelerators and Incubators | Includes organizations that cohort, mentor, fund, or provide structured incubation to early-stage ventures. |
| Venture Studios | Includes organizations that repeatedly originate and build companies using shared teams, capital, and operating infrastructure. |
| Startup Formation Services | Includes services focused on incorporation, company setup, founder administration, and early venture operations. |
| Startup Advisory | Includes specialist advisory firms serving early-stage ventures on launch, fundraising readiness, or operating foundations. |
| Entrepreneurship Programs | Includes independent programs that teach or support venture creation rather than general education. |
| Startup Workspaces and Innovation Hubs | Includes shared workspaces and hubs whose primary service is supporting startup and innovation communities. |
| Startup Operations Platforms | Includes products specifically designed to coordinate early-stage company formation, governance, or founder operations. |

## IT and Software Development

**Inclusion rule:** Software engineering, IT delivery, and managed technology services. Use for organizations whose primary activity is building or operating technology for clients, not for software product vendors.

| Subcategory | Inclusion criteria |
| --- | --- |
| Custom Software Development | Includes client-specific software engineering and application delivery. |
| Enterprise Software Development | Includes bespoke enterprise systems and integrations delivered as contracted engineering work. |
| Web Application Development | Includes client work centered on websites, web applications, and browser-based systems. |
| Mobile Application Development | Includes client work centered on native or cross-platform mobile applications. |
| Cloud Application Development | Includes designing and building client cloud-native applications and migrations. |
| DevOps and Infrastructure Services | Includes implementation and operation of cloud, platform, deployment, and infrastructure systems for clients. |
| Cybersecurity Services | Includes contracted security assessment, implementation, incident response, and managed security. |
| IT Consulting Services | Includes technology architecture, implementation planning, and IT transformation advisory. |
| Software Testing and Quality Assurance | Includes independent or contracted software testing, test automation, and quality engineering. |
| Data Engineering Services | Includes client data integration, pipelines, platforms, and engineering. |
| Business Intelligence Services | Includes client analytics, reporting, and decision-support implementation. |
| IT Managed Services | Includes ongoing outsourced IT operations, support, and infrastructure management. |

## SaaS and Technology Products

**Inclusion rule:** Repeatable software or technology products sold or licensed to multiple customers. Use product subcategories here rather than client-specific software delivery.

| Subcategory | Inclusion criteria |
| --- | --- |
| B2B SaaS | Includes subscription software primarily sold to organizations when no more specific product category applies. |
| B2C SaaS | Includes subscription software primarily sold directly to individual consumers. |
| CRM Software | Includes products whose core function is customer, sales, or relationship management. |
| ERP Software | Includes products coordinating finance, supply, production, or other enterprise resource processes. |
| Project Management Software | Includes software for planning, assigning, and tracking projects and work. |
| Marketing Automation Software | Includes software that automates campaign execution, lead workflows, or marketing operations. |
| HR Technology Products | Includes software products for human resources, talent, payroll, or workforce management. |
| Collaboration Software | Includes products for team communication, shared work, and collaboration. |
| Developer Tools | Includes software products primarily used to build, test, deploy, or observe software. |
| Cloud Platform Products | Includes commercial cloud platforms and reusable infrastructure products. |
| Productivity Software | Includes general-purpose consumer or business software for individual productivity not better classified above. |

## Digital Marketing and Advertising

**Inclusion rule:** Services or products primarily used to plan, deliver, optimize, or measure digital promotion. Excludes design-only studios and marketing software vendors.

| Subcategory | Inclusion criteria |
| --- | --- |
| Digital Marketing Strategy | Includes digital channel strategy and campaign planning as a primary client service. |
| Performance Advertising | Includes paid digital media buying and conversion-focused campaign management. |
| Search Engine Marketing | Includes SEO and paid search services where search visibility is the main offering. |
| Content Marketing | Includes content planning and distribution designed to support client marketing outcomes. |
| Social and Influencer Marketing | Includes social channel management, creator campaigns, and influencer marketing services. |
| Digital Advertising Networks | Includes platforms or networks that connect digital advertisers and publishers. |
| Marketing Analytics and Measurement | Includes services focused on campaign attribution, analytics, and marketing measurement. |
| Affiliate and Partner Marketing | Includes performance-based partner, referral, and affiliate campaign services. |

## UI/UX and Graphic Design

**Inclusion rule:** Specialist visual, interaction, and experience design providers. Use for design-led businesses; software implementation belongs under IT services.

| Subcategory | Inclusion criteria |
| --- | --- |
| User Experience Research | Includes user research, usability studies, and evidence-led experience evaluation. |
| Product and Experience Design | Includes end-to-end digital product interaction and experience design. |
| User Interface Design | Includes visual interface systems and interaction specifications for digital products. |
| Graphic Design | Includes visual communication and graphic design services. |
| Brand Identity Design | Includes visual identity systems, logos, and brand design services. |
| Design Systems | Includes creation and governance of reusable design languages and component systems. |
| Motion and Visual Design | Includes motion graphics, animation, and visual design for communication or products. |
| Service Design | Includes design of multi-channel services, user journeys, and supporting service operations. |
| Accessible and Inclusive Design | Includes specialist accessibility audits and inclusive experience design. |

## HR and Recruitment

**Inclusion rule:** People operations, talent acquisition, and workforce services. Classify HR software products under SaaS when product sales are primary.

| Subcategory | Inclusion criteria |
| --- | --- |
| Recruitment and Staffing | Includes permanent hiring, contingent staffing, and recruitment process services. |
| Executive Search | Includes retained leadership and senior executive placement. |
| Payroll and Benefits Services | Includes payroll processing, benefits administration, and related employer services. |
| HR Consulting | Includes people strategy, HR operating model, and policy advisory. |
| Learning and Development Services | Includes workforce training and talent development services sold to employers. |
| Workforce Management Services | Includes outsourced workforce scheduling, contingent labor, and workforce operations. |
| Employment Screening | Includes lawful employment background, credential, and reference screening services. |
| Outplacement and Career Services | Includes employer-sponsored transition and career placement services. |

## Finance and Fintech

**Inclusion rule:** Financial institutions, financial technology products, and financial operations. Classify providers by their primary regulated or commercial financial activity.

| Subcategory | Inclusion criteria |
| --- | --- |
| Digital Payments | Includes payment processing, wallets, remittances, and payment infrastructure. |
| Digital Banking | Includes digital-first deposit-taking, business banking, and banking platforms. |
| Lending and Credit | Includes consumer or commercial credit origination and lending platforms. |
| Wealth and Investment Management | Includes investment, brokerage, and wealth-management services or platforms. |
| Insurance and Insurtech | Includes insurance underwriting, distribution, administration, and enabling technology. |
| Regtech and Financial Compliance | Includes products and services supporting financial regulatory compliance and reporting. |
| Accounting and Finance Operations | Includes accounting, bookkeeping, and finance operations primarily for businesses. |
| Capital Markets | Includes securities trading, market infrastructure, and investment banking. |
| Financial Data and Infrastructure | Includes financial data, identity, risk, and infrastructure used by financial institutions. |

## Business Consulting

**Inclusion rule:** Advisory services that improve organizational strategy, operations, or performance, excluding specialist legal advice and pure IT implementation.

| Subcategory | Inclusion criteria |
| --- | --- |
| Strategy Consulting | Includes corporate, growth, market-entry, and portfolio strategy advisory. |
| Management Consulting | Includes organization, operating-model, and management effectiveness advisory. |
| Operations Consulting | Includes process, procurement, supply, and operational performance improvement. |
| Technology Transformation Consulting | Includes business-led technology transformation and digital operating-model advisory. |
| Risk and Governance Consulting | Includes enterprise risk, controls, governance, and non-legal compliance advisory. |
| Sustainability Consulting | Includes climate, ESG, and sustainability strategy and implementation advisory. |
| Market Research and Insights | Includes commissioned market intelligence, customer research, and commercial insights. |
| Human Capital Consulting | Includes workforce strategy and organization change advisory distinct from recruitment. |

## Legal and Professional Services

**Inclusion rule:** Organizations providing legal counsel or closely regulated professional expertise. Use for legal practices and specialist professional firms, not general management consultancy.

| Subcategory | Inclusion criteria |
| --- | --- |
| Corporate and Commercial Law | Includes company transactions, commercial contracts, and corporate counsel. |
| Litigation and Dispute Resolution | Includes court litigation, arbitration, and dispute resolution services. |
| Intellectual Property Law | Includes patent, trademark, copyright, and related IP legal practice. |
| Employment Law | Includes employer or worker legal advice on employment relationships. |
| Tax Legal Advisory | Includes legal interpretation and counsel on tax obligations and disputes. |
| Immigration Law Services | Includes legal representation on immigration, visas, and mobility matters. |
| Regulatory Legal Compliance | Includes legal advice on regulated industries and compliance obligations. |
| Accounting and Audit Practices | Includes licensed accounting, audit, and assurance practices where these are the primary professional service. |

## Manufacturing and Industrial

**Inclusion rule:** Businesses that transform materials or components into physical goods or industrial equipment. Use for manufacturers rather than distributors or logistics providers.

| Subcategory | Inclusion criteria |
| --- | --- |
| Electronics Manufacturing | Includes manufacturers of electronic components, devices, and equipment. |
| Automotive Manufacturing | Includes manufacturers of vehicles, powertrains, and automotive components. |
| Industrial Machinery and Equipment | Includes manufacturers of machinery, tools, and production equipment. |
| Materials, Metals, and Chemicals | Includes primary producers of industrial materials, metals, and chemicals. |
| Aerospace Manufacturing | Includes manufacturers of aircraft, spacecraft, and aerospace systems. |
| Medical Device Manufacturing | Includes manufacturers of regulated medical devices and diagnostic equipment. |
| Industrial Automation Products | Includes makers of control systems, sensors, robotics, and factory automation equipment. |
| Contract Manufacturing | Includes firms that manufacture products or components for other brands. |
| Packaging Manufacturing | Includes producers of commercial and consumer packaging materials and systems. |

## Education and EdTech

**Inclusion rule:** Education providers and technologies whose principal purpose is learning, teaching, or educational administration.

| Subcategory | Inclusion criteria |
| --- | --- |
| Early Childhood and Primary Education | Includes early-years and primary education providers and learning services. |
| K-12 Education | Includes schools and products serving primary and secondary school education. |
| Higher Education | Includes universities, colleges, and services primarily for post-secondary education. |
| Online Learning Platforms | Includes digital platforms delivering structured courses and learning content. |
| Vocational and Professional Training | Includes occupational skills, certification, and vocational learning providers. |
| Assessment and Credentialing | Includes education assessment, testing, and credential services. |
| Language Learning | Includes language instruction providers and language-learning products. |
| Corporate Learning | Includes learning platforms and training providers focused on employee development. |

## Healthcare and HealthTech

**Inclusion rule:** Care delivery, health products, and healthcare technology. Distinguish providers of care from pharmaceutical, medical device, and software vendors.

| Subcategory | Inclusion criteria |
| --- | --- |
| Healthcare Providers | Includes hospitals, clinics, and organizations delivering clinical care. |
| Digital Health Services | Includes remote care and digital clinical services delivered to patients or providers. |
| Medical Technology and Devices | Includes medical equipment, devices, and clinical technology products. |
| Diagnostics and Laboratories | Includes diagnostic testing, laboratory services, and clinical testing systems. |
| Pharmaceuticals and Biotechnology | Includes research, development, and manufacture of medicines and therapeutic biotechnology. |
| Healthcare Administration Services | Includes billing, claims, care coordination, and administrative services for healthcare organizations. |
| Mental and Behavioral Health | Includes providers and products focused on mental or behavioral healthcare. |
| Pharmacy Services | Includes dispensing and pharmacy services, excluding general retail without a pharmacy focus. |
| Health Data and Software | Includes software and data products for clinical records, analytics, and healthcare operations. |

## E-commerce and Retail

**Inclusion rule:** Businesses selling goods through digital or physical retail channels. Classify marketplace software vendors under SaaS when they sell tools rather than operate a marketplace.

| Subcategory | Inclusion criteria |
| --- | --- |
| Online Marketplaces | Includes platforms that connect third-party buyers and sellers of goods. |
| E-commerce Platforms | Includes hosted or licensed commerce storefront products sold to merchants. |
| Online Retailers | Includes retailers whose primary sales channel is direct online sales. |
| Omnichannel Retail | Includes retailers operating integrated online and physical sales channels. |
| Direct-to-Consumer Brands | Includes brands primarily selling their own goods directly to consumers. |
| Grocery and Food Retail | Includes retail and online grocery businesses selling food to end consumers. |
| Specialty Retail | Includes focused retail businesses not better classified by a more specific product sector. |
| Resale and Recommerce | Includes businesses facilitating or conducting resale of previously owned goods. |

## Logistics and Supply Chain

**Inclusion rule:** Physical movement, storage, and coordination of goods. Classify pure software vendors under SaaS unless they also operate logistics services as their primary business.

| Subcategory | Inclusion criteria |
| --- | --- |
| Freight Forwarding | Includes arranging and managing international or domestic freight transport. |
| Ocean Shipping | Includes maritime cargo carriers and ocean container shipping operations. |
| Last-Mile Delivery | Includes parcel and goods delivery from local distribution points to recipients. |
| Warehousing and Fulfillment | Includes storage, order picking, packing, and fulfillment operations. |
| Supply Chain Services | Includes operated supply-chain planning, procurement, and managed logistics services. |
| Cold Chain Logistics | Includes temperature-controlled storage and transport of goods. |
| Customs and Trade Compliance | Includes customs brokerage and trade documentation services. |
| Courier and Postal Services | Includes parcel, express, and postal delivery networks. |
| Fleet and Transport Operations | Includes commercial road freight and managed fleet operations. |

## Real Estate and Construction

**Inclusion rule:** Property ownership, development, brokerage, construction, and property technology. Architecture and engineering design providers belong in their specialist category.

| Subcategory | Inclusion criteria |
| --- | --- |
| Property Development | Includes businesses developing residential, commercial, or mixed-use property. |
| Residential Property | Includes residential property ownership, development, and residential brokerage. |
| Commercial Real Estate | Includes commercial property ownership, leasing, and investment. |
| Real Estate Brokerage | Includes property transaction and brokerage services. |
| Property Management | Includes ongoing management of real estate assets and rental operations. |
| Construction Contractors | Includes general and specialist construction and building contractors. |
| Property Technology | Includes digital products focused on property transactions, management, or real-estate operations. |
| Infrastructure Construction | Includes construction of civil infrastructure and major public works. |
| Building Materials | Includes producers and suppliers of materials specifically for building and construction. |

## Media and Entertainment

**Inclusion rule:** Businesses producing, publishing, distributing, or monetizing editorial and entertainment content.

| Subcategory | Inclusion criteria |
| --- | --- |
| Film and Television Production | Includes production studios and producers of scripted or unscripted screen content. |
| Streaming Media | Includes on-demand or live digital audio and video distribution services. |
| Music and Recording | Includes music labels, recording, and music publishing businesses. |
| Video Game Publishers | Includes game studios and publishers of interactive entertainment. |
| Book and Digital Publishing | Includes publishers of books and digital editorial works. |
| News and Journalism | Includes editorial newsrooms and journalism-led media publishers. |
| Sports Media | Includes sports content producers, rights holders, and sports media publishers. |
| Creator and Content Platforms | Includes platforms centered on creator distribution and audience monetization. |
| Live Entertainment and Events | Includes promoters and operators of ticketed entertainment and cultural events. |

## Hospitality and Tourism

**Inclusion rule:** Lodging, food service, travel planning, and visitor experiences. Transport carriers belong here only when travel hospitality is the primary service.

| Subcategory | Inclusion criteria |
| --- | --- |
| Hotels and Lodging | Includes hotels, resorts, hostels, and other accommodation operators. |
| Vacation Rentals | Includes operators and marketplaces focused on short-term accommodation. |
| Travel Booking Platforms | Includes consumer platforms booking travel, stays, or travel experiences. |
| Tour Operators | Includes businesses organizing guided tours and packaged visitor experiences. |
| Destination Management | Includes destination marketing, visitor services, and tourism development organizations. |
| Restaurants and Food Service | Includes restaurant groups, catering, and organized food-service operators. |
| Hospitality Technology | Includes technology products primarily serving lodging, restaurants, or travel operators. |
| Travel Services | Includes travel agencies and itinerary or trip services not better classified above. |

## Architecture and Engineering

**Inclusion rule:** Professional design and engineering services for buildings, infrastructure, and industrial systems. Construction execution belongs under Real Estate and Construction.

| Subcategory | Inclusion criteria |
| --- | --- |
| Architecture Practices | Includes architectural planning and design practices. |
| Civil and Structural Engineering | Includes structural and civil design and engineering consultancy. |
| Mechanical and Electrical Engineering | Includes building and industrial mechanical or electrical engineering design. |
| Environmental Engineering | Includes engineering services for environmental infrastructure and remediation. |
| Infrastructure Design | Includes planning and engineering design of transport and public infrastructure. |
| Surveying and Geospatial Services | Includes land surveying, mapping, and geospatial measurement services. |
| Landscape Architecture | Includes landscape planning and design of outdoor environments. |
| Interior Architecture | Includes spatial planning and interior architectural design services. |
| Engineering Consulting | Includes multidisciplinary engineering analysis and advisory not captured by a specialty above. |
| BIM and Digital Design | Includes specialist building information modeling and digital design services. |

## AI and Emerging Technology

**Inclusion rule:** Companies whose core product or research develops artificial intelligence or emerging digital technologies. Use a more specific operating industry when AI is only an enabling feature.

| Subcategory | Inclusion criteria |
| --- | --- |
| Generative AI | Includes models and products generating text, images, audio, video, or code. |
| Machine Learning Platforms | Includes platforms for training, deploying, and operating machine-learning systems. |
| Computer Vision | Includes products interpreting or generating information from images and video. |
| Natural Language Processing | Includes products focused on language understanding, search, translation, and speech. |
| AI Agents and Automation | Includes autonomous or agentic systems and AI-centered workflow automation. |
| Robotics | Includes autonomous robots and robotic systems combining software and physical actuation. |
| AI Infrastructure | Includes compute, data, and deployment infrastructure specialized for AI workloads. |
| Data Science Platforms | Includes platforms for advanced analytics, data science, and model operations. |
| Internet of Things | Includes connected-device platforms and IoT systems where connectivity is the core product. |
| Blockchain and Web3 | Includes distributed-ledger infrastructure and blockchain-native products. |
| Quantum and Emerging Computing | Includes quantum computing and other pre-mainstream computing platforms. |

## Other Business Sectors

**Inclusion rule:** Residual sector for economically distinct activities not represented by another industry. Reclassify when a better-defined industry is added; do not use as a convenience for unknown companies.

| Subcategory | Inclusion criteria |
| --- | --- |
| Agriculture and AgTech | Includes crop and livestock production and agriculture-specific technology or services. |
| Energy and Utilities | Includes electricity, gas, water, and energy generation or distribution operators. |
| Climate and Environmental Services | Includes environmental services and climate businesses not classified as consulting. |
| Telecommunications | Includes telecommunications carriers and network access providers. |
| Consumer Goods | Includes consumer product businesses not better categorized as retail or manufacturing. |
| Mobility and Transit | Includes passenger mobility, public transit, and transport services outside freight logistics. |
| Security and Defense | Includes security services and defense systems not better classified as IT or manufacturing. |
| Diversified Holdings | Includes diversified parent companies with no clearly dominant operating sector. |
