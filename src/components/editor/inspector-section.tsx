import { createLocalStorage } from "@ui-sdk/core";
import * as React from "react";

interface InspectorSectionProps {
  title: string;
  detail?: string;
  children: React.ReactNode;
}

export function InspectorSection({
  title,
  detail,
  children,
}: InspectorSectionProps) {
  return (
    <details className="inspector-section" open>
      <summary>
        <h2>
          {title}
          {detail ? <span>{detail}</span> : null}
        </h2>
      </summary>
      <div className="flex flex-col gap-2.5">{children}</div>
    </details>
  );
}

const savedAdvanced = createLocalStorage("wadsmith:advanced");

interface AdvancedSectionProps {
  children: React.ReactNode;
}

export function AdvancedSection({ children }: AdvancedSectionProps) {
  const [isOpen, setIsOpen] = React.useState(
    () => savedAdvanced.get() === "open",
  );
  return (
    <details
      className="inspector-section"
      open={isOpen}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next === isOpen) return;
        setIsOpen(next);
        savedAdvanced.set(next ? "open" : "closed");
      }}
    >
      <summary>
        <h2>Advanced</h2>
      </summary>
      <div className="flex flex-col gap-2.5">{children}</div>
    </details>
  );
}
