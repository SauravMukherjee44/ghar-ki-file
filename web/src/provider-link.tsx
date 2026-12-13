import {useEffect, useRef, useState} from "react";
import {ArrowLeft, ArrowRight, Check, ChevronRight, Link2, LockKeyhole, X} from "lucide-react";
import {api, type UtilityAccount} from "./client";
import {type Bill} from "./evidence";
import {type InsuranceCard} from "./insurance";
import {cardTypes, type CardKind, PolicyCard, ProviderCard} from "./provider-cards";

type Provider = {id: string; name: string; kind: CardKind; reference_label: string; sample_reference: string; needs_property: boolean};
type Review = {id: string} & ({card: Omit<InsuranceCard, "expired">} | {account: UtilityAccount; statement: Bill});
export type UtilityIndex = {accounts: UtilityAccount[]; cards: InsuranceCard[]};
type Connected = UtilityIndex & {linked_id: string};

const steps = ["Card type", "Provider", "Verify account", "Review"];

export function ProviderLink({close, linked, initialKind}: {close: () => void; linked: (result: Connected) => void; initialKind?: CardKind}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(initialKind ? 1 : 0);
  const [kind, setKind] = useState<CardKind | undefined>(initialKind);
  const [provider, setProvider] = useState<Provider>();
  const [providers, setProviders] = useState<Provider[]>();
  const [reference, setReference] = useState("");
  const [property, setProperty] = useState("");
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const opener = document.activeElement;
    const modal = dialog.current;
    modal?.showModal();
    return () => {
      modal?.close();
      if (opener instanceof HTMLElement) opener.focus({preventScroll: true});
    };
  }, []);
  useEffect(() => {heading.current?.focus();}, [step]);
  useEffect(() => {
    let active = true;
    api<Provider[]>("utilities/providers").then(items => {if (active) setProviders(items);})
      .catch(failure => {if (active) setError(failure.message);});
    return () => {active = false;};
  }, [retry]);

  function move(next: number) {
    setError("");
    setStep(next);
  }

  async function submit() {
    if (pending || !provider) return;
    setError("");
    setPending(true);
    try {
      if (step === 2) {
        setReview(await api<Review>("utilities/connections/verify", {kind, provider: provider.id, reference, property}));
        move(3);
      } else if (review) {
        linked(await api<Connected>("utilities/connections/confirm", {id: review.id}));
      }
    } catch (failure) {setError((failure as Error).message);}
    finally {setPending(false);}
  }

  return <dialog ref={dialog} className="provider-dialog" aria-labelledby="provider-link-title" onCancel={event => {
    event.preventDefault();
    if (!pending) close();
  }}>
    <div className="provider-dialog-head">
      <div><span className="section-kicker"><Link2 size={15}/> Link a card or account</span>
        <h2 id="provider-link-title" ref={heading} tabIndex={-1}>{["Choose a card type", "Choose a provider", "Verify your account", "Review connection"][step]}</h2></div>
      <button type="button" className="quiet provider-close" aria-label="Close linking" disabled={pending} onClick={close}><X size={21}/></button>
    </div>
    <ol className="provider-steps" aria-label="Linking steps">{steps.map((label, index) =>
      <li key={label} aria-current={step === index ? "step" : undefined} data-complete={index < step || undefined}>
        <span aria-hidden="true">{index < step ? <Check size={13}/> : index + 1}</span>{label}</li>)}</ol>

    {step === 0 && <div className="provider-options">
      {(Object.keys(cardTypes) as CardKind[]).map(value => {
        const {icon: Icon, description} = cardTypes[value];
        return <button key={value} type="button" data-kind={value} disabled={!providers} onClick={() => {setKind(value); move(1);}}>
          <span className="provider-option-icon"><Icon size={21}/></span><span><strong>{value}</strong><small>{description}</small></span>
          <ChevronRight size={17}/>
        </button>;
      })}
    </div>}
    {!providers && !error && <p role="status">Loading sample providers…</p>}
    {step === 1 && <div className="provider-options">
      {providers?.filter(item => item.kind === kind).map(item => {
        const Icon = cardTypes[item.kind].icon;
        return <button key={item.id} type="button" data-kind={item.kind} onClick={() => {
          setProvider(item); setReference(""); setProperty(""); setReview(undefined); move(2);
        }}><span className="provider-option-icon"><Icon size={21}/></span>
          <span><strong>{item.name}</strong><small>Sample provider</small></span><ChevronRight size={17}/></button>;
      })}
    </div>}
    <form className="provider-form" onSubmit={event => {event.preventDefault(); void submit();}}>
      {step === 2 && provider && <>
        <p>Find the {provider.reference_label.toLowerCase()} for <strong>{provider.name}</strong>. For this demo, use the sample reference below.</p>
        <label htmlFor="provider-reference">{provider.reference_label}</label>
        <div className="provider-reference">
          <input id="provider-reference" value={reference} maxLength={40} required autoComplete="off" spellCheck={false}
            placeholder={provider.sample_reference} readOnly={pending} onChange={event => setReference(event.target.value)}/>
          <button className="secondary" type="button" disabled={pending} onClick={() => setReference(provider.sample_reference)}>Use sample reference</button>
        </div>
        {provider.needs_property && <label htmlFor="provider-property">Property
          <select id="provider-property" value={property} required disabled={pending} onChange={event => setProperty(event.target.value)}>
            <option value="">Select a property</option><option>Old flat</option><option>New flat</option>
          </select></label>}
      </>}
      {step === 3 && review && <>
        <p className="provider-confirmed"><Check size={17}/> Account verified by the sample provider</p>
        {"card" in review ? <PolicyCard card={{...review.card, expired: review.card.expires < new Date().toISOString().slice(0, 10)}}/>
          : <ProviderCard account={{...review.account, statement: {...review.statement, code: "due"}}}/>}
        <p className="provider-access-note"><LockKeyhole size={16}/> You and the household admin can see this read-only connection. Manage sharing in Family Workspace.</p>
      </>}
      {error && <p className="notice error" role="alert">{error}</p>}
      {!providers && error && <button className="secondary" type="button" onClick={() => {setError(""); setRetry(value => value + 1);}}>Retry</button>}
      {step > 0 && <div className="provider-form-actions">
        <button className="secondary" type="button" onClick={() => move(step - 1)} disabled={pending}><ArrowLeft size={16}/> Back</button>
        {step >= 2 && <button className="primary" type="submit" disabled={pending || (step === 2 && (!reference.trim() || (provider?.needs_property && !property)))}>
          {step === 2 ? pending ? "Verifying…" : "Verify account" : pending ? "Linking…" : "Confirm connection"} <ArrowRight size={16}/>
        </button>}
      </div>}
    </form>
  </dialog>;
}
