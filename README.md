# 팬텀카워쉬

Vite + React + TypeScript로 만든 세차 관리 데모입니다. Cloudflare Workers가 화면과 API를 제공하고, D1에 차량·직원·세차 기록·급여 지급 정보를 저장합니다.

## 로컬 실행

```sh
npm install
npm run db:migrate:local
npm run dev
```

## Cloudflare 배포

```sh
npx cf auth login
npm run deploy
```

배포 스크립트는 원격 D1에 대기 중인 마이그레이션을 적용한 뒤 Worker를 배포합니다. D1 연결 정보와 마이그레이션은 `cloudflare.config.ts` 및 `migrations/`에 있습니다.

공개 테스트 데모: https://phantom.zzeun.workers.dev

## 데이터와 접근 보호

- 현재 API에는 로그인이나 접근 제어가 없습니다. 공개 Worker URL에 접근할 수 있는 사람은 차량 연락처와 직원 급여 정보를 조회하고 변경할 수 있습니다. 실제 정보를 입력하기 전에 Cloudflare Access 등으로 보호하고, 보호 전에는 테스트 데이터만 사용하세요.
- 기존 브라우저 `localStorage` 데이터는 D1으로 자동 이전되지 않습니다.
- 로컬 DB 스키마 변경은 `npm run db:migrate:local`로 적용합니다. 원격에만 스키마를 적용할 때는 `npm run db:migrate:remote`를 사용합니다.

## 확인

```sh
npm run typecheck
npm run build
```
