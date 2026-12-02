export const operatorEditor = {
  ko: {
    title: "제목을 입력해 주세요.", body: "본문을 쓰거나 영상 주소를 넣어 주세요.",
    type: "JPG, PNG 또는 WebP 사진을 선택해 주세요.",
    size: "8MB 이하의 사진을 선택해 주세요.", request: "공지를 처리하지 못했어요. 다시 시도해 주세요.",
    upload: "사진을 올리지 못했어요. 다시 시도해 주세요.", status: "공개 상태", kind: "종류",
  },
  en: {
    title: "Enter a title.", body: "Write something or add a video link.",
    type: "Choose a JPG, PNG or WebP image.",
    size: "Choose an image of 8 MB or less.", request: "Could not process the notice. Please try again.",
    upload: "Could not upload the image. Please try again.", status: "Publication status", kind: "Type",
  },
} as const;
