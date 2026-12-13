import {ArrowRight, Check, FileCheck2, HeartPulse, LockKeyhole, Users} from "lucide-react";
import {MotionClip} from "./motion-art";
import {PageHeading, Progress} from "./workspace";

export type InsuranceCard = {
  id: string;
  name: string;
  issuer: string;
  holder: string;
  member: string;
  expires: string;
  expired: boolean;
};

export function InsuranceEvidence({card}: {card: InsuranceCard}) {
  const expiry = new Date(card.expires + "T12:00:00").toLocaleDateString("en-IN", {
    day: "numeric", month: "long", year: "numeric",
  });
  return <article className="insurance-card" data-expired={card.expired}>
    <div className="receipt-label"><HeartPulse size={18}/> {card.issuer}
      <span className="receipt-status">{card.expired ? "Expired" : "In date"}</span></div>
    <h3>{card.name}</h3>
    <dl>
      <dt>Cardholder</dt><dd>{card.holder}</dd>
      <dt>Member ID</dt><dd>{card.member}</dd>
      <dt>Expiry date</dt><dd>{expiry}</dd>
    </dl>
  </article>;
}

export function InsuranceHandover({cards, meera, gap, shared, rechecked, busy, notice, error, ask, changeRole, share}: {
  cards: InsuranceCard[];
  meera: boolean;
  gap: boolean;
  shared: boolean;
  rechecked: boolean;
  busy: boolean;
  notice: string;
  error: string;
  ask: () => void;
  changeRole: () => void;
  share: () => void;
}) {
  const current = cards.find(card => card.id === "current");
  const steps = [
    {label: "Arjun checks the card", state: gap || shared ? "done" : "waiting"},
    {label: "Meera shares the current card", state: shared ? "done" : gap ? "blocked" : "waiting"},
    {label: "Arjun checks the replacement", state: rechecked ? "done" : "waiting"},
  ];

  return <>
    <PageHeading section="Health & insurance" title="Insurance handover" icon={HeartPulse}
      detail="Check which card is in date and pass the current one to the family member who needs it."/>
    <div className="insurance-layout">
      <section className="panel newspaper-frame insurance-stage">
        <div className="section-kicker"><Users size={17}/> Hospital visit</div>
        {meera ? <>
          <h2>{shared ? "The card is shared" : gap ? "Arjun needs the current card" : "Share the current card"}</h2>
          <p>{shared ? "Arjun can now find the current family card when he asks the file."
            : gap ? "Arjun found an expired card. Review the replacement and share it with him."
              : "The current family card is visible to you. Share it with Arjun when he needs it."}</p>
          {current && <InsuranceEvidence card={current}/>}
          <div className="insurance-actions">
            {shared
              ? <button className="primary" disabled={busy} onClick={changeRole}>Continue as Arjun <ArrowRight size={16}/></button>
              : <button className="primary" disabled={busy || !current || current.expired} onClick={share}><Check size={17}/> Share current card with Arjun</button>}
          </div>
        </> : <>
          <h2>{rechecked ? "Handover complete" : shared ? "The current card is ready" : gap ? "Request recorded for Meera" : "Which card should Arjun take?"}</h2>
          <p>{rechecked ? "The file checked the replacement’s expiry date and found the current family card."
            : shared ? "Ask the same question again to check the newly shared card."
            : gap ? "Meera can review and share the replacement from her profile."
              : "Ask the file which insurance card to take to the hospital. It checks the expiry date on the cards you can access."}</p>
          {rechecked && current && <InsuranceEvidence card={current}/>}
          <div className="insurance-actions">
            {gap && !shared
              ? <button className="primary" disabled={busy} onClick={changeRole}>Continue as Meera <ArrowRight size={16}/></button>
              : <button className="primary" disabled={busy} onClick={ask}>{shared ? "Ask again" : "Ask which card to take"} <ArrowRight size={16}/></button>}
          </div>
        </>}
        {notice && <p className="inline-notice" role="status">{notice}</p>}
        {error && <p className="error-text" role="alert">{error}</p>}
      </section>
      <section className="panel newspaper-frame insurance-activity" aria-label="Handover status">
        <div className="section-kicker"><FileCheck2 size={17}/> Handover status</div>
        <Progress steps={steps} label="Insurance handover steps"/>
        <p className="insurance-access"><LockKeyhole size={16}/> {shared ? "Current card shared with Arjun" : "Current card visible to Meera"}</p>
        <MotionClip clip="prosthetics-hero"/>
      </section>
    </div>
  </>;
}
