@echo off
setlocal
cd /d "%~dp0"

set "PY="
for /f "delims=" %%P in ('py -3 -c "import sys; print(sys.executable)" 2^>nul') do set "PY=%%P"
if not defined PY (
  for /f "delims=" %%P in ('python -c "import sys; print(sys.executable)" 2^>nul') do set "PY=%%P"
)
if not defined PY (
  echo Python 3 is required to install the Copper UDP native messaging host.
  exit /b 1
)

set "HOSTDIR=%CD%"
set "WRAPPER=%HOSTDIR%\udp_bridge.cmd"
set "MANIFEST=%HOSTDIR%\com.copper.udpbridge.json"

> "%WRAPPER%" echo @echo off
>> "%WRAPPER%" echo "%PY%" "%HOSTDIR%\udp_bridge.py" %%*

"%PY%" -c "import json,sys; d,w=sys.argv[1],sys.argv[2]; m={'name':'com.copper.udpbridge','description':'Copper (Cu4Cr) UDP bridge','path':w,'type':'stdio','allowed_origins':['chrome-extension://hppjcolkihhlallmlgmpipbgbcgjakfo/']}; open(d+'/com.copper.udpbridge.json','w',encoding='utf-8').write(json.dumps(m,indent=2))" "%HOSTDIR%" "%WRAPPER%"

reg add "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.copper.udpbridge" /ve /t REG_SZ /d "%MANIFEST%" /f >nul

echo.
echo Copper UDP native messaging host installed.
echo Python:   %PY%
echo Manifest: %MANIFEST%
echo.
