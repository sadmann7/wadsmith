import { CircleX, TriangleAlert } from "lucide-react";
import * as React from "react";

import type { GameMap } from "@/lib/map/types";

import {
  type ProblemScope,
  selectionProblems,
} from "@/lib/editor/selection-problems";
import { type CheckedIssue, issueText } from "@/lib/map/checks";

import { InspectorSection } from "./inspector-section";

export interface ShownCheck {
  issue: CheckedIssue;
  fixed: GameMap | null;
  canShow: boolean;
}

interface MapCheckSectionProps {
  checks: ShownCheck[];
  summary: string;
  isChecking: boolean;
  canFix: boolean;
  sectionRef?: React.Ref<HTMLDivElement>;
  onFix: (fixed: GameMap) => void;
  onShow: (issue: CheckedIssue) => void;
}

export function MapCheckSection({
  checks,
  summary,
  isChecking,
  canFix,
  sectionRef,
  onFix,
  onShow,
}: MapCheckSectionProps) {
  return (
    <InspectorSection
      title="Map check"
      detail={summary}
      sectionRef={sectionRef}
      className="map-check"
    >
      {checks.length === 0 ? (
        <p className="m-0 text-muted-foreground">
          {isChecking ? "Checking the map…" : "Nothing to fix. The map plays."}
        </p>
      ) : (
        <ul aria-label="Problems">
          {checks.map((check) => (
            <IssueRow
              key={check.issue.id}
              check={check}
              canFix={canFix}
              onFix={onFix}
              onShow={onShow}
            />
          ))}
        </ul>
      )}
    </InspectorSection>
  );
}

interface SelectionProblemsProps {
  map: GameMap;
  scope: ProblemScope | null;
  issues: readonly CheckedIssue[];
  checks: ShownCheck[];
  canFix: boolean;
  onFix: (fixed: GameMap) => void;
  onShow: (issue: CheckedIssue) => void;
}

export function SelectionProblems({
  map,
  scope,
  issues,
  checks,
  canFix,
  onFix,
  onShow,
}: SelectionProblemsProps) {
  const problems = scope ? selectionProblems(map, issues, scope) : [];
  if (problems.length === 0) return null;
  return (
    <ul
      aria-label="Problems here"
      className="m-0 grid w-full list-none gap-2 rounded-(--ui-radius) bg-muted px-2.5 py-2"
    >
      {problems.map(({ issue, room }) => (
        <IssueRow
          key={issue.id}
          check={
            checks.find((check) => check.issue === issue) ?? {
              issue,
              fixed: null,
              canShow: Boolean(issue.target || issue.view),
            }
          }
          room={room}
          canFix={canFix}
          onFix={onFix}
          onShow={onShow}
        />
      ))}
    </ul>
  );
}

interface IssueRowProps {
  check: ShownCheck;
  room?: string | null;
  canFix: boolean;
  onFix: (fixed: GameMap) => void;
  onShow: (issue: CheckedIssue) => void;
}

function IssueRow({ check, room, canFix, onFix, onShow }: IssueRowProps) {
  const { issue, fixed, canShow } = check;
  const { title, detail } = issueText(issue);
  const isError = issue.severity === "error";
  const Icon = isError ? CircleX : TriangleAlert;
  const note = room ?? detail;
  return (
    <li className="check-issue">
      <Icon
        size={14}
        className={isError ? "text-destructive" : "text-warning"}
        aria-hidden="true"
      />
      <span className="sr-only">{isError ? "Error: " : "Warning: "}</span>
      <div className="min-w-0">
        <div>{title}</div>
        {note ? (
          <div className="font-mono text-xs wrap-break-word text-muted-foreground">
            {note}
          </div>
        ) : null}
      </div>
      {fixed ? (
        <button
          type="button"
          className="check-action text-primary"
          aria-label={`${issue.fixLabel ?? "Fix"}: ${title}`}
          disabled={!canFix}
          onClick={() => onFix(fixed)}
        >
          {issue.fixLabel ?? "Fix"}
        </button>
      ) : canShow ? (
        <button
          type="button"
          className="check-action text-muted-foreground hover:text-foreground"
          aria-label={`Show: ${title}`}
          onClick={() => onShow(issue)}
        >
          Show
        </button>
      ) : null}
    </li>
  );
}
