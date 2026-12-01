// @vitest-environment happy-dom
import * as React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { lazyPart } from "./lazy-part";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

it("shows the failure, then loads on the next mount", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const load = vi
    .fn<() => Promise<typeof Greeting>>()
    .mockRejectedValueOnce(new Error("Failed to load chunk"))
    .mockResolvedValue(Greeting);
  const Part = lazyPart(load, (props) => <p>Offline {props.name}</p>);

  const failed = await render(<Part key="first" name="Ada" />);
  expect(failed.textContent).toBe("Offline Ada");

  const loaded = await render(<Part key="second" name="Ada" />);
  expect(loaded.textContent).toBe("Hello Ada");
  expect(load).toHaveBeenCalledTimes(2);
});

it("loads once for every later mount", async () => {
  const load = vi.fn(() => Promise.resolve(Greeting));
  const Part = lazyPart(load, () => null);

  await render(<Part key="first" name="Ada" />);
  const again = await render(<Part key="second" name="Lin" />);
  expect(again.textContent).toBe("Hello Lin");
  expect(load).toHaveBeenCalledTimes(1);
});

interface GreetingProps {
  name: string;
}

function Greeting({ name }: GreetingProps) {
  return <p>Hello {name}</p>;
}

const container = document.createElement("div");

async function render(node: React.ReactNode) {
  root ??= createRoot(container);
  await act(async () => root?.render(node));
  return container;
}
