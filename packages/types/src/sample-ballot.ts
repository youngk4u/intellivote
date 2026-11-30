// Fictional records shared by the seed and the interactive sample ballot.
import type { PartyT } from "./index";

interface TopicSeed {
  slug: string;
  title: string;
  description: string;
  leftAnchor: string;
  rightAnchor: string;
  sortOrder: number;
}

export const TOPICS: TopicSeed[] = [
  { slug: "healthcare",       title: "Healthcare access",
    description: "How the government should structure access to and funding of healthcare.",
    leftAnchor: "Single-payer / fully public system",
    rightAnchor: "Market-driven / private system", sortOrder: 1 },
  { slug: "climate",          title: "Climate & energy",
    description: "Pace and means of reducing greenhouse-gas emissions.",
    leftAnchor: "Aggressive regulation & public investment",
    rightAnchor: "Market-led, minimal new regulation", sortOrder: 2 },
  { slug: "taxes",            title: "Taxation",
    description: "Overall tax burden and how it is distributed.",
    leftAnchor: "Higher taxes, more public services",
    rightAnchor: "Lower taxes, smaller government", sortOrder: 3 },
  { slug: "immigration",      title: "Immigration",
    description: "Legal immigration policy and border enforcement.",
    leftAnchor: "Expanded pathways, lighter enforcement",
    rightAnchor: "Restricted intake, strict enforcement", sortOrder: 4 },
  { slug: "education",        title: "Education",
    description: "Funding and structure of K-12 and higher education.",
    leftAnchor: "More public funding, fewer choice programs",
    rightAnchor: "School choice, vouchers, private options", sortOrder: 5 },
  { slug: "public-safety",    title: "Public safety",
    description: "Approach to policing, criminal justice, and community safety.",
    leftAnchor: "Reform-oriented, alternatives to incarceration",
    rightAnchor: "Traditional policing, stricter sentencing", sortOrder: 6 },
  { slug: "abortion",         title: "Abortion & reproductive rights",
    description: "Legal status and access to abortion services.",
    leftAnchor: "Protect a broad right to choose",
    rightAnchor: "Significant restrictions or full ban", sortOrder: 7 },
  { slug: "lgbtq",            title: "LGBTQ+ rights",
    description: "Civil-rights protections for LGBTQ+ Americans, including marriage, healthcare, and anti-discrimination law.",
    leftAnchor: "Expand protections & affirming care",
    rightAnchor: "Restrict protections / opt-outs for religious groups", sortOrder: 8 },
  { slug: "gun-policy",       title: "Gun policy",
    description: "Firearm ownership rules and gun-violence prevention.",
    leftAnchor: "Stronger restrictions and registration",
    rightAnchor: "Broader Second Amendment rights, fewer restrictions", sortOrder: 9 },
  { slug: "religious-freedom",title: "Religion in public life",
    description: "Where religious practice and government policy intersect (school prayer, religious exemptions, public displays).",
    leftAnchor: "Strict church-state separation",
    rightAnchor: "Broad accommodations for religious practice", sortOrder: 10 },
  { slug: "voting-rights",    title: "Voting rights & elections",
    description: "Voter registration, ID requirements, mail voting, and election administration.",
    leftAnchor: "Expand access; ease ID rules",
    rightAnchor: "Tighten ID rules; restrict mail/early voting", sortOrder: 11 },
  { slug: "labor",            title: "Labor & unions",
    description: "Worker organizing rights, minimum wage, gig-economy classification.",
    leftAnchor: "Pro-union, higher minimum wage",
    rightAnchor: "Right-to-work, market-set wages", sortOrder: 12 },
];

interface CandidateSeed {
  name: string;
  party: PartyT;
  bio: string;
  longBio: string;
  birthYear: number;
  hometown: string;
  currentTitle: string;
  education: string;
  religion: string | null;
  priorOffices: string[];
  endorsements: string[];
  keyIssues: string[];
  campaignUrl: string;
  stances: Record<string, { score: number; summary: string; sources: { url: string; label: string }[] }>;
}

