/** Only the new words of a reply. The rest is our own email, quoted below it, and would confuse the reader. */
export function replyText(text: string): string {
  const lines = text.replace(/\r/g, "").split("\n");
  const end = lines.findIndex((line, i) => {
    const two = `${line} ${lines[i + 1] ?? ""}`;
    return /^\s*>/.test(line) || /^-{2,}\s*(original|forwarded) message/i.test(line.trim()) || /^_{10,}$/.test(line.trim())
      || /^\s*On\b.{5,200}\bwrote:/i.test(two) || (/^From:\s/i.test(line) && /^(Sent|Date|To):\s/i.test(lines[i + 1] ?? ""));
  });
  return (end === -1 ? lines : lines.slice(0, end)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
