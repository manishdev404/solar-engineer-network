"use client";
import { newTesterSchema, pageOf } from "@testabc/shared";
import Link from "next/link";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Pages } from "@/components/Pages/Pages";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKeptForm } from "@/lib/useKeptForm/useKeptForm";
import { useLoad } from "@/lib/useLoad/useLoad";
import { usePages } from "@/lib/usePages/usePages";

const EMPTY = { name: "", email: "", language: "en", kind: "contractor" };

export function TestersView() {
  const { data, error, reload } = useLoad("testers", api.testers);
  const { values, field, clear } = useKeptForm("tester", EMPTY);
  const add = useAction("tester.add");
  const pages = usePages("testers");
  const shown = pageOf(data ?? [], pages);
  return (
    <>
      <h1>Testers</h1>
      <p className="muted">Test entries stand in for companies, because real ones are never contacted. Add one to a segment of a campaign and press Send: the message is recorded as sent, and its private link opens the registration page. The email address must be in ALLOWED_TEST_EMAILS. Every email goes to your own test inbox, whatever address stands here.</p>
      <ErrorText>{error}</ErrorText>
      {data && data.length > 0 && <Pages pages={pages} page={shown.page} total={shown.total}>{shown.rows.map((tester) => (
        <div className="card" key={tester.id}>
          <span className="badge test">TEST</span> <Link href={`/leads/${tester.id}`}>{tester.name}</Link> · {tester.email} · {tester.language} · {tester.kind}{tester.opted_out_at && " · opted out"}
        </div>
      ))}</Pages>}
      <form className="card" onSubmit={(event) => {
        event.preventDefault();
        void add.run(async () => { await api.addTester(newTesterSchema.parse(values)); clear(); await reload(); });
      }}>
        <h2>Add a tester</h2>
        <label>Name<input {...field("name")} required /></label>
        <label>Email<input {...field("email")} type="email" required /></label>
        <div className="row">
          <label>Language<select {...field("language")}><option value="en">English</option><option value="te">Telugu</option><option value="mr">Marathi</option><option value="hi">Hindi</option></select></label>
          <label>Business kind<select {...field("kind")}><option value="contractor">Contractor</option><option value="company">Company</option><option value="agency">Agency</option><option value="unknown">Unknown</option></select></label>
        </div>
        <button className="primary" disabled={add.busy}>Add</button>
        <ErrorText>{add.error}</ErrorText>
      </form>
    </>
  );
}
