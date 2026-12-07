"""What might a headline mean for the Pakistani market, and for which sectors?

Plain rules, read from the headline alone: a topic (oil, interest rates, the rupee...), which
way it is moving, and who that usually helps or hurts. Information only: nothing here feeds
into fair values or buying prices.
"""

from __future__ import annotations

import re
from typing import Any, Callable

GOOD, BAD = "positive", "negative"
Effects = dict[str, str]

# PSX's 40-odd sector names -> the groups we show, and the words headlines use for them.
SECTORS: list[tuple[str, str, str]] = [
    ("Banks", r"COMMERCIAL BANKS", r"banks?|banking|lenders?"),
    ("Cement", r"CEMENT", r"cement"),
    ("Oil & gas producers", r"OIL & GAS EXPLORATION", r"oil and gas (?:discovery|reserves?|block)|(?:oil|gas) (?:discovery|find|field|well)s?|exploration (?:firm|compan)\w+|E&P"),
    ("Fuel & gas suppliers", r"OIL & GAS MARKETING", r"oil marketing|OMCs?|petrol pumps?|fuel stations?"),
    ("Refineries", r"REFINERY", r"refiner(?:y|ies)"),
    ("Power", r"POWER GENERATION", r"power (?:sector|plants?|producers?|generation)|IPPs?|discos?"),
    ("Fertilizer", r"FERTILIZER", r"fertili[sz]ers?|urea|DAP"),
    ("Textiles", r"TEXTILE|APPAREL|WOOLLEN|SYNTHETIC|JUTE|LEATHER", r"textiles?|garments?|knitwear|spinning|apparel"),
    ("Cars & tractors", r"AUTOMOBILE", r"auto (?:sector|industry|parts?|sales|makers?)|automakers?|cars?|tractors?|motorcycles?|vehicles?"),
    ("Steel & engineering", r"ENGINEERING|CABLE", r"steel|rebars?"),
    ("Pharma", r"PHARMA", r"pharma\w*|medicines?|drug (?:makers?|prices?|pricing)"),
    ("Technology & telecom", r"TECHNOLOGY", r"IT (?:exports?|sector|industry|firms?)|software|telecom\w*|5G"),
    ("Food", r"FOOD|VANASPATI", r"food (?:sector|industry|makers?)|flour mills?|dairy|edible oil|ghee|poultry"),
    ("Sugar", r"SUGAR", r"sugar"),
    ("Chemicals", r"CHEMICAL", r"chemicals?|soda ash|PVC"),
    ("Insurance", r"INSURANCE", r"insurance|insurers?|takaful"),
    ("Property", r"PROPERTY|REAL ESTATE", r"real estate|property (?:sector|market|tax\w*)|housing|construction"),
    ("Transport", r"TRANSPORT", r"shipping|freight|airlines?|PIA|transporters?"),
    ("Glass & ceramics", r"GLASS", r"glass(?:ware| makers?)|ceramics?"),
    ("Tobacco", r"TOBACCO", r"tobacco|cigarettes?"),
    ("Paper & packaging", r"PAPER", r"packaging|paper (?:mills?|industry)"),
    ("Investment companies", r"INV\. BANKS|MODARABA|LEASING|MUTUAL FUND", r"brokerages?|mutual funds?"),
]
_MENTIONS = [(name, re.compile(rf"\b(?:{words})\b", 0 if name in ("Technology & telecom",) else re.I)) for name, _, words in SECTORS]


def sector_group(psx_sector: str | None) -> str | None:
    if not psx_sector:
        return None
    return next((name for name, pattern, _ in SECTORS if re.search(pattern, psx_sector)), "Other companies")


UP = re.compile(
    r"\b(ris(?:es?|ing)|rose|up|gain\w*|climb\w*|jump\w*|surg\w+|soar\w*|increas\w+|hik(?:es?|ed)|rais(?:es?|ed|ing)|higher|ralli\w+|rally|advances?|"
    r"strengthen\w*|grow\w*|grew|records?|widen\w*|rebound\w*|recover\w*|appreciat\w+|swell\w*|expand\w*|costlier|green)\b", re.I)
