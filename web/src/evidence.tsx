import {ReceiptText} from "lucide-react";

export type Bill = {kind: string; property: string; account: string; period: string; amount: number; source: string; status: string; due?: string};
export const money = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: 0});
export const dateLabel = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("en-IN", {dateStyle: "medium"});
export const checkedLabel = (value: string) => new Date(value).toLocaleString("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

export function ReceiptCard({bill, differs}: {bill: Bill; differs: boolean}) {
  return <article className="receipt">
    <div className="receipt-label"><ReceiptText size={18}/> {bill.kind} <span className="receipt-status">{bill.status}</span></div>
    <h4>{bill.property}</h4>
    <dl>
      <dt>Account ending</dt><dd className={differs ? "emphasis" : ""}>{bill.account.slice(-4)}</dd>
      <dt>Billing month</dt><dd>{new Date(bill.period + "-01T12:00:00").toLocaleDateString("en-IN", {month: "long", year: "numeric"})}</dd>
      {bill.due && <><dt>Due date</dt><dd>{dateLabel(bill.due)}</dd></>}
      <dt>Amount</dt><dd>{money.format(bill.amount)}</dd>
    </dl>
    <small>{bill.source}</small>
  </article>;
}
