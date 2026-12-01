@echo off
rem Deploys <image:tag> to the <env> stack in %DEPLOY_DIR% on the jobs-local runner, and rolls
rem back when it does not turn healthy; deploy.sh does the same on the VPS.
rem
rem   deploy.cmd <env> <image:tag>
rem
rem The image is recorded in docker-compose.override.yml, which compose reads by itself, so
rem docker compose ps, logs or restart work in that directory and it says what runs. The image
rem it replaced is kept there as a comment; with no record yet, the one the running container uses.
setlocal
set "env=%~1"
set "new=%~2"
if "%env%"=="" goto usage
if "%new%"=="" goto usage
cd /d "%DEPLOY_DIR%" || exit /b 1
set "record=docker-compose.override.yml"

set "previous="
if exist "%record%" for /f "tokens=2" %%i in ('findstr /b /c:"    image: " "%record%"') do set "previous=%%i"
if not defined previous for /f "delims=" %%i in ('docker ps --filter "label=com.docker.compose.project=job-matcher-web-%env%" --filter "label=com.docker.compose.service=web" --format "{{.Image}}"') do if not defined previous set "previous=%%i"

call :record "%new%" "%previous%"
rem call: a docker.cmd or .bat wrapper returns too.
call docker compose pull && call docker compose up -d --wait --remove-orphans && goto deployed

if not defined previous goto stuck
if "%previous%"=="%new%" goto stuck
echo ::error::%new% did not turn healthy; going back to %previous%.
call :record "%previous%" "%new%, which did not turn healthy"
call docker compose up -d --wait --remove-orphans || echo ::error::%previous% did not turn healthy either.
exit /b 1

:stuck
echo ::error::%new% did not turn healthy, and there is no earlier image to go back to.
exit /b 1

:deployed
call docker compose ps
exit /b 0

:record
> "%record%" (
  echo # Written by each deploy ^(deploy/deploy.cmd^): the image this stack runs, and the one before it.
  echo # previous: %~2
  echo services:
  echo   web:
  echo     image: %~1
)
exit /b 0

:usage
echo usage: deploy.cmd ^<env^> ^<image:tag^>
exit /b 2
