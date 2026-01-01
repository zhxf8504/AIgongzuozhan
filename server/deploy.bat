@echo off
echo ====================================
echo 图片上传服务器部署 - Windows版
echo ====================================
echo.

REM 检查Git Bash是否安装
where bash >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [错误] 未检测到Git Bash
    echo.
    echo 请选择以下方式之一:
    echo 1. 安装Git for Windows: https://git-scm.com/download/win
    echo 2. 使用方式2进行手动部署
    echo.
    pause
    exit /b 1
)

echo [1/2] 检测到Git Bash，准备部署...
echo.

REM 切换到项目目录
cd /d "%~dp0.."

REM 运行bash部署脚本
echo [2/2] 运行部署脚本...
echo.
bash server\deploy.sh

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ====================================
    echo 部署成功！
    echo ====================================
    echo.
    echo 验证服务: https://juxian12345.cn/api/upload/health
    echo.
) else (
    echo.
    echo ====================================
    echo 部署失败，请查看错误信息
    echo ====================================
    echo.
)

pause
