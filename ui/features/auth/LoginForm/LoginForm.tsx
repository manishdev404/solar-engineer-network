"use client";
import { BRAND } from "@testabc/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/Logo/Logo";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { supabase } from "@/lib/supabase/supabase";
import { useAction } from "@/lib/useAction/useAction";
import styles from "./LoginForm.module.css";

const STEPS = [
  ["Find", "Type a goal and get real solar businesses, each with its source."],
  ["Check", "See the evidence and the reasons behind every score."],
  ["Invite", "Review each campaign. Nothing is sent until a person approves it."],
] as const;

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <main className={styles.page}>
      <section className={styles.intro}>
        <div className={styles.brand}><Logo size={40} />{BRAND.network}</div>
        <div>
          <p className={styles.headline}>{BRAND.tagline}</p>
          <p className={styles.about}>{BRAND.description}</p>
          <ol className={styles.steps}>{STEPS.map(([name, text]) => <li key={name}><strong>{name}</strong><span>{text}</span></li>)}</ol>
        </div>
        <p className={styles.note}>{BRAND.notice}</p>
      </section>
      <section className={styles.panel}>
        <form className={styles.form} onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const { error } = await supabase().auth.signInWithPassword({ email, password });
            if (error) throw new Error(error.message);
            router.replace("/");
          });
        }}>
          <h1>Sign in</h1>
          <p className="muted">Use your staff account to continue.</p>
          <label>Email<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label htmlFor="password">Password</label>
          <div className={styles.password}>
            <input id="password" type={visible ? "text" : "password"} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? "Hide" : "Show"}</button>
          </div>
          <ErrorText>{error}</ErrorText>
          <button className={`primary ${styles.submit}`} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="muted">No account? Ask your administrator to create one.</p>
        </form>
      </section>
    </main>
  );
}
