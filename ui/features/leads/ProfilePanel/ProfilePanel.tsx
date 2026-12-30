import { type Fact, groupFacts, PROFILE, type ProfileGroup } from "@testabc/shared";
import { SourceLink } from "@/components/SourceLink/SourceLink";
import styles from "./ProfilePanel.module.css";

const GROUPS: ProfileGroup[] = [...(Object.keys(PROFILE) as (keyof typeof PROFILE)[]), "Other details"];

/** Several values of one fact stand together: three brands are one line. */
function joined(facts: Fact[]): [string, string[]][] {
  const values = new Map<string, string[]>();
  for (const { label, value } of facts) values.set(label, [...(values.get(label) ?? []), value]);
  return [...values];
}

/** Everything the list, the map and the website said that has no field of its own, in groups. It also names what nobody told us yet. */
export function ProfilePanel({ metadata }: { metadata: string }) {
  const known = groupFacts(metadata);
  return (
    <section className="card">
      <h2>Company profile</h2>
      <div className={styles.groups}>
        {GROUPS.map((group) => {
          const facts = joined(known.get(group) ?? []);
          const gaps = group === "Other details" ? [] : PROFILE[group].filter((label) => !facts.some(([name]) => name === label) && !/^(Other|Listed|Map) /.test(label));
          if (facts.length === 0 && gaps.length === 0) return null;
          return (
            <div className={styles.group} key={group}>
              <h3>{group}</h3>
              <dl>{facts.map(([name, values]) => (
                <div key={name || values[0]}>{name && <dt>{name}</dt>}
                  <dd className={name ? undefined : styles.alone}>{values.map((value, i) => (
                    <span key={value}>{i > 0 && ", "}{/^https?:\/\/\S+$/.test(value) ? <SourceLink url={value} /> : value}</span>))}</dd></div>
              ))}</dl>
              {gaps.length > 0 && <p className={styles.gaps}>Not found: {gaps.join(", ")}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
