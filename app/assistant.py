"""Bounded intents and application-authored guidance for Ask the File."""

import re
from typing import Literal

from pydantic import BaseModel, Field

from . import domain, electricity, family, memories, utilities


LIVE_LANGUAGES = {
    "auto": "Automatic",
    "en-IN": "English",
    "hi-IN": "Hindi",
    "hinglish": "Hinglish",
    "bn-BD": "Bengali",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "mr-IN": "Marathi",
    "gu": "Gujarati",
    "kn": "Kannada",
    "ml": "Malayalam",
    "pa": "Punjabi",
    "or": "Odia",
    "ur": "Urdu",
}

CAPABILITIES = (
    "What Ghar Ki File can do",
    "I can find records you can see, check linked demo bills, and show available insurance cards. "
    "I can open pages, tell you what needs attention, and prepare memories or assignments for review.",
    "मैं आपके लिए उपलब्ध रिकॉर्ड ढूँढ सकता हूँ, जुड़े डेमो बिल देख सकता हूँ और उपलब्ध बीमा कार्ड दिखा सकता हूँ। "
    "मैं पेज खोल सकता हूँ, आपके काम बता सकता हूँ और मेमोरी या ज़िम्मेदारी का ड्राफ़्ट तैयार कर सकता हूँ।",
)
OUT_OF_SCOPE = (
    "Ask me about the household",
    "I can help with household records, utilities, routines, contacts, and handovers. What would you like to do around the home?",
    "मैं घर के रिकॉर्ड, बिल, दिनचर्या, संपर्क और काम सौंपने में मदद कर सकता हूँ। घर से जुड़ा कौन सा काम करना है?",
)
GUIDANCE = {
    "save_memory": (
        "Save a household memory",
        "Open Family Memories and choose Add a memory. Give the record a title, pick a folder, and write or dictate the details. "
        "Review the text before saving and choose who can see it.",
        "फ़ैमिली मेमोरीज़ खोलें और मेमोरी जोड़ें। शीर्षक, फ़ोल्डर और विवरण लिखें या बोलकर भरें। "
        "सेव करने से पहले टेक्स्ट देखें और तय करें कि इसे कौन देख सकता है।",
    ),
    "share_records": (
        "Share a record with the family",
        "Open the record in Family Memories. If you wrote it, edit it and choose to share it with the household before saving. "
        "For an insurance card, use the insurance handover screen and confirm sharing there.",
        "फ़ैमिली मेमोरीज़ में रिकॉर्ड खोलें। अगर आपने लिखा है, तो उसे एडिट करें और सेव करने से पहले परिवार के साथ साझा करने का विकल्प चुनें। "
        "बीमा कार्ड साझा करने की पुष्टि हैंडओवर स्क्रीन पर करें।",
    ),
    "handover": (
        "Prepare a household handover",
        "Write down what needs doing, where the relevant record is, and who will take over. For a linked utility, "
        "check the account first, then open its result in Cards & Utilities to prepare a handover. "
        "The recipient can acknowledge it in Handovers.",
        "क्या काम करना है, रिकॉर्ड कहाँ है और ज़िम्मेदारी कौन लेगा, यह लिखें। "
        "किसी जुड़े हुए बिल का काम सौंपने के लिए पहले खाता जाँचें, फिर कार्ड्स ऐंड यूटिलिटीज़ में हैंडओवर तैयार करें।",
    ),
    "utility_bills": (
        "Organize and check utility bills",
        "Keep the provider statement and receipt together by account and billing month. "
        "Compare the account ending and period before marking a bill as paid. "
        "Use Cards & Utilities to check a linked demo account.",
        "बिल और रसीद को खाते और महीने के हिसाब से साथ रखें। भुगतान दर्ज करने से पहले खाते के आख़िरी अंक और बिल का महीना मिलाएँ। "
        "जुड़ा डेमो खाता कार्ड्स ऐंड यूटिलिटीज़ में देख सकते हैं।",
    ),
    "documents": (
        "Organize household documents",
        "Group lease papers, receipts, warranties, and policy documents separately. "
        "Add a memory that says where each original is kept and who can access it. "
        "Keep passwords and full identification numbers out of shared notes.",
        "किराये के कागज़, रसीदें, वारंटी और बीमा की पॉलिसियाँ अलग रखें। फ़ाइल में लिखें कि असली दस्तावेज़ कहाँ हैं और कौन देख सकता है। "
        "साझा नोट में पासवर्ड या पूरे पहचान नंबर न लिखें।",
    ),
    "insurance_paperwork": (
        "Prepare insurance paperwork",
        "Check the card’s expiry date and collect the relevant policy or claim forms. "
        "Confirm current coverage, network hospitals, and requirements with the insurer. "
        "Use Handovers to request a replacement card if the saved one is expired.",
        "कार्ड की वैधता की तारीख देखें और ज़रूरी पॉलिसी या क्लेम फ़ॉर्म इकट्ठे करें। "
        "कवरेज और नेटवर्क अस्पताल की जानकारी बीमा कंपनी से पक्की करें। पुराने कार्ड की जगह नया कार्ड हैंडओवर में माँग सकते हैं।",
    ),
    "routines": (
        "Plan a household routine",
        "Write the task, when it repeats, and who will do it. Save those details in the Routines folder "
        "and share the memory with anyone taking over.",
        "काम क्या है, कितनी बार होता है और कौन करेगा, यह दर्ज करें। दिनचर्या के फ़ोल्डर में सेव करें और ज़िम्मेदारी लेने वाले के साथ साझा करें।",
    ),
    "home_maintenance": (
        "Track home maintenance",
        "Record the appliance or fixture, the service date, and the technician’s contact details in Home care. "
        "Keep the service receipt and warranty together. Contact a qualified technician for repairs you are unsure about.",
        "उपकरण का नाम, पिछली सर्विस की तारीख और तकनीशियन का संपर्क होम केयर में दर्ज करें। "
        "रसीद और वारंटी साथ रखें। जिस मरम्मत का तरीका स्पष्ट न हो, उसके लिए योग्य तकनीशियन से संपर्क करें।",
    ),
    "contacts": (
        "Keep household contacts up to date",
        "Save the contact’s name, role, and the kind of issue they handle in Contacts. "
        "Confirm the details with the family and share them only with people who need access.",
        "कॉन्टैक्ट्स में नाम, भूमिका और किस काम के लिए संपर्क करना है, यह लिखें। विवरण की पुष्टि करें और ज़रूरत वाले लोगों के साथ ही साझा करें।",
    ),
    "household_budget": (
        "Track household expenses",
        "List recurring bills by category and due date, keep receipts for actual payments, "
        "and review the totals with the family each month. Save the method as a shared memory so someone else can follow it.",
        "नियमित बिलों को श्रेणी और भुगतान की तारीख के हिसाब से लिखें। रसीदें रखें और हर महीने परिवार के साथ कुल खर्च की समीक्षा करें। "
        "इस तरीके को साझा मेमोरी में सेव करें।",
    ),
}
CAPABILITY_QUESTION = re.compile(
    r"^\s*(?:what can you do|how can you help|what do you do|what can (?:this app|ghar ki file) do|"
    r"आप क्या कर सकते|तुम क्या कर सकते|आप कैसे मदद|आप क्या क्या कर सकते|"
    r"(?:aap|tum) kya (?:kya )?kar sakte)(?=\s|[?।!.,]|$)",
    re.IGNORECASE,
)

