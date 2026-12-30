import { BRAND, type DraftedEmail, type Language } from "@testabc/shared";

/** `thanks` is only used when the AI could not write a message for this company. */
interface Text { subject: string; thanks: (company: string) => string; steps: (link: string) => string }

/** The part with the link is a fixed text and not the AI's, because the link must arrive exactly as it is. */
const TEXT: Record<Language, Text> = {
  en: {
    subject: `Register your company with ${BRAND.network}`,
    thanks: (company) => `Dear ${company},

Thank you for your interest in ${BRAND.network}.`,
    steps: (link) => `Please register your company here:
${link}

We have already filled in what we know about you. Please check it, correct what is wrong, and add what is missing. After that you are on the leaderboard and can use the group chat of our members.

This link is only for your company, so please do not pass it on.

${BRAND.network} team`,
  },
  te: {
    subject: `${BRAND.network}‌లో మీ కంపెనీని నమోదు చేసుకోండి`,
    thanks: (company) => `ప్రియమైన ${company},

${BRAND.network} పట్ల మీ ఆసక్తికి ధన్యవాదాలు.`,
    steps: (link) => `దయచేసి మీ కంపెనీని ఇక్కడ నమోదు చేసుకోండి:
${link}

మీ గురించి మాకు తెలిసిన వివరాలను ముందే నింపాము. దయచేసి వాటిని చూసి, తప్పులు సరిదిద్ది, లేనివి చేర్చండి. ఆ తర్వాత మీరు లీడర్‌బోర్డ్‌లో కనిపిస్తారు, మా సభ్యుల గ్రూప్ చాట్‌ను ఉపయోగించవచ్చు.

ఈ లింక్ మీ కంపెనీకి మాత్రమే, కాబట్టి దయచేసి దీన్ని ఇతరులకు పంపవద్దు.

${BRAND.network} team`,
  },
  mr: {
    subject: `${BRAND.network} मध्ये तुमच्या कंपनीची नोंदणी करा`,
    thanks: (company) => `प्रिय ${company},

${BRAND.network} मध्ये रस दाखवल्याबद्दल धन्यवाद.`,
    steps: (link) => `कृपया तुमच्या कंपनीची नोंदणी येथे करा:
${link}

तुमच्याबद्दल आम्हाला असलेली माहिती आम्ही आधीच भरली आहे. कृपया ती तपासा, चुकीचे असेल ते दुरुस्त करा आणि राहिलेले भरा. त्यानंतर तुम्ही लीडरबोर्डवर दिसाल आणि आमच्या सदस्यांचा ग्रुप चॅट वापरू शकाल.

ही लिंक फक्त तुमच्या कंपनीसाठी आहे, म्हणून कृपया ती इतरांना पाठवू नका.

${BRAND.network} team`,
  },
  hi: {
    subject: `${BRAND.network} में अपनी कंपनी का पंजीकरण करें`,
    thanks: (company) => `प्रिय ${company},

${BRAND.network} में रुचि दिखाने के लिए धन्यवाद।`,
    steps: (link) => `कृपया अपनी कंपनी का पंजीकरण यहाँ करें:
${link}

आपके बारे में हमारे पास जो जानकारी है, वह हमने पहले से भर दी है। कृपया उसे जाँचें, जो गलत हो उसे ठीक करें और जो बाकी हो उसे भरें। इसके बाद आप लीडरबोर्ड पर दिखेंगे और हमारे सदस्यों की ग्रुप चैट इस्तेमाल कर सकेंगे।

यह लिंक केवल आपकी कंपनी के लिए है, इसलिए कृपया इसे किसी और को न भेजें।

${BRAND.network} team`,
  },
};

/** The email with the registration link: first the message for this company, then the link. With the same in English for the staff. */
export function registrationEmail(language: Language, company: string, link: string, message: DraftedEmail | null): DraftedEmail {
  const inEnglish = `${TEXT.en.subject}\n\n${TEXT.en.thanks(company)}`;
  const top = message ?? { subject: TEXT[language].subject, body: TEXT[language].thanks(company), english: inEnglish };
  return {
    subject: top.subject, body: `${top.body.trim()}\n\n${TEXT[language].steps(link)}`,
    english: language === "en" ? null : `${(top.english ?? inEnglish).trim()}\n\n${TEXT.en.steps(link)}`,
  };
}