DOWN = re.compile(
    r"\b(falls?|fell|falling|drop\w*|down|declin\w+|slip\w*|slump\w*|shed\w*|plung\w+|cuts?|cutting|reduc\w+|lower\w*|loses?|lost|loss(?:es)?|weak\w*|dips?|"
    r"eas(?:es?|ed|ing)|tumbl\w+|sinks?|shr[iu]nk\w*|narrow\w*|depreciat\w+|slash\w*|crash\w*|red|retreat\w*|plummet\w*|sell-?off|cheaper|bearish|selling)\b", re.I)
# The event didn't happen, isn't decided, or is being argued about.
UNSURE = re.compile(r"\b(won.?t|doesn.?t|don.?t|not|no|unchanged|steady|reject\w*|den(?:y|ies|ied)|rules? out|status quo|why|whether|how)\b|\?", re.I)
CLAUSES = re.compile(r"[;,:–—]| - | as | amid | after | on | despite | while | but | and (?=\w+s\b )", re.I)

LOCAL = re.compile(
    r"\b(Pakistan\w*|PSX|KSE|SBP|State Bank|IMF|Aurangzeb|Govt|OGRA|Nepra|SECP|FBR|CCP|ECC|SIFC|NAB|Rs\.?\s?\d|Re1|Punjab|Sindh|Karachi|Lahore|Islamabad|"
    r"Balochistan|Khyber|KP|Gwadar|Peshawar|Quetta|Reko Diq|CPEC|Shehbaz|Leghari|Discos?|Kibor|rupee|TDAP|APTMA|Pasha)\b|\bRs\d|\d(?:bn|tr)?\bRs", re.I)
# These papers are Pakistani, so these mean Pakistan unless another country is named.
_HOME = re.compile(r"\b(PM|IHC|[Ss]hort-term inflation|[Ww]heat|[Pp]rovinces|[Cc]ircular debt|[Ss]uper tax|auto parts?|Auto parts?)\b")
FOREIGN = re.compile(
    r"\b(India\w*|Indian|Sri Lanka\w*|Bangladesh\w*|Australia\w*|Japan\w*|Chin(?:a|ese)|Kore\w+|Europe\w*|German\w*|Wall Street|Nasdaq|US|U\.S\.|American?|"
    r"UK|Brit\w+|Spain|Spaniards?|Russia\w*|Israel\w*|Hong Kong|Asian?|Fed|RBI|ECB|Trump|Nvidia|Adani|Tesla|Bitcoin|crypto|Afghan\w*|Turk\w+|Türkiye|Saudi|UAE|Nikkei|Kospi)\b")


# News that hasn't happened yet.
PROPOSED = re.compile(r"\b(wants?|targets?|propos\w+|plans?|consider\w*|hearing|likely|may|could|seeks?|mulls?|expected|eyes?|urges?|demands?)\b", re.I)


def is_local(title: str) -> bool:
    if re.search(r"\bIndia", title) and not re.search(r"Pakistan|PSX|KSE|SBP", title):
        return False  # India has rupees and a Punjab too
    return bool(LOCAL.search(title) or (not FOREIGN.search(title) and _HOME.search(title)))


def direction(title: str, topic: re.Pattern[str]) -> str | None:
    """Is the topic going up or down? Looks only at the part of the headline that names it."""
    for clause in CLAUSES.split(title):
        m = topic.search(clause)
        if not m or UNSURE.search(clause):
            continue
        hits = [(min(abs(w.start() - m.end()), abs(m.start() - w.end())), way)
                for way, pattern in (("up", UP), ("down", DOWN)) for w in pattern.finditer(clause)
                if w.end() <= m.start() or w.start() >= m.end()]
        if hits:
            return min(hits)[1]
    return None


def _flip(effects: Effects) -> Effects:
    return {k: BAD if v == GOOD else GOOD for k, v in effects.items()}


def _topic(pattern: str) -> re.Pattern[str]:
    return re.compile(pattern, re.I)


