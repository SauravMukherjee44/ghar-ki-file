import {useEffect, useRef, useState} from "react";
import {ArrowRight, CreditCard, HeartPulse, NotebookTabs, Plus, RefreshCw} from "lucide-react";
import {api, archiveHref, INSURANCE_QUESTION, type Member, type UtilityAccount as Asset} from "./client";
import {checkedLabel, ReceiptCard, type Bill} from "./evidence";
import {MotionClip} from "./motion-art";
import {type CardKind, PolicyCard, ProviderCard} from "./provider-cards";
import {ProviderLink, type UtilityIndex} from "./provider-link";
import {PageHeading} from "./workspace";
import "./provider-cards.css";

type Verification = {title: string; code: string; lines: string[]; checked_at?: string | null; records?: Bill[]};
const allProperties = "All properties";

export function Accounts({person, members, selected, navigate}: {
  person: string;
  members: Member[];
  selected: string;
  navigate: (page: "ask", example: string) => void;
}) {
  const [index, setIndex] = useState<UtilityIndex>();
  const [property, setProperty] = useState(allProperties);
  const [openLink, setOpenLink] = useState<CardKind | boolean>(false);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [check, setCheck] = useState<{account: Asset; result: Verification}>();
  const verification = useRef<HTMLElement>(null);
  const [handover, setHandover] = useState<string>();
  const otherMembers = members.filter(member => member.id !== person);
  const [recipient, setRecipient] = useState(person === "mother" ? "son" : "mother");

  useEffect(() => {
    let active = true;
    api<UtilityIndex>("utilities").then(data => { if (active) setIndex(data); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (selected === "link") setOpenLink(true);
    if (selected && index && [...index.accounts, ...index.cards].some(account => account.id === selected)) {
      document.getElementById("utility-" + selected)?.scrollIntoView({block: "center"});
    }
  }, [selected, index]);
  useEffect(() => {if (check) verification.current?.scrollIntoView({block: "start"});}, [check]);

  async function refresh(account: Asset) {
    if (pending) return;
    setPending(account.id);
    setCheck(undefined);
    setHandover(undefined);
    setError("");
    setNotice("");
    try {
      const result = await api<Verification>(`utilities/${account.id}/refresh`, {});
      setCheck({account, result});
      const statement = result.records?.[0];
      if (statement && result.checked_at) {
        setIndex(current => current ? {...current, accounts: current.accounts.map(item =>
          item.id === account.id ? {...item, checked_at: result.checked_at, statement: {...statement, code: result.code}} : item)} : current);
      }
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setPending(""); }
  }

  async function sendHandover() {
    if (!check || !handover?.trim() || pending) return;
    setPending("handover");
    setError("");
    try {
      await api("handovers", {account: check.account.id, next_step: handover, recipient});
      window.location.hash = "workflows";
    } catch (failure) {
      setError((failure as Error).message);
    } finally { setPending(""); }
  }

  const utilities = index?.accounts.filter(item => item.kind !== "Bank card") ?? [];
  const banks = index?.accounts.filter(item => item.kind === "Bank card") ?? [];
  const properties = [allProperties, ...new Set(utilities.map(item => item.property))];
  const visible = utilities.filter(item => property === allProperties || item.property === property);
  const renderAccount = (item: Asset) => <ProviderCard key={item.id} account={item} selected={selected === item.id}
    unavailable={check?.account.id === item.id && check.result.code === "outage"}>
    <button type="button" className="secondary provider-refresh" disabled={Boolean(pending)} onClick={() => void refresh(item)}
      aria-label={item.kind === "Bank card" ? `Refresh ${item.name} statement` : `Refresh ${item.property} ${item.kind.toLowerCase()} from ${item.name}`}>
      <RefreshCw size={15}/>{pending === item.id ? "Checking…" : item.kind === "Bank card" ? "Refresh statement" : "Refresh bill"}
    </button>
  </ProviderCard>;
  return <div className="asset-page">
    <PageHeading section="Bahi Khata" title="Cards & utilities" icon={NotebookTabs}
      detail="Check household bills, review insurance cards and keep track of bank card statements."
      action={<button type="button" className="primary" disabled={!index || Boolean(pending)}
        onClick={() => setOpenLink(true)}><Plus size={17}/> Link a card or account</button>}/>
    {openLink && <ProviderLink initialKind={typeof openLink === "string" ? openLink : undefined} close={() => {
      setOpenLink(false);
      if (selected === "link") window.location.hash = "accounts";
    }} linked={result => {
      setIndex(result);
      setOpenLink(false);
      setProperty(allProperties);
      setNotice("Connection saved. You can manage who sees it in Family Workspace.");
      window.location.hash = "accounts/" + result.linked_id;
      window.requestAnimationFrame(() => document.getElementById("utility-" + result.linked_id)?.focus({preventScroll: true}));
    }}/>}
    {error && <p role="alert" className="notice error">{error}</p>}
    {notice && <p role="status" className="inline-notice">{notice}</p>}
    <section aria-labelledby="utility-accounts">
      <div className="section-heading"><h2 id="utility-accounts">Utility accounts</h2><a href={archiveHref("Bills")}>Bill memories <ArrowRight size={15}/></a></div>
      <div className="folder-tabs" role="group" aria-label="Filter by property">
        {properties.map(value => <button key={value} type="button" className="secondary" aria-pressed={property === value}
          onClick={() => setProperty(value)}>{value}</button>)}
      </div>
      <div className="provider-grid">{visible.map(renderAccount)}</div>
      {index && !visible.length && <p className="panel empty">There are no linked accounts for this property.</p>}
      {!index && !error && <p role="status">Loading the household’s linked accounts…</p>}
    </section>
    {index && <section aria-labelledby="asset-bank">
      <div className="section-heading"><h2 id="asset-bank"><CreditCard size={19}/> Bank cards</h2>
        <a href="#family">Manage access <ArrowRight size={15}/></a></div>
      {banks.length ? <div className="provider-grid">{banks.map(renderAccount)}</div>
        : <button type="button" className="secondary" onClick={() => setOpenLink("Bank card")}><Plus size={16}/> Link a bank card</button>}
    </section>}
    {check && <article ref={verification} className="panel utility-verification" aria-live="polite">
        <div className="utility-verification-head">
          <div>
            <div className="section-kicker"><NotebookTabs size={17}/> {check.account.property || check.account.name} · {check.account.ending}</div>
            <h3>{check.result.title}</h3>
            {check.result.lines.map(line => <p key={line}>{line}</p>)}
            {check.result.checked_at && <p className="utility-check-time">Last checked {checkedLabel(check.result.checked_at)}</p>}
          </div>
          {check.account.kind === "Electricity" && !!check.result.records?.length && <MotionClip clip="trustflow"/>}
        </div>
        {!!check.result.records?.length && <div className="evidence-grid">
          {check.result.records.map(bill => <ReceiptCard key={bill.kind} bill={bill}
            differs={check.result.records!.some(record => record.account !== bill.account)}/>)}
        </div>}
        {!!check.result.records?.length && (handover === undefined
          ? <button type="button" className="secondary utility-handover-button" onClick={() => setHandover(check.result.code === "unconfirmed"
            ? "Find the receipt for the matching account and billing month."
            : "Review the statement and keep the receipt with this account.")}>Prepare handover <ArrowRight size={15}/></button>
          : <form className="utility-handover-draft" onSubmit={event => {event.preventDefault(); void sendHandover();}}>
            <label htmlFor="utility-recipient">Assign to</label>
            <select id="utility-recipient" value={recipient} onChange={event => setRecipient(event.target.value)} required>
              {otherMembers.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
            <label htmlFor="utility-next-step">Next step for your family member</label>
            <textarea id="utility-next-step" rows={2} maxLength={320} required value={handover}
              onChange={event => setHandover(event.target.value)}/>
            <div className="memory-actions">
              <button type="button" className="secondary" disabled={Boolean(pending)} onClick={() => setHandover(undefined)}>Cancel</button>
              <button className="primary" disabled={Boolean(pending) || !handover.trim()}>Assign handover</button>
            </div>
          </form>)}
    </article>}
    <section aria-labelledby="asset-insurance">
      <div className="section-heading"><h2 id="asset-insurance"><HeartPulse size={19}/> Insurance cards</h2>
        <a href="#family">Manage access <ArrowRight size={15}/></a></div>
      <div className="provider-grid">{index?.cards.map(card => <PolicyCard key={card.id} card={card} selected={selected === card.id}>
        <button type="button" className="secondary provider-refresh" onClick={() => navigate("ask", INSURANCE_QUESTION)}>
          <HeartPulse size={15}/> Ask the File</button>
      </PolicyCard>)}</div>
      {index?.cards.length === 0 && <p className="panel empty">No insurance cards have been shared with this profile.</p>}
    </section>
  </div>;
}
