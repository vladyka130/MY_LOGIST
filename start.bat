@echo off
rem Лаунчер My-LOGIST для Windows.
rem Подвійний клік — і застосунок працює. Перший запуск:
rem залежності, .env із випадковими ключами, база даних і збірка (1-3 хв).
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Помилка: не знайдено Node.js.
  echo Встановіть Node.js версії 20 або новішої з https://nodejs.org і повторіть запуск.
  pause
  exit /b 1
)

if not exist node_modules (
  echo === Крок 1/4: встановлюю залежності (тільки перший запуск) ===
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)

if not exist .env (
  echo === Крок 2/4: створюю конфігурацію з ключами шифрування ===
  node scripts\init-env.mjs
  if errorlevel 1 goto :fail
)

if not exist prisma\dev.db (
  echo === Крок 3/4: готую базу даних (тільки перший запуск) ===
  call npx prisma migrate deploy
  if errorlevel 1 goto :fail
  call npx prisma db seed
  if errorlevel 1 goto :fail
)

if not exist .next-prod\BUILD_ID (
  echo === Крок 4/4: збираю застосунок (тільки перший запуск) ===
  set "NEXT_DIST_DIR=.next-prod"
  call npm run build
  if errorlevel 1 goto :fail
)

set PORT=3000
netstat -ano | findstr ":3000" | findstr "LISTENING" >nul
if not errorlevel 1 set PORT=3001

echo.
echo My-LOGIST запускається: http://localhost:%PORT%
echo Вікно можна згорнути, але не закривати (воно тримає сервер).
echo Зупинка: закрийте це вікно або натисніть Ctrl+C.
echo.

start "" /min cmd /c "timeout /t 5 /nobreak >nul & start "" http://localhost:%PORT%"
set "NEXT_DIST_DIR=.next-prod"
call npm start -- -p %PORT%
goto :eof

:fail
echo.
echo Запуск не вдався — перегляньте повідомлення про помилку вище.
pause
exit /b 1
