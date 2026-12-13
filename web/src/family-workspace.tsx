import {useEffect, useRef, useState} from "react";
import {ArrowRight, Check, Copy, KeyRound, ListTodo, LockKeyhole, UserPlus, Users} from "lucide-react";
import {api, type Access, type Member, type SpokenAssignmentDraft, householdName, sampleProfile} from "./client";
import {AccessPicker} from "./access-picker";
import {PageHeading} from "./workspace";
import "./family-workspace.css";

type ShareRecord = {kind: "memory" | "card" | "utility"; id: string; label: string; access: Access; owner?: string};
type Responsibility = {id: string; from: string; to: string; title: string; detail: string; completed: boolean};
type Workspace = {records: ShareRecord[]; tasks: Responsibility[]};
const recordTypes = {memory: "Memory", card: "Insurance card", utility: "Utility account"};

export function FamilyInvite({code}: {code: string}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <section className="panel family-invite" aria-labelledby="family-invite-title">
    <KeyRound size={25}/>
    <h1 id="family-invite-title">Join {householdName}</h1>
    <p>Accept your invitation to open your profile and see what your family has shared with you.</p>
    {error && <p className="error-text" role="alert">{error}</p>}
    <button className="primary" disabled={busy} onClick={async () => {
      setBusy(true);
      setError("");
      try {
        await api("family/join", {code});
        window.history.replaceState(null, "", "#family");
        window.location.reload();
      } catch (failure) {
        setError((failure as Error).message);
        setBusy(false);
      }
    }}>Accept invitation <ArrowRight size={17}/></button>
  </section>;
}

export async function leaveFamily() {
  await api("family/leave", {});
  window.location.reload();
}