export const CANDIDATES: CandidateSeed[] = [
  {
    name: "Alex Rivera",
    party: "DEMOCRATIC",
    bio: "Two-term city councilor focused on housing and transit.",
    longBio:
      "Alex Rivera has represented District 3 on the Demo City Council since 2020, where they chair the Transportation & Infrastructure Committee. Before public office Rivera spent eight years organizing tenants in the Mission for the Eviction Defense Network. Their platform centers on expanding the city's public-clinic network, electrifying municipal transit by 2032, and a per-unit linkage fee to fund deeply-affordable housing.",
    birthYear: 1984,
    hometown: "Demo City, CA",
    currentTitle: "City Councilor, District 3",
    education: "BA Political Science, UC Berkeley; MPP, Goldman School of Public Policy",
    religion: null,
    priorOffices: ["District 3 Councilor (2020–present)", "Transit Advisory Board Chair (2018–2020)"],
    endorsements: ["Demo City Transit Riders Union", "SEIU Local 1021", "Sierra Club Bay Chapter"],
    keyIssues: ["Public-clinic expansion", "Municipal transit electrification", "Affordable housing"],
    campaignUrl: "https://example.org/rivera",
    stances: {
      "healthcare":         { score: -0.7, summary: "Supports expanding the city's public clinic network and a per-resident health fee on large employers.", sources: [{ url: "https://example.org/rivera/healthcare", label: "Campaign site" }] },
      "climate":            { score: -0.8, summary: "Net-zero municipal operations by 2032; full bus-electrification by 2030.",                                    sources: [{ url: "https://example.org/rivera/climate",  label: "Campaign site" }] },
      "taxes":              { score: -0.3, summary: "Supports a modest progressive surcharge on large employers to fund transit and housing.",                       sources: [{ url: "https://example.org/rivera/taxes",    label: "Campaign site" }] },
      "immigration":        { score: -0.6, summary: "Defend sanctuary policies; expand municipal-ID program and legal-aid funding.",                                 sources: [{ url: "https://example.org/rivera/imm",      label: "Campaign site" }] },
      "education":          { score: -0.4, summary: "Increase per-pupil public-school funding; opposes new voucher pilots.",                                         sources: [{ url: "https://example.org/rivera/ed",       label: "Campaign site" }] },
      "public-safety":      { score: -0.5, summary: "Permanent co-responder model: mental-health clinicians paired with patrol on non-violent calls.",                sources: [{ url: "https://example.org/rivera/safety",   label: "Campaign site" }] },
      "abortion":           { score: -0.9, summary: "Codify the city's reproductive-rights shield ordinance; fund clinic-defense grants.",                            sources: [{ url: "https://example.org/rivera/repro",    label: "Campaign site" }] },
      "lgbtq":              { score: -0.8, summary: "Strengthen city anti-discrimination ordinance; protect gender-affirming care providers.",                        sources: [{ url: "https://example.org/rivera/lgbtq",    label: "Campaign site" }] },
      "gun-policy":         { score: -0.7, summary: "Supports city storage-mandate ordinance; restrict ghost guns at point of sale.",                                 sources: [{ url: "https://example.org/rivera/guns",     label: "Campaign site" }] },
      "religious-freedom":  { score: -0.4, summary: "Strict separation; opposes municipal funds going to faith-based service providers without secular alternatives.",sources: [{ url: "https://example.org/rivera/religion", label: "Campaign site" }] },
      "voting-rights":      { score: -0.8, summary: "Same-day registration at City Hall; ballot drop-boxes in every district; multilingual ballots.",                  sources: [{ url: "https://example.org/rivera/vote",     label: "Campaign site" }] },
      "labor":              { score: -0.8, summary: "City contracts require prevailing wage; supports a $20 local minimum wage.",                                     sources: [{ url: "https://example.org/rivera/labor",    label: "Campaign site" }] },
    },
  },
  {
    name: "Jordan Park",
    party: "REPUBLICAN",
    bio: "Small-business owner and former planning commissioner.",
    longBio:
      "Jordan Park runs Park & Sons Hardware, a third-generation family business on Demo Avenue. From 2017 to 2022 Park served on the Demo City Planning Commission, where they led the push to streamline small-business permitting. Park's mayoral campaign centers on cutting the city business tax, restoring foot patrols in commercial corridors, and a school-choice voucher pilot for low-income families.",
    birthYear: 1972,
    hometown: "Demo City, CA",
    currentTitle: "Owner, Park & Sons Hardware",
    education: "BS Business Administration, San Jose State University",
    religion: "Roman Catholic",
    priorOffices: ["Planning Commissioner (2017–2022)", "Chamber of Commerce Board (2014–2019)"],
    endorsements: ["Demo City Chamber of Commerce", "Police Officers Association of Demo City", "Demo Real-Estate Board"],
    keyIssues: ["Cut business tax 10%", "Police hiring", "School-choice pilot"],
    campaignUrl: "https://example.org/park",
    stances: {
      "healthcare":         { score:  0.6, summary: "Prefers private clinics with means-tested vouchers for low-income residents.",                                  sources: [{ url: "https://example.org/park/healthcare", label: "Campaign site" }] },
      "climate":            { score:  0.4, summary: "Supports voluntary clean-energy incentives; opposes mandates on small businesses.",                             sources: [{ url: "https://example.org/park/climate",    label: "Campaign site" }] },
      "taxes":              { score:  0.7, summary: "Pledges to cut city business tax by 10% within first term.",                                                    sources: [{ url: "https://example.org/park/taxes",      label: "Campaign site" }] },
      "immigration":        { score:  0.5, summary: "End sanctuary status; cooperate with federal detainer requests for violent offenders.",                          sources: [{ url: "https://example.org/park/imm",        label: "Campaign site" }] },
      "education":          { score:  0.6, summary: "Charter expansion and a city-funded school-choice voucher pilot for low-income families.",                       sources: [{ url: "https://example.org/park/ed",         label: "Campaign site" }] },
      "public-safety":      { score:  0.7, summary: "Hire 100 additional officers; restore foot patrols in commercial corridors.",                                    sources: [{ url: "https://example.org/park/safety",     label: "Campaign site" }] },
      "abortion":           { score:  0.6, summary: "Believes the issue should be decided at the state level; opposes city subsidies for travel-for-abortion.",       sources: [{ url: "https://example.org/park/repro",      label: "Campaign site" }] },
      "lgbtq":              { score:  0.2, summary: "Supports existing protections; opposes mandates on faith-based service providers.",                              sources: [{ url: "https://example.org/park/lgbtq",      label: "Campaign site" }] },
      "gun-policy":         { score:  0.6, summary: "Opposes new restrictions beyond state law; supports concealed-carry reciprocity.",                               sources: [{ url: "https://example.org/park/guns",       label: "Campaign site" }] },
      "religious-freedom":  { score:  0.7, summary: "Broad religious-liberty accommodations; supports city participation in interfaith service initiatives.",         sources: [{ url: "https://example.org/park/religion",   label: "Campaign site" }] },
      "voting-rights":      { score:  0.5, summary: "Photo-ID for in-person voting; signature-match audit for mail ballots.",                                         sources: [{ url: "https://example.org/park/vote",       label: "Campaign site" }] },
      "labor":              { score:  0.5, summary: "Opposes new mandates on small businesses; supports apprenticeship tax credit.",                                  sources: [{ url: "https://example.org/park/labor",      label: "Campaign site" }] },
    },
  },
  {
    name: "Sam Okafor",
    party: "INDEPENDENT",
    bio: "Civic technologist, first-time candidate.",
    longBio:
      "Sam Okafor spent twelve years building open-source civic-tech tools — most notably OpenCalendars, used by 60+ city governments. They are a first-time candidate running on a data-driven, cross-aisle platform: pilot a public health option alongside private providers, phase city emissions targets with industry input, and lean on procurement reform rather than tax hikes to fund services.",
    birthYear: 1988,
    hometown: "Lagos, Nigeria (raised in Oakland, CA)",
    currentTitle: "Director, Civic-Tech Lab",
    education: "BS Computer Science, MIT; MPA, Princeton SPIA",
    religion: null,
    priorOffices: ["Civic-Tech Advisory Council (appointed 2019–2024)"],
    endorsements: ["Demo Good-Government League", "Coalition for Honest Elections", "Local 350 IBEW"],
    keyIssues: ["Procurement reform", "Pilot public-option clinic", "Data-driven policing"],
    campaignUrl: "https://example.org/okafor",
    stances: {
      "healthcare":         { score: -0.1, summary: "Pilot a city-run public option alongside existing private providers.",                                          sources: [{ url: "https://example.org/okafor/healthcare", label: "Campaign site" }] },
      "climate":            { score: -0.4, summary: "Carbon-neutral by 2040 with industry-input phased rules; aggressive on procurement.",                            sources: [{ url: "https://example.org/okafor/climate",    label: "Campaign site" }] },
      "taxes":              { score:  0.0, summary: "No new taxes initially; fund services via procurement reform and audits.",                                       sources: [{ url: "https://example.org/okafor/taxes",      label: "Campaign site" }] },
      "immigration":        { score: -0.2, summary: "Maintain sanctuary status; expand legal-aid; cooperate on serious-violence cases only.",                          sources: [{ url: "https://example.org/okafor/imm",        label: "Campaign site" }] },
      "education":          { score:  0.1, summary: "Boost STEM and vocational programs; neutral on charters, opposes vouchers.",                                     sources: [{ url: "https://example.org/okafor/ed",         label: "Campaign site" }] },
      "public-safety":      { score: -0.1, summary: "Compstat-style data-driven policing; expand community-violence-interrupter programs.",                           sources: [{ url: "https://example.org/okafor/safety",     label: "Campaign site" }] },
      "abortion":           { score: -0.4, summary: "Defend existing access; supports the city's shield ordinance.",                                                  sources: [{ url: "https://example.org/okafor/repro",      label: "Campaign site" }] },
      "lgbtq":              { score: -0.5, summary: "Supports current protections; supports gender-affirming-care shield ordinance.",                                 sources: [{ url: "https://example.org/okafor/lgbtq",      label: "Campaign site" }] },
      "gun-policy":         { score: -0.2, summary: "Universal background checks at point of sale; opposes assault-weapons ban.",                                     sources: [{ url: "https://example.org/okafor/guns",       label: "Campaign site" }] },
      "religious-freedom":  { score:  0.0, summary: "Balanced approach; case-by-case accommodations with secular alternatives required.",                             sources: [{ url: "https://example.org/okafor/religion",   label: "Campaign site" }] },
      "voting-rights":      { score: -0.5, summary: "Same-day registration; signature-match audits; multilingual ballots; secure paper-trail.",                       sources: [{ url: "https://example.org/okafor/vote",       label: "Campaign site" }] },
      "labor":              { score: -0.3, summary: "Prevailing wage on city contracts; opposes one-size-fits-all gig-classification rules.",                          sources: [{ url: "https://example.org/okafor/labor",      label: "Campaign site" }] },
    },
  },
];

