import type { Language } from "../../common/common";

/**
 * One copy for the page and the database, so we store exactly what the person agreed to.
 * It also covers the group chat, where other members see the display name.
 */
export const REGISTRATION_CONSENT: Record<Language, string> = {
  en: "I may speak for this company, and the details above are correct. I agree that they are saved for this test. My display name and district may appear on a public leaderboard with my points, and in the group chat. I can opt out at any time.",
  te: "ఈ కంపెనీ తరఫున మాట్లాడే అధికారం నాకు ఉంది, పై వివరాలు సరైనవి. ఈ పరీక్ష కోసం వాటిని భద్రపరచడానికి నేను అంగీకరిస్తున్నాను. నా ప్రదర్శన పేరు, జిల్లా పాయింట్లతో పాటు పబ్లిక్ లీడర్‌బోర్డ్‌లో, గ్రూప్ చాట్‌లో కనిపించవచ్చు. నేను ఎప్పుడైనా వైదొలగవచ్చు.",
  mr: "मला या कंपनीच्या वतीने बोलण्याचा अधिकार आहे आणि वरील माहिती बरोबर आहे. या चाचणीसाठी ती जतन करण्यास मी सहमत आहे. माझे प्रदर्शित नाव आणि जिल्हा गुणांसह सार्वजनिक लीडरबोर्डवर आणि ग्रुप चॅटमध्ये दिसू शकतात. मी कधीही बाहेर पडू शकतो/शकते.",
  hi: "मुझे इस कंपनी की ओर से बोलने का अधिकार है और ऊपर दी गई जानकारी सही है। इस परीक्षण के लिए इसे सहेजे जाने पर मैं सहमत हूँ। मेरा प्रदर्शित नाम और ज़िला अंकों के साथ सार्वजनिक लीडरबोर्ड पर और ग्रुप चैट में दिख सकते हैं। मैं कभी भी बाहर निकल सकता/सकती हूँ।",
};
