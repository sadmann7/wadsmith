import type * as React from "react";

import { EditorLoader } from "./editor-loader";

interface EditorPageProps {
  children: React.ReactNode;
}

export function EditorPage({ children }: EditorPageProps) {
  return (
    <div className="flex h-dvh flex-col [--app-height:100%]">
      <div className="min-h-0 flex-1">
        <EditorLoader />
      </div>
      {children}
    </div>
  );
}