# (key, topic, must be about Pakistan, market effect and sector effects when it goes UP, why up, why down).
# Going down has the opposite effects.
MOVES: list[tuple[str, re.Pattern[str], bool, str | None, Effects, str, str]] = [
    ("index", _topic(r"\b(PSX|KSE-?\s?100|KSE|Pakistan(?:i)? (?:stocks|shares|equities)|equities|stock market|bourse)\b"), False, GOOD, {},
     "The stock market itself is rising.", "The stock market itself is falling."),
    ("rates", _topic(r"\b(policy rate|interest rates?|key rate|borrowing costs?|SBP rate|kibor|t-?bill (?:yields?|rates?))\b"), True, BAD,
     {"Cement": BAD, "Cars & tractors": BAD, "Steel & engineering": BAD, "Textiles": BAD, "Property": BAD, "Banks": GOOD},
     "Higher interest rates make loans dearer for companies and buyers. Banks can earn more.",
     "Lower interest rates make loans cheaper for companies and buyers. Banks may earn less."),
    ("inflation", _topic(r"\b(inflation|CPI|SPI)\b"), True, BAD, {},
     "Higher inflation squeezes people's spending and makes interest rate cuts less likely.",
     "Lower inflation leaves people more to spend and makes interest rate cuts more likely."),
    ("rupee", _topic(r"(?<!indian )\brupee\b"), True, GOOD,
     {"Cars & tractors": GOOD, "Pharma": GOOD, "Textiles": BAD, "Technology & telecom": BAD},
     "A stronger rupee makes imported materials cheaper, but exporters earn fewer rupees.",
     "A weaker rupee makes imported materials dearer, but exporters earn more rupees."),
    ("gas", _topic(r"\bgas (?:prices?|tariffs?)\b"), True, BAD,
     {"Fertilizer": BAD, "Textiles": BAD, "Glass & ceramics": BAD, "Fuel & gas suppliers": GOOD},
     "Dearer gas raises factory costs, while gas suppliers collect more.",
     "Cheaper gas lowers factory costs, while gas suppliers collect less."),
    ("power", _topic(r"\b(power|electricity) (?:tariffs?|prices?|rates?|costs?)\b"), True, BAD,
     {"Textiles": BAD, "Cement": BAD, "Steel & engineering": BAD, "Chemicals": BAD},
     "Dearer electricity raises factory costs.", "Cheaper electricity lowers factory costs."),
    ("fuel", _topic(r"\b(petrol|diesel|petroleum|fuel)(?:,? (?:petrol|diesel))? prices?\b"), True, BAD,
     {"Transport": BAD, "Cars & tractors": BAD},
     "Dearer fuel raises transport costs and leaves people less to spend.",
     "Cheaper fuel lowers transport costs and leaves people more to spend."),
    ("oil", _topic(r"(?<!edible )(?<!palm )\b(oil|crude|brent)\b(?! (?:mills?|marketing|seed|partnership|exploration))(?: prices?)?"), False, BAD,
     {"Oil & gas producers": GOOD, "Transport": BAD, "Cement": BAD},
     "Pakistan imports most of its oil, so dearer oil hurts the country but helps companies that produce it here.",
     "Pakistan imports most of its oil, so cheaper oil helps the country but hurts companies that produce it here."),
    ("coal", _topic(r"\bcoal prices?\b"), False, None, {"Cement": BAD, "Power": BAD},
     "Cement makers and power plants burn coal, so it costs them more.", "Cement makers and power plants burn coal, so it costs them less."),
    ("cotton", _topic(r"\bcotton (?:prices?|rates?)\b"), True, None, {"Textiles": BAD},
     "Cotton is the main cost for textile mills.", "Cotton is the main cost for textile mills, so cheaper is better."),
    ("debt", _topic(r"\bcircular debt\b"), True, BAD, {"Power": BAD, "Oil & gas producers": BAD, "Fuel & gas suppliers": BAD},
     "More unpaid bills in the energy sector mean companies wait longer for their money.",
     "Fewer unpaid bills in the energy sector mean companies get paid."),
    ("textile-exports", _topic(r"\b(textile|knitwear|garments?) exports?\b"), True, GOOD, {"Textiles": GOOD},
     "Textile mills are selling more abroad.", "Textile mills are selling less abroad."),
    ("it-exports", _topic(r"\bIT exports?\b"), True, GOOD, {"Technology & telecom": GOOD},
     "Technology companies are selling more abroad.", "Technology companies are selling less abroad."),
    ("exports", _topic(r"\bexports?\b"), True, GOOD, {"Textiles": GOOD},
     "More exports bring in dollars; textiles are the biggest export.", "Fewer exports bring in fewer dollars; textiles are the biggest export."),
    ("remittances", _topic(r"\b(remittances?|(?:forex|foreign exchange|SBP) reserves|foreign investment|FDI)\b"), True, GOOD, {},
     "More dollars coming in supports the rupee and the economy.", "Fewer dollars coming in puts pressure on the rupee and the economy."),
    ("deficit", _topic(r"\b(trade|current account|fiscal|budget) deficit\b"), True, BAD, {},
     "A bigger gap between what the country earns and spends puts pressure on the economy.", "A smaller gap between what the country earns and spends helps the economy."),
    ("growth", _topic(r"\b(GDP|LSM|large-scale manufacturing|economic growth)\b"), True, GOOD, {},
     "A faster-growing economy helps most companies sell more.", "A slower economy makes it harder for companies to sell more."),
    ("wage", _topic(r"\bminimum (?:monthly )?wages?\b"), True, None, {"Textiles": BAD},
     "Higher minimum pay raises costs for businesses with many workers.", "Lower pay costs help businesses with many workers."),
]
_SALES = r"(?:sales|dispatches|despatches|off-?take|production|output|prices|profits?|earnings)"
for _name, _, _words in SECTORS:
    MOVES.append((
        f"sales-{_name}", _topic(rf"\b(?:{_words})\b (?:\w+ )?{_SALES}\b"), True, None, {_name: GOOD},
        f"Better sales or prices for {_name.lower() if _name != 'Cars & tractors' else 'car and tractor makers'} usually mean better profits.",
        f"Weaker sales or prices for {_name.lower() if _name != 'Cars & tractors' else 'car and tractor makers'} usually mean lower profits.",
    ))

