@echo off
if not exist extension\shared mklink /j extension\shared shared
if not exist app\shared mklink /j app\shared shared
call "%~dp0native_host\install.bat"