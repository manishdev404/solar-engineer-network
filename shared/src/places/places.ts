export const STATES = ["Maharashtra", "Telangana", "Andhra Pradesh", "Madhya Pradesh"] as const;
export type StateName = (typeof STATES)[number];

const list = (names: string): readonly string[] => names.split(",").map((name) => name.trim());

/** Current official names. Older names are in DISTRICT_ALIASES. */
export const DISTRICTS: Record<StateName, readonly string[]> = {
  Maharashtra: list(`Ahilyanagar, Akola, Amravati, Beed, Bhandara, Buldhana, Chandrapur, Chhatrapati Sambhajinagar,
    Dharashiv, Dhule, Gadchiroli, Gondia, Hingoli, Jalgaon, Jalna, Kolhapur, Latur, Mumbai City, Mumbai Suburban, Nagpur,
    Nanded, Nandurbar, Nashik, Palghar, Parbhani, Pune, Raigad, Ratnagiri, Sangli, Satara, Sindhudurg, Solapur, Thane,
    Wardha, Washim, Yavatmal`),
  Telangana: list(`Adilabad, Bhadradri Kothagudem, Hanamkonda, Hyderabad, Jagtial, Jangaon, Jayashankar Bhupalpally,
    Jogulamba Gadwal, Kamareddy, Karimnagar, Khammam, Kumuram Bheem Asifabad, Mahabubabad, Mahabubnagar, Mancherial, Medak,
    Medchal-Malkajgiri, Mulugu, Nagarkurnool, Nalgonda, Narayanpet, Nirmal, Nizamabad, Peddapalli, Rajanna Sircilla,
    Rangareddy, Sangareddy, Siddipet, Suryapet, Vikarabad, Wanaparthy, Warangal, Yadadri Bhuvanagiri`),
  "Andhra Pradesh": list(`Alluri Sitharama Raju, Anakapalli, Anantapur, Annamayya, Bapatla, Chittoor, Dr. B.R. Ambedkar Konaseema,
    East Godavari, Eluru, Guntur, Kakinada, Krishna, Kurnool, Markapuram, Nandyal, NTR, Palnadu, Parvathipuram Manyam, Polavaram, Prakasam,
    Sri Potti Sriramulu Nellore, Sri Sathya Sai, Srikakulam, Tirupati, Visakhapatnam, Vizianagaram, West Godavari, YSR Kadapa`),
  "Madhya Pradesh": list(`Agar Malwa, Alirajpur, Anuppur, Ashoknagar, Balaghat, Barwani, Betul, Bhind, Bhopal, Burhanpur, Chhatarpur,
    Chhindwara, Damoh, Datia, Dewas, Dhar, Dindori, Guna, Gwalior, Harda, Indore, Jabalpur, Jhabua, Katni, Khandwa, Khargone,
    Maihar, Mandla, Mandsaur, Mauganj, Morena, Narmadapuram, Narsinghpur, Neemuch, Niwari, Pandhurna, Panna, Raisen, Rajgarh, Ratlam,
    Rewa, Sagar, Satna, Sehore, Seoni, Shahdol, Shajapur, Sheopur, Shivpuri, Sidhi, Singrauli, Tikamgarh, Ujjain, Umaria, Vidisha`),
};

/** Lists are often older than the new names, or use another spelling (India Post has several). */
export const DISTRICT_ALIASES: Record<string, readonly string[]> = {
  Ahilyanagar: ["Ahmednagar", "Ahmadnagar"], Beed: ["Bid"], Buldhana: ["Buldana"], Gondia: ["Gondiya"],
  "Chhatrapati Sambhajinagar": ["Aurangabad", "Sambhajinagar"], Dharashiv: ["Osmanabad"],
  Nashik: ["Nasik"], Pune: ["Poona"], Raigad: ["Raigarh"], Thane: ["Thana"],
  "Mumbai City": ["Mumbai"], "Mumbai Suburban": ["Mumbai Suburb"],
  Hanamkonda: ["Hanumakonda", "Warangal Urban"], Warangal: ["Warangal Rural"], Rangareddy: ["Ranga Reddy"],
  Jagtial: ["Jagityal", "Jagitial"], Jangaon: ["Jangoan"],
  "Jayashankar Bhupalpally": ["Jayashankar Bhupalapally"], "Medchal-Malkajgiri": ["Medchal", "Medchal Malkajgiri"], Mahabubnagar: ["Mahbubnagar"],
  "Kumuram Bheem Asifabad": ["Komaram Bheem", "Asifabad"], "Yadadri Bhuvanagiri": ["Yadadri"],
  Anantapur: ["Ananthapuramu", "Anantapuram"], "Sri Potti Sriramulu Nellore": ["Nellore", "SPSR Nellore"], "YSR Kadapa": ["Kadapa", "Cuddapah", "YSR", "Y.S.R."],
  "Dr. B.R. Ambedkar Konaseema": ["Konaseema"], Visakhapatnam: ["Vizag", "Visakhapatanam"],
  Narmadapuram: ["Hoshangabad"], Khandwa: ["East Nimar"], Khargone: ["West Nimar"],
};

const STATE_ALIASES: Record<StateName, readonly string[]> = {
  Maharashtra: ["MH"], Telangana: ["TS", "TG"], "Andhra Pradesh": ["AP"], "Madhya Pradesh": ["MP"],
};
export const stateNames = (state: StateName): string[] => [state, ...STATE_ALIASES[state]];
export const districtNames = (district: string): string[] => [district, ...(DISTRICT_ALIASES[district] ?? [])];

/** Our name of a district, from any spelling of it. Undefined when the state has no such district. */
export function findDistrict(state: StateName, name: string): string | undefined {
  const plain = (text: string) => text.toLowerCase().replace(/\bdistrict\b/g, "").replace(/[^a-z]+/g, " ").trim();
  return DISTRICTS[state].find((district) => districtNames(district).some((one) => plain(one) === plain(name)));
}

/** Names of our districts that another state of India has too. */
export const SHARED_NAMES: Record<string, readonly [StateName, string]> = {
  Aurangabad: ["Maharashtra", "Bihar"], Raigarh: ["Maharashtra", "Chhattisgarh"],
};

/** The first two digits of the PIN codes in each state. */
const PIN_STARTS: Record<StateName, readonly string[]> = {
  Maharashtra: ["40", "41", "42", "43", "44"], Telangana: ["50"], "Andhra Pradesh": ["50", "51", "52", "53"],
  "Madhya Pradesh": ["45", "46", "47", "48"],
};

/** True when the PIN code proves that a place is not in this state. A Telangana list can have a firm in Mumbai. */
export function pinIsElsewhere(pincode: string | null, state: string | null): boolean {
  const known = STATES.find((name) => name === state);
  return Boolean(known && pincode && /^[1-9]\d{5}$/.test(pincode) && !PIN_STARTS[known].includes(pincode.slice(0, 2)));
}