# (topic, about Pakistan, market effect, sector effects, why): one-off events with one meaning.
EVENTS: list[tuple[str, re.Pattern[str], bool, str | None, Effects, str]] = [
    ("rating", _topic(r"(moody.?s|fitch|s&p)\b.*\bupgrad|\bupgrad\w+.*\b(moody.?s|fitch|s&p|sovereign|credit rating)"), True, GOOD, {"Banks": GOOD}, "A better credit rating makes borrowing cheaper and attracts foreign investors."),
    ("rating", _topic(r"(moody.?s|fitch|s&p)\b.*\bdowngrad|\bdowngrad\w+.*\b(moody.?s|fitch|s&p|sovereign|credit rating)"), True, BAD, {"Banks": BAD}, "A worse credit rating makes borrowing dearer and puts off foreign investors."),
    ("imf", _topic(r"\bIMF\b.*\b(approv\w+|releas\w+|disburs\w+|staff-level agreement|tranche received)|\b(secur\w+|receiv\w+)\b.*\bIMF\b"), True, GOOD, {}, "IMF money supports the rupee and reassures investors."),
    ("imf", _topic(r"\bIMF\b.*\b(delay\w*|suspend\w*|stall\w*|withh\w+|missed)\b"), True, BAD, {}, "Trouble with the IMF loan worries investors and puts pressure on the rupee."),
    ("inflows", _topic(r"\b(attracts?|receives?|secures?|inflows?)\b.*\$\s?[\d.]+\s?(bn|billion|mn|million|m\b|b\b)|\$\s?[\d.]+\s?(bn|billion|mn|million)\b.*\binflows?\b"), False, GOOD, {}, "Money coming into the country supports the rupee and the economy."),
    ("surplus", _topic(r"\bcurrent account\b.*\bsurplus\b"), True, GOOD, {}, "The country earned more dollars than it spent."),
    ("peace", _topic(r"\b(ceasefire|peace (?:deal|talks|accord)|end\b.*\btensions?|de-?escalat\w+)\b"), True, GOOD, {}, "Less tension in the region usually calms investors."),
    ("attack", _topic(r"\b(terror\w*|suicide|bomb\w*|blasts?|militants?|airstrikes?)\b|\battacks?\b(?! on (?:inflation|poverty))"), True, BAD, {}, "Security trouble makes investors nervous."),
    ("unrest", _topic(r"\b(shutter-?down|wheel-?jam|long march|sit-in|dharna|nationwide strike|transporters?.? strike)\b"), True, BAD, {}, "Protests and shutdowns disrupt business."),
    ("flood", _topic(r"\bfloods?\b|\bfloodwater"), True, BAD, {"Insurance": BAD, "Fertilizer": BAD}, "Floods damage crops and property."),
    ("super-tax", _topic(r"\bsuper tax\b.*\b(abolish\w*|cut|reduc\w+|withdraw\w*|end)|\b(abolish\w*|cuts?|reduc\w+|withdraw\w*|ends?)\b.*\bsuper tax\b"), True, GOOD, {}, "A lower super tax leaves big companies with more profit."),
    ("new-tax", _topic(r"\b(impos\w+|new|additional|increas\w+|hikes?|rais\w+)\b(?:\W+\w+){0,3}\W+(super tax|sales tax|GST|levy|withholding tax|taxes|FED)\b|\bmini-budget\b"), True, BAD, {}, "New taxes cost companies or their customers more."),
    ("smuggling", _topic(r"\b(diesel|petrol|fuel)\b.*\bsmuggling\b.*\bcontinues|\bsmuggl\w+\b.*\b(diesel|petrol|fuel)\b.*\b(rise\w*|increas\w+|surge\w*)"), False, None, {"Fuel & gas suppliers": BAD, "Refineries": BAD}, "Smuggled fuel takes sales from local companies."),
    ("discovery", _topic(r"\b(oil|gas|hydrocarbon)\b.*\b(discover(?:y|ies|ed)|find)\b|\bdiscover\w*\b.*\b(oil|gas)\b"), True, None, {"Oil & gas producers": GOOD}, "A new find adds to what producers can sell."),
]

