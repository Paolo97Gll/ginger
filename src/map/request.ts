import { parseLocation } from '../app/location';
import type { Location } from '../app/types';
import type { Camera } from './MapView';

let pending: Location | null = null;

/** Asks the map to open its crosshair on a place (from the Places preview). */
export function requestPick(place: Location): void {
  pending = place;
}

/** The pending request, if any; it is served once. */
export function takePick(): Location | null {
  const place = pending;
  pending = null;
  return place;
}

/** What the eclipse map was showing when the detail of a point was opened from it. */
export interface EclipseMapView {
  id: string;
  selected: Location;
  camera: Camera;
}

const POINT_KEY = 'ginger.eclipsePoint';

let point: Location | null = null;
let leftView: EclipseMapView | null = null;

/**
 * Keeps the place whose eclipse detail is opened from the map (`#eclipses/<date>/point`). The current place of the app
 * is left alone. The point survives a reload (session storage), the view of the map is held in memory only.
 */
export function openEclipsePoint(view: EclipseMapView): void {
  point = view.selected;
  leftView = view;
  try {
    sessionStorage.setItem(POINT_KEY, JSON.stringify(point));
  } catch {
    // Storage blocked or full: the point stays in memory.
  }
}

/** The place of the point detail, null when none was tapped in this session. */
export function eclipsePoint(): Location | null {
  if (point) return point;
  try {
    return parseLocation(JSON.parse(sessionStorage.getItem(POINT_KEY)));
  } catch {
    return null;
  }
}

/** The view to restore on returning to the map of an eclipse; served once. */
export function takeEclipseView(id: string): EclipseMapView | null {
  const view = leftView?.id === id ? leftView : null;
  leftView = null;
  return view;
}
