import { BRAND, type DraftedEmail, type Language } from "@testabc/shared";

interface Text { subject: string; hello: (company: string) => string; kit: string; address: string; pages: string; board: string; chat: string }

/** Fixed texts, so that every partner reads the same, and nobody is promised a gift that is not in the kit. */
const TEXT: Record<Language, Text> = {
  en: {
    subject: `Welcome to ${BRAND.network}`,
    hello: (company) => `Dear ${company},

Thank you for joining ${BRAND.network}. We are happy to have you on board, and we look forward to working with you.`,
    kit: "To welcome you, we are sending you a joining kit with:", address: "It goes to the address that you gave when you registered.",
    pages: "You can use these pages from now on:", board: "Leaderboard", chat: "Group chat of our members (this link is only for you)",
  },
  te: {
    subject: `${BRAND.network}‌కు స్వాగతం`,
    hello: (company) => `ప్రియమైన ${company},

${BRAND.network}‌లో చేరినందుకు ధన్యవాదాలు. మీరు మాతో చేరడం మాకు సంతోషంగా ఉంది, మీతో కలిసి పనిచేయడానికి ఎదురుచూస్తున్నాము.`,
    kit: "మీకు స్వాగతం పలుకుతూ, మేము ఒక జాయినింగ్ కిట్ పంపుతున్నాము. అందులో ఉండేవి:", address: "ఇది మీరు నమోదు చేసుకున్నప్పుడు ఇచ్చిన చిరునామాకు వస్తుంది.",
    pages: "ఇప్పటి నుండి మీరు ఈ పేజీలను ఉపయోగించవచ్చు:", board: "లీడర్‌బోర్డ్", chat: "మా సభ్యుల గ్రూప్ చాట్ (ఈ లింక్ మీకు మాత్రమే)",
  },
  mr: {
    subject: `${BRAND.network} मध्ये स्वागत आहे`,
    hello: (company) => `प्रिय ${company},

${BRAND.network} मध्ये सामील झाल्याबद्दल धन्यवाद. तुम्ही आमच्यासोबत आलात याचा आम्हाला आनंद आहे आणि तुमच्यासोबत काम करण्यास आम्ही उत्सुक आहोत.`,
    kit: "तुमच्या स्वागतासाठी आम्ही एक जॉइनिंग किट पाठवत आहोत. त्यात आहे:", address: "नोंदणी करताना तुम्ही दिलेल्या पत्त्यावर ते येईल.",
    pages: "आतापासून तुम्ही ही पाने वापरू शकता:", board: "लीडरबोर्ड", chat: "आमच्या सदस्यांचा ग्रुप चॅट (ही लिंक फक्त तुमच्यासाठी आहे)",
  },
  hi: {
    subject: `${BRAND.network} में आपका स्वागत है`,
    hello: (company) => `प्रिय ${company},

${BRAND.network} से जुड़ने के लिए धन्यवाद। हमें खुशी है कि आप हमारे साथ हैं, और हम आपके साथ काम करने के लिए उत्सुक हैं।`,
    kit: "आपके स्वागत में हम आपको एक जॉइनिंग किट भेज रहे हैं। इसमें है:", address: "यह उस पते पर आएगी जो आपने पंजीकरण के समय दिया था।",
    pages: "अब से आप इन पेजों का इस्तेमाल कर सकते हैं:", board: "लीडरबोर्ड", chat: "हमारे सदस्यों की ग्रुप चैट (यह लिंक केवल आपके लिए है)",
  },
};

/** The thank-you email after registering. It names the gifts and never what they cost. Without a kit it does not mention one. */
export function welcomeEmail(language: Language, company: string, gifts: string[] | null, links: { board: string; chat: string }): DraftedEmail {
  const write = (one: Language) => {
    const text = TEXT[one];
    const kit = gifts && `${text.kit}\n${gifts.map((gift) => `- ${gift}`).join("\n")}\n${text.address}`;
    const pages = `${text.pages}\n${text.board}: ${links.board}\n${text.chat}: ${links.chat}`;
    return { subject: text.subject, body: [text.hello(company), kit, pages, `${BRAND.network} team`].filter(Boolean).join("\n\n") };
  };
  const english = write("en");
  return { ...write(language), english: language === "en" ? null : `${english.subject}\n\n${english.body}` };
}
