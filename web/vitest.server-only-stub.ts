// vitest 환경에서 Next.js의 "server-only" import를 무력화하는 스텁.
// 프로덕션 빌드는 next/dist의 server-only 패키지를 사용해 client 번들 빌드 시
// import를 거부한다. vitest에는 이 가드가 필요 없으므로 빈 모듈로 통과시킨다.
export {};
