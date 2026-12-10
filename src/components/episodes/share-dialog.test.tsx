// @vitest-environment happy-dom
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { CloudLink } from "@/lib/episodes/cloud";

import { ShareDialog } from "./share-dialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  React.act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

it("explains both sharing options before putting the map online", () => {
  render(null);
  const dialog = document.querySelector("[role='dialog']");
  expect(dialog?.textContent).toContain("Share");
  expect(dialog?.textContent).toContain("Edit together");
  expect(dialog?.textContent).toContain("Let someone copy it");
  expect(dialog?.textContent).toContain("Get links");
});

it("shows distinct edit and view links once online", () => {
  render({
    id: "abc12345def67890",
    secret: "ab".repeat(24),
    revision: 1,
  });
  const dialog = document.querySelector("[role='dialog']");
  expect(dialog?.textContent).toContain("Edit together");
  expect(dialog?.textContent).toContain("Let someone copy it");
  const editInput = inputByLabel("Edit together");
  const viewInput = inputByLabel("Let someone copy it");
  expect(editInput?.value).toContain(
    `/shared/abc12345def67890#${"ab".repeat(24)}`,
  );
  expect(viewInput?.value).toMatch(/\/shared\/abc12345def67890$/);
  expect(editInput?.value).not.toBe(viewInput?.value);
  expect(dialog?.textContent).toContain("Copy edit link");
  expect(dialog?.textContent).toContain("Copy view link");
});

it("hides the edit link when the copy is view-only", () => {
  render({ id: "abc12345def67890", revision: 1 });
  const dialog = document.querySelector("[role='dialog']");
  expect(dialog?.textContent).not.toContain("Edit together");
  expect(dialog?.textContent).toContain("Let someone copy it");
  expect(inputByLabel("Edit together")).toBeNull();
  expect(inputByLabel("Let someone copy it")).not.toBeNull();
});

function render(link: CloudLink | null) {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  React.act(() =>
    root?.render(
      <ShareDialog
        name="Starter map"
        link={link}
        problem={null}
        onShare={vi.fn(() => Promise.resolve())}
        onStop={vi.fn()}
        onClose={vi.fn()}
      />,
    ),
  );
}

function inputByLabel(text: string) {
  const label = [...document.querySelectorAll("label")].find(
    (element) => element.textContent === text,
  );
  return label?.htmlFor
    ? (document.getElementById(label.htmlFor) as HTMLInputElement | null)
    : null;
}
