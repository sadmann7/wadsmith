import { usePathname } from "next/navigation";

import { EpisodeScreen } from "@/components/episodes/episode-screen";
import { parseRoomCode } from "@/lib/engine/room";
import { playTarget } from "@/lib/episodes/published";
import { homePath } from "@/lib/episodes/routes";

import { DeviceNotice } from "./device-notice";
import { lazyPart, PartUnavailable } from "./lazy-part";

const CoopJoin = lazyPart(
  () => import("@/components/play/join-room").then((m) => m.CoopJoin),
  () => <PartUnavailable onClose={goHome} />,
);
const PublishedPlayer = lazyPart(
  () =>
    import("@/components/play/published-player").then((m) => m.PublishedPlayer),
  () => <PartUnavailable onClose={goHome} />,
);

function goHome() {
  history.pushState(null, "", homePath);
}

export function AppRoot() {
  const pathname = usePathname();
  const joining = /^\/join\/([^/]+)\/?$/.exec(pathname);
  const code = joining ? parseRoomCode(decodeURIComponent(joining[1])) : null;
  const published = playTarget(pathname);
  return (
    <>
      {published ? (
        <PublishedPlayer id={published} />
      ) : code ? (
        <CoopJoin code={code} />
      ) : (
        <EpisodeScreen />
      )}
      <DeviceNotice />
    </>
  );
}
