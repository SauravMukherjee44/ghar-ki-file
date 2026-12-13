"""Household memories and profile preferences."""

from datetime import datetime, timezone
import re
from unicodedata import category as unicode_category, normalize
from uuid import uuid4

from . import domain, electricity, family, utilities

SEEDS = (
    ("flat-receipts", "Where we keep electricity receipts", "Bills", "mother", True,
     "The blue folder near the desk holds both electricity receipts. Match the account and billing month before filing.",
     "बिजली की रसीदें मेज़ के पास नीली फ़ाइल में हैं।"),
    ("water-shutoff", "Where to turn off the water", "Home care", "mother", True,
     "The main water valve is inside the cabinet under the kitchen sink. Turn it clockwise to close it.",
     "पानी की मुख्य वाल्व रसोई के सिंक के नीचे है।"),
    ("emergency-documents", "Where to find our household documents", "Documents", "mother", True,
     "The green folder in the hallway cupboard has copies of the lease and household documents.",
     "घर के दस्तावेज़ गलियारे की अलमारी में हरी फ़ाइल में हैं।"),
    ("plants", "Balcony plants on Saturday", "Routines", "son", True,
     "Water the balcony plants on Saturday morning. The small pots dry out first.",
     "शनिवार की सुबह बालकनी के पौधों में पानी देना है।"),
    ("spare-key", "Spare key for home", "Home care", "son", False,
     "The sample spare key is in Arjun’s desk drawer.", ""),
    ("dad-policy", "Papa’s insurance paperwork", "Health & insurance", "mother", True,
     "Papa’s policy papers and renewal letters are in the red insurance folder on the top shelf of the bedroom cupboard.",
     "पापा की बीमा पॉलिसी और रिन्यूअल के कागज़ बेडरूम की अलमारी की सबसे ऊपर वाली शेल्फ़ पर लाल फ़ाइल में हैं।"),
    ("care-contacts", "Family clinic and hospital contacts", "Health & insurance", "mother", True,
     "The family’s sample contact sheet lists Aangan Family Clinic for routine appointments and Nayi Disha Hospital for hospital reception. The sheet is in the blue health folder by the phone.",
     "रूटीन अपॉइंटमेंट के लिए आँगन फ़ैमिली क्लिनिक और अस्पताल के रिसेप्शन के लिए नई दिशा अस्पताल, फ़ोन के पास नीली हेल्थ फ़ाइल की संपर्क सूची में हैं। ये डेमो नाम हैं।"),
    ("claim-papers", "Health insurance claim paperwork", "Health & insurance", "mother", True,
     "The blank claim form and insurer’s member-services details are in the blue health folder. Use the insurer’s current instructions when preparing a claim.",
     "क्लेम फ़ॉर्म और बीमा कंपनी के संपर्क की जानकारी नीली हेल्थ फ़ाइल में है।"),
    ("society-dues", "Society maintenance bills", "Bills", "mother", True,
     "Meera files society maintenance invoices and receipts in the front pocket of the blue bill folder, sorted by month.",
     "सोसाइटी के मेंटेनेंस बिल और रसीदें नीली फ़ाइल की सामने वाली जेब में महीने के हिसाब से रखी हैं।"),
    ("internet-bill", "Broadband bill and account", "Bills", "son", True,
     "The broadband bill is filed behind the electricity receipts in the blue folder. The latest statement has the account reference.",
     "ब्रॉडबैंड का बिल नीली फ़ाइल में बिजली की रसीदों के पीछे है।"),
    ("cylinder-bills", "Cooking gas receipts", "Bills", "mother", True,
     "LPG delivery receipts are in the kitchen notebook. Check the latest receipt for the distributor’s booking reference.",
     "गैस सिलिंडर की रसीदें रसोई की नोटबुक में हैं।"),
    ("property-papers", "Property deed and registration papers", "Documents", "mother", True,
     "Keep copies of the property deed and registration papers in the green folder in the hallway cupboard. Ask Meera about the originals.",
     "मकान की रजिस्ट्री और दस्तावेज़ों की कॉपियाँ गलियारे की अलमारी की हरी फ़ाइल में हैं।"),
    ("appliance-warranty", "Appliance warranties and manuals", "Documents", "son", True,
     "Product manuals and warranty slips for the refrigerator and washing machine are in the grey envelope on the utility shelf.",
     "फ़्रिज और वॉशिंग मशीन की वारंटी और मैनुअल यूटिलिटी शेल्फ़ पर धूसर लिफ़ाफ़े में हैं।"),
    ("fuse-box", "Where to find the electrical panel", "Home care", "mother", True,
     "The electrical panel is by the front door. The electrician’s details are on the household contact sheet.",
     "बिजली का पैनल मुख्य दरवाज़े के पास है। इलेक्ट्रीशियन की जानकारी संपर्क सूची में है।"),
    ("water-filter", "Water filter service history", "Home care", "son", True,
     "The last water filter service slip and the service provider’s details are in the clear sleeve next to the filter.",
     "वॉटर फ़िल्टर की पिछली सर्विस की रसीद और संपर्क फ़िल्टर के पास पारदर्शी फ़ाइल में हैं।"),
    ("waste-day", "Recycling and rubbish collection", "Routines", "mother", True,
     "Put separated dry recycling out on Wednesday morning. The collection calendar is posted next to the kitchen door.",
     "सूखा कचरा बुधवार सुबह अलग करके रखें। कलेक्शन का कैलेंडर रसोई के दरवाज़े के पास है।"),
    ("milk-delivery", "Milk delivery routine", "Routines", "son", True,
     "The milk delivery schedule and pause instructions are on the fridge next to the shopping list.",
     "दूध की डिलीवरी का समय और उसे रोकने का तरीका फ़्रिज पर खरीदारी की सूची के पास है।"),
    ("repair-contacts", "Plumber and electrician contacts", "Contacts", "mother", True,
     "Ravi handles plumbing and Farah handles electrical repairs in the sample household. Their entries are on the contact sheet inside the front-door cupboard.",
     "डेमो घर में प्लंबिंग के लिए रवि और बिजली के काम के लिए फ़राह हैं। उनकी जानकारी मुख्य दरवाज़े की अलमारी की संपर्क सूची में है।"),
    ("society-office", "Society office and security desk", "Contacts", "son", True,
     "The society office and security desk contact sheet is pinned beside the front door. Use it for visitor access and building repairs.",
     "सोसाइटी ऑफ़िस और सिक्योरिटी डेस्क की संपर्क सूची मुख्य दरवाज़े के पास लगी है।"),
    ("family-contact", "Family handover contacts", "Contacts", "mother", True,
     "Meera keeps the family contact list in the front sleeve of the household folder. Arjun is the backup contact for bills and building matters.",
     "परिवार की संपर्क सूची घर की फ़ाइल की पहली जेब में है। बिल और बिल्डिंग के काम के लिए अर्जुन बैकअप संपर्क है।"),
)
SEED_RECORDS = {
    key: {"id": key, "title": title, "category": category, "author": author, "shared": shared,
          "body": body, "hindi": hindi, "updated_at": None}
    for key, title, category, author, shared, body, hindi in SEEDS
}
ALIASES = {
    "Bills": r"receipt|रसीद|bill|बिल|bijli|बिजली",
    "Documents": r"document|paper|lease|दस्तावेज़|कागज़|कागज|दस्तावेज|पेपर|\bkaagaz\b",
    "Health & insurance": r"insurance|health\s*care|doctor|clinic|hospital|policy|इंश्योर|इन्श्योर|इंश्यूर|बीमा|अस्पताल|डॉक्टर|क्लिनिक|पॉलिसी|\bbeema\b|\bbima\b",
    "Home care": r"water|valve|plumb|sink|key|पानी|नल|चाबी|paani|filter",
    "Routines": r"plants?|garden|water the|saturday|schedule|routine|पौध|बालकनी|शनिवार|कचरा",
    "Contacts": r"phone|number|contact|electrician|plumber|नंबर|फोन|संपर्क",
}
SEARCH_HINTS = {
    "emergency-documents": r"lease|rent agreement|house(?:hold)? (?:papers?|documents?)|घर (?:के|का) (?:पेपर|काग|डॉक्यूमेंट|दस्तावेज)|\bghar (?:ke|ka) (?:papers?|kagaz|kaagaz|documents?)\b",
    "property-papers": r"property deed|property papers|registry|registration papers|रजिस्ट्री|मकान की (?:रजिस्ट्री|काग)",
    "dad-policy": r"insur\w*|बीमा|बिमा|इंश्?योर|इन्श्योर|इंश्यूर|पॉलिसी|policy|\b(?:bima|beema|mediclaim)\b",
    "care-contacts": r"health[ -]?care|\b(?:doctors?|clinics?|hospital|aangan|ilaaj)\b|डॉक्टर|चिकित्सक|स्वास्थ्य|हेल्थकेयर|हेल्थ केयर|अस्पताल|हॉस्पिटल|क्लिनिक",
    "claim-papers": r"claim|member.services|insurance (?:helpline|contact)|क्लेम|बीमा कंपनी का (?:नंबर|संपर्क)",
    "flat-receipts": r"(?:electric\w*|बिजली|bijli).*(?:receipts?|रसीद|raseed)|(?:receipts?|रसीद|raseed).*(?:electric\w*|बिजली|bijli)",
    "society-dues": r"society maintenance|maintenance (?:dues|bills?)|मेंटेनेंस|रखरखाव",
    "internet-bill": r"internet|broadband|wi[ -]?fi|इंटरनेट|ब्रॉडबैंड|वाई.?फ़?फाई",
    "cylinder-bills": r"cylinder|\b(?:lpg|gas)\b|गैस|सिलिंडर|सिलेंडर",
    "appliance-warranty": r"warranty|manuals?|washing machine|fridge|फ्रिज|फ़्रिज|वारंटी",
    "water-shutoff": r"valve|water (?:off|shutoff)|पानी (?:बंद|का वाल्व)|\bpaani band\b",
    "fuse-box": r"fuse box|breaker|electrical panel|बिजली का पैनल|फ्यूज़",
    "water-filter": r"water filter|water purifier|वॉटर फ़िल्टर|पानी का फ़िल्टर",
    "plants": r"plants?|garden|saturday|पौध|बालकनी|शनिवार",
    "waste-day": r"garbage|rubbish|recycl|कचरा|\bkachra\b",
    "milk-delivery": r"milk|doodh|दूध",
    "repair-contacts": r"\b(?:electrician|plumber)\b|इलेक्ट्रीशियन|प्लंबर",
    "society-office": r"security desk|society office|visitor|सिक्योरिटी|सोसाइटी ऑफ़िस",
    "family-contact": r"family contact|backup contact|परिवार का संपर्क|परिवार की संपर्क",
}
COMMON_WORDS = set("where what how when who which can should the a to do is we i our and for in of find show me tell please my mere mera meri mujhe ka ke ki ko hai kaha kahan kahaan kidhar kaun kaunsa kaunsi se chahiye कहाँ कहां क्या कैसे है में का के की को हम मुझे बताओ चाहिए कौन से मेरे मेरा".split())
GENERIC_RECORD_WORDS = set(
    "home household family file item details record records note notes document documents paper papers "
    "receipt receipts bill bills warranty warranties manual manuals contact contacts phone number "
    "instruction instructions form forms schedule routine key keys".split()
)
LOCATION = re.compile(r"\b(?:where|kah+a+n?|kidhar)\b|कहाँ|कहां|किधर")
UTILITY_STATUS = re.compile(
    r"\b(?:bill|due|paid|payment|outstanding|status|kitna|kitne|baaki|baki|bhara)\b|बिल|बकाया|भुगतान|कितन|बाकी|भर"
)
CARD = re.compile(r"\b(?:cards?|kaard)\b|कार्?[डद]")
INSURANCE = re.compile(ALIASES["Health & insurance"])
HOSPITAL_VISIT = re.compile(
    r"\b(?:what|which)\b.*\b(?:take|bring)\b|(?:क्या|कौन|कुन|कुँन).*(?:ले\s*जा|लेकर)|\b(?:kya|kaun).*\ble\s*ja"
)