GOOD_WORDS = _topic(r"\b(relief|incentives?|subsid\w+|record (?:high|profit|sales)|approv\w+|boosts?|profits? (?:rise|surge|jump|up)\w*|upgrad\w+|revival|waiv\w+|exempt\w+|recover(?:s|y)|expansion|expands?|contract)\b")
BAD_WORDS = _topic(r"\b(fin(?:e|es|ed)|penalt\w+|ban(?:s|ned)?|crackdown|sealed|seals|shut ?down|clos(?:es|ed|ure)|strike|loss(?:es)?|slump\w*|drag\w*|fallout|curbs?|probe|default\w*|shortage|misuse|crisis|suspend\w*|downgrad\w+|fraud|duty hike)\b")
TAKEOVER = _topic(r"\b(to buy|acquir\w+|acquisition|takeover|buys|merger|stake)\b")


def mentioned_sectors(title: str) -> list[str]:
    return [name for name, pattern in _MENTIONS if pattern.search(title)]


def classify(title: str, companies: list[dict[str, Any]] | None = None) -> dict[str, Any] | None:
    """The headline's likely effect, or None when it has nothing to do with Pakistani shares.

    companies: listed companies named in it, as {"symbol", "name", "sector"}.
    """
    companies = companies or []
    local = is_local(title) or bool(companies)
    foreign = bool(FOREIGN.search(title)) and not local
    market: str | None = None
    sectors: Effects = {}
    reasons: list[str] = []
    topic: str | None = None

    if not UNSURE.search(title):
        for key, pattern, needs_local, m, effects, why in EVENTS:
            if pattern.search(title) and (local or not (needs_local or foreign)):
                topic, market, sectors, reasons = key, m, dict(effects), [why]
                break
    moved = None
    for key, pattern, needs_local, m, effects, why_up, why_down in MOVES:
        if (foreign and key != "oil") or (needs_local and not local):
            continue
        way = direction(title, pattern)
        if not way:
            continue
        moved = (key, m, effects, why_up) if way == "up" else (key, {GOOD: BAD, BAD: GOOD}.get(m or ""), _flip(effects), why_down)
        break
    # What the market actually did says more than why; otherwise an event says more than a price.
    if moved and (topic is None or moved[0] == "index"):
        topic, market, sectors, reasons = moved[0], moved[1], dict(moved[2]), [moved[3]]
    if foreign and topic != "oil":
        return None
    if topic and PROPOSED.search(title):
        reasons.insert(0, "Not certain yet.")

    named = mentioned_sectors(title) if local else []
    good, bad = bool(GOOD_WORDS.search(title)), bool(BAD_WORDS.search(title))
    tone = None if UNSURE.search(title) or good == bad else GOOD if good else BAD
    why_tone = {GOOD: "Looks like good news for {}.", BAD: "Looks like bad news for {}."}

    if topic in (None, "index") and companies and tone:
        # About a company: its sector isn't necessarily affected.
        return _result(None, {}, companies, why_tone[tone].format(companies[0]["name"]), "company", tone)
    if topic is None and companies:
        why = "A takeover can help a company grow, but it depends on the price paid." if TAKEOVER.search(title) else "No clear effect from the headline."
        return _result(None, {}, companies, why, "company", None)
    if named and topic in (None, "index"):
        way = market if topic == "index" else tone
        if way:
            sectors = {s: way for s in named}
            reasons.append(why_tone[way].format(" and ".join(named)))
            topic = topic or "sector"
    if topic is None:
        return _result(None, {}, companies, "No clear effect on share prices from the headline.", "general", None) if local else None
    return _result(market, sectors, companies, " ".join(reasons), topic, None)


