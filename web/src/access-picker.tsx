import {useId} from "react";
import type {Access, Member} from "./client";

export function AccessPicker({value, members, exclude, onChange, privateLabel = "Only me"}: {
  value: Access; members: Member[]; exclude: string; onChange: (access: Access) => void; privateLabel?: string;
}) {
  const group = useId();
  return <fieldset className="family-access-picker">
    <legend>Who can see this?</legend>
    <label><input type="radio" name={group} checked={value.mode === "private"} onChange={() => onChange({mode: "private", recipients: []})}/>{privateLabel}</label>
    <label><input type="radio" name={group} checked={value.mode === "selected"} onChange={() => onChange({mode: "selected", recipients: []})}/>Selected members</label>
    <label><input type="radio" name={group} checked={value.mode === "everyone"} onChange={() => onChange({mode: "everyone", recipients: []})}/>Everyone in the household</label>
    {value.mode === "selected" && <div className="family-recipients">
      {members.filter(member => member.id !== exclude).map(member => <label key={member.id}>
        <input type="checkbox" checked={value.recipients.includes(member.id)} onChange={event => {
          const recipients = event.target.checked ? [...value.recipients, member.id] : value.recipients.filter(id => id !== member.id);
          onChange({mode: "selected", recipients});
        }}/>{member.name}{member.status === "invited" && <small>Invitation pending</small>}
      </label>)}
    </div>}
  </fieldset>;
}
