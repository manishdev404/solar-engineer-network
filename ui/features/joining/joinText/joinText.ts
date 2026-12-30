import { BRAND, type Language, type Reward } from "@testabc/shared";

export interface JoinText {
  test: string; offer: string; displayName: string; phone: string; state: string; district: string; choose: string;
  referral: string; yourCode: string; points: string; position: string; referralHelp: string; leaderboard: string; groupChat: string; optOut: string; optedOut: string;
  badLink: string; notOpen: string; rewards: Record<Reward["kind"], string>;
}

export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", te: "తెలుగు", mr: "मराठी", hi: "हिन्दी" };

export const TEXT: Record<Language, JoinText> = {
  en: {
    test: BRAND.notice, offer: "The offer",
    displayName: "Display name (shown publicly)", phone: "Phone number", state: "State", district: "District", choose: "Choose…",
    referral: "Referral code (optional)", 
    yourCode: "Your referral code", points: "Your points", position: "Your position in the district",
    referralHelp: "For each person who joins with your code", leaderboard: "See the leaderboard", groupChat: "Open the group chat", optOut: "Opt out", optedOut: "You have opted out. You will not get more messages.",
    badLink: "This link is not valid.", notOpen: "This offer is not open.",
    rewards: { referral_bonus: "Referral bonus", joining_kit: "Joining kit", training: "Training", faster_payment: "Faster payment" },
  },
  te: {
    test: "ఇది ఒక పరీక్ష. Test ABC నిజమైన కంపెనీ కాదు.", offer: "ఆఫర్",
    displayName: "ప్రదర్శన పేరు (అందరికీ కనిపిస్తుంది)", phone: "ఫోన్ నంబర్", state: "రాష్ట్రం", district: "జిల్లా", choose: "ఎంచుకోండి…",
    referral: "రిఫరల్ కోడ్ (ఐచ్ఛికం)", 
    yourCode: "మీ రిఫరల్ కోడ్", points: "మీ పాయింట్లు", position: "జిల్లాలో మీ స్థానం",
    referralHelp: "మీ కోడ్‌తో చేరే ప్రతి వ్యక్తికి", leaderboard: "లీడర్‌బోర్డ్ చూడండి", groupChat: "గ్రూప్ చాట్ తెరవండి", optOut: "వైదొలగండి", optedOut: "మీరు వైదొలిగారు. ఇకపై మీకు సందేశాలు రావు.",
    badLink: "ఈ లింక్ చెల్లదు.", notOpen: "ఈ ఆఫర్ అందుబాటులో లేదు.",
    rewards: { referral_bonus: "రిఫరల్ బోనస్", joining_kit: "జాయినింగ్ కిట్", training: "శిక్షణ", faster_payment: "వేగవంతమైన చెల్లింపు" },
  },
  mr: {
    test: "ही एक चाचणी आहे. Test ABC ही खरी कंपनी नाही.", offer: "ऑफर",
    displayName: "प्रदर्शित नाव (सर्वांना दिसेल)", phone: "फोन नंबर", state: "राज्य", district: "जिल्हा", choose: "निवडा…",
    referral: "रेफरल कोड (ऐच्छिक)", 
    yourCode: "तुमचा रेफरल कोड", points: "तुमचे गुण", position: "जिल्ह्यातील तुमचे स्थान",
    referralHelp: "तुमच्या कोडने सामील होणाऱ्या प्रत्येक व्यक्तीसाठी", leaderboard: "लीडरबोर्ड पहा", groupChat: "ग्रुप चॅट उघडा", optOut: "बाहेर पडा", optedOut: "तुम्ही बाहेर पडलात. तुम्हाला आणखी संदेश येणार नाहीत.",
    badLink: "ही लिंक वैध नाही.", notOpen: "ही ऑफर सध्या उपलब्ध नाही.",
    rewards: { referral_bonus: "रेफरल बोनस", joining_kit: "जॉइनिंग किट", training: "प्रशिक्षण", faster_payment: "जलद पेमेंट" },
  },
  hi: {
    test: "यह एक परीक्षण है। Test ABC कोई असली कंपनी नहीं है।", offer: "ऑफ़र",
    displayName: "प्रदर्शित नाम (सबको दिखेगा)", phone: "फ़ोन नंबर", state: "राज्य", district: "ज़िला", choose: "चुनें…",
    referral: "रेफ़रल कोड (वैकल्पिक)", 
    yourCode: "आपका रेफ़रल कोड", points: "आपके अंक", position: "ज़िले में आपका स्थान",
    referralHelp: "आपके कोड से जुड़ने वाले हर व्यक्ति के लिए", leaderboard: "लीडरबोर्ड देखें", groupChat: "ग्रुप चैट खोलें", optOut: "बाहर निकलें", optedOut: "आप बाहर निकल गए हैं। आपको और संदेश नहीं मिलेंगे।",
    badLink: "यह लिंक मान्य नहीं है।", notOpen: "यह ऑफ़र अभी उपलब्ध नहीं है।",
    rewards: { referral_bonus: "रेफ़रल बोनस", joining_kit: "जॉइनिंग किट", training: "प्रशिक्षण", faster_payment: "तेज़ भुगतान" },
  },
};
