# Git Auto Commit & Push Script
# Usage: .\git-push.ps1 "Your commit message"
# If no message provided, uses a timestamped default

param(
    [string]$Message = ""
)

$ProjectDir = $PSScriptRoot

if ($Message -eq "") {
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $Message = "Update: $timestamp"
}

Write-Host ">> Staging all changes..." -ForegroundColor Cyan
git -C $ProjectDir add .

$status = git -C $ProjectDir status --porcelain
if ($status -eq "") {
    Write-Host "No changes to commit." -ForegroundColor Yellow
    exit 0
}

Write-Host ">> Committing: $Message" -ForegroundColor Cyan
git -C $ProjectDir commit -m $Message

Write-Host ">> Pushing to GitHub..." -ForegroundColor Cyan
git -C $ProjectDir push origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Successfully pushed to https://github.com/zihadexc3l-lab/PG-main" -ForegroundColor Green
} else {
    Write-Host "✗ Push failed. Check your connection or token." -ForegroundColor Red
}
