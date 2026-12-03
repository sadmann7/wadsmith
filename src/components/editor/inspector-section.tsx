import { ChevronDown } from "lucide-react";
import * as React from "react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useSectionOpen } from "@/hooks/use-section-open";
import { cn } from "@/lib/cn";

interface InspectorSectionProps {
  title: string;
  detail?: React.ReactNode;
  // The key its open state is remembered under, when it isn't the title.
  id?: string;
  defaultOpen?: boolean;
  // Controls beside the title, outside the button that opens the section.
  actions?: React.ReactNode;
  className?: string;
  sectionRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
}

export function InspectorSection({
  title,
  detail,
  id = title.toLowerCase(),
  defaultOpen = true,
  actions,
  className,
  sectionRef,
  children,
}: InspectorSectionProps) {
  const [isOpen, setIsOpen] = useSectionOpen(id, defaultOpen);
  return (
    <Collapsible
      ref={sectionRef}
      open={isOpen}
      onOpenChange={setIsOpen}
      className={cn("inspector-section", className)}
      data-section={id}
    >
      <div className="flex min-h-5 items-center gap-2">
        <h2 className="min-w-0 flex-1">
          <CollapsibleTrigger className="section-trigger">
            <ChevronDown
              size={12}
              strokeWidth={2.25}
              aria-hidden="true"
              className="text-muted-foreground transition-transform duration-150 group-data-closed/collapsible:-rotate-90 motion-reduce:transition-none"
            />
            {title}
            {detail ? (
              <>
                <span className="sr-only">, </span>
                <span>{detail}</span>
              </>
            ) : null}
          </CollapsibleTrigger>
        </h2>
        {actions}
      </div>
      <CollapsibleContent
        keepMounted
        className="flex flex-col gap-2.5 pt-2.5 data-closed:hidden"
      >
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

interface AdvancedSectionProps {
  detail?: string;
  children: React.ReactNode;
}

export function AdvancedSection({ detail, children }: AdvancedSectionProps) {
  return (
    <InspectorSection title="Advanced" detail={detail} defaultOpen={false}>
      {children}
    </InspectorSection>
  );
}
