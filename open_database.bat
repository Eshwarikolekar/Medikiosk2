@echo off
title MediKiosk Database Viewer
echo ========================================================
echo        Opening MediKiosk Database Web Viewer...
echo ========================================================
start http://127.0.0.1:8080
python view_database.py
pause
