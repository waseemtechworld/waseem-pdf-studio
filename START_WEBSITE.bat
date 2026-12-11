@echo off
cd /d "%~dp0"
python -c "import fitz" >nul 2>&1
if errorlevel 1 python -m pip install -r requirements.txt
if errorlevel 1 goto fail
python website.py
pause
exit /b
:fail
echo Could not start website. Check Python and network access.
pause