export function FamilyWorkspace({name, person, members, memberId, joined, switchProfile, refresh, preparation}: {
  name: string; person: string; members: Member[]; memberId: string; joined: boolean;
  switchProfile: (id: string) => void; refresh: () => Promise<void>;
  preparation?: {reply_id: string; assignment_draft?: SpokenAssignmentDraft};
}) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);
  const [invite, setInvite] = useState("");
  const [record, setRecord] = useState<ShareRecord>();
  const [assignTo, setAssignTo] = useState<string>();
  const [spokenTask, setSpokenTask] = useState<SpokenAssignmentDraft & {key: string}>();
  const [nextSpokenTask, setNextSpokenTask] = useState<(SpokenAssignmentDraft & {key: string})>();
  const assignmentForm = useRef<HTMLFormElement>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const accessTitle = useRef<HTMLHeadingElement>(null);
  const admin = members.some(member => member.id === person && member.role === "admin");
  const selected = members.find(member => member.id === memberId);
  const displayName = (id: string) => members.find(member => member.id === id)?.name ?? "Family member";

  useEffect(() => {
    let active = true;
    api<Workspace>("family").then(value => {if (active) setWorkspace(value);})
      .catch(failure => {if (active) setError(failure.message);});
    return () => {active = false;};
  }, []);

  useEffect(() => {accessTitle.current?.focus();}, [record?.kind, record?.id]);
  useEffect(() => {
    if (!admin || !preparation?.assignment_draft) return;
    const prepared = {...preparation.assignment_draft, key: preparation.reply_id};
    const current = assignmentForm.current && new FormData(assignmentForm.current);
    if (current?.get("title") || current?.get("detail")) setNextSpokenTask(prepared);
    else openSpokenTask(prepared);
  }, [admin, preparation]);

  function openSpokenTask(task: SpokenAssignmentDraft & {key: string}) {
    setNextSpokenTask(undefined);
    setSpokenTask(task);
    setAssignTo(task.recipient);
  }

  function closeAssignment() {
    setAssignTo(undefined);
    setSpokenTask(undefined);
    setNextSpokenTask(undefined);
  }

  async function act(operation: () => Promise<void>) {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {await operation();}
    catch (failure) {setError((failure as Error).message);}
    finally {setBusy(false);}
  }

  async function createInvite(id: string) {
    const {code} = await api<{code: string}>(`family/members/${id}/invite`, {});
    setInvite(new URL("#family/join/" + code, window.location.href).href);
  }

  function accessLabel(access: Access) {
    if (access.mode === "private") return "Private";
    if (access.mode === "everyone") return "Everyone";
    return access.recipients.map(displayName).join(", ");
  }

  return <div className="family-workspace">
    <PageHeading section="Members & access" title={name} icon={Users}
      detail="Find your family, pass on responsibilities, and choose who can see each record."
      action={admin ? <button type="button" className="primary" disabled={busy} onClick={() => setAdding(!adding)}>
        <UserPlus size={17}/> Add member</button> : !joined ? <button type="button" className="secondary" disabled={busy}
        onClick={() => switchProfile("admin")}><Users size={16}/> Manage as Saurav</button> : undefined}/>
    {error && <p className="notice error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    {adding && <form className="panel family-form" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void act(async () => {
        const {member} = await api<{member: string}>("family/members", {
          name: fields.get("name"), relationship: fields.get("relationship"),
        });
        setAdding(false);
        await refresh();
        window.location.hash = "family/" + member;
        await createInvite(member);
      });
    }}>
      <h2>Add a family member</h2>
      <div className="family-form-fields">
        <label>Name<input name="name" maxLength={50} required autoFocus/></label>
        <label>Relationship <small>Optional</small><input name="relationship" maxLength={60} placeholder="e.g. Sister"/></label>
      </div>
      <div className="family-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setAdding(false)}>Cancel</button>
        <button className="primary" disabled={busy}><UserPlus size={16}/> Add and create invitation</button>
      </div>
    </form>}
    {invite && <div className="panel family-form">
      <h2>Invitation link</h2>
      <p>Send this one-time link to your family member. It expires in seven days.</p>
      <label>Link to join<input ref={linkInput} readOnly value={invite} onFocus={event => event.currentTarget.select()}/></label>
      <div className="family-actions">
        <button type="button" className="secondary" onClick={() => setInvite("")}>Done</button>
        <button type="button" className="primary" onClick={() => void act(async () => {
          try {await navigator.clipboard.writeText(invite); setNotice("Invitation link copied.");}
          catch {linkInput.current?.focus(); setNotice("Link selected. Copy it from the field.");}
        })}><Copy size={16}/> Copy invite</button>
      </div>
    </div>}

    <section aria-labelledby="family-directory">
      <div className="section-heading"><h2 id="family-directory">Family members</h2><span>{members.length} members</span></div>
      <div className="family-directory">
        {members.map(member => <a key={member.id} href={"#family/" + member.id} className="panel family-member"
          aria-current={member.id === memberId ? "location" : undefined}>
          <span className="family-initial" aria-hidden="true">{Array.from(member.name)[0]?.toLocaleUpperCase()}</span>
          <span><strong>{member.name} {member.id === person && <small>· You</small>}</strong>
            <small>{member.status === "invited" ? "Invitation pending" : member.relationship || "Family member"}</small></span>
          <ArrowRight size={16}/>
        </a>)}
      </div>
      {selected && <article className="panel family-form family-member-detail">
        <h3>{selected.name}</h3>
        <p>{selected.role === "admin" ? "Household admin" : selected.relationship || "Family member"}</p>
        <div className="family-actions">
          {!joined && sampleProfile(selected.id) && selected.id !== person && <button className="secondary" disabled={busy}
            onClick={() => switchProfile(selected.id)}>Switch to {selected.name}’s sample profile</button>}
          {admin && !sampleProfile(selected.id) && <button className="secondary" disabled={busy}
            onClick={() => void act(() => createInvite(selected.id))}><KeyRound size={16}/>
            {selected.status === "invited" ? "Create a new invitation" : "Create a replacement sign-in link"}</button>}
          {admin && <button className="primary" disabled={busy} onClick={() => setAssignTo(selected.id)}>
            <ListTodo size={16}/> Assign responsibility</button>}
          {joined && selected.id === person && <button className="secondary" disabled={busy}
            onClick={() => void act(leaveFamily)}>Leave family session</button>}
        </div>
      </article>}
    </section>

    <section aria-labelledby="family-tasks">
      <div className="section-heading"><h2 id="family-tasks">Responsibilities</h2>
        {admin && <button className="secondary" disabled={busy} onClick={() => setAssignTo(selected?.id ?? person)}><ListTodo size={16}/> Assign</button>}
      </div>
      {assignTo && <form className="panel family-form" key={spokenTask?.key ?? "manual"} ref={assignmentForm} onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void act(async () => {
          const tasks = await api<Responsibility[]>("family/responsibilities", {
            recipient: assignTo, title: fields.get("title"), detail: fields.get("detail"),
          });
          setWorkspace(previous => ({records: previous?.records ?? [], tasks}));
          closeAssignment();
          setNotice("Responsibility assigned.");
        });
      }}>
        <h3>Assign a responsibility</h3>
        {nextSpokenTask && <div className="inline-notice"><p>Mitra prepared another assignment. Your current edits are still here.</p>
          <button type="button" className="secondary" onClick={() => openSpokenTask(nextSpokenTask)}>Use Mitra’s draft</button>
        </div>}
        <div className="family-form-fields">
          <label>Task<input name="title" required maxLength={90} autoFocus defaultValue={spokenTask?.title} placeholder="e.g. Book the purifier service"/></label>
          <label>Assign to<select value={assignTo} onChange={event => setAssignTo(event.target.value)}>
            {members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select></label>
        </div>
        <label>Notes<textarea name="detail" maxLength={320} rows={2} defaultValue={spokenTask?.detail}/></label>
        <div className="family-actions">
          <button type="button" className="secondary" disabled={busy} onClick={closeAssignment}>Cancel</button>
          <button className="primary" disabled={busy}>Assign responsibility</button>
        </div>
      </form>}
      {workspace?.tasks.length === 0 && <p className="panel empty">No responsibilities assigned yet.</p>}
      <div className="family-list">{workspace?.tasks.map(task => <article className="panel family-list-row" key={task.id}>
        <div><h3>{task.title}</h3><small>Assigned to {displayName(task.to)} by {displayName(task.from)}</small>
          {task.detail && <p>{task.detail}</p>}</div>
        {task.completed ? <span className="family-completed"><Check size={16}/> Complete</span>
          : task.to === person ? <button className="secondary" disabled={busy} onClick={() => void act(async () => {
            const tasks = await api<Responsibility[]>(`family/responsibilities/${task.id}/complete`, {});
            setWorkspace({...workspace, tasks});
          })}>Mark complete</button> : <small>Open</small>}
      </article>)}</div>
    </section>

    <section aria-labelledby="family-sharing">
      <div className="section-heading"><h2 id="family-sharing">Record access</h2>
        <a href="#memories">Open family memories <ArrowRight size={15}/></a>
      </div>
      {!workspace && !error && <p role="status">Loading the family workspace…</p>}
      {workspace?.records.length === 0 && <p className="panel empty">Add a memory to choose who can see it.</p>}
      {record && <form className="panel family-form" onSubmit={event => {
        event.preventDefault();
        void act(async () => {
          setWorkspace(await api<Workspace>(`family/access/${record.kind}/${record.id}`, record.access));
          setRecord(undefined);
          setNotice("Access updated.");
          await refresh();
        });
      }}>
        <h3 ref={accessTitle} tabIndex={-1}>Share {record.label}</h3>
        <AccessPicker value={record.access} members={members} exclude={record.owner ?? person}
          privateLabel={record.kind === "memory" ? "Only me" : "Restricted to the owner and admin"}
          onChange={access => setRecord({...record, access})}/>
        <div className="family-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => setRecord(undefined)}>Cancel</button>
          <button className="primary" disabled={busy || (record.access.mode === "selected" && !record.access.recipients.length)}>
            <Check size={16}/> Save access</button>
        </div>
      </form>}
      <div className="family-list">{workspace?.records.map(item => <article className="panel family-list-row" key={item.kind + item.id}>
        <div><h3>{item.label}</h3><small>{recordTypes[item.kind]} · {accessLabel(item.access)}</small></div>
        <button className="secondary" disabled={busy} onClick={() => setRecord(item)} aria-label={"Change access to " + item.label}><LockKeyhole size={15}/> Manage access</button>
      </article>)}</div>
    </section>
  </div>;
}