Destination = Literal["welcome", "home", "ask", "memories", "accounts", "workflows", "family", "settings",
                      "research", "new_memory", "insurance", "documents", "link_account"]
DESTINATIONS = {
    "welcome": ("Home", "होम", ("landing page", "homepage", "होम पेज")),
    "home": ("Today", "आज", ("overview", "dashboard", "आज")),
    "ask": ("Ask the File", "फ़ाइल से पूछें", ("voice assistant", "ask the file page")),
    "memories": ("Family Memories", "परिवार की मेमोरी", ("memories", "family memory", "archive", "मेमोरी", "फैमिली मेमोरीज़", "फ़ैमिली मेमोरीज़", "মেমোরি", "நினைவுகள்")),
    "accounts": ("Cards & Utilities", "कार्ड और यूटिलिटीज़", ("utilities", "cards and utilities", "cards", "bills", "बिल", "यूटिलिटीज़")),
    "workflows": ("Handovers", "हैंडओवर", ("handover", "workflows", "हैंडओवर")),
    "family": ("Family Workspace", "परिवार का वर्कस्पेस", ("family", "family members", "परिवार")),
    "settings": ("Settings", "सेटिंग्स", ("preferences", "सेटिंग्स", "सेटिंग", "সেটিংস", "அமைப்புகள்")),
    "research": ("Research & Results", "रिसर्च और नतीजे", ("research", "results", "research and results", "रिसर्च")),
    "new_memory": ("the memory editor", "मेमोरी एडिटर", ("memory editor", "new memory")),
    "insurance": ("the insurance handover", "बीमा हैंडओवर", ("insurance handover", "बीमा हैंडओवर")),
    "documents": ("the Documents folder", "दस्तावेज़ फ़ोल्डर", ("documents folder", "दस्तावेज़ फ़ोल्डर")),
    "link_account": ("the card linking form", "कार्ड लिंक फ़ॉर्म", ("account linking", "card linking")),
}
NAVIGATION_PREFIX = re.compile(
    r"^(?:please )?(?:(?:can|could|would) you )?(?:open|go to|take me to|navigate to|show me|switch to|head to) (?:the )?",
    re.IGNORECASE,
)
NAVIGATION_SUFFIX = re.compile(
    r" (?:open karo|kholo|khol do|खोलो|खोल दो|खोलिए|खोलें|दिखाओ|খুলো|খুলুন|திற|திறக்கவும்)$",
    re.IGNORECASE,
)
MEMORY_COMMAND = re.compile(
    r"^(?:(?:add|create|draft|save|make) (?:a |new |a new )?(?:memory|note)(?: (?:that|saying|about))?"
    r"|remember(?: that)?|याद रखो|मेमोरी में जोड़ो)(?:\s*[:;,]\s*|\s+)(.+)$", re.IGNORECASE | re.DOTALL,
)
ASSIGN_COMMAND = re.compile(r"^assign\s+(.+?)\s+to\s+(.+)$", re.IGNORECASE | re.DOTALL)
TODAY_QUESTION = re.compile(
    r"^(?:what (?:do i need|should i|do we need) to do(?: today)?|what(?:'s| is) (?:on my list|due(?: today)?|pending)|"
    r"(?:show|list|read|tell me about) (?:me )?my (?:tasks|responsibilities|handovers)|"
    r"(?:summarize|show me) (?:my|our|the) (?:household|day)|आज मुझे क्या करना है|मेरे काम बताओ|aaj mujhe kya karna hai)$",
    re.IGNORECASE,
)

