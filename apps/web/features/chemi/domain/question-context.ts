export const questionContext = {
  work: ["employee", "student", "job_seeker", "freelancer"],
  love: ["single", "interested", "partnered"],
} as const;
export type ContextTopic = keyof typeof questionContext;
export type ContextValue = (typeof questionContext)[ContextTopic][number];

export const contextLabels = {
  employee: { ko: "직장인", en: "Employed" },
  student: { ko: "학생", en: "Student" },
  job_seeker: { ko: "취업 준비", en: "Looking for work" },
  freelancer: { ko: "프리랜서", en: "Freelancer" },
  single: { ko: "솔로", en: "Single" },
  interested: { ko: "썸·짝사랑", en: "Interested in someone" },
  partnered: { ko: "연애 중", en: "In a relationship" },
} satisfies Record<ContextValue, { ko: string; en: string }>;
