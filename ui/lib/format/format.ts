export const rupees = (amount: number) => `Rs ${amount.toLocaleString("en-IN")}`;
export const label = (value: string | null) => (value ? value.replaceAll("_", " ") : "–");
export const day = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const when = (value: string) => new Date(value).toLocaleString("en-IN");
