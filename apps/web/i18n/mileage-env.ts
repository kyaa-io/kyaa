/** 마일리지 표기를 보이는 환경. 운영 표기 전환(약관 문구와 함께)이 정해지기 전까지 개발 데이터 환경에서만 켠다. 서버에서만 읽는다. */
export function mileageDisplayEnabled(env: Record<string, string | undefined> = process.env) {
  return env.BYUS_DATA_ENVIRONMENT === "development";
}
