@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8765

rem 如果服务已经在运行，直接打开浏览器
netstat -ano | findstr ":8765 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo 服务已在运行，正在打开浏览器：http://localhost:%PORT%/
  start "" "http://localhost:%PORT%/"
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  set "PY=python"
  goto :run
)

where py >nul 2>nul
if %errorlevel%==0 (
  set "PY=py"
  goto :run
)

echo 未找到 Python。请先安装 Python，或用任意静态服务器打开本目录（例如：npx serve）。
pause
goto :eof

:run
echo 正在启动「圣诞帽头像工坊」：http://localhost:%PORT%/
echo 关闭本窗口即可停止服务。
start "XmasHatServer" /min %PY% -m http.server %PORT% --bind 127.0.0.1
timeout /t 1 /nobreak >nul
start "" "http://localhost:%PORT%/"
pause
