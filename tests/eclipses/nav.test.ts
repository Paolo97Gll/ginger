import { describe, expect, it } from 'vitest';

import { parseHash } from '../../src/app/nav';

describe('eclipse routes', () => {
  it('parses the list, a detail and the live screen', () => {
    expect(parseHash('#eclipses')).toEqual({ tab: 'eclipses' });
    expect(parseHash('#eclipses/2027-08-02')).toEqual({ tab: 'eclipses', eclipse: '2027-08-02' });
    expect(parseHash('#eclipses/2027-08-02/live')).toEqual({ tab: 'eclipses', eclipse: '2027-08-02', live: true });
  });

  it('parses the path on the map and the screens of a point tapped there', () => {
    expect(parseHash('#map/eclipse/2027-08-02')).toEqual({ tab: 'map', eclipse: '2027-08-02' });
    expect(parseHash('#map/eclipse/tomorrow')).toEqual({ tab: 'map' });
    expect(parseHash('#eclipses/2027-08-02/point')).toEqual({ tab: 'eclipses', eclipse: '2027-08-02', point: true });
    expect(parseHash('#eclipses/2027-08-02/point/live')).toEqual({
      tab: 'eclipses',
      eclipse: '2027-08-02',
      point: true,
      live: true,
    });
  });

  it('ignores malformed eclipse ids and keeps the other routes', () => {
    expect(parseHash('#eclipses/tomorrow')).toEqual({ tab: 'eclipses' });
    expect(parseHash('#eclipses/2027-8-2')).toEqual({ tab: 'eclipses' });
    expect(parseHash('#today/magic')).toEqual({ tab: 'today' });
    expect(parseHash('#nowhere')).toEqual({ tab: 'today' });
  });
});
