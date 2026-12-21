# Avanza Sports — US search & AI-search landing pages (executed by build.py; uses its helpers and globals)
# Hubs: /soccer-camps/  /tennis-camps/  /summer-camps/  /madrid-experience/  /what-we-do/
# Spanish (US Hispanic families): /es/campamentos-de-futbol/  /es/campamentos-de-tenis/
# Legacy WordPress URLs kept alive: legal pages, Madrid Experience FAQs, receipts pages, category redirects, 404.

CAMPS = json.load(open(os.path.join(OUT, "content", "camps.json"), encoding="utf-8"))
RMF_REG, RNA_REG = CAMPS["rmf"]["register"], CAMPS["rna"]["register"]
CHECKED = datetime.date.fromisoformat(CAMPS["checked"]).strftime("%B %-d, %Y")
STATES = {"AK": "Alaska", "AL": "Alabama", "AZ": "Arizona", "CA": "California", "CO": "Colorado", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
          "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "KS": "Kansas", "MD": "Maryland", "MI": "Michigan", "MN": "Minnesota", "MO": "Missouri", "MT": "Montana",
          "NC": "North Carolina", "ND": "North Dakota", "NM": "New Mexico", "NV": "Nevada", "OH": "Ohio", "OR": "Oregon", "PA": "Pennsylvania", "PR": "Puerto Rico",
          "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "WA": "Washington", "WY": "Wyoming"}
RMF_LOCS = CAMPS["rmf"]["locations"]
RMF_N = len(RMF_LOCS)
RMF_STATES = sorted({l["state"] for l in RMF_LOCS})
RNA_US = CAMPS["rna"]["camps"]
RNA_STATES = sorted({c["state"] for c in RNA_US})
RNA_INTL = CAMPS["rna"]["international"]
REAL_MADRID_NEWS = [
    ("https://www.realmadrid.com/en-US/news/club/foundation/este-verano-los-clinics-de-la-fundacion-real-madrid-continuan-en-estados-unidos-24-04-2026",
     "The clinics of the Real Madrid Foundation return this summer to the United States (realmadrid.com, April 2026)"),
    ("https://www.realmadrid.com/en-US/news/club/foundation/exito-de-los-clinics-de-la-fundacion-real-madrid-a-estados-unidos-28-08-2025",
     "Real Madrid Foundation clinics successfully held in the USA (realmadrid.com, August 2025)"),
]

def drange(a, b, lang="en", year=True):
    A, B = datetime.date.fromisoformat(a), datetime.date.fromisoformat(b)
    if lang == "es":
        M = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
        return (f"{A.day}&ndash;{B.day} {M[A.month-1]} {B.year}" if A.month == B.month else f"{A.day} {M[A.month-1]} &ndash; {B.day} {M[B.month-1]} {B.year}")
    y = f", {B.year}" if year else ""
    if A.month == B.month: return f"{A.strftime('%b')} {A.day}&ndash;{B.day}{y}"
    return f"{A.strftime('%b')} {A.day} &ndash; {B.strftime('%b')} {B.day}{y}"
def where(c): return f'{esc(c["city"])}{", " + c["state"] if c.get("state") and c["state"] != "DC" else ""}'

def sched(camps, hours=True, lang="en"):
    """Dates & locations grouped by state (crawlable table, not a widget)."""
    by = {}
    for c in camps: by.setdefault(c["state"], []).append(c)
    L = {"en": ("City", "Venue", "Dates", "Daily hours", "Register", "Details &amp; registration"), "es": ("Ciudad", "Sede", "Fechas", "Horario", "Inscripci&oacute;n", "Info e inscripci&oacute;n")}[lang]
    out = []
    for st in sorted(by, key=lambda s: STATES.get(s, s)):
        rows = "".join(f'<tr><th scope="row">{esc(c["city"])}</th><td>{esc(c["venue"]) or "&mdash;"}</td><td><time datetime="{c["start"]}">{drange(c["start"], c["end"], lang, year=False) if lang == "en" else drange(c["start"], c["end"], lang)}</time></td>'
                       + (f'<td>{c["hours"].replace(":00", "").replace("am", " am").replace("pm", " pm")}</td>' if hours else "")
                       + f'<td><a href="{c["url"]}" rel="noopener" target="_blank" aria-label="{L[5]}: {esc(c["city"])}">{L[4]} &rarr;</a></td></tr>'
                       for c in sorted(by[st], key=lambda c: c["start"]))
        head = f'<tr><th scope="col">{L[0]}</th><th scope="col">{L[1]}</th><th scope="col">{L[2]}</th>' + (f'<th scope="col">{L[3]}</th>' if hours else "") + f'<th scope="col"><span class="sr-only">{L[4]}</span></th></tr>'
        out.append(f'<div class="sched-st rv"><h3>{STATES.get(st, st)}</h3><div class="sched-wrap"><table class="sched"><thead>{head}</thead><tbody>{rows}</tbody></table></div></div>')
    return "".join(out)

def events_ld(camps, prog, ages, img_file, reg_note, age_range):
    ev = []
    for c in camps:
        name = f'{prog} Camp – {c["city"]}{", " + c["state"] if c.get("state") else ""} ({"Winter" if c["start"][5:7] == "12" else "Spring" if c["start"][5:7] in ("01", "02", "03", "04") else "Summer"} {c["start"][:4] if c["start"][5:7] != "12" else c["start"][:4]})'
        loc = {"@type": "Place", "name": c["venue"] or c["city"], "address": {"@type": "PostalAddress", "addressLocality": c["city"].split(" (")[0], "addressRegion": c.get("state", ""), "addressCountry": "US" if c.get("state") else c.get("country", "")}}
        ev.append({"@type": "Event", "name": name, "startDate": c["start"], "endDate": c["end"], "eventStatus": "https://schema.org/EventScheduled",
                   "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode", "location": loc, "image": SITE + "/assets/" + img_file,
                   "description": f"Five-day {prog} camp for {ages}. {reg_note}", "organizer": {"@id": ORG_ID},
                   "offers": {"@type": "Offer", "url": c["url"], "availability": "https://schema.org/InStock", **({"price": str(CAMPS["rmf"]["price"]), "priceCurrency": "USD"} if "Soccer" in prog else {})},
                   "typicalAgeRange": age_range})
    return ev

def sources_html(items, title="Sources &amp; official references"):
    lis = "".join(f'<li><a href="{u}" rel="noopener" target="_blank">{t}</a></li>' for u, t in items)
    return f'<aside class="sources rv" aria-label="Sources"><h3>{title}</h3><ul>{lis}</ul></aside>'

def tldr(text, label="Quick answer"):
    return f'<div class="tldr rv"><b>{label}</b><p>{text}</p></div>'

def hub_page(f, crumb, title, desc, body, graph, hero_img, lang="en-US", alts=None):
    page(f, title, desc, body, [webpage_ld(f, html.unescape(crumb), desc)] + graph, preload_hero=hero_img, lang=lang, alts=alts)

HUB_ALTS_SOCCER = [("en-us", "soccer-camps.html"), ("es-us", "es-futbol.html"), ("x-default", "soccer-camps.html")]
HUB_ALTS_TENNIS = [("en-us", "tennis-camps.html"), ("es-us", "es-tenis.html"), ("x-default", "tennis-camps.html")]

# ================================================================== /soccer-camps/
SOCCER_FAQ = [
    ("Who runs the Real Madrid Foundation soccer camps in the USA?", f"<p>Avanza Sports (also known as Avanza USA) is one of the Real Madrid Foundation&rsquo;s official in-country partners for its clinics in the United States. We run Real Madrid Foundation soccer camps in {RMF_N} locations across the US and Puerto Rico, and every camp is coached by Real Madrid Foundation coaches. Registration is on <a href=\"https://rmfclinicsusa.com\">rmfclinicsusa.com</a>.</p>"),
    ("What ages are the camps for?", "<p>Boys and girls aged 5 to 17, from beginners to experienced club players. Goalkeepers are welcome and train with the group. Players are organized by age and level on the first day.</p>"),
    ("How long is a camp and what are the hours?", "<p>Each camp is a five-day day camp, usually Monday to Friday. Most camps run six hours a day, from 8:00 am to 2:00 pm or 9:00 am to 3:00 pm depending on the city; the exact schedule for each city is listed in the dates table on this page.</p>"),
    ("How much does a Real Madrid Foundation soccer camp cost?", f"<p>For summer 2027 the standard price is ${CAMPS['rmf']['price']} per player for the five-day camp, with early-registration discounts on many dates (checked on {CHECKED}). The current price for each city is shown on its registration page at <a href=\"https://rmfclinicsusa.com\">rmfclinicsusa.com</a>.</p>"),
    ("Where are the camps in 2027?", f"<p>In {RMF_N} locations across {len(RMF_STATES)} states and territories, including Seattle, San Francisco, San Diego, Phoenix, Las Vegas, Salt Lake City, Minneapolis, Kansas City, St. Louis, Nashville, Charlotte, Raleigh, Philadelphia, Pittsburgh, Washington, D.C. and three cities in Puerto Rico. The full list with venues and dates is on this page.</p>"),
    ("What makes it different from other soccer camps?", "<p>The coaching staff and the method. Sessions are led by Real Madrid Foundation coaches and follow the Foundation&rsquo;s methodology, which develops technique and game understanding while teaching values such as respect, teamwork, effort and autonomy. It is an official Real Madrid Foundation program, not a generic camp using a club name.</p>"),
    ("What is the Madrid Experience?", "<p>A trip to Madrid for players from the US camps: several times per season, groups travel to train with Real Madrid Foundation coaches at Valdebebas, play the Avanza Tournament and visit the Santiago Bernab&eacute;u. It cannot be booked directly; families receive the invitation through the camps. <a href=\"madrid-experience.html\">Learn more about the Madrid Experience</a>.</p>"),
    ("Are there winter camps?", "<p>Yes. Winter camps run during the holiday break in selected cities; for 2026 they are in San Diego (December 20&ndash;24) and Palo Alto (December 27&ndash;31).</p>"),
    ("Can my club, school or city host a camp?", "<p>Yes. Clubs, schools and parks departments can partner with us to host a Real Madrid Foundation camp. Write to <a href=\"mailto:info@avanzasports.com\">info@avanzasports.com</a> or use the collaborate form at <a href=\"https://rmfclinicsusa.com/collaborate\">rmfclinicsusa.com/collaborate</a>.</p>"),
]
_rmf_summer = [c for c in CAMPS["rmf"]["camps"] if c["start"] >= "2027-01-01"]
_rmf_winter = [c for c in CAMPS["rmf"]["camps"] if c["start"] < "2027-01-01"]
soccer = phero("soccer-camps.html", [("Home", "index.html"), ("Soccer camps", None)], "Official Real Madrid Foundation camps &middot; USA",
               'Youth soccer camps in the USA with the <span class="red">Real Madrid Foundation</span>',
               f"Five-day soccer camps for boys and girls aged 5&ndash;17 in {RMF_N} locations across the United States and Puerto Rico, coached by Real Madrid Foundation coaches and run by Avanza Sports, an official partner of the Foundation.",
               "rmf-coach.jpg", f'<div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="#schedule">See 2027 dates &amp; cities {ARR}</a><a class="btn btn-ghost" href="{RMF_REG}" rel="noopener" target="_blank">Register at rmfclinicsusa.com</a></div>',
               "Real Madrid Foundation coach with young players at a US camp") + f'''
<section class="sec"><div class="wrap">
  {tldr(f"Avanza Sports runs official <strong>Real Madrid Foundation soccer camps</strong> in {RMF_N} locations across the USA and Puerto Rico. Camps are five-day day camps for boys and girls aged 5&ndash;17 (players and goalkeepers, all levels), six hours a day, coached by Real Madrid Foundation coaches. Summer 2027 camps run from late May to early August; the standard price is ${CAMPS['rmf']['price']} with early-registration discounts. Register at rmfclinicsusa.com.")}
  <div class="split2" style="margin-top:80px">
    <div><span class="eyebrow">At a glance</span><h2 class="split">The camp, <span class="red">in numbers</span></h2>
      {facts_dl([("Who", "Boys &amp; girls aged 5&ndash;17, field players and goalkeepers, all levels"), ("Format", "Five-day day camp, usually Monday&ndash;Friday"), ("Daily hours", "Six hours a day: 8 am&ndash;2 pm or 9 am&ndash;3 pm, by city"), ("Coaches", "Real Madrid Foundation coaches"), ("Method", "The Real Madrid Foundation methodology: soccer and values"), ("Locations", f"{RMF_N} locations in {len(RMF_STATES)} states &amp; territories"), ("Summer 2027", f"Late May &ndash; early August &middot; ${CAMPS['rmf']['price']} standard price"), ("Winter 2026", "San Diego &amp; Palo Alto (holiday break)"), ("Register", '<a href="https://rmfclinicsusa.com">rmfclinicsusa.com</a>')])}
    </div>
    <figure class="media rv-img">{img("rmf-kids.jpg", "Three young players clapping at a Real Madrid Foundation soccer camp")}</figure>
  </div>
</div></section>
<section class="sec stone"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Why families choose it</span><h2 class="split">What makes a Real Madrid Foundation camp <span class="red">different</span></h2></div></div>
  <div class="feats">
    <div class="feat rv"><span class="n">01</span><h3>Real Madrid Foundation coaches</h3><p>Every camp is led by coaches of the Real Madrid Foundation, who run all field activities and give each player direct feedback.</p></div>
    <div class="feat rv"><span class="n">02</span><h3>An official methodology</h3><p>The Foundation&rsquo;s methodology develops technique, decision-making and teamwork, and uses soccer to teach values like respect, effort and autonomy.</p></div>
    <div class="feat rv"><span class="n">03</span><h3>Groups by age and level</h3><p>Players are grouped by age and ability on day one, so beginners and club players both get the right challenge.</p></div>
    <div class="feat rv"><span class="n">04</span><h3>A pathway beyond camp</h3><p>Camp players can travel to Madrid with the <a class="link" href="madrid-experience.html">Madrid Experience</a> and compete in international youth tournaments in Spain.</p></div>
  </div>
</div></section>
<section class="sec" id="schedule" aria-labelledby="sched-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Dates &amp; locations</span><h2 id="sched-h" class="split">Summer 2027 camps <span class="red">by state</span></h2>
    <p class="lead rv">{len(_rmf_summer)} camp weeks published so far. Dates and venues as listed on rmfclinicsusa.com on {CHECKED}; always confirm on the city page before you book.</p></div>
    <a class="btn btn-red" href="{RMF_REG}" rel="noopener" target="_blank">Register now {ARR}</a></div>
  <div class="sched-grid">{sched(_rmf_summer)}</div>
  <div class="head-row" style="margin-top:90px"><div><span class="eyebrow">Holiday break</span><h2 class="split">Winter camps 2026</h2></div></div>
  <div class="sched-grid">{sched(_rmf_winter)}</div>
  <div class="cities rv"><h3>All Real Madrid Foundation camp locations in the USA</h3><ul>{"".join(f'<li><a href="{l["url"]}" rel="noopener" target="_blank">{esc(l["city"])}, {l["state"]}</a></li>' for l in sorted(RMF_LOCS, key=lambda l: (STATES.get(l["state"], l["state"]), l["city"])))}</ul></div>
</div></section>
<section class="sec void"><div class="wrap split2">
  <div><span class="eyebrow">The pathway</span><h2 class="split">From your local camp to <span class="red">Madrid</span></h2>
    <ol class="steps-list rv"><li><b>Real Madrid Foundation camp</b><span>A week of training with Foundation coaches in your city.</span></li><li><b>Madrid Experience</b><span>Several trips per season to train with Foundation coaches at Valdebebas and live the city&rsquo;s soccer culture.</span></li><li><b>International tournaments</b><span>Teams compete at youth tournaments in Spain such as the Donosti Cup.</span></li><li><b>Player report</b><span>Players receive an individual report after the tournament.</span></li></ol>
    <div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="madrid-experience.html">The Madrid Experience {ARR}</a><a class="btn btn-ghost" href="football-tournaments.html">Youth tournaments</a></div></div>
  <figure class="media rv-img">{img("rmf-madrid.jpg", "Players with Real Madrid Foundation coaches at Valdebebas during the Madrid Experience")}</figure>
</div></section>
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">Official partner</span><h2 class="split">13+ years running <span class="red">Foundation camps</span></h2>
    <p class="lead rv">The Real Madrid Foundation runs its US clinics together with a small group of in-country partners, and Avanza Sports is one of them. Our camps reach more than 6,500 players a season across the Americas, and the same team organizes the Madrid Experience and international tournaments in Spain.</p>
    {sources_html(REAL_MADRID_NEWS + [("https://rmfclinicsusa.com/dates-and-locations", "Dates &amp; locations, Real Madrid Foundation Soccer Camps USA (rmfclinicsusa.com)")])}</div>
  <figure class="media rv-img">{img("rmf-girls.jpg", "Two girls celebrating at a Real Madrid Foundation soccer camp")}</figure>
</div></section>
{faq_html(SOCCER_FAQ, 'Soccer camps <span class="red">FAQ</span>', "FAQ", "Straight answers for parents comparing summer soccer camps.", dark=True)}
{cta('Find your <span class="outline">camp week</span>', f"Pick a city, check the dates and save your spot on the official registration site.", "Ask our team")}'''
soccer_ld = [crumbs_ld([("Home", "index.html"), ("Soccer camps", None)], "soccer-camps.html"), faq_ld(SOCCER_FAQ, "soccer-camps.html"),
             service_ld("soccer-camps.html", "Real Madrid Foundation Soccer Camps USA", f"Five-day youth soccer camps for boys and girls aged 5–17 in {RMF_N} US locations, coached by Real Madrid Foundation coaches.",
                        [{"@type": "State", "name": STATES.get(s, s)} for s in RMF_STATES], "Youth soccer camp",
                        {"audience": {"@type": "PeopleAudience", "suggestedMinAge": 5, "suggestedMaxAge": 17}, "brand": {"@type": "Brand", "name": "Real Madrid Foundation"},
                         "offers": {"@type": "Offer", "price": str(CAMPS["rmf"]["price"]), "priceCurrency": "USD", "url": RMF_REG, "category": "Five-day day camp"}})] + events_ld(CAMPS["rmf"]["camps"], "Real Madrid Foundation Soccer", "boys and girls aged 5–17", "rmf-coach.jpg", "Coached by Real Madrid Foundation coaches; organized by Avanza Sports.", "5-17")
hub_page("soccer-camps.html", "Soccer camps", "Real Madrid Foundation Soccer Camps USA 2027 | Ages 5–17",
         f"Official Real Madrid Foundation soccer camps for boys and girls 5–17 in {RMF_N} US cities. Five-day camps led by Foundation coaches. See 2027 dates, prices and FAQ.",
         soccer, soccer_ld, "rmf-coach.jpg", alts=HUB_ALTS_SOCCER)

# ================================================================== /tennis-camps/
TENNIS_FAQ = [
    ("Who runs the Rafa Nadal Academy tennis camps on rafanadalacademycampusa.com?", "<p>Avanza Sports organizes the Rafa Nadal Academy camps listed on <a href=\"https://rafanadalacademycampusa.com\">rafanadalacademycampusa.com</a> in the United States, Puerto Rico and Latin America. The camps are coached by official Rafa Nadal Academy coaches using the Academy&rsquo;s methodology.</p>"),
    ("What ages are the junior camps for?", "<p>Junior camps are for players aged 8 to 17. Players state their level when they register and are grouped by level; the head coach can adjust groups after the first session.</p>"),
    ("Is there a camp for adults?", "<p>Yes. Adult camps are built for league, club and tournament players (check each city page for adult sessions): two hours a day from Monday to Thursday, eight hours in total, focused on technique, tactics, mindset and performance.</p>"),
    ("How long is a junior camp?", "<p>Five days. Players work on technique, tactics, physical skills and the mental side of competing, and receive an individual player assessment report at the end of the week.</p>"),
    ("How many players are there per court?", "<p>Groups are kept small, with a maximum of four players per court and a Rafa Nadal Academy coach on every court.</p>"),
    ("Where are the tennis camps?", f"<p>In {len(RNA_US)} camp weeks across {len(RNA_STATES)} states and territories, including Los Angeles, San Diego, the San Francisco Bay Area, Seattle, Portland, Phoenix, Las Vegas, Denver, Dallas, Houston, Austin, San Antonio, Chicago, Minneapolis, St. Louis, Kansas City, Atlanta, Miami, Orlando, Nashville, Philadelphia, Pittsburgh, the Washington, D.C. area and Puerto Rico. Camps also run in ten cities across Latin America.</p>"),
    ("Can a junior player train at the Academy in Mallorca?", "<p>Yes. Each junior camp recognizes a standout player with a training week at the Rafa Nadal Academy in Mallorca, and families can also book the International Tennis Experience: six days of training at the Academy plus top-tier tournament tickets.</p>"),
    ("Do you also run padel camps?", "<p>Yes. <a href=\"padel-camps.html\">Rafa Nadal Academy Padel Camps</a> run in Chicago, Washington, D.C., Denver and Boston, with small groups led by coaches trained in Rodri Ovide&rsquo;s methodology.</p>"),
    ("How do I register?", "<p>Choose a city in the table on this page and register on its page at <a href=\"https://rafanadalacademycampusa.com\">rafanadalacademycampusa.com</a>. Questions: <a href=\"mailto:info@rafanadalacademycampusa.com\">info@rafanadalacademycampusa.com</a>.</p>"),
]
_rna_main = [c for c in RNA_US if c["start"] >= "2027-04-01"]
_rna_other = [c for c in RNA_US if c["start"] < "2027-04-01"]
tennis = phero("tennis-camps.html", [("Home", "index.html"), ("Tennis camps", None)], "Official Rafa Nadal Academy camps &middot; USA",
               'Junior &amp; adult tennis camps with the <span class="red">Rafa Nadal Academy</span>',
               f"Five-day junior tennis camps for ages 8&ndash;17 and adult camps in {len(RNA_US)} camp weeks across the US and Puerto Rico, coached by official Rafa Nadal Academy coaches and organized by Avanza Sports.",
               "junior-group.jpg", f'<div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="#schedule">See 2027 dates &amp; cities {ARR}</a><a class="btn btn-ghost" href="{RNA_REG}" rel="noopener" target="_blank">Register at rafanadalacademycampusa.com</a></div>',
               "Junior players celebrating at a Rafa Nadal Academy tennis camp") + f'''
<section class="sec"><div class="wrap">
  {tldr(f"Avanza Sports organizes official <strong>Rafa Nadal Academy tennis camps</strong> across the USA and Puerto Rico: five-day junior camps for ages 8&ndash;17 grouped by level, and adult camps of two hours a day (Monday&ndash;Thursday). Coaching follows the Rafa Nadal Academy methodology with up to four players per court, and juniors get an individual assessment report. Summer 2027 camps run from late May to August, with winter and spring weeks in Florida, Texas, Illinois and California. Register at rafanadalacademycampusa.com.")}
  <div class="split2" style="margin-top:80px">
    <div><span class="eyebrow">At a glance</span><h2 class="split">Junior and adult <span class="red">camps</span></h2>
      {facts_dl([("Juniors", "Ages 8&ndash;17, five-day camp, grouped by level"), ("Adults", "2 hours a day, Monday&ndash;Thursday (8 hours in total)"), ("Coaches", "Official Rafa Nadal Academy coaches"), ("Ratio", "Up to 4 players per court"), ("At the end", "Individual player assessment report (juniors)"), ("Locations", f"{len(RNA_US)} camp weeks in {len(RNA_STATES)} states &amp; territories + 10 Latin American cities"), ("Season", "Summer 2027 (May&ndash;Aug) plus winter &amp; spring weeks"), ("Register", '<a href="https://rafanadalacademycampusa.com">rafanadalacademycampusa.com</a>')])}
    </div>
    <figure class="media rv-img">{img("rna-coach.jpg" if os.path.exists(os.path.join(OUT, "assets", "rna-coach.jpg")) else "junior-group.jpg", "Rafa Nadal Academy coach working with a junior player")}</figure>
  </div>
</div></section>
<section class="sec stone"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">The method</span><h2 class="split">Modern, creative <span class="red">tennis</span></h2></div></div>
  <div class="feats">
    <div class="feat rv"><span class="n">01</span><h3>The Academy&rsquo;s methodology</h3><p>Built on the experience of Rafa Nadal and his team on the ATP Tour: an attacking, technically and tactically complete, forward-playing game.</p></div>
    <div class="feat rv"><span class="n">02</span><h3>Feedback &amp; individualization</h3><p>Small groups and constant coach feedback so every player knows what to work on, during camp and after it.</p></div>
    <div class="feat rv"><span class="n">03</span><h3>Learning to compete</h3><p>Match play and the mental side of competing: focus, emotional control and handling pressure, with Rafa&rsquo;s values on and off the court.</p></div>
    <div class="feat rv"><span class="n">04</span><h3>A path to Mallorca</h3><p>Standout juniors can train at the Rafa Nadal Academy in Mallorca, and families can join the International Tennis Experience.</p></div>
  </div>
</div></section>
<section class="sec" id="schedule" aria-labelledby="sched-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Dates &amp; locations</span><h2 id="sched-h" class="split">Summer 2027 tennis camps <span class="red">by state</span></h2>
    <p class="lead rv">Dates and venues as listed on rafanadalacademycampusa.com on {CHECKED}; confirm on the city page before you book.</p></div>
    <a class="btn btn-red" href="{RNA_REG}" rel="noopener" target="_blank">Register now {ARR}</a></div>
  <div class="sched-grid">{sched(_rna_main, hours=False)}</div>
  <div class="head-row" style="margin-top:90px"><div><span class="eyebrow">Holiday &amp; spring break</span><h2 class="split">Winter &amp; spring camps</h2></div></div>
  <div class="sched-grid">{sched(_rna_other, hours=False)}</div>
  <div class="cities rv"><h3>Rafa Nadal Academy camps in Latin America</h3><ul>{"".join(f'<li><a href="{c["url"]}" rel="noopener" target="_blank">{esc(c["city"])}, {esc(c["country"])}</a> <small>{drange(c["start"], c["end"])}</small></li>' for c in sorted(RNA_INTL, key=lambda c: c["start"]))}</ul></div>
</div></section>
<section class="sec void"><div class="wrap split2">
  <div><span class="eyebrow">Beyond camp</span><h2 class="split">Train where the <span class="red">champions</span> train</h2>
    <p class="lead rv">The International Tennis Experience combines six days of training at the Rafa Nadal Academy in Mallorca with top-tier tickets at Roland Garros, the Barcelona Open or the Madrid Open. For adults, <a class="link" href="avanza-tennis-club.html">Avanza Tennis Club</a> organizes premium trips to the world&rsquo;s great tournaments.</p>
    <div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="https://rafanadalacademycampusa.com/experience" rel="noopener" target="_blank">International Tennis Experience {ARR}</a><a class="btn btn-ghost" href="padel-camps.html">Padel camps</a></div></div>
  <figure class="media rv-img">{img("exp-paris.jpg", "Center court at Roland Garros")}</figure>
</div></section>
{faq_html(TENNIS_FAQ, 'Tennis camps <span class="red">FAQ</span>', "FAQ", "Everything parents and adult players ask before booking.", dark=False)}
{cta('Your best <span class="outline">tennis summer</span>', "Pick a city and a week, and register on the official camp site. Our team answers any question.", "Ask our team")}'''
tennis_ld = [crumbs_ld([("Home", "index.html"), ("Tennis camps", None)], "tennis-camps.html"), faq_ld(TENNIS_FAQ, "tennis-camps.html"),
             service_ld("tennis-camps.html", "Rafa Nadal Academy Tennis Camps USA", "Five-day junior tennis camps (ages 8–17) and adult tennis camps coached by official Rafa Nadal Academy coaches across the US, Puerto Rico and Latin America.",
                        [{"@type": "State", "name": STATES.get(s, s)} for s in RNA_STATES] + [{"@type": "Country", "name": n} for n in sorted({c["country"] for c in RNA_INTL})], "Tennis camp",
                        {"audience": {"@type": "PeopleAudience", "suggestedMinAge": 8}, "brand": {"@type": "Brand", "name": "Rafa Nadal Academy"},
                         })] + events_ld(RNA_US, "Rafa Nadal Academy Tennis", "juniors aged 8–17 and adults", "junior-group.jpg", "Coached by official Rafa Nadal Academy coaches; organized by Avanza Sports.", "8-17")
hub_page("tennis-camps.html", "Tennis camps", "Rafa Nadal Academy Tennis Camps USA 2027 | Juniors & Adults",
         f"Official Rafa Nadal Academy tennis camps across the US: five-day junior camps (ages 8–17) and adult camps, max 4 players per court. 2027 dates, cities and FAQ.",
         tennis, tennis_ld, "junior-group.jpg", alts=HUB_ALTS_TENNIS)

# ================================================================== /summer-camps/
def _norm(c): return c.split(" (")[0].replace("Washington, D.C. area", "Washington, D.C.").replace("San Francisco Bay Area", "San Francisco").replace("Los Angeles North", "Los Angeles").replace("St. Louis", "St. Louis").strip()
US_CITIES = len({_norm(l["city"]) for l in RMF_LOCS} | {_norm(c["city"]) for c in RNA_US})
_months = {}
for c in CAMPS["rmf"]["camps"] + RNA_US:
    if c["start"] >= "2027-05-01" and c["start"] < "2027-09-01": _months[c["start"][5:7]] = _months.get(c["start"][5:7], 0) + 1
SUMMER_FAQ = [
    ("When do summer camps open for registration?", "<p>Summer camp dates are published in the fall; Real Madrid Foundation camps for summer 2027 were announced in November 2026 and registration is open now. Many cities offer early-registration discounts, and popular weeks fill up early.</p>"),
    ("What is the best age to start a sports camp?", "<p>Our soccer camps accept players from age 5 and our junior tennis camps from age 8. Groups are organized by age and level, so first-timers and experienced players both progress.</p>"),
    ("Are these day camps or overnight camps?", "<p>All the US camps on this page are day camps: players train during the day and go home in the evening. Residential experiences are available in Spain through the Madrid Experience (soccer) and the International Tennis Experience (tennis).</p>"),
    ("Can my child do both soccer and tennis?", "<p>Yes. Soccer and tennis camps run on different weeks in many cities, so a player can combine a Real Madrid Foundation soccer camp and a Rafa Nadal Academy tennis camp in the same summer.</p>"),
    ("Which cities have both soccer and tennis camps?", f"<p>Both programs run in {', '.join(sorted({c['city'] for c in CAMPS['rmf']['camps']} & {c['city'].split(' (')[0] for c in RNA_US}))}, among others.</p>"),
]
summer = phero("summer-camps.html", [("Home", "index.html"), ("Summer camps 2027", None)], "Summer 2027 &middot; Ages 5&ndash;17",
               'Summer sports camps 2027 for kids &amp; teens in the <span class="red">USA</span>',
               f"Official Real Madrid Foundation soccer camps and Rafa Nadal Academy tennis camps in {US_CITIES} US cities and Puerto Rico this summer. Five-day day camps, elite coaching and a pathway to train in Spain.",
               "rmf-girls.jpg", "", "Girls celebrating at a summer soccer camp") + f'''
<section class="sec"><div class="wrap">
  {tldr(f"For summer 2027, Avanza Sports runs {len(_rmf_summer)} Real Madrid Foundation soccer camp weeks (ages 5&ndash;17) and {len(_rna_main)} Rafa Nadal Academy tennis camp weeks (juniors 8&ndash;17 and adults) across the United States and Puerto Rico, from late May to mid-August. All are five-day day camps with official coaches from each organization.")}
  <div class="duo">
    <a class="duo-card rv" href="soccer-camps.html"><figure>{img("rmf-coach.jpg", "Real Madrid Foundation soccer camp")}</figure><div><span class="eyebrow">Soccer &middot; Ages 5&ndash;17</span><h2>Real Madrid Foundation Soccer Camps</h2><p>{len(_rmf_summer)} camp weeks in {RMF_N} locations. Coached by Real Madrid Foundation coaches.</p><span class="btn btn-red">Soccer dates {ARR}</span></div></a>
    <a class="duo-card rv" href="tennis-camps.html"><figure>{img("junior-group.jpg", "Rafa Nadal Academy tennis camp")}</figure><div><span class="eyebrow">Tennis &middot; Juniors 8&ndash;17 &amp; adults</span><h2>Rafa Nadal Academy Tennis Camps</h2><p>{len(_rna_main)} camp weeks this summer. Coached by official Rafa Nadal Academy coaches.</p><span class="btn btn-red">Tennis dates {ARR}</span></div></a>
  </div>
</div></section>
<section class="sec stone"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Summer calendar</span><h2 class="split">Camp weeks <span class="red">by month</span></h2></div></div>
  {kpis([(str(_months.get(m, 0)), n) for m, n in (("05", "Late May"), ("06", "June"), ("07", "July"), ("08", "August"))])}
  <p class="lead rv" style="margin-top:40px">June and July are the busiest months. If you are planning around school calendars, the earliest weeks start in the last week of May and the latest finish in mid-August.</p>
</div></section>
{faq_html(SUMMER_FAQ, 'Summer camps <span class="red">FAQ</span>', "FAQ", dark=True)}
{cta('Plan your <span class="outline">summer</span>', "Tell us your city and your child&rsquo;s age and we&rsquo;ll point you to the best week.", "Ask our team")}'''
hub_page("summer-camps.html", "Summer camps 2027", "Summer Sports Camps 2027 for Kids in the USA | Soccer & Tennis",
         f"Summer 2027 soccer and tennis camps for kids and teens in {US_CITIES} US cities: Real Madrid Foundation soccer camps (5–17) and Rafa Nadal Academy tennis camps (8–17).",
         summer, [crumbs_ld([("Home", "index.html"), ("Summer camps 2027", None)], "summer-camps.html"), faq_ld(SUMMER_FAQ, "summer-camps.html"),
                  {"@type": "ItemList", "name": "Summer sports camps 2027 by Avanza Sports", "itemListElement": [{"@type": "ListItem", "position": 1, "url": url("soccer-camps.html"), "name": "Real Madrid Foundation Soccer Camps USA"}, {"@type": "ListItem", "position": 2, "url": url("tennis-camps.html"), "name": "Rafa Nadal Academy Tennis Camps USA"}]}],
         "rmf-girls.jpg")

# ================================================================== /madrid-experience/
MADRID_FAQ = [
    ("What is the Madrid Experience?", "<p>A soccer trip to Madrid for players from the Real Madrid Foundation camps in the USA. Groups train with Real Madrid Foundation coaches at Valdebebas, play the Avanza Tournament, attend an official LaLiga match and tour the Santiago Bernab&eacute;u and the Metropolitano stadium, with values education and cultural activities throughout the week.</p>"),
    ("How do players join?", "<p>The Madrid Experience cannot be booked directly. Families of players from the US camps receive the invitation through the camps, and several trips are organized each season.</p>"),
    ("How many players travel each season?", "<p>Around 800 players per season, across about nine trips.</p>"),
    ("Can my child travel without a parent?", "<p>Yes. Avanza Sports provides chaperones 24/7 during the program, with airport pick-up on arrival day and drop-off on departure day. Detailed travel information is in the <a href=\"faqs.html\">Madrid Experience FAQ</a>.</p>"),
    ("Can families come too?", "<p>Yes. Families can travel with a Family Package that includes activities in Madrid while players train, and a Family Day during the week. See the <a href=\"me-recreational-faqs.html\">recreational program FAQ</a>.</p>"),
]
madrid = phero("madrid-experience.html", [("Home", "index.html"), ("Soccer camps", "soccer-camps.html"), ("Madrid Experience", None)], "Real Madrid Foundation &middot; Spain",
               'The Madrid Experience: train in <span class="red">Madrid</span>',
               "A week in Madrid with Real Madrid Foundation coaches for players from our US soccer camps: training at Valdebebas, the Avanza Tournament, an official LaLiga match and stadium tours.",
               "rmf-madrid.jpg", "", "Players with coaches at Valdebebas during the Madrid Experience") + f'''
<section class="sec"><div class="wrap">
  {tldr("The Madrid Experience is a soccer trip to Madrid for players from the Real Madrid Foundation camps in the USA, organized by Avanza Sports several times per season (around 800 players a year). It includes training with Real Madrid Foundation coaches at Valdebebas, the Avanza Tournament, an official LaLiga match and visits to the Santiago Bern&aacute;beu and the Metropolitano. It is by invitation through the US camps and cannot be booked directly.".replace("Bern&aacute;beu", "Bernab&eacute;u"))}
  <ol class="timeline" style="margin-top:80px">
    <li class="rv"><b>Valdebebas</b><span>Training sessions with Real Madrid Foundation coaches.</span></li>
    <li class="rv"><b>Avanza Tournament</b><span>Compete with players from around the world.</span></li>
    <li class="rv"><b>LaLiga match</b><span>Attend an official LaLiga match.</span></li>
    <li class="rv"><b>Bernab&eacute;u tour</b><span>Tour the Santiago Bernab&eacute;u stadium.</span></li>
    <li class="rv"><b>Metropolitano</b><span>A Metropolitano Stadium experience.</span></li>
  </ol>
</div></section>
<section class="sec stone"><div class="wrap split2">
  <div><span class="eyebrow">For families</span><h2 class="split">Everything taken care of</h2>
    <ul class="checks rv"><li>24/7 chaperones, airport pick-up and drop-off</li><li>Players&rsquo; residence in Madrid</li><li>Family Package and Family Day for parents who travel</li><li>Detailed travel FAQ and itinerary before you fly</li></ul>
    <div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="faqs.html">Travel FAQ {ARR}</a><a class="btn btn-line" href="me-recreational-faqs.html">Family program FAQ</a></div></div>
  <figure class="media rv-img">{img("rmf-boy.jpg", "Young player pointing during a training session")}</figure>
</div></section>
{faq_html(MADRID_FAQ, 'Madrid Experience <span class="red">FAQ</span>', "FAQ", dark=True)}
{cta('Start at a <span class="outline">US camp</span>', "The road to Madrid starts at a Real Madrid Foundation camp in your city.", "Ask our team")}'''
hub_page("madrid-experience.html", "Madrid Experience", "Madrid Experience | Real Madrid Foundation Soccer Trip to Madrid",
         "A week in Madrid for players from our Real Madrid Foundation soccer camps in the USA: Valdebebas training, the Avanza Tournament, a LaLiga match and tours.",
         madrid, [crumbs_ld([("Home", "index.html"), ("Soccer camps", "soccer-camps.html"), ("Madrid Experience", None)], "madrid-experience.html"), faq_ld(MADRID_FAQ, "madrid-experience.html"),
                  service_ld("madrid-experience.html", "Madrid Experience", "Soccer trip to Madrid with Real Madrid Foundation coaches for players from the US camps.", ["Spain"], "Youth soccer travel program")],
         "rmf-madrid.jpg")

# ================================================================== /what-we-do/  (sports company / agency intent)
WWD_FAQ = [
    ("What kind of company is Avanza Sports?", "<p>A sports management and experiences company founded in 2013 and registered in Wilmington, Delaware. We design and run youth camps, sports trips, international tournaments and player representation, in partnership with the Real Madrid Foundation and the Rafa Nadal Academy.</p>"),
    ("Is Avanza Sports a sports agency?", "<p>In part. Avanza Talent, our representation division, manages and promotes tennis players such as Niko S&aacute;nchez and Pablo Llamas. Most of our work, though, is running programs: camps, experiences and events for players, families, clubs and brands.</p>"),
    ("Who does Avanza Sports work with?", "<p>Families and players, youth clubs and schools that host camps, parks and recreation departments, and brands. Our long-standing partners are the Real Madrid Foundation and the Rafa Nadal Academy.</p>"),
    ("Where does Avanza Sports operate?", "<p>Across the United States and Puerto Rico, Latin America (Mexico, Costa Rica, Ecuador, Peru, Colombia, Chile, Argentina, Panama, Paraguay, Uruguay and the Dominican Republic), Spain and the Middle East.</p>"),
]
WWD = [("soccer-camps.html", "rmf-coach.jpg", "Youth soccer camps", "Official Real Madrid Foundation soccer camps for ages 5&ndash;17 in 50+ US locations."),
       ("tennis-camps.html", "junior-group.jpg", "Tennis camps", "Rafa Nadal Academy junior and adult tennis camps across the US and Latin America."),
       ("padel-camps.html", "padel-woman.jpg", "Padel camps", "Rafa Nadal Academy Padel Camps with a high-performance method."),
       ("madrid-experience.html", "rmf-madrid.jpg", "Sports travel", "The Madrid Experience, the International Tennis Experience and Grand Slam trips."),
       ("football-tournaments.html", "tour-girls.jpg", "Youth tournaments", "Teams to the Donosti Cup, MIC Football and MadCup, fully managed."),
       ("avanza-talent.html", "talent-pablo.jpg", "Player representation", "Avanza Talent manages and promotes professional and junior tennis players.")]
wwd = phero("what-we-do.html", [("Home", "index.html"), ("What we do", None)], "Sports management &middot; Since 2013",
            'A sports company built around <span class="red">players</span>',
            "Avanza Sports designs and runs camps, sports trips, youth tournaments and player representation in the United States, Latin America and Spain, with the Real Madrid Foundation and the Rafa Nadal Academy.",
            "team-group.jpg", "", "The Avanza Sports team") + f'''
<section class="sec"><div class="wrap">
  {tldr("Avanza Sports is a US sports management and experiences company (founded 2013, Wilmington, Delaware). It runs official Real Madrid Foundation soccer camps and Rafa Nadal Academy tennis and padel camps, sports trips to Spain, international youth tournaments and the Avanza Talent player-representation division, reaching more than 15,000 players a season.")}
  <div class="svc-grid">{"".join(f'<a class="svc rv" href="{h}"><figure>{img(im, t)}</figure><div><h2>{t}</h2><p>{d}</p><span class="go">{ARR}</span></div></a>' for h, im, t, d in WWD)}</div>
</div></section>
<section class="sec stone"><div class="wrap split2">
  <div><span class="eyebrow">For clubs, schools &amp; brands</span><h2 class="split">Host a camp. <span class="red">Build a program.</span></h2>
    <p class="lead rv">We partner with clubs, schools, cities and brands to bring Real Madrid Foundation and Rafa Nadal Academy programs to their communities, and we design custom sports experiences and corporate events.</p>
    <div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="contact.html">Talk to us {ARR}</a></div></div>
  <figure class="media rv-img">{img("corporate-event.jpg", "Avanza Sports partnership event")}</figure>
</div></section>
{faq_html(WWD_FAQ, 'About the <span class="red">company</span>', "FAQ", dark=True)}
{cta()}'''
hub_page("what-we-do.html", "What we do", "What We Do | Sports Management, Camps & Events Company | Avanza Sports",
         "Avanza Sports is a US sports management company: Real Madrid Foundation soccer camps, Rafa Nadal Academy tennis camps, sports trips, tournaments and talent.",
         wwd, [crumbs_ld([("Home", "index.html"), ("What we do", None)], "what-we-do.html"), faq_ld(WWD_FAQ, "what-we-do.html"),
               {"@type": "ItemList", "name": "Avanza Sports services", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": html.unescape(t), "url": url(h)} for i, (h, _, t, _) in enumerate(WWD)]}],
         "team-group.jpg")

# ================================================================== Spanish landing pages (US Hispanic families)
ES_FUT_FAQ = [
    ("&iquest;Qui&eacute;n organiza los campamentos de la Fundaci&oacute;n Real Madrid en Estados Unidos?", f"<p>Avanza Sports (Avanza USA) es uno de los socios oficiales de la Fundaci&oacute;n Real Madrid para sus clinics en Estados Unidos. Organizamos campamentos en {RMF_N} sedes de EE. UU. y Puerto Rico, siempre con entrenadores de la Fundaci&oacute;n Real Madrid. La inscripci&oacute;n se hace en <a href=\"https://rmfclinicsusa.com/es\">rmfclinicsusa.com</a>.</p>"),
    ("&iquest;Para qu&eacute; edades son?", "<p>Para ni&ntilde;os y ni&ntilde;as de 5 a 17 a&ntilde;os, de todos los niveles, jugadores de campo y porteros.</p>"),
    ("&iquest;Cu&aacute;nto dura y cu&aacute;l es el horario?", "<p>Cinco d&iacute;as, normalmente de lunes a viernes, seis horas al d&iacute;a (de 8:00 a 14:00 o de 9:00 a 15:00 seg&uacute;n la ciudad).</p>"),
    ("&iquest;Cu&aacute;nto cuesta?", f"<p>Para el verano de 2027 el precio general es de {CAMPS['rmf']['price']} USD por jugador, con descuentos por inscripci&oacute;n anticipada en muchas fechas. El precio actualizado de cada ciudad est&aacute; en su p&aacute;gina de inscripci&oacute;n.</p>"),
    ("&iquest;Qu&eacute; es la Madrid Experience?", "<p>Un viaje a Madrid para jugadores de los campamentos de EE. UU.: entrenamientos con entrenadores de la Fundaci&oacute;n Real Madrid en Valdebebas, el Avanza Tournament, un partido oficial de LaLiga y visitas al Santiago Bernab&eacute;u y al Metropolitano. No se reserva directamente: la invitaci&oacute;n llega a trav&eacute;s de los campamentos.</p>"),
]
es_fut = phero("es-futbol.html", [("Inicio", "index.html"), ("Campamentos de f&uacute;tbol", None)], "Campamentos oficiales &middot; Estados Unidos",
               'Campamentos de f&uacute;tbol de la <span class="red">Fundaci&oacute;n Real Madrid</span> en Estados Unidos',
               f"Campamentos de cinco d&iacute;as para ni&ntilde;os y ni&ntilde;as de 5 a 17 a&ntilde;os en {RMF_N} sedes de EE. UU. y Puerto Rico, con entrenadores de la Fundaci&oacute;n Real Madrid. Organizados por Avanza Sports, socio oficial de la Fundaci&oacute;n.",
               "rmf-coach.jpg", f'<div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="#fechas">Fechas 2027 {ARR}</a><a class="btn btn-ghost" href="https://rmfclinicsusa.com/es" rel="noopener" target="_blank">Inscripci&oacute;n</a></div>',
               "Entrenador de la Fundación Real Madrid con jugadores") + f'''
<section class="sec"><div class="wrap">
  {tldr(f"Avanza Sports organiza campamentos oficiales de f&uacute;tbol de la <strong>Fundaci&oacute;n Real Madrid</strong> en {RMF_N} sedes de Estados Unidos y Puerto Rico: cinco d&iacute;as, seis horas diarias, para ni&ntilde;os y ni&ntilde;as de 5 a 17 a&ntilde;os, con entrenadores de la Fundaci&oacute;n. El verano de 2027 va de finales de mayo a principios de agosto; precio general {CAMPS['rmf']['price']} USD con descuentos por inscripci&oacute;n anticipada.", "Respuesta r&aacute;pida")}
</div></section>
<section class="sec stone" id="fechas"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Fechas y sedes</span><h2 class="split">Verano 2027 <span class="red">por estado</span></h2><p class="lead rv">Seg&uacute;n rmfclinicsusa.com a {CAMPS["checked"]}. Confirma siempre en la p&aacute;gina de cada ciudad.</p></div></div>
  <div class="sched-grid">{sched(_rmf_summer, lang="es")}</div>
</div></section>
{faq_html(ES_FUT_FAQ, 'Preguntas <span class="red">frecuentes</span>', "FAQ", dark=True)}
<section class="sec"><div class="wrap"><p class="lead">&iquest;Prefieres ingl&eacute;s? <a class="link" href="soccer-camps.html">Real Madrid Foundation Soccer Camps USA</a> &middot; &iquest;Tenis? <a class="link" href="es-tenis.html">Campamentos de tenis Rafa Nadal Academy</a></p></div></section>'''
page("es-futbol.html", "Campamentos de fútbol Fundación Real Madrid en EE. UU. 2027",
     f"Campamentos oficiales de la Fundación Real Madrid para niños de 5 a 17 años en {RMF_N} sedes de EE. UU. y Puerto Rico. Fechas 2027, precios y preguntas.",
     es_fut, [webpage_ld("es-futbol.html", "Campamentos de fútbol Fundación Real Madrid en EE. UU.", "Campamentos oficiales de la Fundación Real Madrid en Estados Unidos.") | {"inLanguage": "es"},
              crumbs_ld([("Inicio", "index.html"), ("Campamentos de fútbol", None)], "es-futbol.html"), faq_ld(ES_FUT_FAQ, "es-futbol.html")],
     preload_hero="rmf-coach.jpg", lang="es-US", alts=HUB_ALTS_SOCCER)

ES_TEN_FAQ = [
    ("&iquest;Qui&eacute;n organiza los campamentos de Rafa Nadal Academy en Estados Unidos?", "<p>Avanza Sports organiza los campamentos de Rafa Nadal Academy publicados en <a href=\"https://rafanadalacademycampusa.com\">rafanadalacademycampusa.com</a> en EE. UU., Puerto Rico y Latinoam&eacute;rica, con entrenadores oficiales de la Academia.</p>"),
    ("&iquest;Para qu&eacute; edades son?", "<p>Los campamentos junior son para jugadores de 8 a 17 a&ntilde;os, agrupados por nivel. Tambi&eacute;n hay campamentos para adultos: dos horas diarias de lunes a jueves.</p>"),
    ("&iquest;Cu&aacute;ntos jugadores hay por pista?", "<p>Como m&aacute;ximo cuatro jugadores por pista, con un entrenador de Rafa Nadal Academy en cada una.</p>"),
    ("&iquest;Qu&eacute; reciben los jugadores al final?", "<p>Un informe individual de evaluaci&oacute;n. Adem&aacute;s, en cada campamento junior se reconoce a un jugador destacado con una semana de entrenamiento en la Academia en Mallorca.</p>"),
]
es_ten = phero("es-tenis.html", [("Inicio", "index.html"), ("Campamentos de tenis", None)], "Campamentos oficiales &middot; Estados Unidos",
               'Campamentos de tenis de <span class="red">Rafa Nadal Academy</span> en Estados Unidos',
               f"Campamentos junior de cinco d&iacute;as (8 a 17 a&ntilde;os) y campamentos para adultos en {len(RNA_US)} semanas de campamento en EE. UU. y Puerto Rico, con entrenadores oficiales de Rafa Nadal Academy.",
               "junior-group.jpg", f'<div class="btns rv" style="margin-top:30px"><a class="btn btn-red" href="#fechas">Fechas 2027 {ARR}</a><a class="btn btn-ghost" href="{RNA_REG}" rel="noopener" target="_blank">Inscripci&oacute;n</a></div>',
               "Jugadores junior en un campamento de Rafa Nadal Academy") + f'''
<section class="sec"><div class="wrap">
  {tldr("Avanza Sports organiza campamentos oficiales de <strong>Rafa Nadal Academy</strong> en Estados Unidos y Puerto Rico: campamentos junior de cinco d&iacute;as para 8&ndash;17 a&ntilde;os agrupados por nivel y campamentos para adultos de dos horas diarias (lunes a jueves), con un m&aacute;ximo de cuatro jugadores por pista y un informe individual al final.", "Respuesta r&aacute;pida")}
</div></section>
<section class="sec stone" id="fechas"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Fechas y sedes</span><h2 class="split">Verano 2027 <span class="red">por estado</span></h2><p class="lead rv">Seg&uacute;n rafanadalacademycampusa.com a {CAMPS["checked"]}.</p></div></div>
  <div class="sched-grid">{sched(_rna_main, hours=False, lang="es")}</div>
</div></section>
{faq_html(ES_TEN_FAQ, 'Preguntas <span class="red">frecuentes</span>', "FAQ", dark=True)}
<section class="sec"><div class="wrap"><p class="lead">&iquest;Prefieres ingl&eacute;s? <a class="link" href="tennis-camps.html">Rafa Nadal Academy Tennis Camps USA</a> &middot; &iquest;F&uacute;tbol? <a class="link" href="es-futbol.html">Campamentos de la Fundaci&oacute;n Real Madrid</a></p></div></section>'''
page("es-tenis.html", "Campamentos de tenis Rafa Nadal Academy en EE. UU. 2027",
     "Campamentos oficiales de Rafa Nadal Academy en EE. UU.: junior (8–17 años) y adultos, máximo 4 jugadores por pista. Fechas 2027, sedes y preguntas frecuentes.",
     es_ten, [webpage_ld("es-tenis.html", "Campamentos de tenis Rafa Nadal Academy en EE. UU.", "Campamentos oficiales de Rafa Nadal Academy en Estados Unidos.") | {"inLanguage": "es"},
              crumbs_ld([("Inicio", "index.html"), ("Campamentos de tenis", None)], "es-tenis.html"), faq_ld(ES_TEN_FAQ, "es-tenis.html")],
     preload_hero="junior-group.jpg", lang="es-US", alts=HUB_ALTS_TENNIS)

# ================================================================== legacy pages (legal, Madrid Experience FAQs, receipts)
LEGACY_DIR = os.path.join(OUT, "content", "legacy", "pages")
LEGACY_META = {
    "privacy-policy": ("Privacy Policy | Avanza Sports", "How Avanza Sports collects, uses and protects the personal data of families, players, partners and website visitors."),
    "legal-notice": ("Legal Notice | Avanza Sports", "Legal information about the avanzasports.com website and its owner, Avanza Sports."),
    "cookie-policy": ("Cookie Policy | Avanza Sports", "Which cookies avanzasports.com uses, why we use them and how to manage or disable them in your browser."),
    "accessibility": ("Accessibility | Avanza Sports", "Avanza Sports' commitment to an accessible website and how to report issues."),
    "faqs": ("Madrid Experience FAQ & Itinerary | Avanza Sports", "Travel, itinerary and practical questions for families and players joining the Madrid Experience with Avanza Sports."),
    "me-recreational-faqs": ("Madrid Experience Recreational FAQ | Avanza Sports", "Family Package, Family Day and recreational questions for the Madrid Experience."),
    "receipts": ("Avanza Sports Receipts", "Avanza Sports Receipts: la herramienta interna de gestión de gastos y recibos del equipo autorizado de Avanza Sports."),
    "receipts-privacy": ("Privacidad de Avanza Sports Receipts", "Política de privacidad de Avanza Sports Receipts: qué datos trata la herramienta, con qué finalidad y cómo se protegen."),
}
LEGAL_LINKS = []
for slug, (t, d) in LEGACY_META.items():
    fp = os.path.join(LEGACY_DIR, slug + ".json")
    if not os.path.exists(fp): continue
    data = json.load(open(fp, encoding="utf-8"))
    f = slug + ".html"
    body_html = md_html(data.get("body", ""))
    crumb = html.escape({"faqs": "Madrid Experience FAQ & itinerary", "me-recreational-faqs": "Madrid Experience recreational FAQ"}.get(slug) or data.get("title") or slug)
    is_faq = slug in ("faqs", "me-recreational-faqs")
    ex = f'<p class="lead" style="margin-top:0">Questions about the program? Write to <a href="mailto:info@avanzasports.com">info@avanzasports.com</a>.</p>' if is_faq else ""
    body = f'''<section class="phero phero-sm"><div class="wrap on-dark"><nav aria-label="Breadcrumb">{crumbs_html([("Home", "index.html")] + ([("Madrid Experience", "madrid-experience.html")] if is_faq else []) + [(crumb, None)])}</nav>
  <span class="eyebrow">{"Madrid Experience" if is_faq else "Avanza Sports"}</span><h1>{crumb}</h1><p class="lead">Last updated: {data.get("updatedAt", "")[:10]}</p></div></section>
<section class="sec"><div class="wrap"><div class="art-body legal">{ex}{body_html}</div></div></section>'''
    page(f, t, d, body, [webpage_ld(f, html.unescape(crumb), d), crumbs_ld([("Home", "index.html")] + ([("Madrid Experience", "madrid-experience.html")] if is_faq else []) + [(html.unescape(crumb), None)], f)],
         lang="es-ES" if slug.startswith("receipts") else "en-US")

# ================================================================== 404 + redirects for retired WordPress URLs (web build)
if WEB:
    nf = f'''<section class="phero phero-sm"><div class="wrap on-dark"><span class="eyebrow">Error 404</span><h1>Page not found</h1>
<p class="lead">We couldn&rsquo;t find this page. These are the most visited pages:</p>
<div class="btns" style="margin-top:28px"><a class="btn btn-red" href="soccer-camps.html">Soccer camps {ARR}</a><a class="btn btn-ghost" href="tennis-camps.html">Tennis camps</a><a class="btn btn-ghost" href="index.html">Home</a></div></div></section>'''
    XPAGES["404.html"] = "/404.html"
    page("404.html", "Page not found | Avanza Sports", "Page not found. Find Real Madrid Foundation soccer camps and Rafa Nadal Academy tennis camps in the USA.", nf, [], robots="noindex, follow")
    REDIRECTS = {"/category/soccer/": "soccer-camps/", "/category/tennis/": "tennis-camps/", "/category/experience/": "journals/", "/category/avanza-sports/": "journals/",
                 "/arrox-header/header-style-08-portfolios-variation/": "./", "/arrox-header/default-header/": "./", "/arrox-footer/footer-layout-03-marketing-agency/": "./",
                 "/arrox-offcanvas/arrox-offcanvas/": "./", "/blog/": "journals/", "/journal/": "journals/", "/soccer-camp/": "soccer-camps/", "/tennis-camp/": "tennis-camps/"}
    # old flat .html addresses (first provisional version, bookmarks, cached pages) -> clean URLs without extension
    for _f in list(PAGES) + list(JPAGES):
        if _f != "index.html": REDIRECTS["/" + _f] = rel(_f)
    REDIRECTS.update({"/admin.html": "admin/", "/post.html": "journals/", "/index.html": "./"})
    for old, new in REDIRECTS.items():
        target = SITE + "/" + ("" if new == "./" else new)
        doc = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><base href="{BASE}"><title>Redirecting…</title><meta name="robots" content="noindex, follow">
<link rel="canonical" href="{target}"><meta http-equiv="refresh" content="0; url={BASE}{'' if new == './' else new}"><script>location.replace(document.querySelector('base').href + {json.dumps('' if new == './' else new)});</script></head>
<body><p>Redirecting to <a href="{new}">{target}</a></p></body></html>'''
        fp = os.path.join(DEST, old.strip("/")) if old.endswith(".html") else os.path.join(DEST, old.strip("/"), "index.html")
        if old == "/index.html": continue
        os.makedirs(os.path.dirname(fp), exist_ok=True); open(fp, "w").write(doc)
