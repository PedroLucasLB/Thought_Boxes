@echo off
title Caixinhas - Servidor Local (PC, Tablet e Celular)
echo ========================================================
echo   Iniciando Caixinhas na porta 8080...
echo   No PC: http://localhost:8080
echo   Para abrir no celular/tablet na mesma rede Wi-Fi,
echo   use o IP local abaixo + :8080
echo ========================================================
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo   http:%%a:8080
echo.
start http://localhost:8080
python -m http.server 8080
pause
