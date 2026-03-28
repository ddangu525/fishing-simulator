/**
 * KHOA observation station mapping.
 *
 * Maps game location IDs to the nearest KHOA tidal observation station codes.
 * Station codes are from the KHOA Open API (바다누리) observation network.
 */

export interface KhoaStation {
  tideCode: string;   // DT_XXXX format
  name: string;       // Korean name
  lat: number;
  lng: number;
}

export const KHOA_STATION_MAP: Record<string, KhoaStation> = {
  geoje:     { tideCode: 'DT_0029', name: '거제도', lat: 34.801, lng: 128.699 },
  jeju:      { tideCode: 'DT_0010', name: '서귀포', lat: 33.240, lng: 126.561 },
  tongyeong: { tideCode: 'DT_0014', name: '통영',   lat: 34.827, lng: 128.434 },
  pohang:    { tideCode: 'DT_0091', name: '포항',   lat: 36.051, lng: 129.376 },
  yeosu:     { tideCode: 'DT_0016', name: '여수',   lat: 34.747, lng: 127.765 },
  ulleungdo: { tideCode: 'DT_0013', name: '울릉도', lat: 37.491, lng: 130.913 },
};