def records(state):
    entries = state.setdefault("memories", {})
    for key, item in SEED_RECORDS.items():
        entries.setdefault(key, item.copy())
    return entries


def access(entry):
    return entry.get("access", family.default_access(entry["shared"]))


def visible(state):
    names = family.members(state)
    entries = [entry for entry in records(state).values() if family.can_view(state, entry["author"], access(entry))]
    entries.sort(key=lambda entry: entry["updated_at"] or "", reverse=True)
    result = []
    for entry in entries:
        owner = state["person"] == entry["author"]
        public = {key: value for key, value in entry.items() if key not in {"sources", "share_proof"}}
        if entry.get("sources"):
            public["has_proof"] = True
        if owner or entry.get("share_proof"):
            public["sources"] = [{key: value for key, value in source.items() if key != "fingerprint"}
                                 for source in entry.get("sources", [])]
        if owner:
            public["share_proof"] = entry.get("share_proof", False)
        result.append({**public, "author_name": names[entry["author"]]["name"], "access": access(entry)})
    return result


def save(state, entry_id, title, body, category, shared, sharing=None, sources=(), share_proof=None, remove_proof=False):
    items = records(state)
    previous = None
    if entry_id:
        previous = items.get(entry_id)
        if not previous or not family.can_view(state, previous["author"], access(previous)):
            raise LookupError("Memory unavailable.")
        if previous["author"] != state["person"]:
            raise PermissionError("Switch to the author to edit this memory.")
    else:
        entry_id = uuid4().hex
    if sharing is None:
        sharing = access(previous) if previous and shared == previous["shared"] else family.default_access(shared)
    attached = {} if remove_proof else {source["fingerprint"]: source for source in (previous or {}).get("sources", [])}
    attached.update({source["fingerprint"]: source for source in sources})
    if len(attached) > 3:
        raise family.ValidationError("A memory can contain up to three reviewed sources.")
    if attached and sum(bool(item.get("sources")) for item in items.values()) >= 60 and not (previous or {}).get("sources"):
        raise family.ValidationError("This household has reached its sourced memory limit.")
    items[entry_id] = {
        "id": entry_id, "title": title, "body": body, "category": category,
        "shared": sharing["mode"] != "private", "access": sharing, "author": state["person"], "hindi": "",
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "sources": list(attached.values()),
        "share_proof": bool(attached) and (share_proof if share_proof is not None else (previous or {}).get("share_proof", False)),
    }
    return visible(state)


