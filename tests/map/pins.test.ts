// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { type MapPin, MapView } from '../../src/map/MapView';

vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '' }));
vi.mock('maplibre-gl', () => {
  class FakeMap {
    touchZoomRotate = { disableRotation() {} };
    keyboard = { disableRotation() {} };
    constructor(readonly options: { container: HTMLElement }) {}
    addControl() {}
    on() {}
  }
  class Marker {
    constructor(readonly options: { element: HTMLElement }) {}
    setLngLat() {
      return this;
    }
    addTo(map: FakeMap) {
      map.options.container.append(this.options.element);
      return this;
    }
    getElement() {
      return this.options.element;
    }
    remove() {
      this.options.element.remove();
    }
  }
  return { Map: FakeMap, Marker, AttributionControl: class {}, addProtocol() {}, setWorkerUrl() {} };
});

const favorite = (name: string, onClick = () => {}): MapPin => ({
  kind: 'favorite',
  longitude: 9.19,
  latitude: 45.46,
  name,
  detail: '↑ 07:00',
  color: 'red',
  onClick,
});
const here: MapPin = { kind: 'here', longitude: 9.19, latitude: 45.46, name: 'Here', onClick: () => {} };

describe('MapView.setPins', () => {
  it('updates markers in place and only creates or removes what changed', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    const container = document.createElement('div');
    document.body.append(container);
    const view = new MapView(container, {
      time: 0,
      language: 'en',
      centre: [0, 0],
      projection: 'mercator',
      onTap: () => {},
    });
    const first = vi.fn();
    view.setPins([favorite('A', first), here]);
    const [a, current] = container.querySelectorAll('button');
    a.focus();

    // A second favorite at the very same spot, added later.
    const latest = vi.fn();
    view.setPins([favorite('A2', latest), favorite('B'), here]);
    const nodes = [...container.querySelectorAll('button')];
    expect(nodes).toHaveLength(3);
    expect(nodes.slice(0, 2)).toEqual([a, current]);
    expect(document.activeElement).toBe(a);
    expect(a.textContent).toBe('A2↑ 07:00');
    expect(a.getAttribute('aria-label')).toBe('A2, ↑ 07:00');
    expect(Number(current.style.zIndex)).toBeGreaterThan(Number(nodes[2].style.zIndex));
    a.click();
    expect(latest).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();

    view.setPins([favorite('A2')]);
    expect([...container.querySelectorAll('button')]).toEqual([a]);
  });
});