def _result(market: str | None, sectors: Effects, companies: list[dict[str, Any]], why: str, topic: str, company_effect: str | None) -> dict[str, Any]:
    kinds = set(sectors.values())
    if market or company_effect:
        verdict = market or company_effect
    elif len(kinds) == 2:
        verdict = "mixed"
    else:
        verdict = kinds.pop() if kinds else "neutral"
    return {
        "effect": verdict,
        "scope": "market" if market else "sector" if sectors else "company" if companies else "none",
        "sectors": [{"name": n, "effect": e} for n, e in sorted(sectors.items(), key=lambda s: s[1] != (market or GOOD))],
        "companies": [{"symbol": c["symbol"], "name": c["name"]} for c in companies],
        "why": why,
        "topic": topic,
    }


# ---- Which listed companies does a headline name? -------------------------

ALIASES = {
    "PSO": ["PSO"], "HBL": ["HBL"], "UBL": ["UBL"], "MCB": ["MCB"], "NBP": ["NBP"], "PPL": ["PPL"], "OGDC": ["OGDC", "OGDCL"], "FFC": ["FFC"], "BOP": ["Bank of Punjab"],
    "HUBC": ["Hubco", "Hub Power"], "PTC": ["PTCL"], "KEL": ["K-Electric", "KE"], "SNGP": ["SNGPL", "Sui Northern"], "SSGC": ["SSGC", "SSGCL", "Sui Southern"],
    "COLG": ["Colgate Pakistan", "Colgate-Palmolive Pakistan"], "SYS": ["Systems Ltd", "Systems Limited"], "MEBL": ["Meezan Bank"], "MARI": ["Mari Energies", "Mari Petroleum"],
    "INDU": ["Indus Motor", "Toyota Indus"], "HCAR": ["Honda Atlas"], "PNSC": ["PNSC"], "KAPCO": ["Kapco"], "AIRLINK": ["Air Link", "Airlink"], "ILP": ["Interloop"],
    "SEARL": ["Searle"], "CNERGY": ["Cnergyico"], "NESTLE": ["Nestlé Pakistan", "Nestle Pakistan"], "ENGROH": ["Engro Holdings", "Engro Corp"], "TRG": ["TRG Pakistan"],
    "LUCK": ["Lucky Cement"], "PAEL": ["Pak Elektron", "PAEL"], "GLAXO": ["GSK Pakistan"], "PIAHCLA": ["PIA Holding"], "WAFI": ["Wafi Energy"], "HASCOL": ["Hascol"], "AVN": ["Avanceon"],
}
_TAIL = re.compile(r"\s*(\((?:Pakistan|Pak|Pvt)\)|Limited|Limted|Ltd\.?|Company|Co\.?|Corporation|XD|\(.*\))\s*\.?$", re.I)
# Their names are also ordinary phrases.
_TOO_COMMON = {"PSX", "PECO", "PSEL", "DIIL", "GUIDE", "PPP", "STL", "PKGI", "CENI"}


def company_finder(listed: list[dict[str, Any]]) -> Callable[[str], list[dict[str, Any]]]:
    """listed: [{"symbol", "name", "sector"}]. Returns a function from headline to companies named in it."""
    patterns = []
    for c in listed:
        if c["symbol"] in _TOO_COMMON or re.search(r"SUSPENDED|WINDING|\((?:Pref|GEM)|Right\b", c["name"]):
            continue
        core = re.sub(r"\s+(NON-COMPLIANT|DEFAULTER).*$", "", c["name"]).strip()
        while (shorter := _TAIL.sub("", core)) != core:
            core = shorter
        names = list(ALIASES.get(c["symbol"], []))
        if len(core.split()) >= 2:
            names.append(re.sub(r"^The ", "", core))
        names = [n for n in names if len(n.split()) >= 2 or n in ALIASES.get(c["symbol"], [])]
        if names:
            patterns.append((c, re.compile(r"(?<![\w-])(?:" + "|".join(map(re.escape, names)) + r")(?![\w-])")))

    def find(title: str) -> list[dict[str, Any]]:
        return [c for c, p in patterns if p.search(title)]

    return find