def preferences(state):
    defaults = {"language": "auto", "live_language": "auto", "auto_play": True}
    return {**defaults, **state.get("preferences", {}).get(state["person"], {})}


def save_preferences(state, values):
    state.setdefault("preferences", {}).setdefault(state["person"], {}).update(values)
    return preferences(state)


def words(text):
    text = normalize("NFKC", text).casefold()
    # Keep vowel signs attached to their letters in Indic scripts.
    tokens = "".join(char if char.isalnum() or unicode_category(char).startswith("M") else " " for char in text)
    return {word for word in tokens.split() if len(word) > 1 and word not in COMMON_WORDS}


def utility_status(state, key, language, query=""):
    electricity.clear_intent(state)
    service = utilities.CATALOG[key]["kind"]
    candidates = [account for account in utilities.linked_accounts(state) if account["kind"] == service]
    named = [account for account in candidates if account["name"].casefold() in query.casefold()
             or account["ending"][-4:] in query]
    choices = named or candidates
    if len(choices) > 1:
        answer = domain.result("utility_clarify", f"Which {service} account?",
                               ["Say the provider name or the last four digits of the account."],
                               "सेवा प्रदाता का नाम या खाते के आखिरी चार अंक बताएं।", language)
        return electricity.speakable(state, answer)
    if choices:
        key = choices[0]["id"]
    try:
        answer = utilities.refresh(state, key, language)
    except LookupError:
        answer = domain.result("utility_unlinked", f"Link a {service} account first",
                               ["Open Cards & Utilities to link the sample account."],
                               "बिल देखने के लिए कार्ड और बिल वाले पेज पर नमूना खाता जोड़ें।", language)
    return electricity.speakable(state, {**answer, "utility_account": key})


