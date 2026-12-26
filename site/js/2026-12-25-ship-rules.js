// International shipping rules (2026-12-25): countries, prices, address formats and checks.
// One file for both sides: the checkout page loads it as a script, and the server functions will load the same file,
// so the price a customer sees and the price they pay always come from the same numbers.
// US orders are not priced here: they keep the flat price + free-shipping minimum from Admin → Products.
globalThis.ShipRules = (() => {
  // ---- EDIT PRICES HERE (dollars): [1-6 minis, 7-14 minis]. More than 14 = "message us". ----
  // Pirate Ship Simple Export Rate (rate sheet of 2026-12-14) + about $1: $12.99 / $14.99 to Canada, $14.99 / $18.99 everywhere else,
  // for up to 8 oz / up to 1 lb. Packed weight (Jonathan, 2026-12-25): 1 mini is about 2 oz and each extra one
  // adds about 1 oz, so 6 = 7 oz and 14 = 15 oz (1 oz spare). 14 also stays under Simple Export's $400 value limit.
  const CANADA = [14, 16], EVERYWHERE_ELSE = [16, 20];
  // A country with its own price, e.g. { BR: [18, 22] }.
  const OWN = {};
  const MAX = [6, 14];
  // Codes to hide from checkout, e.g. ["DE", "GB"].
  const OFF = [];

  // code : name : USPS price group (not used now) : phone code : leading digit(s) dropped after the phone code : shortest-longest national number
  // Left out: Russia, Belarus, Cuba, Iran, North Korea, Syria (sanctions), and Afghanistan, Bhutan, Congo (Republic), Haiti, Kiribati,
  // Seychelles, Somalia, South Sudan, Sudan, Turkmenistan, Yemen (USPS mail stopped, checked 2026-12-25). Also Pitcairn and Tristan da Cunha.
  const DATA =
    "AL:Albania:3:355:0:6:9|DZ:Algeria:5:213:0:8:9|AD:Andorra:3:376::6:9|AO:Angola:5:244::9:9|AI:Anguilla:6:1:1:10:10|AG:Antigua and Barbuda:6:1:1:10:10|" +
    "AR:Argentina:11:54:0:10:11|AM:Armenia:3:374:0:8:8|AW:Aruba:6:297::7:7|AC:Ascension Island:5:247::5:6|AU:Australia:12:61:0:5:12|AT:Austria:9:43:0:4:13|" +
    "AZ:Azerbaijan:3:994:0:9:9|BS:Bahamas:6:1:1:10:10|BH:Bahrain:4:973::8:8|BD:Bangladesh:4:880:0:6:10|BB:Barbados:6:1:1:10:10|BE:Belgium:9:32:0:8:9|" +
    "BZ:Belize:6:501::7:11|BJ:Benin:5:229::10:10|BM:Bermuda:6:1:1:10:10|BO:Bolivia:6:591:0:8:9|BQ:Bonaire, Saba and St. Eustatius:6:599::7:7|" +
    "BA:Bosnia and Herzegovina:3:387:0:8:9|BW:Botswana:5:267::7:10|BR:Brazil:13:55:0:8:11|VG:British Virgin Islands:6:1:1:10:10|BN:Brunei:4:673::7:7|" +
    "BG:Bulgaria:3:359:0:6:12|BF:Burkina Faso:5:226::8:8|BI:Burundi:5:257::8:8|KH:Cambodia:4:855:0:8:10|CM:Cameroon:5:237::8:9|CA:Canada:1:1:1:7:10|" +
    "CV:Cape Verde:5:238::7:7|KY:Cayman Islands:6:1:1:10:10|CF:Central African Republic:5:236::8:8|TD:Chad:5:235::8:8|CL:Chile:11:56::9:11|" +
    "CN:China:14:86:0:7:12|CO:Colombia:6:57:0:8:11|KM:Comoros:5:269::7:7|CD:Congo (Democratic Republic):5:243:0:7:10|CR:Costa Rica:6:506::8:10|" +
    "CI:Côte d'Ivoire:5:225::10:10|HR:Croatia:8:385:0:7:9|CW:Curaçao:6:599::7:8|CY:Cyprus:4:357::8:8|CZ:Czech Republic:7:420::9:12|DK:Denmark:9:45::8:8|" +
    "DJ:Djibouti:5:253::8:8|DM:Dominica:6:1:1:10:10|DO:Dominican Republic:6:1:1:10:10|EC:Ecuador:6:593:0:8:11|EG:Egypt:5:20:0:8:10|" +
    "SV:El Salvador:6:503::7:11|GQ:Equatorial Guinea:5:240::9:9|ER:Eritrea:5:291:0:7:7|EE:Estonia:9:372::7:10|SZ:Eswatini:5:268::8:9|ET:Ethiopia:5:251:0:9:9|" +
    "FK:Falkland Islands:6:500::5:5|FO:Faroe Islands:9:298::6:6|FJ:Fiji:4:679::7:11|FI:Finland:9:358:0:5:12|FR:France:15:33:0:9:9|" +
    "GF:French Guiana:15:594:0:9:9|PF:French Polynesia:4:689::6:9|GA:Gabon:5:241::7:8|GM:Gambia:5:220::7:9|GE:Georgia:3:995:0:9:9|DE:Germany:16:49:0:4:15|" +
    "GH:Ghana:5:233:0:8:9|GI:Gibraltar:7:350::8:8|GR:Greece:8:30::10:12|GL:Greenland:9:299::6:6|GD:Grenada:6:1:1:10:10|GP:Guadeloupe:15:590:0:9:9|" +
    "GT:Guatemala:6:502::8:11|GN:Guinea:5:224::8:9|GW:Guinea-Bissau:5:245::7:9|GY:Guyana:6:592::7:7|HN:Honduras:6:504::8:11|HK:Hong Kong:18:852::5:11|" +
    "HU:Hungary:7:36:06:8:9|IS:Iceland:7:354::7:9|IN:India:10:91:0:8:13|ID:Indonesia:4:62:0:7:17|IQ:Iraq:4:964:0:8:10|IE:Ireland:9:353:0:7:10|" +
    "IL:Israel:8:972:0:7:12|IT:Italy:9:39::6:12|JM:Jamaica:6:1:1:10:10|JP:Japan:17:81:0:8:17|JO:Jordan:4:962:0:8:9|KZ:Kazakhstan:4:7:8:10:14|" +
    "KE:Kenya:5:254:0:7:10|XK:Kosovo:3:383:0:8:12|KW:Kuwait:4:965::7:8|KG:Kyrgyzstan:4:996:0:9:10|LA:Laos:4:856:0:8:10|LV:Latvia:3:371::8:8|" +
    "LB:Lebanon:4:961:0:7:8|LS:Lesotho:5:266::8:8|LR:Liberia:5:231:0:7:9|LY:Libya:5:218:0:9:9|LI:Liechtenstein:7:423:0:7:9|LT:Lithuania:7:370:0:8:8|" +
    "LU:Luxembourg:8:352::4:11|MO:Macau:4:853::7:8|MG:Madagascar:5:261:0:9:9|MW:Malawi:5:265:0:7:9|MY:Malaysia:10:60:0:8:10|MV:Maldives:4:960::7:10|" +
    "ML:Mali:5:223::8:8|MT:Malta:3:356::8:8|MQ:Martinique:15:596:0:9:9|MR:Mauritania:5:222::8:8|MU:Mauritius:5:230::7:10|MX:Mexico:2:52::10:10|" +
    "MD:Moldova:3:373:0:8:8|MN:Mongolia:4:976:0:8:10|ME:Montenegro:3:382:0:8:9|MS:Montserrat:6:1:1:10:10|MA:Morocco:5:212:0:9:9|MZ:Mozambique:5:258::8:9|" +
    "MM:Myanmar:4:95:0:6:10|NA:Namibia:5:264:0:8:9|NR:Nauru:4:674::7:7|NP:Nepal:4:977:0:8:11|NL:Netherlands:9:31:0:5:11|NC:New Caledonia:4:687::6:6|" +
    "NZ:New Zealand:12:64:0:5:14|NI:Nicaragua:6:505::8:8|NE:Niger:5:227::8:8|NG:Nigeria:5:234:0:10:14|MK:North Macedonia:3:389:0:8:8|NO:Norway:9:47::5:8|" +
    "OM:Oman:4:968::7:9|PK:Pakistan:4:92:0:8:12|PA:Panama:6:507::7:11|PG:Papua New Guinea:4:675::7:8|PY:Paraguay:6:595:0:6:11|PE:Peru:6:51:0:8:9|" +
    "PH:Philippines:4:63:0:6:13|PL:Poland:7:48::6:10|PT:Portugal:7:351::9:9|QA:Qatar:4:974::7:11|RE:Réunion:15:262:0:9:9|RO:Romania:3:40:0:6:9|" +
    "RW:Rwanda:5:250:0:8:9|SH:Saint Helena:5:290::4:5|KN:Saint Kitts and Nevis:6:1:1:10:10|LC:Saint Lucia:6:1:1:10:10|" +
    "PM:Saint Pierre and Miquelon:15:508:0:6:9|VC:Saint Vincent and the Grenadines:6:1:1:10:10|WS:Samoa:4:685::5:10|SM:San Marino:8:378::8:10|" +
    "ST:São Tomé and Príncipe:5:239::7:7|SA:Saudi Arabia:4:966:0:9:10|SN:Senegal:5:221::9:9|RS:Serbia:3:381:0:6:12|SL:Sierra Leone:5:232:0:8:8|" +
    "SG:Singapore:10:65::8:11|SX:Sint Maarten:6:1:1:10:10|SK:Slovakia:3:421:0:6:9|SI:Slovenia:8:386:0:5:8|SB:Solomon Islands:4:677::5:7|" +
    "ZA:South Africa:5:27:0:5:10|KR:South Korea:18:82:0:5:14|ES:Spain:8:34::9:9|LK:Sri Lanka:4:94:0:9:9|SR:Suriname:6:597::6:7|SE:Sweden:8:46:0:6:12|" +
    "CH:Switzerland:9:41:0:9:12|TW:Taiwan:10:886:0:7:11|TJ:Tajikistan:4:992::9:9|TZ:Tanzania:5:255:0:9:9|TH:Thailand:10:66:0:8:13|TL:Timor-Leste:4:670::7:8|" +
    "TG:Togo:5:228::8:8|TO:Tonga:4:676::5:7|TT:Trinidad and Tobago:6:1:1:10:10|TN:Tunisia:5:216::8:8|TR:Turkey:3:90:0:7:13|TC:Turks and Caicos:6:1:1:10:10|" +
    "TV:Tuvalu:4:688::5:7|UG:Uganda:5:256:0:9:9|UA:Ukraine:3:380:0:9:10|AE:United Arab Emirates:10:971:0:5:12|GB:United Kingdom:20:44:0:7:10|" +
    "UY:Uruguay:6:598:0:4:13|UZ:Uzbekistan:4:998::9:9|VU:Vanuatu:4:678::5:7|VA:Vatican City:9:39::6:12|VE:Venezuela:11:58:0:10:10|VN:Vietnam:4:84:0:7:10|" +
    "WF:Wallis and Futuna:4:681::6:9|ZM:Zambia:5:260:0:9:9|ZW:Zimbabwe:5:263:0:7:10";

  const list = s => s.split("|").map(x => { const [v, l] = x.split(":"); return [v, l || v]; });
  // Countries with their own address form. Everyone else gets the general one: region optional, postcode checked only where listed below.
  const FORMS = {
    CA: { national: [10, 10], state: "Province", city: "City", postal: "Postal code", postalEx: "M5V 2T6", phoneEx: "(416) 555-0123", streetEx: "100 King St W",
      states: list("AB:Alberta|BC:British Columbia|MB:Manitoba|NB:New Brunswick|NL:Newfoundland and Labrador|NS:Nova Scotia|NT:Northwest Territories|NU:Nunavut|ON:Ontario|PE:Prince Edward Island|QC:Quebec|SK:Saskatchewan|YT:Yukon") },
    JP: { national: [9, 10], state: "Prefecture", city: "City or ward", postal: "Postal code", postalEx: "100-0005", phoneEx: "090 1234 5678", streetEx: "1-9-1 Marunouchi",
      states: list("Hokkaido|Aomori|Iwate|Miyagi|Akita|Yamagata|Fukushima|Ibaraki|Tochigi|Gunma|Saitama|Chiba|Tokyo|Kanagawa|Niigata|Toyama|Ishikawa|Fukui|Yamanashi|Nagano|Gifu|Shizuoka|Aichi|Mie|Shiga|Kyoto|Osaka|Hyogo|Nara|Wakayama|Tottori|Shimane|Okayama|Hiroshima|Yamaguchi|Tokushima|Kagawa|Ehime|Kochi|Fukuoka|Saga|Nagasaki|Kumamoto|Oita|Miyazaki|Kagoshima|Okinawa") },
    AU: { national: [9, 9], state: "State", city: "Suburb or city", postal: "Postcode", postalEx: "2000", phoneEx: "0412 345 678", streetEx: "100 George St",
      states: list("ACT:Australian Capital Territory|NSW:New South Wales|NT:Northern Territory|QLD:Queensland|SA:South Australia|TAS:Tasmania|VIC:Victoria|WA:Western Australia") },
    DE: { national: [6, 13], city: "City", postal: "Postcode", postalEx: "70176", phoneEx: "0151 23456789", streetEx: "Senefelderstr. 58", noRegion: true, noPoBox: true },
  };
  const D = n => new RegExp(`^\\d{${n}}$`);
  const POSTAL = { // [pattern, example]: required and checked in these countries
    CA: [/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/, "M5V 2T6"], JP: [/^\d{3}-?\d{4}$/, "100-0005"], AU: [D(4), "2000"], DE: [D(5), "70176"],
    GB: [/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/, "SW1A 1AA"], IE: [/^[A-Z]\d[\dW] ?[A-Z\d]{4}$/, "D02 AF30"], NL: [/^\d{4} ?[A-Z]{2}$/, "1012 JS"],
    AT: [D(4), "1010"], BE: [D(4), "1000"], BG: [D(4), "1000"], CH: [D(4), "8001"], CY: [D(4), "1010"], CZ: [/^\d{3} ?\d{2}$/, "110 00"], DK: [D(4), "1050"],
    EE: [D(5), "10111"], ES: [D(5), "28013"], FI: [D(5), "00100"], FR: [D(5), "75001"], GR: [/^\d{3} ?\d{2}$/, "105 57"], HR: [D(5), "10000"], HU: [D(4), "1051"],
    IT: [D(5), "00184"], LI: [D(4), "9490"], LT: [/^(LT-)?\d{5}$/, "01103"], LU: [/^(L-)?\d{4}$/, "1111"], LV: [/^(LV-)?\d{4}$/, "LV-1050"], MT: [/^[A-Z]{3} ?\d{4}$/, "VLT 1117"],
    NO: [D(4), "0150"], PL: [/^\d{2}-?\d{3}$/, "00-001"], PT: [/^\d{4}-?\d{3}$/, "1100-148"], RO: [D(6), "010011"], SE: [/^\d{3} ?\d{2}$/, "111 20"], SI: [D(4), "1000"], SK: [/^\d{3} ?\d{2}$/, "811 01"],
    GF: [D(5), "97300"], GP: [D(5), "97100"], MQ: [D(5), "97200"], RE: [D(5), "97400"], NZ: [D(4), "6011"], KR: [D(5), "04524"], CN: [D(6), "100000"], TW: [/^\d{3}(\d{2,3})?$/, "100"],
    SG: [D(6), "018956"], MY: [D(5), "50000"], TH: [D(5), "10200"], ID: [D(5), "10110"], PH: [D(4), "1000"], VN: [/^\d{5,6}$/, "10000"], IN: [/^\d{3} ?\d{3}$/, "110001"],
    MX: [D(5), "06000"], BR: [/^\d{5}-?\d{3}$/, "01310-100"], TR: [D(5), "34110"], IL: [/^\d{5}(\d{2})?$/, "9103401"], ZA: [D(4), "8001"], UA: [D(5), "01001"],
  };
  // Countries where people don't write a region in the address.
  const NO_REGION = new Set("AT BE BG CH CY CZ DE DK EE FI FR GB GR HR HU IS LI LT LU LV MC MT NL NO NZ PL PT SE SG SI SK HK MO IL GF GP MQ RE".split(" "));
  // Countries that often use another alphabet: ask for English letters.
  const OTHER_ALPHABET = new Set("JP CN TW HK MO KR TH LA KH MM IN BD NP LK GE AM GR CY BG RS MK UA KZ KG TJ MN IL AE SA QA KW BH OM JO LB IQ EG LY DZ TN MA MR ER ET PK".split(" "));

  const COUNTRIES = { US: { name: "United States" } };
  for (const row of DATA.split("|")) {
    const [code, name, , dial, trunk, min, max] = row.split(":"), f = FORMS[code] || {}, p = POSTAL[code];
    COUNTRIES[code] = { name, dial, trunk, national: [+min, +max], prices: OWN[code] || (code === "CA" ? CANADA : EVERYWHERE_ELSE), re: p?.[0] || null,
      city: "City", postal: p ? "Postcode" : "Postcode (if any)", postalEx: p?.[1] || "", phoneEx: `+${dial} ...`, streetEx: "",
      region: !f.states && !NO_REGION.has(code), latin: OTHER_ALPHABET.has(code), ...f };
  }
  const get = c => COUNTRIES[c] || null;
  const open = () => Object.keys(COUNTRIES).filter(c => !OFF.includes(c)); // US first, then A-Z

  // Returns { shipping } in cents, or { contact: true } above the largest box.
  function quote(country, qty) {
    const i = MAX.findIndex(n => qty <= n);
    return i < 0 || !open().includes(country) || !get(country).prices ? { country, shipping: 0, contact: true } : { country, shipping: get(country).prices[i] * 100, contact: false };
  }

  // "0412 345 678" (AU) -> "+61412345678". A number typed with + is kept, so a gift buyer can use their own country's phone.
  function phone(country, raw) {
    const c = get(country), t = String(raw || "").trim();
    let d = t.replace(/\D/g, "");
    if (!c?.dial) return "";
    const fits = x => x.length >= c.national[0] && x.length <= c.national[1];
    const local = x => c.trunk && x.startsWith(c.trunk) && fits(x.slice(c.trunk.length)) ? x.slice(c.trunk.length) : x;
    if (t.startsWith("+") || d.startsWith("00")) {
      d = d.replace(/^00/, "");
      if (d.startsWith(c.dial)) d = c.dial + local(d.slice(c.dial.length));
      return d.length >= 8 && d.length <= 15 ? `+${d}` : "";
    }
    if (d.length > c.national[1] && d.startsWith(c.dial) && fits(local(d.slice(c.dial.length)))) d = d.slice(c.dial.length); // typed the phone code without the +
    d = local(d);
    return d.length >= 5 && fits(d) ? `+${c.dial}${d}` : "";
  }

  function postal(country, raw) {
    const c = get(country), t = String(raw || "").trim().toUpperCase();
    if (!c?.re) return t.slice(0, 12);
    if (!c.re.test(t)) return "";
    if (country === "CA") return t.replace(/ /g, "").replace(/^(...)(...)$/, "$1 $2");
    if (country === "GB") return t.replace(/ /g, "").replace(/^(.+)(...)$/, "$1 $2");
    if (country === "JP") return t.replace("-", "").replace(/^(...)(....)$/, "$1-$2");
    return t;
  }

  // Checks everything except the email. Returns { address, phone } or { field, error }. `region` = the typed region of the general form.
  function check(country, v) {
    const c = get(country);
    if (!c || country === "US" || !open().includes(country)) return { field: "country", error: "Please choose your country." };
    const tel = phone(country, v.phone), zip = postal(country, v.postal_code), own = !!FORMS[country];
    const bad = (field, error) => ({ field, error });
    if (!tel) return bad("phone", own ? `Please enter a valid phone number, like ${c.phoneEx}. The carrier may need it for delivery.`
      : `Please enter a valid phone number with its country code, like +${c.dial}. The carrier may need it for delivery.`);
    if ((v.name || "").length < 2) return bad("name", "Please enter your full name.");
    if (!v.line1) return bad("line1", "Please enter your street address.");
    if (c.noPoBox && /^\s*(p\.?\s*o\.?\s*box|postfach|packstation)\b/i.test(v.line1)) return bad("line1", "We can't ship to a PO box or parcel locker in your country. Please use a street address.");
    if (own && !/\d/.test(`${v.line1} ${v.line2 || ""}`)) return bad("line1", "Please add your house or building number.");
    if (!v.city) return bad("city", "Please enter your city.");
    for (const f of ["name", "line1", "line2", "city", "region"])
      if (/[^\u0000-\u024f\u0300-\u036f\u1e00-\u1eff\u2000-\u206f\u2116]/.test(v[f] || "")) return bad(f, "Please use English letters so your shipping label prints correctly.");
    if (c.states && !c.states.some(([s]) => s === v.state)) return bad("state", `Please choose your ${c.state.toLowerCase()}.`);
    if (c.re && !zip) return bad("postal_code", `Please enter a valid ${c.postal.toLowerCase()}, like ${c.postalEx}.`);
    return { phone: tel, address: { line1: v.line1, line2: v.line2 || null, city: v.city, state: c.states ? v.state : c.region ? v.region || null : null, postal_code: zip || null, country } };
  }
  return { get, open, quote, max: MAX, phone, postal, check };
})();
