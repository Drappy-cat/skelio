@echo off
REM SKELIO Hermes compiler wrapper (Windows). Logika ada di hermesc-wrapper.js:
REM hermesc.exe -> hermesc Linux via WSL -> fallback salin JS (atau gagal jika SKELIO_REQUIRE_HBC=1).
node "%~dp0hermesc-wrapper.js" %*
exit /b %ERRORLEVEL%