def ask(state, text):
    context = electricity.active_context(state)
    query = text.casefold()
    language = "hi" if domain.is_hindi(query) else "en"
    wants_location = bool(LOCATION.search(query))
    # A request for the card is distinct from looking up policy paperwork or a clinic.
    asks_for_card = CARD.search(query) and (
        INSURANCE.search(query) or not re.search(r"credit|debit|aadhaar|aadhar|pan card|आधार|पैन|राशन", query)
    )
    if asks_for_card or (INSURANCE.search(query) and HOSPITAL_VISIT.search(query) and not wants_location):
        electricity.clear_intent(state)
        return electricity.speakable(state, domain.insurance_answer(state, language))
    asks_for_receipt = bool(re.search(r"receipts?|रसीद|raseed", query))
    utility_keys = [key for key, topic in (("broadband", "internet-bill"), ("lpg", "cylinder-bills"))
                    if re.search(SEARCH_HINTS[topic], query)]
    if utility_keys and UTILITY_STATUS.search(query) and not wants_location and not asks_for_receipt:
        electricity.clear_intent(state)
        if len(utility_keys) > 1:
            answer = domain.result("utility_clarify", "Which utility?", ["Do you mean broadband or cooking gas?"],
                                   "ब्रॉडबैंड का बिल या रसोई गैस का बिल?", language)
            return electricity.speakable(state, answer)
        return utility_status(state, utility_keys[0], language, text)
    service_request = any(re.search(SEARCH_HINTS[key], query) for key in (
        "society-dues", "internet-bill", "cylinder-bills", "repair-contacts", "fuse-box",
    ))
    bill_request = bool(re.search(
        r"electric|इलेक्ट्रि|bijli|बिजली|बिज्ली|बिल भर|bill (?:due|paid|clear)|old flat bill", query,
    )) and not service_request and not (wants_location and asks_for_receipt)
    explicit_topic = any(re.search(pattern, query) for category, pattern in ALIASES.items() if category != "Bills")
    flat_reply = len(query.split()) <= 5 and not explicit_topic and electricity.property_matches(query)
    receipt_reply = not wants_location and re.search(r"receipt|रसीद|due|बकाया", query)
    bill_followup = context.get("kind") in {"choose_flat", "checked"} and (flat_reply or receipt_reply)
    if bill_request or bill_followup:
        return electricity.check(state, text)
    return find(state, text, language)


