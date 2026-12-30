import type { Language } from "@testabc/shared";

export interface RegisterText {
  title: string; intro: string; company: string; companyName: string; kind: string; kinds: Record<"company" | "contractor" | "agency", string>;
  website: string; gstin: string; address: string; pincode: string; work: string; services: string; engineers: string; years: string; areas: string; projects: string; capacity: string; certificates: string; shirtSize: string;
  person: string; contact: string; email: string; optional: string; submit: string; done: string;
}

/** The words of the registration form. A freelancer without a company can fill it in too. */
export const REGISTER_TEXT: Record<Language, RegisterText> = {
  en: {
    title: "Register your company", intro: "This is what we know about you. Please check every line, correct what is wrong, and add what is missing.",
    company: "Your company", companyName: "Company name, or your own name", kind: "Type", kinds: { company: "Company", contractor: "Contractor or freelancer", agency: "Agency" },
    website: "Website", gstin: "GSTIN", address: "Address", pincode: "PIN code", work: "Your work", services: "What you do, separated by commas",
    engineers: "Engineers and technicians", years: "Years in business", areas: "Districts where you work", projects: "Projects completed", capacity: "Capacity installed, for example 500 kW", certificates: "Licences and certificates, for example MNRE or DISCOM", shirtSize: "T-shirt size, for your joining kit", person: "You", contact: "Contact person (full name)",
    email: "Email", optional: "optional", submit: "The details are correct, register", done: "Your company is registered. Thank you!",
  },
  te: {
    title: "మీ కంపెనీని నమోదు చేసుకోండి", intro: "మీ గురించి మాకు తెలిసిన వివరాలు ఇవి. దయచేసి ప్రతి వరుసను చూసి, తప్పులు సరిదిద్ది, లేనివి చేర్చండి.",
    company: "మీ కంపెనీ", companyName: "కంపెనీ పేరు, లేదా మీ పేరు", kind: "రకం", kinds: { company: "కంపెనీ", contractor: "కాంట్రాక్టర్ లేదా ఫ్రీలాన్సర్", agency: "ఏజెన్సీ" },
    website: "వెబ్‌సైట్", gstin: "GSTIN", address: "చిరునామా", pincode: "పిన్ కోడ్", work: "మీ పని", services: "మీరు చేసే పనులు, కామాలతో వేరు చేయండి",
    engineers: "ఇంజనీర్లు, టెక్నీషియన్ల సంఖ్య", years: "వ్యాపారంలో ఉన్న సంవత్సరాలు", areas: "మీరు పనిచేసే జిల్లాలు", projects: "పూర్తి చేసిన ప్రాజెక్టులు", capacity: "స్థాపించిన సామర్థ్యం, ఉదా. 500 kW", certificates: "లైసెన్సులు, సర్టిఫికెట్లు, ఉదా. MNRE లేదా DISCOM", shirtSize: "టీ-షర్ట్ సైజు, మీ జాయినింగ్ కిట్ కోసం", person: "మీరు", contact: "సంప్రదించాల్సిన వ్యక్తి (పూర్తి పేరు)",
    email: "ఇమెయిల్", optional: "ఐచ్ఛికం", submit: "వివరాలు సరైనవి, నమోదు చేయండి", done: "మీ కంపెనీ నమోదైంది. ధన్యవాదాలు!",
  },
  mr: {
    title: "तुमच्या कंपनीची नोंदणी करा", intro: "तुमच्याबद्दल आम्हाला असलेली माहिती ही आहे. कृपया प्रत्येक ओळ तपासा, चुकीचे दुरुस्त करा आणि राहिलेले भरा.",
    company: "तुमची कंपनी", companyName: "कंपनीचे नाव, किंवा तुमचे नाव", kind: "प्रकार", kinds: { company: "कंपनी", contractor: "कंत्राटदार किंवा फ्रीलान्सर", agency: "एजन्सी" },
    website: "वेबसाइट", gstin: "GSTIN", address: "पत्ता", pincode: "पिन कोड", work: "तुमचे काम", services: "तुम्ही करता ती कामे, स्वल्पविरामाने वेगळी करा",
    engineers: "अभियंते आणि तंत्रज्ञांची संख्या", years: "व्यवसायातील वर्षे", areas: "तुम्ही काम करता ते जिल्हे", projects: "पूर्ण केलेले प्रकल्प", capacity: "बसवलेली क्षमता, उदा. 500 kW", certificates: "परवाने आणि प्रमाणपत्रे, उदा. MNRE किंवा DISCOM", shirtSize: "टी-शर्टचा आकार, तुमच्या जॉइनिंग किटसाठी", person: "तुम्ही", contact: "संपर्क व्यक्ती (पूर्ण नाव)",
    email: "ईमेल", optional: "ऐच्छिक", submit: "माहिती बरोबर आहे, नोंदणी करा", done: "तुमच्या कंपनीची नोंदणी झाली. धन्यवाद!",
  },
  hi: {
    title: "अपनी कंपनी का पंजीकरण करें", intro: "आपके बारे में हमारे पास यह जानकारी है। कृपया हर पंक्ति जाँचें, जो गलत हो उसे ठीक करें और जो बाकी हो उसे भरें।",
    company: "आपकी कंपनी", companyName: "कंपनी का नाम, या आपका नाम", kind: "प्रकार", kinds: { company: "कंपनी", contractor: "ठेकेदार या फ्रीलांसर", agency: "एजेंसी" },
    website: "वेबसाइट", gstin: "GSTIN", address: "पता", pincode: "पिन कोड", work: "आपका काम", services: "आप जो काम करते हैं, कॉमा से अलग करें",
    engineers: "इंजीनियरों और तकनीशियनों की संख्या", years: "व्यवसाय में वर्ष", areas: "जिन ज़िलों में आप काम करते हैं", projects: "पूरे किए गए प्रोजेक्ट", capacity: "लगाई गई क्षमता, जैसे 500 kW", certificates: "लाइसेंस और प्रमाणपत्र, जैसे MNRE या DISCOM", shirtSize: "टी-शर्ट का साइज़, आपकी जॉइनिंग किट के लिए", person: "आप", contact: "संपर्क व्यक्ति (पूरा नाम)",
    email: "ईमेल", optional: "वैकल्पिक", submit: "जानकारी सही है, पंजीकरण करें", done: "आपकी कंपनी का पंजीकरण हो गया। धन्यवाद!",
  },
};
