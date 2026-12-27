import * as React from "react";

import { MapPlan } from "@/components/map-plan";
import { parseMap } from "@/lib/map/storage";

interface SavedMapPlanProps {
  map: unknown;
}

export function SavedMapPlan({ map }: SavedMapPlanProps) {
  const parsed = React.useMemo(() => {
    try {
      return parseMap(map);
    } catch {
      return null;
    }
  }, [map]);
  return parsed && parsed.sectors.length > 0 ? (
    <MapPlan map={parsed} className="landing-plan size-full" />
  ) : null;
}
