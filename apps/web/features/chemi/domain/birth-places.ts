// 태어난 곳 검색 목록과 좌표. 검색 화면이 열릴 때만 import() 로 불러온다(첫 화면 번들에 넣지 않는다).
// 사주는 서울 기준 시각 보정을 쓰므로 이름만 본다. 별자리는 고른 곳의 위도·경도·시간대로 상승궁·하우스를 계산한다(K-991aa3).
// code: 국내는 시·도 행정 코드(kr:NN), 해외는 GeoNames 번호(gn:N) — chemi_profiles.birth_place_code 검사식과 같은 꼴.
// 좌표는 도시 중심(소수 4자리, birth_lat numeric(7,4)). 외부 지오코딩은 쓰지 않는다.
export type BirthPlace = { name: string; code: string; lat: number; lon: number; tz: string };

const KST = "Asia/Seoul";

export const BIRTH_PLACE_TABLE: readonly BirthPlace[] = [
  { name: "서울특별시", code: "kr:11", lat: 37.5665, lon: 126.978, tz: KST },
  { name: "부산광역시", code: "kr:26", lat: 35.1796, lon: 129.0756, tz: KST },
  { name: "대구광역시", code: "kr:27", lat: 35.8714, lon: 128.6014, tz: KST },
  { name: "인천광역시", code: "kr:28", lat: 37.4563, lon: 126.7052, tz: KST },
  { name: "광주광역시", code: "kr:29", lat: 35.1595, lon: 126.8526, tz: KST },
  { name: "대전광역시", code: "kr:30", lat: 36.3504, lon: 127.3845, tz: KST },
  { name: "울산광역시", code: "kr:31", lat: 35.5384, lon: 129.3114, tz: KST },
  { name: "세종특별자치시", code: "kr:36", lat: 36.48, lon: 127.289, tz: KST },
  { name: "수원시", code: "kr:41", lat: 37.2636, lon: 127.0286, tz: KST },
  { name: "성남시", code: "kr:41", lat: 37.42, lon: 127.1267, tz: KST },
  { name: "고양시", code: "kr:41", lat: 37.6584, lon: 126.832, tz: KST },
  { name: "용인시", code: "kr:41", lat: 37.2411, lon: 127.1776, tz: KST },
  { name: "부천시", code: "kr:41", lat: 37.5034, lon: 126.766, tz: KST },
  { name: "안산시", code: "kr:41", lat: 37.3219, lon: 126.8309, tz: KST },
  { name: "안양시", code: "kr:41", lat: 37.3943, lon: 126.9568, tz: KST },
  { name: "남양주시", code: "kr:41", lat: 37.636, lon: 127.2165, tz: KST },
  { name: "화성시", code: "kr:41", lat: 37.1995, lon: 126.8312, tz: KST },
  { name: "평택시", code: "kr:41", lat: 36.9921, lon: 127.1129, tz: KST },
  { name: "의정부시", code: "kr:41", lat: 37.7381, lon: 127.0337, tz: KST },
  { name: "파주시", code: "kr:41", lat: 37.76, lon: 126.78, tz: KST },
  { name: "시흥시", code: "kr:41", lat: 37.38, lon: 126.803, tz: KST },
  { name: "김포시", code: "kr:41", lat: 37.6153, lon: 126.7156, tz: KST },
  { name: "광명시", code: "kr:41", lat: 37.4786, lon: 126.8646, tz: KST },
  { name: "춘천시", code: "kr:51", lat: 37.8813, lon: 127.7298, tz: KST },
  { name: "원주시", code: "kr:51", lat: 37.3422, lon: 127.9202, tz: KST },
  { name: "강릉시", code: "kr:51", lat: 37.7519, lon: 128.8761, tz: KST },
  { name: "청주시", code: "kr:43", lat: 36.6424, lon: 127.489, tz: KST },
  { name: "천안시", code: "kr:44", lat: 36.8151, lon: 127.1139, tz: KST },
  { name: "전주시", code: "kr:52", lat: 35.8242, lon: 127.148, tz: KST },
  { name: "목포시", code: "kr:46", lat: 34.8118, lon: 126.3922, tz: KST },
  { name: "여수시", code: "kr:46", lat: 34.7604, lon: 127.6622, tz: KST },
  { name: "순천시", code: "kr:46", lat: 34.9507, lon: 127.4872, tz: KST },
  { name: "포항시", code: "kr:47", lat: 36.019, lon: 129.3435, tz: KST },
  { name: "경주시", code: "kr:47", lat: 35.8562, lon: 129.2247, tz: KST },
  { name: "구미시", code: "kr:47", lat: 36.1195, lon: 128.3446, tz: KST },
  { name: "창원시", code: "kr:48", lat: 35.228, lon: 128.6811, tz: KST },
  { name: "김해시", code: "kr:48", lat: 35.2285, lon: 128.8894, tz: KST },
  { name: "진주시", code: "kr:48", lat: 35.18, lon: 128.1076, tz: KST },
  { name: "제주특별자치도", code: "kr:50", lat: 33.4996, lon: 126.5312, tz: KST },
  { name: "도쿄", code: "gn:1850147", lat: 35.6895, lon: 139.6917, tz: "Asia/Tokyo" },
  { name: "오사카", code: "gn:1853909", lat: 34.6937, lon: 135.5022, tz: "Asia/Tokyo" },
  { name: "베이징", code: "gn:1816670", lat: 39.9075, lon: 116.3972, tz: "Asia/Shanghai" },
  { name: "상하이", code: "gn:1796236", lat: 31.2222, lon: 121.4581, tz: "Asia/Shanghai" },
  { name: "타이베이", code: "gn:1668341", lat: 25.0531, lon: 121.5264, tz: "Asia/Taipei" },
  { name: "홍콩", code: "gn:1819729", lat: 22.2783, lon: 114.1747, tz: "Asia/Hong_Kong" },
  { name: "방콕", code: "gn:1609350", lat: 13.7539, lon: 100.5014, tz: "Asia/Bangkok" },
  { name: "하노이", code: "gn:1581130", lat: 21.0245, lon: 105.8412, tz: "Asia/Bangkok" },
  { name: "호찌민", code: "gn:1566083", lat: 10.8231, lon: 106.6297, tz: "Asia/Ho_Chi_Minh" },
  { name: "마닐라", code: "gn:1701668", lat: 14.6042, lon: 120.9822, tz: "Asia/Manila" },
  { name: "자카르타", code: "gn:1642911", lat: -6.2146, lon: 106.8451, tz: "Asia/Jakarta" },
  { name: "싱가포르", code: "gn:1880252", lat: 1.2897, lon: 103.8501, tz: "Asia/Singapore" },
  { name: "쿠알라룸푸르", code: "gn:1735161", lat: 3.1412, lon: 101.6865, tz: "Asia/Kuala_Lumpur" },
  { name: "시드니", code: "gn:2147714", lat: -33.8678, lon: 151.2073, tz: "Australia/Sydney" },
  { name: "멜버른", code: "gn:2158177", lat: -37.814, lon: 144.9633, tz: "Australia/Melbourne" },
  { name: "뉴욕", code: "gn:5128581", lat: 40.7143, lon: -74.006, tz: "America/New_York" },
  { name: "로스앤젤레스", code: "gn:5368361", lat: 34.0522, lon: -118.2437, tz: "America/Los_Angeles" },
  { name: "샌프란시스코", code: "gn:5391959", lat: 37.7749, lon: -122.4194, tz: "America/Los_Angeles" },
  { name: "시카고", code: "gn:4887398", lat: 41.85, lon: -87.65, tz: "America/Chicago" },
  { name: "토론토", code: "gn:6167865", lat: 43.6533, lon: -79.3839, tz: "America/Toronto" },
  { name: "밴쿠버", code: "gn:6173331", lat: 49.2497, lon: -123.1193, tz: "America/Vancouver" },
  { name: "런던", code: "gn:2643743", lat: 51.5085, lon: -0.1257, tz: "Europe/London" },
  { name: "파리", code: "gn:2988507", lat: 48.8534, lon: 2.3488, tz: "Europe/Paris" },
  { name: "베를린", code: "gn:2950159", lat: 52.5244, lon: 13.4105, tz: "Europe/Berlin" },
  { name: "마드리드", code: "gn:3117735", lat: 40.4165, lon: -3.7026, tz: "Europe/Madrid" },
  { name: "상파울루", code: "gn:3448439", lat: -23.5475, lon: -46.6361, tz: "America/Sao_Paulo" },
  { name: "모스크바", code: "gn:524901", lat: 55.7522, lon: 37.6156, tz: "Europe/Moscow" },
];

export const BIRTH_PLACES: readonly string[] = BIRTH_PLACE_TABLE.map((place) => place.name);

/** 목록에 있는 이름이면 좌표를, 없으면(직접 적은 옛 값 등) null — 그때 계산은 '태어난 곳 모름'이다. */
export function birthPlaceByName(name: string | null | undefined): BirthPlace | null {
  return BIRTH_PLACE_TABLE.find((place) => place.name === name?.trim()) ?? null;
}

export function searchBirthPlaces(places: readonly string[], query: string) {
  const needle = query.trim();
  return needle ? places.filter((place) => place.includes(needle)) : [...places];
}
