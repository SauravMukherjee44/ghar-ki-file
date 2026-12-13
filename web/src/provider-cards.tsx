import {CreditCard, Cylinder, HeartPulse, ShieldPlus, Wifi, Zap} from "lucide-react";
import {type ReactNode} from "react";
import {type UtilityAccount, type UtilityKind} from "./client";
import {checkedLabel, dateLabel, money} from "./evidence";
import {type InsuranceCard} from "./insurance";

export type CardKind = UtilityKind | "Health insurance";
export const cardTypes = {
  Electricity: {icon: Zap, description: "Meter accounts and power bills"},
  LPG: {icon: Cylinder, description: "Cooking gas and refill bills"},
  Broadband: {icon: Wifi, description: "Home internet and monthly plans"},
  "Health insurance": {icon: HeartPulse, description: "Policy cards and member details"},
  "Bank card": {icon: CreditCard, description: "Card statements and due dates"},
};

export function ProviderCard({account, children, unavailable, selected}: {
  account: UtilityAccount; children?: ReactNode; unavailable?: boolean; selected?: boolean;
}) {
  const Icon = cardTypes[account.kind].icon;
  const bank = account.kind === "Bank card";
  const statement = account.statement;
  const billStatus = statement?.code === "unconfirmed" ? "Unconfirmed" : statement?.status;
  const status = unavailable ? "Provider offline" : billStatus || "Linked";
  const heading = account.property ? account.property + " · " + account.name : account.name;
  return <article className="provider-card" data-kind={account.kind} data-selected={selected || undefined}
    id={children ? "utility-" + account.id : undefined} tabIndex={children ? -1 : undefined} aria-label={heading}>
    <div className="provider-face">
      <Icon className="provider-art" size={134} strokeWidth={1} aria-hidden="true"/>
      <div className="provider-face-top">
        <span className="provider-type"><Icon size={16} aria-hidden="true"/>{account.kind}</span>
        <span className="provider-status">{status}</span>
      </div>
      {bank && <span className="provider-chip" aria-hidden="true"/>}
      <div className="provider-title"><h3>{account.name}</h3><p>{account.property || "Card account"} <span>{account.ending}</span></p></div>
      <div className="provider-figure">
        <div><small>{unavailable ? "Last statement" : billStatus === "Due" ? "Amount due" : bank ? "Statement amount" : "Bill amount"}</small>
          <strong>{statement ? money.format(statement.amount) : "—"}</strong></div>
        {statement?.due && <div><small>Due date</small><time dateTime={statement.due}>{dateLabel(statement.due)}</time></div>}
      </div>
    </div>
    {children && <div className="provider-footer">
      <small>{account.checked_at ? "Checked " + checkedLabel(account.checked_at) : "Sample provider · Ready to check"}</small>
      {children}
    </div>}
  </article>;
}

export function PolicyCard({card, children, selected}: {card: InsuranceCard; children?: ReactNode; selected?: boolean}) {
  return <article className="provider-card" data-kind="Health insurance" data-selected={selected || undefined}
    id={children ? "utility-" + card.id : undefined} tabIndex={children ? -1 : undefined} aria-label={card.issuer + " " + card.name}>
    <div className="provider-face">
      <ShieldPlus className="provider-art" size={134} strokeWidth={1} aria-hidden="true"/>
      <div className="provider-face-top">
        <span className="provider-type"><HeartPulse size={16} aria-hidden="true"/>Health insurance</span>
        <span className="provider-status">{card.expired ? "Expired" : "In date"}</span>
      </div>
      <div className="provider-title"><h3>{card.issuer.replace(/ · sample$/, "")}</h3><p>{card.name}</p></div>
      <dl className="provider-policy-details">
        <div><dt>Cardholder</dt><dd>{card.holder}</dd></div>
        <div><dt>Member ID</dt><dd>{card.member}</dd></div>
        <div><dt>Expires</dt><dd>{dateLabel(card.expires)}</dd></div>
      </dl>
    </div>
    {children && <div className="provider-footer"><small>Sample insurance card</small>{children}</div>}
  </article>;
}