class HouseholdRequest(BaseModel, extra="forbid"):
    intent: Literal["memory", "electricity", "broadband", "lpg", "insurance_card",
                    "capabilities", "guidance", "out_of_scope", "navigation", "today",
                    "draft_memory", "draft_assignment"]
    query: str = Field(default="", max_length=600)
    topic: str = Field(default="", max_length=60)
    flat: Literal["old", "new", "both", "unspecified"] = "unspecified"
    destination: Destination | None = None
    recipient: str = Field(default="", max_length=80)
    reply_language: str = Field(
        default="auto", pattern=r"^(?:auto|hinglish|[a-z]{2,3}(?:-[A-Za-z]{2,4}){0,2})$",
        description="The language requested or spoken in this turn, as a BCP 47 tag or hinglish.",
    )


def information(state, code, entry, language="en"):
    title, line, hindi = entry
    return electricity.speakable(state, domain.result(code, title, [line], hindi, language))


def navigation_from_text(text):
    command = " ".join(re.sub(r"[?।!.,]+", " ", text.casefold()).split())
    command = re.sub(r" (?:please|now|for me)$", "", command)
    if command in {"add a memory", "add a new memory", "create a memory", "draft a memory", "नई मेमोरी जोड़ो"}:
        return "new_memory"
    if re.fullmatch(r"(?:link|connect|add) (?:a |my |a new )?(?:(?:electricity|lpg|broadband|utility) account|"
                    r"(?:insurance |bank )?card|utility|account)", command):
        return "link_account"
    if re.fullmatch(r"(?:request|share) (?:the |a )?(?:current |replacement |new )?insurance card", command):
        return "insurance"
    target = NAVIGATION_SUFFIX.sub("", command, count=1)
    target = NAVIGATION_PREFIX.sub("", target, count=1)
    target = re.sub(r"\s+(?:page|screen|tab)$", "", target)
    if target == command:
        return None
    for key, (label, hindi, aliases) in DESTINATIONS.items():
        if target in {label.casefold(), hindi, *aliases}:
            return key
    return None


def command_from_text(text):
    """Resolve spoken commands before a model classification can turn them into a search."""
    utterance = " ".join(text.split())
    bare = utterance.rstrip(".?!।").strip()
    if destination := navigation_from_text(utterance):
        return HouseholdRequest(intent="navigation", destination=destination)
    if TODAY_QUESTION.fullmatch(bare.replace("’", "'")):
        return HouseholdRequest(intent="today")
    if match := MEMORY_COMMAND.fullmatch(bare):
        return HouseholdRequest(intent="draft_memory", query=match[1][:600])
    if match := ASSIGN_COMMAND.fullmatch(bare):
        left, right = match.groups()
        # Both “assign Meera to book the service” and “assign book the service to Meera” are common.
        return HouseholdRequest(intent="draft_assignment", recipient=left[:80], query=right[:600])
    return None


def navigation(state, destination, language):
    if destination is None:
        return information(state, "navigation_clarify", (
            "Which page?", "Say which page to open, such as Family Memories, Handovers, or Settings.",
            "बताइए कौन-सा पेज खोलना है, जैसे मेमोरी, हैंडओवर या सेटिंग्स।",
        ), language)
    label, hindi = DESTINATIONS[destination][:2]
    result = domain.result("navigation", f"Open {label}", [f"Opening {label}."],
                           f"{hindi} खोल रहा हूँ।", language, destination=destination)
    return electricity.speakable(state, result)


