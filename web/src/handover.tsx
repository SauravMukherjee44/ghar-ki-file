import {useEffect, useState} from "react";
import {ArrowRight, Check} from "lucide-react";
import {api, type Member} from "./client";

type Handover = {id: string; from: string; to: string; next_step: string; acknowledged: boolean; checked_at: string | null;
  account: {id: string; property: string; name: string; kind: string; ending: string} | null};

export function HandoverBoard({person, members}: {person: string; members: Member[]}) {
  const [items, setItems] = useState<Handover[]>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const name = (id: string) => members.find(member => member.id === id)?.name ?? "Family member";

  useEffect(() => {
    let active = true;
    api<Handover[]>("handovers").then(value => { if (active) setItems(value); })
      .catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, []);

  async function acknowledge(identity: string) {
    setPending(identity);
    setError("");
    try {
      setItems(await api<Handover[]>(`handovers/${identity}/acknowledge`, {}));
    } catch (failure) { setError((failure as Error).message); }
    finally { setPending(""); }
  }

  return <section className="handover-board" aria-labelledby="utility-handovers">
    <div className="section-heading"><h2 id="utility-handovers">Assigned handovers</h2><a href="#accounts">Cards & utilities <ArrowRight size={15}/></a></div>
    {error && <p className="notice error" role="alert">{error}</p>}
    {items?.length === 0 && <p className="panel empty">Refresh a utility account and prepare a handover to send its next step to your family.</p>}
    <div className="handover-list">{items?.slice().sort((first, second) => Number(first.acknowledged) - Number(second.acknowledged)
      || Number(second.to === person) - Number(first.to === person)).map(item => <article className="panel handover-item" key={item.id}>
      <div>
        <span className="section-kicker">{name(item.from)} <ArrowRight size={13}/> {name(item.to)}</span>
        <h3>{item.account ? `${item.account.property || item.account.name} · ${item.account.kind} ${item.account.ending}` : "Account unavailable"}</h3>
        <p>{item.next_step}</p>
        {item.account && <>
          {item.checked_at && <small>Checked {new Date(item.checked_at).toLocaleString("en-IN", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata"})}</small>}
          <a href={"#accounts/" + item.account.id}>Open linked account <ArrowRight size={13}/></a>
        </>}
      </div>
      {!item.account ? <span className="handover-state">Account unavailable</span>
        : item.acknowledged ? <span className="handover-state"><Check size={16}/> Acknowledged</span>
        : item.to === person ? <button className="secondary" disabled={Boolean(pending)}
          onClick={() => void acknowledge(item.id)}>{pending === item.id ? "Saving…" : "Acknowledge"}</button>
        : <span className="handover-state">Waiting for {name(item.to)}</span>}
    </article>)}</div>
  </section>;
}
