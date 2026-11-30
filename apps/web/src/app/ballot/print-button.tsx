"use client";
import { Icon } from "@/components/Icon";

export function BallotPrintButton() {
  return (
    <button onClick={() => window.print()} className="ivBtnPrimary text-xs px-3 py-1.5">
      <Icon name="send" size={14} /> Print
    </button>
  );
}
