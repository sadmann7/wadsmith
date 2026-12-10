import type { GameMap, Point } from "@/lib/map/types";

import { clearView, sectorAt } from "@/lib/map/geometry";

import { cameraBetween, easeOut } from "./glide";
import { type Camera, startCamera } from "./render";

export class SceneCamera {
  walked = false;
  private current: Camera;
  private start: Camera;
  private readonly listeners = new Set<() => void>();
  private frame: number | null = null;
  private gliding: Camera | null = null;

  constructor(map: GameMap) {
    this.current = startCamera(map);
    this.start = this.current;
  }

  get position() {
    return this.current;
  }

  set position(next: Camera) {
    this.stopGlide();
    this.place(next);
  }

  get isGliding() {
    return this.gliding !== null;
  }

  glideTo(to: Camera, ms: number) {
    this.stopGlide();
    this.walked = true;
    if (ms <= 0 || typeof requestAnimationFrame !== "function") {
      this.position = to;
      return;
    }
    const from = this.current;
    const start = performance.now();
    const step = (now: number) => {
      if (this.gliding !== to) return;
      const t = Math.min(1, (now - start) / ms);
      this.place(cameraBetween(from, to, easeOut(t)));
      if (this.gliding !== to) return;
      if (t < 1) this.frame = requestAnimationFrame(step);
      else this.stopGlide();
    };
    this.gliding = to;
    this.frame = requestAnimationFrame(step);
  }

  stopGlide() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.gliding = null;
  }

  private place(next: Camera) {
    const { x, y, angle, pitch, lift } = this.current;
    if (
      next.x === x &&
      next.y === y &&
      next.angle === angle &&
      next.pitch === pitch &&
      next.lift === lift
    ) {
      return;
    }
    this.current = next;
    for (const listener of this.listeners) listener();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // Until someone walks, the camera stands on the player start and follows
  // it when an edit here moves it. A drag in progress can leave it outside a
  // room for a moment, so it only resets on committed maps.
  sync(map: GameMap, isDraft = false) {
    if (this.gliding) {
      if (sectorAt(map, this.gliding)) return;
      this.stopGlide();
    }
    const inRoom = isDraft || sectorAt(map, this.current) !== undefined;
    if (this.walked && inRoom) return;
    const start = startCamera(map);
    const moved = !sameSpot(start, this.start);
    this.start = start;
    if (this.walked || !inRoom || moved) {
      this.walked = false;
      this.position = start;
    }
  }

  // Takes someone else's edit as the new start without moving the camera.
  keep(map: GameMap) {
    this.start = startCamera(map);
  }

  reset(map: GameMap) {
    this.walked = false;
    this.start = startCamera(map);
    this.position = this.start;
  }

  moveTo(map: GameMap, point: Point) {
    const sector = sectorAt(map, point);
    if (!sector || sector.door) return false;
    this.walked = true;
    this.position = { ...this.current, x: point.x, y: point.y };
    return true;
  }

  placeAt(map: GameMap, point: Point, angle: number) {
    const sector = sectorAt(map, point);
    if (!sector || sector.door) return false;
    this.walked = true;
    this.position = { ...this.current, ...point, angle };
    return true;
  }

  turnBy(degrees: number) {
    const angle = (((this.current.angle + degrees) % 360) + 360) % 360;
    this.walked = true;
    this.position = { ...this.current, angle };
    return angle;
  }

  turnTo(target: Point, snapDegrees = 0) {
    const dx = target.x - this.current.x;
    const dy = this.current.y - target.y;
    if (dx === 0 && dy === 0) return this.current.angle;
    const raw = (Math.atan2(dy, dx) * 180) / Math.PI;
    const snapped =
      snapDegrees > 0 ? Math.round(raw / snapDegrees) * snapDegrees : raw;
    const angle = ((snapped % 360) + 360) % 360;
    this.walked = true;
    this.position = { ...this.current, angle };
    return angle;
  }

  lookAt(map: GameMap, from: Point, target: Point | null) {
    const view = this.viewFrom(map, from, target);
    if (!view) return false;
    this.walked = true;
    this.position = view;
    return true;
  }

  viewFrom(map: GameMap, from: Point, target: Point | null): Camera | null {
    const sector = sectorAt(map, from);
    if (!sector || sector.door) return null;
    const angle = target
      ? (Math.atan2(from.y - target.y, target.x - from.x) * 180) / Math.PI
      : clearView(map, sector, from);
    return { ...this.current, ...from, angle };
  }
}

function sameSpot(a: Camera, b: Camera) {
  return a.x === b.x && a.y === b.y && a.angle === b.angle;
}
