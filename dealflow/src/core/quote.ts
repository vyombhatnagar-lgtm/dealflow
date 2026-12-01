/** Keep only what the creator typed: drop quoted history ("> ..." lines and "On ... wrote:" onwards). */
export function stripQuoted(t: string): string {
  const all = t.split(/\r?\n/);
  const cut = all.findIndex((l) => /^\s*(On .+wrote:|-{2,}\s*Original Message|From:\s.+@)/i.test(l));
  return (cut >= 0 ? all.slice(0, cut) : all).filter((l) => !l.startsWith(">")).join("\n").trim();
}
