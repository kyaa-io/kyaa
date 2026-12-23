/** Admin screen of a post's items (what the creator wore, ate, used, visited). Korean and English only, like the other admin screens. */
const copy = {
  saved: { ko: "저장했습니다.", en: "Saved." },
  saveFailed: { ko: "저장하지 못했습니다. 입력을 확인해 주세요.", en: "Could not save. Check the fields." },
  title: { ko: "상세 정보 (아이템·장소)", en: "Details (items and places)" },
  loadFailed: { ko: "상세 정보를 불러오지 못했습니다.", en: "Could not load the details." },
  empty: { ko: "입력한 정보가 없습니다.", en: "No details yet." },
  kind: { ko: "분류", en: "Kind" },
  placeName: { ko: "장소명", en: "Place name" },
  productName: { ko: "상품·메뉴 이름", en: "Product or dish" },
  brand: { ko: "브랜드·매장", en: "Brand or shop" },
  price: { ko: "가격대 (예: 20만원대)", en: "Price range" },
  link: { ko: "구매처·매장 주소 (https)", en: "Shop link (https)" },
  note: { ko: "크리에이터 한마디", en: "Creator's note" },
  area: { ko: "지역", en: "Area" },
  address: { ko: "주소 (상호 주소 한 줄)", en: "Address (the shop's, one line)" },
  hours: { ko: "영업시간", en: "Opening hours" },
  access: { ko: "찾아가는 길", en: "How to get there" },
  lat: { ko: "위도", en: "Latitude" },
  lng: { ko: "경도", en: "Longitude" },
  confirmed: { ko: "크리에이터 확인 받음", en: "Creator confirmed" },
  confirmNote: { ko: "확인 메모 (누구에게 언제)", en: "Confirmation note" },
  public: { ko: "공개", en: "Public" },
  ad: { ko: "광고 표시", en: "Mark as ad" },
  up: { ko: "위로", en: "Up" },
  down: { ko: "아래로", en: "Down" },
  remove: { ko: "삭제", en: "Remove" },
  add: { ko: "항목 추가", en: "Add item" },
  save: { ko: "상세 정보 저장", en: "Save details" },
  fashion: { ko: "입은 것", en: "Wearing" },
  food: { ko: "먹은 것", en: "Eating" },
  beauty: { ko: "뷰티", en: "Beauty" },
  place: { ko: "간 곳", en: "Places" },
} as const satisfies Record<string, { ko: string; en: string }>;

export function noticeItemsEditorCopy(locale: "ko" | "en") {
  return (key: keyof typeof copy) => copy[key][locale];
}