def ask_text(state, text):
    if command := command_from_text(text):
        language = "hi" if domain.is_hindi(text) or re.search(r"[\u0900-\u097f]", text) else "en"
        return resolve(state, command, language)
    if CAPABILITY_QUESTION.search(text):
        language = "hi" if domain.is_hindi(text) else "en"
        return information(state, "capabilities", CAPABILITIES, language)
    return memories.ask(state, text)


def today(state, language):
    person = state["person"]
    tasks = [item for item in family.responsibilities(state) if item["to"] == person and not item["completed"]]
    pending = [item for item in utilities.handovers(state)
               if item["to"] == person and item["account"] and not item["acknowledged"]]
    lines = [f"You have {len(tasks)} open responsibilities and {len(pending)} handovers to acknowledge."]
    lines.extend(item["title"] for item in tasks[:3])
    lines.extend(item["next_step"] for item in pending[:2])
    hindi = f"आपके {len(tasks)} काम खुले हैं और {len(pending)} हैंडओवर की पुष्टि बाकी है।"
    hindi += " ".join(["", *lines[1:]])
    return electricity.speakable(state, domain.result("today", "Your household tasks", lines, hindi, language))


def draft_memory(state, text, language):
    body = text.strip()
    if not body:
        return information(state, "draft_clarify", ("What should go in the memory?",
            "Tell me the details to put in a private draft.", "बताइए मेमोरी में क्या लिखना है।"), language)
    title = " ".join(body.split()[:9]).rstrip(".,।")[:90]
    result = domain.result("memory_review", "Private memory draft",
                           ["I filled in a private draft. Review it in Family Memories and choose when to save."],
                           "मैंने एक निजी ड्राफ़्ट तैयार किया है। मेमोरी में देखकर सेव करें।", language,
                           destination="new_memory", memory_draft={"title": title, "body": body})
    return electricity.speakable(state, result)


def draft_assignment(state, recipient, text, language):
    if state["person"] != family.ADMIN:
        return information(state, "assignment_access", ("Ask your household admin",
            "The household admin can assign a responsibility.", "घर के एडमिन ज़िम्मेदारी सौंप सकते हैं।"), language)
    members = family.members(state)
    for name, task in ((recipient.strip(), text.strip()), (text.strip(), recipient.strip())):
        matches = [(key, member["name"]) for key, member in members.items()
                   if name.casefold() == member["name"].strip().casefold()]
        if len(matches) == 1 and task:
            member, label = matches[0]
            result = domain.result("assignment_review", "Responsibility draft", [f"Review the draft assignment for {label}."],
                                   f"{label} के लिए काम का ड्राफ़्ट तैयार है।", language, destination="family",
                                   assignment_draft={"recipient": member, "title": task[:90], "detail": task if len(task) > 90 else ""})
            return electricity.speakable(state, result)
    return information(state, "draft_clarify", ("Who should do what?",
        "Say the family member's name and the task. For example, assign Meera to book the purifier service.",
        "परिवार के सदस्य का नाम और काम बताइए।"), language)


def resolve(state, request, language="en"):
    """Execute a validated intent with the same access checks as the HTTP workflows."""
    if request.intent == "capabilities":
        return information(state, "capabilities", CAPABILITIES, language)
    if request.intent == "navigation":
        return navigation(state, request.destination, language)
    if request.intent == "today":
        return today(state, language)
    if request.intent == "draft_memory":
        return draft_memory(state, request.query, language)
    if request.intent == "draft_assignment":
        return draft_assignment(state, request.recipient, request.query[:320], language)
    if request.intent == "guidance":
        entry = GUIDANCE.get(request.topic, (
            "Which household task?",
            "Tell me what you’re trying to do, such as filing a document, tracking a bill, or handing over a routine.",
            "बताइए आप क्या करना चाहते हैं, जैसे कोई दस्तावेज़ रखना, बिल का हिसाब रखना या रोज़ का काम सौंपना।",
        ))
        return information(state, "guidance", entry, language)
    if request.intent == "out_of_scope":
        return information(state, "out_of_scope", OUT_OF_SCOPE, language)
    if request.intent == "electricity":
        flat = {"old": "old flat", "new": "new flat", "both": "old or new flat", "unspecified": ""}[request.flat]
        return electricity.check(state, f"{flat} {'बिजली का बिल' if language == 'hi' else 'electricity bill'}")
    if request.intent == "insurance_card":
        electricity.clear_intent(state)
        return electricity.speakable(state, domain.insurance_answer(state, language))
    if request.intent in {"broadband", "lpg"}:
        return memories.utility_status(state, request.intent, language, request.query)
    topic = request.topic if request.topic in memories.SEED_RECORDS else None
    return memories.find(state, request.query, language, topic=topic, strict=True)
