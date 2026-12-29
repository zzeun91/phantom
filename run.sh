#!/bin/zsh

# local demo
npm run dev

# 배포
npx cf auth login
npm run deploy