def find(state, text, language="en", *, topic=None, strict=False):
    """Find records accessible to the active profile without routing to a provider."""
    electricity.clear_intent(state)
    query = text.casefold()
    query_words = words(query)
    specific_words = query_words - GENERIC_RECORD_WORDS
    candidates = []
    for entry in visible(state):
        if topic:
            if entry["id"] == topic:
                candidates.append((1, entry))
            continue
        title_hits = query_words & words(entry["title"])
        body_hits = query_words & words(f'{entry["body"]} {entry["hindi"]}')
        if strict and not title_hits and len(body_hits) < 2:
            continue
        if strict and specific_words and not specific_words.intersection(title_hits | body_hits):
            continue
        alias = not strict and bool(re.search(ALIASES[entry["category"]], query))
        hint = not strict and entry["id"] in SEARCH_HINTS and bool(re.search(SEARCH_HINTS[entry["id"]], query))
        score = 3 * len(title_hits) + len(body_hits) + 2 * alias + 6 * hint
        if score:
            candidates.append((score, entry))
    if not candidates:
        return electricity.speakable(state, domain.result(
            "memory_missing", "No matching memory yet",
            ["I couldn’t find a record for this in your file. Name the item more specifically, or ask a family member to add or share it in Family Memories."],
            "इस बारे में आपके लिए कोई रिकॉर्ड नहीं मिला। उसका नाम बताकर फिर पूछें या परिवार के किसी सदस्य से उसे फ़ाइल में जोड़ने या साझा करने को कहें।",
            language, steps=[
                {"label": "Identify the household topic", "state": "done"},
                {"label": "Search memories shared with this profile", "state": "done"},
                {"label": "Find a matching memory", "state": "blocked"},
            ],
        ))
    candidates.sort(key=lambda pair: pair[0], reverse=True)
    matching = [entry for score, entry in candidates[:3] if score >= candidates[0][0] - 2]
    best = matching[0]
    # Only the original application-authored sample text is sent for spoken playback.
    seed = SEED_RECORDS.get(best["id"]) if best["updated_at"] is None else None
    result = domain.result(
        "memory", best["title"], [best["body"]],
        (seed and seed["hindi"]) or "घर की फ़ाइल में इससे जुड़ी जानकारी मिली। विवरण स्क्रीन पर देख सकते हैं।",
        language, memories=matching, steps=[
            {"label": "Identify the household topic", "state": "done"},
            {"label": "Search memories shared with this profile", "state": "done"},
            {"label": "Return the saved memory and its author", "state": "done"},
        ],
    )
    if language == "en":
        result["speech"] = seed["body"] if seed else "I found a matching memory. You can read the details on screen."
    return electricity.speakable(state, result)
